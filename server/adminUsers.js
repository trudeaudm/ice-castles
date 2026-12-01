/**
 * Who may use the park admin, and who may put a map in front of guests.
 *
 * Each person signs in under their own name and password. A role says what
 * they may do:
 *
 *   editor     draws maps of their own and looks at everything else
 *   publisher  also changes what guests see: markers, trails, journey
 *              stations, season text and settings, and puts a map live
 *   owner      also adds and removes users
 *
 * Putting a map live asks for more than being signed in. A publisher types
 * their own password again and is handed a ticket, good for one publish in
 * the next few minutes. So a laptop left open cannot publish by itself, and
 * a long bake is not thrown away on a mistyped password.
 *
 * The password set on the server (ADMIN_PASSWORD) is kept as the owner's way
 * back in: sign in with no name and that password. It is how the first users
 * are added, and what is left if every owner forgets theirs.
 *
 * Sessions are kept in the database, so a restart signs nobody out. Wrong
 * tries and publish tickets are kept in memory, and a restart forgets them.
 */
const crypto = require('crypto');
const db = require('./db');
const { uuid, now, clean } = require('./helpers');

const ROLES = ['owner', 'publisher', 'editor'];
const USERNAME = /^[a-z0-9][a-z0-9._-]{1,31}$/;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const TICKET_MS = 15 * 60 * 1000;
const MAX_TRIES = 5;
const LOCK_MS = 5 * 60 * 1000;
const MAX_LOCK_MS = 60 * 60 * 1000;

const serverPassword = () => process.env.ADMIN_PASSWORD || 'letmein';

/** The owner's way back in. Not a row in the table: it is whoever holds the server password. */
const RECOVERY = Object.freeze({ id: null, username: '', name: 'Owner (recovery sign-in)', role: 'owner', recovery: true });

const sha = (text) => crypto.createHash('sha256').update(String(text)).digest('hex');
const same = (a, b) => {
  const left = Buffer.from(sha(a), 'hex');
  const right = Buffer.from(sha(b), 'hex');
  return crypto.timingSafeEqual(left, right);
};

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `scrypt$${salt}$${crypto.scryptSync(String(password), salt, 32).toString('hex')}`;
}

function passwordMatches(password, stored) {
  const [scheme, salt, hash] = String(stored || '').split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const want = Buffer.from(hash, 'hex');
  const got = crypto.scryptSync(String(password), salt, 32);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

const passwordOk = (password) => typeof password === 'string' && password.length >= MIN_PASSWORD && password.length <= MAX_PASSWORD;

/** What the admin is told about a user. Never the password. */
function describe(row) {
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    role: row.role,
    active: row.active === 1 || row.active === true,
    created_at: row.created_at,
  };
}

const canPublish = (user) => Boolean(user) && (user.role === 'owner' || user.role === 'publisher');

/**
 * What an editor may change: their own account, and maps. Everything else an
 * editor sends that changes something is refused. This is a list of what is
 * allowed, not of what is refused, so a route added later is closed to
 * editors until it is put here.
 */
const ID = '[^/]+';
const EDITOR_MAY = [
  ['POST', '/logout'],
  ['PUT', '/me/password'],
  // These answer an editor themselves, with the reason that fits.
  ['POST', '/publish-ticket'],
  ['*', '/users(/.*)?'],
  // Maps. Whose map it is, and so whether this person may change it, is checked by the map itself.
  ['POST', `/locations/${ID}/maps`],
  ['PATCH', `/locations/${ID}/maps/${ID}`],
  ['DELETE', `/locations/${ID}/maps/${ID}`],
  ['PUT', `/locations/${ID}/map`],
  ['PUT', `/locations/${ID}/map/skin`],
  // Reference images are traced over, and guests never see them.
  ['POST', `/locations/${ID}/map/references`],
  ['DELETE', `/locations/${ID}/map/references/${ID}`],
  // Opening a kept drawing as a map of your own, and the small preview of a kept picture.
  ['POST', `/locations/${ID}/map/history/${ID}/open`],
  ['POST', `/locations/${ID}/map/history/${ID}/thumb`],
].map(([method, path]) => [method, new RegExp(`^${path}$`)]);

function editorMay(method, path) {
  const verb = String(method || '').toUpperCase();
  if (verb === 'GET' || verb === 'HEAD') return true;
  return EDITOR_MAY.some(([allowed, pattern]) => (allowed === '*' || allowed === verb) && pattern.test(String(path || '')));
}
const canManageUsers = (user) => Boolean(user) && user.role === 'owner';

/** What a signed-in person is, and what they may do. */
function whoAmI(user) {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
    recovery: Boolean(user.recovery),
    // `publish` covers everything guests see, not only the map picture.
    can: { publish: canPublish(user), users: canManageUsers(user) },
  };
}

/* ------------------------------ wrong tries ------------------------------- */

// Wrong passwords are counted two ways.
//
// By name and by where they came from: five in a row lock that name out from
// that address for five minutes, and each lock after that lasts twice as
// long, up to an hour, until the right password is given from there. Someone
// guessing at a name cannot lock its real owner out of their own computer.
//
// By name alone, from everywhere: sixty in an hour lock the name for a
// quarter of an hour, which caps guessing spread across many addresses.
//
// A password asked of someone already signed in (to publish, or to change
// it) is counted apart from sign-ins, so nobody outside can use up those tries.
const tries = new Map();
const spread = new Map();
const WIDE_TRIES = 60;
const WIDE_WINDOW_MS = 60 * 60 * 1000;
const WIDE_LOCK_MS = 15 * 60 * 1000;
const SIGNED_IN = '(signed in)';
const nameOf = (user) => (user?.recovery ? '(recovery)' : String(user?.username || ''));

function lockedFor(name, where) {
  const ts = Date.now();
  const wait = Math.max((tries.get(`${name}|${where}`)?.until || 0) - ts, (spread.get(name)?.until || 0) - ts);
  return wait > 0 ? Math.ceil(wait / 1000) : 0;
}

function wrongTry(name, where) {
  // Made-up names and addresses must not be able to fill the server's memory.
  if (tries.size > 5000) tries.clear();
  if (spread.size > 5000) spread.clear();
  const ts = Date.now();
  const all = spread.get(name) || { count: 0, since: ts, until: 0 };
  if (ts - all.since > WIDE_WINDOW_MS) {
    all.count = 0;
    all.since = ts;
  }
  all.count += 1;
  if (all.count >= WIDE_TRIES) {
    all.count = 0;
    all.since = ts;
    all.until = ts + WIDE_LOCK_MS;
  }
  spread.set(name, all);
  const key = `${name}|${where}`;
  const state = tries.get(key) || { wrong: 0, locks: 0, until: 0 };
  state.wrong += 1;
  if (state.wrong >= MAX_TRIES) {
    const lock = Math.min(MAX_LOCK_MS, LOCK_MS * 2 ** state.locks);
    state.wrong = 0;
    state.locks += 1;
    state.until = ts + lock;
    tries.set(key, state);
    return { error: 'locked', wait: lock / 1000 };
  }
  tries.set(key, state);
  if (all.until > ts) return { error: 'locked', wait: WIDE_LOCK_MS / 1000 };
  return { error: 'bad_password', left: MAX_TRIES - state.wrong };
}

/** Forgets wrong tries and locks. For tests. */
function resetTries({ keepLocks = false } = {}) {
  spread.clear();
  if (!keepLocks) return tries.clear();
  tries.forEach((state) => {
    state.wrong = 0;
    state.until = 0;
  });
  return undefined;
}

/**
 * Checks a password for a user, or for the recovery sign-in. `where` is the
 * address a sign-in came from; leave it out for someone already signed in.
 * `{ ok: true }`, or `{ ok: false, error }` where error is bad_password (with
 * `left` tries) or locked (with `wait` seconds).
 */
function checkPassword(user, password, stored, where = SIGNED_IN) {
  const name = nameOf(user);
  const wait = lockedFor(name, where);
  if (wait) return { ok: false, error: 'locked', wait };
  const right = user.recovery ? same(String(password || ''), serverPassword()) : passwordMatches(password, stored);
  if (right) {
    tries.delete(`${name}|${where}`);
    return { ok: true };
  }
  return { ok: false, ...wrongTry(name, where) };
}

/* --------------------------------- users ---------------------------------- */

async function listUsers() {
  const rows = await db.all('SELECT * FROM admin_users ORDER BY name, username');
  return rows.map(describe);
}

const userRow = (id) => db.get('SELECT * FROM admin_users WHERE id = ?', [String(id || '')]);

function readFields(input, { creating }) {
  const fields = {};
  if (creating || input.username !== undefined) {
    const username = String(input.username || '').trim().toLowerCase();
    if (!USERNAME.test(username)) return { error: 'bad_username' };
    fields.username = username;
  }
  if (creating || input.name !== undefined) {
    const name = clean(input.name, 60) || fields.username || '';
    if (!name) return { error: 'bad_name' };
    fields.name = name;
  }
  if (creating || input.role !== undefined) {
    if (!ROLES.includes(input.role)) return { error: 'bad_role' };
    fields.role = input.role;
  }
  if (creating || input.password !== undefined) {
    if (!passwordOk(input.password)) return { error: 'bad_password_length' };
    fields.password = hashPassword(input.password);
  }
  if (input.active !== undefined) fields.active = input.active ? 1 : 0;
  return { fields };
}

async function createUser(input = {}) {
  const { fields, error } = readFields(input, { creating: true });
  if (error) return { error };
  if (await db.get('SELECT id FROM admin_users WHERE username = ?', [fields.username])) return { error: 'username_taken' };
  const ts = now();
  const id = uuid();
  await db.run(
    'INSERT INTO admin_users (id, username, name, role, password, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)',
    [id, fields.username, fields.name, fields.role, fields.password, 1, ts, ts]
  );
  return { user: describe(await userRow(id)) };
}

/**
 * Changes a user. `by` is the owner doing it: nobody takes their own owner
 * role away or switches themselves off, so an owner cannot lock themselves
 * out by a slip.
 */
async function updateUser(id, input = {}, by = null) {
  const existing = await userRow(id);
  if (!existing) return null;
  const { fields, error } = readFields(input, { creating: false });
  if (error) return { error };
  if (by && by.id === existing.id && ((fields.role && fields.role !== existing.role) || fields.active === 0)) return { error: 'not_yourself' };
  if (fields.username && fields.username !== existing.username) {
    if (await db.get('SELECT id FROM admin_users WHERE username = ?', [fields.username])) return { error: 'username_taken' };
  }
  const next = { ...existing, ...fields };
  await db.run(
    'UPDATE admin_users SET username=?, name=?, role=?, password=?, active=?, updated_at=? WHERE id=?',
    [next.username, next.name, next.role, next.password, next.active, now(), existing.id]
  );
  // A new password, or being switched off, signs the user out everywhere.
  if (fields.password || fields.active === 0) await db.run('DELETE FROM admin_sessions WHERE user_id = ?', [existing.id]);
  // Their maps go on saying whose they are under the new name.
  if (fields.name && fields.name !== existing.name) {
    await db.run('UPDATE park_drawings SET owner_name = ? WHERE owner_id = ?', [fields.name, existing.id]);
  }
  return { user: describe(await userRow(existing.id)) };
}

/** Removes a user. Their maps stay, under their name, for everyone to open and copy. */
async function deleteUser(id, by = null) {
  const existing = await userRow(id);
  if (!existing) return null;
  if (by && by.id === existing.id) return { error: 'not_yourself' };
  await db.run('DELETE FROM admin_sessions WHERE user_id = ?', [existing.id]);
  await db.run('UPDATE park_drawings SET owner_id = NULL WHERE owner_id = ?', [existing.id]);
  await db.run('DELETE FROM admin_users WHERE id = ?', [existing.id]);
  return { ok: true };
}

/** A user changes their own password, given the one they have now. */
async function changeOwnPassword(user, current, next) {
  if (!user || user.recovery) return { error: 'not_a_user' };
  const row = await userRow(user.id);
  if (!row) return { error: 'not_a_user' };
  const checked = checkPassword(user, current, row.password);
  if (!checked.ok) return checked;
  if (!passwordOk(next)) return { error: 'bad_password_length' };
  await db.run('UPDATE admin_users SET password=?, updated_at=? WHERE id=?', [hashPassword(next), now(), row.id]);
  return { ok: true };
}

/* -------------------------------- sessions -------------------------------- */

async function startSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const ts = Date.now();
  await db.run('INSERT INTO admin_sessions (token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?)', [
    sha(token),
    userId,
    new Date(ts).toISOString(),
    new Date(ts + SESSION_MS).toISOString(),
  ]);
  // Sessions that have run out are swept whenever someone signs in.
  await db.run('DELETE FROM admin_sessions WHERE expires_at < ?', [new Date(ts).toISOString()]);
  return token;
}

/**
 * Signs someone in. With a name, as that user. With no name, as the owner's
 * recovery sign-in, against the server password. Returns `{ token, user }`,
 * or `{ error }`: bad_login (with `left`) or locked (with `wait`). A name
 * nobody has is answered exactly as a wrong password is.
 */
async function signIn({ username, password, ip = '' } = {}) {
  const name = String(username || '').trim().toLowerCase();
  const where = `from ${String(ip || '').slice(0, 64)}`;
  if (!name) {
    const checked = checkPassword(RECOVERY, password, null, where);
    if (!checked.ok) return { error: checked.error === 'locked' ? 'locked' : 'bad_login', wait: checked.wait, left: checked.left };
    return { token: await startSession(null), user: whoAmI(RECOVERY) };
  }
  const row = await db.get('SELECT * FROM admin_users WHERE username = ?', [name]);
  const who = { username: name };
  // A name nobody has still costs the time of a real check, and counts its wrong tries the same way.
  const stored = row && (row.active === 1 || row.active === true) ? row.password : `scrypt$${'0'.repeat(32)}$${'0'.repeat(64)}`;
  const checked = checkPassword(who, password, stored, where);
  if (!checked.ok) return { error: checked.error === 'locked' ? 'locked' : 'bad_login', wait: checked.wait, left: checked.left };
  return { token: await startSession(row.id), user: whoAmI(describe(row)) };
}

/**
 * Who a request's token belongs to, or null. A token is only ever one handed
 * out by signing in. The server password itself is no longer taken as one,
 * as it was before there were users: every guess at a password now goes
 * through sign-in, where wrong tries are counted.
 */
async function sessionUser(token) {
  const text = String(token || '');
  if (!/^[a-f0-9]{64}$/.test(text)) return null;
  const session = await db.get('SELECT user_id, expires_at FROM admin_sessions WHERE token_hash = ?', [sha(text)]);
  if (!session || session.expires_at < new Date().toISOString()) return null;
  if (!session.user_id) return RECOVERY;
  const row = await userRow(session.user_id);
  if (!row || !(row.active === 1 || row.active === true)) return null;
  return describe(row);
}

async function signOut(token) {
  await db.run('DELETE FROM admin_sessions WHERE token_hash = ?', [sha(String(token || ''))]);
}

/* ---------------------------- publish tickets ----------------------------- */

// Tickets live in memory. A restart only means typing the password again.
const tickets = new Map();
const ticketKey = (user) => (user.recovery ? '(recovery)' : user.id);

/**
 * A publisher types their own password again and gets a ticket: good once,
 * for a few minutes, for one thing that changes what guests see.
 */
async function issueTicket(user, password) {
  if (!canPublish(user)) return { error: 'not_publisher' };
  const row = user.recovery ? null : await userRow(user.id);
  if (!user.recovery && !row) return { error: 'not_publisher' };
  const checked = checkPassword(user, password, row?.password);
  if (!checked.ok) return { error: checked.error, wait: checked.wait, left: checked.left };
  const ticket = crypto.randomBytes(24).toString('hex');
  const ts = Date.now();
  tickets.forEach((held, key) => {
    if (held.expires < ts) tickets.delete(key);
  });
  tickets.set(ticket, { who: ticketKey(user), expires: ts + TICKET_MS });
  return { ticket, expires_in: TICKET_MS / 1000 };
}

/** Spends a ticket. True only for the person it was issued to, once, in time. */
function useTicket(user, ticket) {
  const held = tickets.get(String(ticket || ''));
  if (!held || !canPublish(user)) return false;
  tickets.delete(String(ticket));
  return held.who === ticketKey(user) && held.expires >= Date.now();
}

/* ------------------------------- middleware ------------------------------- */

/** Every admin route: the request must come from someone signed in. */
async function requireAdmin(req, res, next) {
  try {
    const header = req.get('authorization') || '';
    const token = header.replace(/^Bearer\s+/i, '') || String(req.query.token || '');
    const user = await sessionUser(token);
    if (!user) return res.status(401).json({ error: 'unauthorized' });
    req.user = user;
    req.token = token;
    return next();
  } catch (err) {
    return next(err);
  }
}

/** Every admin route: an editor may look at anything, and change only what EDITOR_MAY lists. */
function guardEditors(req, res, next) {
  if (canPublish(req.user) || editorMay(req.method, req.path)) return next();
  return res.status(403).json({ error: 'not_publisher' });
}

function requireOwner(req, res, next) {
  if (canManageUsers(req.user)) return next();
  return res.status(403).json({ error: 'not_owner' });
}

/** A route that changes what guests see: a publisher, carrying a ticket from their own password. */
function requireTicket(req, res, next) {
  if (!canPublish(req.user)) return res.status(403).json({ error: 'not_publisher' });
  if (!useTicket(req.user, req.get('x-publish-ticket'))) return res.status(403).json({ error: 'ticket_needed' });
  return next();
}

module.exports = {
  ROLES,
  RECOVERY,
  MAX_TRIES,
  canPublish,
  canManageUsers,
  whoAmI,
  listUsers,
  createUser,
  updateUser,
  deleteUser,
  changeOwnPassword,
  signIn,
  signOut,
  sessionUser,
  issueTicket,
  useTicket,
  requireAdmin,
  guardEditors,
  editorMay,
  requireOwner,
  requireTicket,
  resetTries,
};
