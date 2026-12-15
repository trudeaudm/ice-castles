/**
 * Winter Guardians Rescue — the 2D game served from /play.
 *
 * Rulings (chat, Dec 2026):
 * - At the Builder's Monument a guest may play the game in place of the quiz.
 *   Freeing the first guardian is enough; it is recorded on its own
 *   (builder_game_at) so reports can tell game from quiz. The monument stays
 *   optional either way.
 * - Each guardian a guest awakens in the park opens that guardian's realm in the
 *   game, and it stays open for that guest at that park on later days. The first
 *   realm (Spirit) is open to everyone so the Monument option always works.
 * - The timed five-realm quest, the leaderboards and the secret realm open once
 *   the guest is a Winter Keeper (quest finished at the Throne).
 * - Leaderboard names are generated here, never typed by the guest.
 * - Each park has its own boards. Scores hang off the adventure, so a new
 *   season starts with empty boards as well.
 * - The game is English only for now, so it is offered at the parks listed in
 *   GAME_VENUES (default: nh). Montreal joins when the French copy is ready.
 */
const crypto = require('crypto');
const db = require('./db');
const { uuid, now } = require('./helpers');

const BOARDS = ['full', 'completion'];
const VERSIONS = ['desktop', 'mobile'];
const PARTS_FOR = { full: 5, completion: 6 };

/* Times come from the guest's browser, so these only catch the obvious fakes.
   A realm cannot be finished in under MIN_PART_MS, a board time cannot be under
   MIN_TOTAL_MS, and time in control can never exceed the real time that passed. */
const MIN_PART_MS = 10 * 1000;
const MIN_TOTAL_MS = 60 * 1000;
const MAX_TOTAL_MS = 24 * 60 * 60 * 1000;
const CLOCK_SLACK_MS = 2000;
const SUM_SLACK_MS = 5;

const NAME_FIRST = [
  'Brave', 'Frosty', 'Snowy', 'Swift', 'Mighty', 'Jolly', 'Sparkly', 'Icy', 'Cozy', 'Daring',
  'Twinkly', 'Nimble', 'Merry', 'Bold', 'Shiny', 'Arctic', 'Wintry', 'Lucky', 'Gentle', 'Zippy',
];
const NAME_SECOND = [
  'Penguin', 'Moose', 'Yeti', 'Dragon', 'Polar Bear', 'Snow Owl', 'Fox', 'Hare', 'Otter', 'Lynx',
  'Reindeer', 'Husky', 'Seal', 'Narwhal', 'Puffin', 'Wolf', 'Caribou', 'Walrus', 'Snowflake', 'Icicle',
];

function gameVenues() {
  const raw = process.env.GAME_VENUES;
  const list = (raw === undefined ? 'nh' : raw)
    .split(',')
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
  return new Set(list);
}

/** Is the game offered at this adventure's park? */
function enabledFor(adventure) {
  return gameVenues().has(String(adventure?.venue_code || 'nh').toLowerCase());
}

function randomName() {
  const pick = (list) => list[crypto.randomInt(list.length)];
  return `${pick(NAME_FIRST)} ${pick(NAME_SECOND)} ${crypto.randomInt(1, 100)}`;
}

/** The guest's player row, made with a generated name the first time. */
async function ensurePlayer(guestId) {
  const found = await db.get('SELECT * FROM game_players WHERE guest_id = ?', [guestId]);
  if (found) return found;
  const ts = now();
  await db.run(
    `INSERT INTO game_players (guest_id, name, created_at, updated_at) VALUES (?,?,?,?)
     ON CONFLICT (guest_id) DO NOTHING`,
    [guestId, randomName(), ts, ts]
  );
  return db.get('SELECT * FROM game_players WHERE guest_id = ?', [guestId]);
}

async function rerollName(guestId) {
  const player = await ensurePlayer(guestId);
  let name = randomName();
  if (name === player.name) name = randomName();
  await db.run('UPDATE game_players SET name = ?, updated_at = ? WHERE guest_id = ?', [name, now(), guestId]);
  return name;
}

/**
 * A Winter Keeper at this park: any finished quest of this guest's at the same
 * location, today or earlier, this season or a past one. A quest wiped by the
 * admin's "reset everyone's progress" no longer counts.
 */
async function isUnlocked(guestId, adventure) {
  if (!guestId || !adventure) return false;
  const row = await db.get(
    `SELECT s.id FROM quest_sessions s
       JOIN adventures a ON a.id = s.adventure_id
      WHERE s.guest_id = ? AND a.location_id = ?
        AND s.quest_complete_at IS NOT NULL AND s.reset_at IS NULL
      LIMIT 1`,
    [guestId, adventure.location_id]
  );
  return Boolean(row);
}

/** The game's realms in order, by the element of the guardian who lives there. */
const GAME_REALMS = ['spirit', 'water', 'earth', 'air', 'fire'];

/**
 * Which realms this guest may play, in game order. A realm opens when the guest
 * has awakened its guardian at this park (any visit; quests wiped by the admin
 * reset don't count). Spirit is always open. A Winter Keeper has all five.
 */
async function openRealms(guestId, adventure, unlocked) {
  if (unlocked) return GAME_REALMS.map(() => true);
  if (!guestId || !adventure) return GAME_REALMS.map((_, i) => i === 0);
  const rows = await db.all(
    `SELECT DISTINCT r.realm AS realm FROM session_realms r
       JOIN quest_sessions s ON s.id = r.session_id
       JOIN adventures a ON a.id = s.adventure_id
      WHERE s.guest_id = ? AND a.location_id = ? AND s.reset_at IS NULL`,
    [guestId, adventure.location_id]
  );
  const done = new Set(rows.map((row) => row.realm));
  return GAME_REALMS.map((realm, i) => i === 0 || done.has(realm));
}

async function startRun(guestId, adventureId) {
  const id = uuid();
  await db.run(
    'INSERT INTO game_runs (id, guest_id, adventure_id, started_at) VALUES (?,?,?,?)',
    [id, guestId, adventureId, now()]
  );
  return id;
}

const isWholeMs = (n) => Number.isInteger(n) && n >= 0;

/**
 * Check a submitted time. Returns { ok: true, ...clean } or { ok: false, error }.
 * `run` is the game_runs row for a full quest; `player` the game_players row.
 */
function validateScore(body, { run = null, player = null, at = Date.now() } = {}) {
  const board = String(body?.board || '');
  if (!BOARDS.includes(board)) return { ok: false, error: 'bad_board' };
  const version = String(body?.version || '');
  if (!VERSIONS.includes(version)) return { ok: false, error: 'bad_version' };

  const ms = Number(body?.ms);
  if (!isWholeMs(ms) || ms < MIN_TOTAL_MS || ms > MAX_TOTAL_MS) return { ok: false, error: 'bad_time' };

  const parts = Array.isArray(body?.parts) ? body.parts.map(Number) : [];
  if (parts.length !== PARTS_FOR[board]) return { ok: false, error: 'bad_parts' };
  if (!parts.every((p) => isWholeMs(p) && p >= MIN_PART_MS)) return { ok: false, error: 'bad_parts' };
  const sum = parts.reduce((a, b) => a + b, 0);
  if (Math.abs(sum - ms) > SUM_SLACK_MS) return { ok: false, error: 'bad_parts' };

  // Time in control of the explorer can't be longer than the clock on the wall.
  const since = board === 'full' ? run?.started_at : player?.created_at;
  if (!since) return { ok: false, error: board === 'full' ? 'bad_run' : 'no_player' };
  const elapsed = at - new Date(since).getTime();
  if (!(elapsed >= 0) || ms > elapsed + CLOCK_SLACK_MS) return { ok: false, error: 'too_fast' };

  return { ok: true, board, version, ms, parts };
}

async function rankOf(adventureId, board, ms) {
  const row = await db.get(
    'SELECT COUNT(*) AS n FROM game_scores WHERE adventure_id = ? AND board = ? AND ms < ?',
    [adventureId, board, ms]
  );
  return Number(row?.n || 0) + 1;
}

/** Keep the guest's best time on a board. */
async function saveScore(guestId, adventureId, score) {
  const prior = await db.get(
    'SELECT * FROM game_scores WHERE adventure_id = ? AND guest_id = ? AND board = ?',
    [adventureId, guestId, score.board]
  );
  const ts = now();
  const previousMs = prior ? Number(prior.ms) : null;
  const best = !prior || score.ms < previousMs;
  if (!prior) {
    await db.run(
      `INSERT INTO game_scores (id, adventure_id, guest_id, board, ms, parts, version, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)
       ON CONFLICT (adventure_id, guest_id, board) DO NOTHING`,
      [uuid(), adventureId, guestId, score.board, score.ms, JSON.stringify(score.parts), score.version, ts, ts]
    );
  } else if (best) {
    await db.run(
      'UPDATE game_scores SET ms = ?, parts = ?, version = ?, updated_at = ? WHERE id = ?',
      [score.ms, JSON.stringify(score.parts), score.version, ts, prior.id]
    );
  }
  const bestMs = best ? score.ms : previousMs;
  return { best, bestMs, previousMs, rank: await rankOf(adventureId, score.board, bestMs) };
}

/** Fastest first. Guest ids are sign-in tokens, so they never leave the server. */
async function topScores(adventureId, board, limit, guestId) {
  const n = Math.max(1, Math.min(100, Number(limit) || 25));
  const rows = await db.all(
    `SELECT s.guest_id, s.ms, s.version, p.name
       FROM game_scores s
       LEFT JOIN game_players p ON p.guest_id = s.guest_id
      WHERE s.adventure_id = ? AND s.board = ?
      ORDER BY s.ms ASC, s.updated_at ASC
      LIMIT ${n}`,
    [adventureId, board]
  );
  return rows.map((row) => ({
    name: row.name || 'Explorer',
    ms: Number(row.ms),
    version: row.version || 'mobile',
    me: Boolean(guestId) && row.guest_id === guestId,
  }));
}

module.exports = {
  BOARDS,
  MIN_PART_MS,
  NAME_FIRST,
  NAME_SECOND,
  enabledFor,
  randomName,
  ensurePlayer,
  rerollName,
  isUnlocked,
  GAME_REALMS,
  openRealms,
  startRun,
  validateScore,
  saveScore,
  rankOf,
  topScores,
};
