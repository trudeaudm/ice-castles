const express = require('express');
const QRCode = require('qrcode');
const db = require('../db');
const { uuid, shortCode, slugify, now, num, bool, clean } = require('../helpers');
const {
  listTree,
  createLocation,
  createAdventure,
  updateAdventure,
  setActiveAdventure,
  adventureById,
  serializeConfig,
  normalizeChallengeType,
  CHALLENGE_TYPES,
} = require('../adventures');
const { saveReference, readReference, clearReference } = require('../parkMap');
const users = require('../adminUsers');
const quest = require('../quest');
const drawings = require('../drawings');
const mapHistory = require('../mapHistory');
const { splitBundle } = require('../mapMotion');
const { KINDS, kindColumn, saveRecording, clearRecording } = require('../recordings');
const { frenchFor } = require('../frenchCopy');
const voiceScripts = require('../voiceScripts');
const elevenlabs = require('../elevenlabs');
const { AMENITY_MARKERS, claimStation, standardPinList, addStandardPin } = require('../standardPins');

const router = express.Router();

const { requireAdmin, guardEditors, requireOwner, requireTicket } = users;
const POI_MARKERS = new Set(['park', 'water', 'earth', 'fire', 'air', 'spirit', ...AMENITY_MARKERS]);

function normalizeMarker(value, fallback = 'park') {
  const v = clean(value, 20);
  if (!v) return fallback || 'park';
  return POI_MARKERS.has(v) ? v : (fallback || 'park');
}

// Sign in as a user, by name and password. With no name it is the owner's
// recovery sign-in, against the password set on the server.
router.post('/login', async (req, res) => {
  const signed = await users.signIn({ username: req.body?.username, password: req.body?.password, ip: req.ip });
  if (signed.error) return res.status(signed.error === 'locked' ? 429 : 401).json(signed);
  res.json(signed);
});

router.use(requireAdmin);
// An editor can look at everything. Changing what guests see takes a publisher or an owner.
router.use(guardEditors);

/* ------------------------------ who is signed in ----------------------------- */

router.get('/me', (req, res) => {
  res.json(users.whoAmI(req.user));
});

router.post('/logout', async (req, res) => {
  await users.signOut(req.token);
  res.json({ ok: true });
});

router.put('/me/password', async (req, res) => {
  const changed = await users.changeOwnPassword(req.user, req.body?.current, req.body?.password);
  if (changed.ok) return res.json({ ok: true });
  res.status(changed.error === 'bad_password_length' ? 400 : 403).json(changed);
});

// A publisher types their own password again for a ticket to put one thing live.
router.post('/publish-ticket', async (req, res) => {
  const issued = await users.issueTicket(req.user, req.body?.password);
  if (issued.error) return res.status(403).json(issued);
  res.json(issued);
});

/* ---------------------------------- users --------------------------------- */

router.get('/users', requireOwner, async (_req, res) => {
  res.json({ users: await users.listUsers(), roles: users.ROLES });
});

router.post('/users', requireOwner, async (req, res) => {
  const made = await users.createUser(req.body || {});
  if (made.error) return res.status(made.error === 'username_taken' ? 409 : 400).json(made);
  res.status(201).json(made);
});

router.patch('/users/:id', requireOwner, async (req, res) => {
  const changed = await users.updateUser(req.params.id, req.body || {}, req.user);
  if (!changed) return res.status(404).json({ error: 'not_found' });
  if (changed.error) return res.status(changed.error === 'username_taken' ? 409 : 400).json(changed);
  res.json(changed);
});

router.delete('/users/:id', requireOwner, async (req, res) => {
  const gone = await users.deleteUser(req.params.id, req.user);
  if (!gone) return res.status(404).json({ error: 'not_found' });
  if (gone.error) return res.status(400).json(gone);
  res.json(gone);
});

async function requireAdventureId(req) {
  const id = clean(req.query.adventure_id || req.body?.adventure_id, 80);
  if (!id) return null;
  return adventureById(id);
}

/* ---------------------------- tree + state ---------------------------- */

router.get('/tree', async (_req, res) => {
  res.json({ locations: await listTree() });
});

router.get('/state', async (req, res) => {
  const adventureId = clean(req.query.adventure_id, 80);
  let adventure = adventureId ? await adventureById(adventureId) : null;
  if (!adventure) {
    adventure = await db.get(
      `SELECT a.*, l.name AS location_name, l.slug AS location_slug, l.venue_code, l.region
         FROM adventures a JOIN locations l ON l.id = a.location_id
        WHERE a.is_active = 1
        ORDER BY CASE WHEN l.venue_code = 'nh' THEN 0 ELSE 1 END, a.year DESC
        LIMIT 1`
    );
  }
  if (!adventure) {
    return res.json({
      tree: await listTree(),
      adventure: null,
      settings: {},
      pois: [],
      hunts: [],
    });
  }

  const pois = await db.all(
    'SELECT * FROM pois WHERE adventure_id = ? ORDER BY sort_order, name',
    [adventure.id]
  );
  const hunts = await db.all(
    'SELECT * FROM hunts WHERE adventure_id = ? ORDER BY sort_order, created_at',
    [adventure.id]
  );
  const stops = hunts.length
    ? await db.all(
        `SELECT * FROM hunt_stops WHERE hunt_id IN (${hunts.map(() => '?').join(',')}) ORDER BY position`,
        hunts.map((h) => h.id)
      )
    : [];
  const touchpoints = await db.all(
    'SELECT * FROM touchpoints WHERE adventure_id = ? ORDER BY sort_order, created_at',
    [adventure.id]
  );

  res.json({
    tree: await listTree(),
    publicBaseUrl: originOf(req),
    adventure,
    settings: {
      park_name: adventure.location_name,
      location_name: adventure.region || '',
      welcome_headline: adventure.welcome_headline || '',
      welcome_body: adventure.welcome_body || '',
      hours_note: adventure.hours_note || '',
      safety_note: adventure.safety_note || '',
      map_image_url: adventure.map_image_url || '/assets/park-map.webp',
      map_width: adventure.map_width || '2000',
      map_height: adventure.map_height || '1400',
      grid_cell: adventure.grid_cell || '100',
      badge_title: adventure.badge_title || '',
      badge_body: adventure.badge_body || '',
      badge_redemption: adventure.badge_redemption || '',
    },
    pois,
    hunts: hunts.map((h) => ({ ...h, stops: stops.filter((s) => s.hunt_id === h.id) })),
    touchpoints,
  });
});

/* Owners only, after typing their own password again: every guest's quest
   for today starts over. Kept for reports; see quest.resetTodaysProgress. */
router.post('/quest/reset', requireOwner, requireTicket, async (_req, res) => {
  const result = await quest.resetTodaysProgress();
  res.json({ ok: true, ...result });
});

router.get('/stats', async (req, res) => {
  const adventureId = clean(req.query.adventure_id, 80);
  const poiFilter = adventureId ? 'WHERE p.adventure_id = ?' : '';
  const huntFilter = adventureId ? 'WHERE h.adventure_id = ?' : '';
  const poiParams = adventureId ? [adventureId] : [];
  const huntParams = adventureId ? [adventureId] : [];

  const [guests, scans, perPoi, perHunt] = await Promise.all([
    db.get('SELECT COUNT(*) AS n FROM guests'),
    adventureId
      ? db.get(
          `SELECT COUNT(*) AS n FROM guest_scans s JOIN pois p ON p.id = s.poi_id WHERE p.adventure_id = ?`,
          [adventureId]
        )
      : db.get('SELECT COUNT(*) AS n FROM guest_scans'),
    db.all(
      `SELECT p.id, p.name, COUNT(s.id) AS scans
         FROM pois p LEFT JOIN guest_scans s ON s.poi_id = p.id
        ${poiFilter}
        GROUP BY p.id, p.name ORDER BY scans DESC, p.name`,
      poiParams
    ),
    db.all(
      `SELECT h.id, h.title, COUNT(c.id) AS completions
         FROM hunts h LEFT JOIN hunt_completions c ON c.hunt_id = h.id
        ${huntFilter}
        GROUP BY h.id, h.title ORDER BY completions DESC, h.title`,
      huntParams
    ),
  ]);
  res.json({
    guests: Number(guests.n),
    scans: Number(scans.n),
    perPoi: perPoi.map((r) => ({ ...r, scans: Number(r.scans) })),
    perHunt: perHunt.map((r) => ({ ...r, completions: Number(r.completions) })),
  });
});

/* ------------------------- locations / adventures ------------------------- */

router.post('/locations', async (req, res) => {
  const loc = await createLocation(req.body || {});
  res.status(201).json(loc);
});

router.patch('/locations/:id', async (req, res) => {
  const existing = await db.get('SELECT * FROM locations WHERE id = ?', [req.params.id]);
  if (!existing) return res.status(404).json({ error: 'not_found' });
  const b = req.body || {};
  const name = b.name !== undefined ? clean(b.name, 120) || existing.name : existing.name;
  const slug =
    b.slug !== undefined
      ? slugify(b.slug || name, 'location')
      : existing.slug;
  const venueCode = b.venue_code !== undefined
    ? slugify(b.venue_code || slug, 'nh').replace(/-/g, '').slice(0, 8)
    : existing.venue_code;
  await db.run(
    'UPDATE locations SET name=?, slug=?, venue_code=?, region=?, updated_at=? WHERE id=?',
    [name, slug, venueCode, b.region !== undefined ? clean(b.region, 160) : existing.region, now(), existing.id]
  );
  res.json(await db.get('SELECT * FROM locations WHERE id = ?', [existing.id]));
});

router.post('/locations/:id/adventures', async (req, res) => {
  const adventure = await createAdventure(req.params.id, req.body || {});
  if (!adventure) return res.status(404).json({ error: 'location_not_found' });
  res.status(201).json(adventure);
});

/**
 * A season's map picture can be typed in by hand as well as published. That
 * changes what guests see just the same, so it takes a publisher and their
 * password. Saving a form that leaves the picture as it is does not.
 */
async function mapChangeRefused(req, res, adventureId, patch) {
  const existing = await db.get('SELECT map_image_url, map_width, map_height FROM adventures WHERE id = ?', [adventureId]);
  if (!existing) return false;
  const changed = ['map_image_url', 'map_width', 'map_height'].some((key) => {
    if (patch[key] === undefined) return false;
    // An empty address keeps the one there is.
    if (key === 'map_image_url') return clean(patch[key], 500) !== '' && clean(patch[key], 500) !== String(existing[key] || '');
    return String(patch[key]) !== String(existing[key] ?? '');
  });
  if (!changed) return false;
  let refused = true;
  requireTicket(req, res, () => { refused = false; });
  return refused;
}

router.patch('/adventures/:id', async (req, res) => {
  if (await mapChangeRefused(req, res, req.params.id, req.body || {})) return;
  const adventure = await updateAdventure(req.params.id, req.body || {});
  if (!adventure) return res.status(404).json({ error: 'not_found' });
  res.json(adventure);
});

router.post('/adventures/:id/activate', async (req, res) => {
  const adventure = await setActiveAdventure(req.params.id);
  if (!adventure) return res.status(404).json({ error: 'not_found' });
  res.json(adventure);
});

/* -------------------------------- settings ------------------------------- */

router.put('/settings', async (req, res) => {
  const adventureId = clean(req.body?.adventure_id, 80);
  if (!adventureId) return res.status(400).json({ error: 'missing_adventure' });
  const patch = { ...req.body };
  delete patch.adventure_id;
  if (await mapChangeRefused(req, res, adventureId, patch)) return;

  const adventure = await updateAdventure(adventureId, {
    welcome_headline: patch.welcome_headline,
    welcome_body: patch.welcome_body,
    hours_note: patch.hours_note,
    safety_note: patch.safety_note,
    map_image_url: patch.map_image_url,
    map_width: patch.map_width,
    map_height: patch.map_height,
    grid_cell: patch.grid_cell,
    badge_title: patch.badge_title,
    badge_body: patch.badge_body,
    badge_redemption: patch.badge_redemption,
  });
  if (!adventure) return res.status(404).json({ error: 'not_found' });

  if (patch.park_name !== undefined || patch.location_name !== undefined) {
    const loc = await db.get('SELECT * FROM locations WHERE id = ?', [adventure.location_id]);
    if (loc) {
      await db.run(
        'UPDATE locations SET name=?, region=?, updated_at=? WHERE id=?',
        [
          patch.park_name !== undefined ? clean(patch.park_name, 120) || loc.name : loc.name,
          patch.location_name !== undefined ? clean(patch.location_name, 160) : loc.region,
          now(),
          loc.id,
        ]
      );
    }
  }

  const fresh = await adventureById(adventureId);
  res.json({
    park_name: fresh.location_name,
    location_name: fresh.region || '',
    welcome_headline: fresh.welcome_headline || '',
    welcome_body: fresh.welcome_body || '',
    hours_note: fresh.hours_note || '',
    safety_note: fresh.safety_note || '',
    map_image_url: fresh.map_image_url || '/assets/park-map.webp',
    map_width: fresh.map_width || '2000',
    map_height: fresh.map_height || '1400',
    grid_cell: fresh.grid_cell || '100',
    badge_title: fresh.badge_title || '',
    badge_body: fresh.badge_body || '',
    badge_redemption: fresh.badge_redemption || '',
  });
});

/* ------------------------------ points of interest ----------------------- */

async function uniqueSlug(adventureId, name, ignoreId = null) {
  let base = slugify(name, 'poi');
  let candidate = base;
  for (let i = 2; i < 200; i++) {
    const clash = await db.get(
      'SELECT id FROM pois WHERE adventure_id = ? AND slug = ?',
      [adventureId, candidate]
    );
    if (!clash || clash.id === ignoreId) return candidate;
    candidate = `${base}-${i}`;
  }
  return `${base}-${shortCode(4).toLowerCase()}`;
}

async function uniqueScanCode() {
  for (let i = 0; i < 50; i++) {
    const code = shortCode(6);
    const clash = await db.get('SELECT id FROM pois WHERE scan_code = ?', [code]);
    if (!clash) return code;
  }
  return shortCode(10);
}

router.post('/pois', async (req, res) => {
  const b = req.body || {};
  const adventureId = clean(b.adventure_id, 80);
  if (!adventureId) return res.status(400).json({ error: 'missing_adventure' });
  const adventure = await adventureById(adventureId);
  if (!adventure) return res.status(404).json({ error: 'adventure_not_found' });

  const name = clean(b.name, 120) || 'Untitled marker';
  const id = uuid();
  const ts = now();
  await db.run(
    `INSERT INTO pois
       (id, adventure_id, name, slug, category, zone, blurb, description, fun_fact, image_url,
        x, y, scan_code, published, sort_order, marker, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      id,
      adventureId,
      name,
      await uniqueSlug(adventureId, name),
      clean(b.category, 40) || 'landmark',
      clean(b.zone, 80),
      clean(b.blurb, 300),
      clean(b.description, 4000),
      clean(b.fun_fact, 600),
      clean(b.image_url, 500),
      num(b.x, 1000),
      num(b.y, 700),
      await uniqueScanCode(),
      bool(b.published === undefined ? true : b.published),
      num(b.sort_order, 0),
      normalizeMarker(b.marker, 'park'),
      ts,
      ts,
    ]
  );
  res.status(201).json(await db.get('SELECT * FROM pois WHERE id = ?', [id]));
});

/* The ready-made pins on offer for a park, and adding one of them to its map as a draft. */
router.get('/standard-pins', async (req, res) => {
  const adventure = await adventureById(clean(req.query.adventure_id, 80));
  if (!adventure) return res.status(404).json({ error: 'adventure_not_found' });
  res.json(await standardPinList(adventure.id));
});

router.post('/standard-pins', async (req, res) => {
  const b = req.body || {};
  const adventure = await adventureById(clean(b.adventure_id, 80));
  if (!adventure) return res.status(404).json({ error: 'adventure_not_found' });
  const added = await addStandardPin(adventure.id, clean(b.key, 40), Number(b.x), Number(b.y));
  if (!added) return res.status(404).json({ error: 'unknown_pin' });
  res.status(201).json(added);
});

router.patch('/pois/:id', async (req, res) => {
  const existing = await db.get('SELECT * FROM pois WHERE id = ?', [req.params.id]);
  if (!existing) return res.status(404).json({ error: 'not_found' });
  const b = req.body || {};

  const name = b.name !== undefined ? clean(b.name, 120) || existing.name : existing.name;
  const slug =
    b.name !== undefined && name !== existing.name
      ? await uniqueSlug(existing.adventure_id, name, existing.id)
      : existing.slug;

  const pick = (key, fallback, max) =>
    b[key] !== undefined ? clean(b[key], max) : fallback;

  await db.run(
    `UPDATE pois SET name=?, slug=?, category=?, zone=?, blurb=?, description=?,
       fun_fact=?, image_url=?, x=?, y=?, published=?, sort_order=?, marker=?, updated_at=?
     WHERE id=?`,
    [
      name,
      slug,
      pick('category', existing.category, 40) || 'landmark',
      pick('zone', existing.zone, 80),
      pick('blurb', existing.blurb, 300),
      pick('description', existing.description, 4000),
      pick('fun_fact', existing.fun_fact, 600),
      pick('image_url', existing.image_url, 500),
      b.x !== undefined ? num(b.x, existing.x) : existing.x,
      b.y !== undefined ? num(b.y, existing.y) : existing.y,
      b.published !== undefined ? bool(b.published) : existing.published,
      b.sort_order !== undefined ? num(b.sort_order, existing.sort_order) : existing.sort_order,
      b.marker !== undefined ? normalizeMarker(b.marker, existing.marker || 'park') : (existing.marker || null),
      now(),
      existing.id,
    ]
  );
  const saved = await db.get('SELECT * FROM pois WHERE id = ?', [existing.id]);
  // A new quest station pin, made visible, takes its station over from the pin it shared.
  await claimStation(saved);
  res.json(saved);
});

router.patch('/pois/:id/position', async (req, res) => {
  const updated = await db.run('UPDATE pois SET x = ?, y = ?, updated_at = ? WHERE id = ?', [
    num(req.body?.x, 0),
    num(req.body?.y, 0),
    now(),
    req.params.id,
  ]);
  if (!updated.changes) return res.status(404).json({ error: 'not_found' });
  res.json({ ok: true });
});

router.post('/pois/:id/rotate-code', async (req, res) => {
  const code = await uniqueScanCode();
  const updated = await db.run('UPDATE pois SET scan_code = ?, updated_at = ? WHERE id = ?', [
    code,
    now(),
    req.params.id,
  ]);
  if (!updated.changes) return res.status(404).json({ error: 'not_found' });
  res.json({ scan_code: code });
});

router.delete('/pois/:id', async (req, res) => {
  await db.run('DELETE FROM pois WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
});

/* ---------------------------------- hunts -------------------------------- */

router.post('/hunts', async (req, res) => {
  const b = req.body || {};
  const adventureId = clean(b.adventure_id, 80);
  if (!adventureId) return res.status(400).json({ error: 'missing_adventure' });
  const title = clean(b.title, 120) || 'Untitled hunt';
  const id = uuid();
  const ts = now();
  await db.run(
    `INSERT INTO hunts (id, adventure_id, title, slug, tagline, description, reward_title, reward_body,
       reward_code, active, sort_order, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      id,
      adventureId,
      title,
      slugify(title, 'hunt'),
      clean(b.tagline, 200),
      clean(b.description, 2000),
      clean(b.reward_title, 120) || 'Reward unlocked',
      clean(b.reward_body, 1000),
      clean(b.reward_code, 40) || shortCode(5),
      bool(b.active === undefined ? true : b.active),
      num(b.sort_order, 0),
      ts,
      ts,
    ]
  );
  res.status(201).json(await db.get('SELECT * FROM hunts WHERE id = ?', [id]));
});

router.patch('/hunts/:id', async (req, res) => {
  const existing = await db.get('SELECT * FROM hunts WHERE id = ?', [req.params.id]);
  if (!existing) return res.status(404).json({ error: 'not_found' });
  const b = req.body || {};
  const pick = (key, fallback, max) => (b[key] !== undefined ? clean(b[key], max) : fallback);
  await db.run(
    `UPDATE hunts SET title=?, tagline=?, description=?, reward_title=?, reward_body=?,
       reward_code=?, active=?, sort_order=?, updated_at=? WHERE id=?`,
    [
      pick('title', existing.title, 120) || existing.title,
      pick('tagline', existing.tagline, 200),
      pick('description', existing.description, 2000),
      pick('reward_title', existing.reward_title, 120),
      pick('reward_body', existing.reward_body, 1000),
      pick('reward_code', existing.reward_code, 40),
      b.active !== undefined ? bool(b.active) : existing.active,
      b.sort_order !== undefined ? num(b.sort_order, existing.sort_order) : existing.sort_order,
      now(),
      existing.id,
    ]
  );
  res.json(await db.get('SELECT * FROM hunts WHERE id = ?', [existing.id]));
});

router.delete('/hunts/:id', async (req, res) => {
  await db.run('DELETE FROM hunt_stops WHERE hunt_id = ?', [req.params.id]);
  await db.run('DELETE FROM hunts WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
});

router.post('/hunts/:id/stops', async (req, res) => {
  const hunt = await db.get('SELECT id, adventure_id FROM hunts WHERE id = ?', [req.params.id]);
  if (!hunt) return res.status(404).json({ error: 'hunt_not_found' });
  const poi = await db.get('SELECT id, name, adventure_id FROM pois WHERE id = ?', [req.body?.poi_id]);
  if (!poi) return res.status(400).json({ error: 'poi_not_found' });
  if (poi.adventure_id !== hunt.adventure_id) {
    return res.status(400).json({ error: 'poi_wrong_adventure' });
  }

  const dupe = await db.get('SELECT id FROM hunt_stops WHERE hunt_id = ? AND poi_id = ?', [
    hunt.id,
    poi.id,
  ]);
  if (dupe) return res.status(409).json({ error: 'already_a_stop' });

  const last = await db.get(
    'SELECT MAX(position) AS p FROM hunt_stops WHERE hunt_id = ?',
    [hunt.id]
  );
  const id = uuid();
  const challengeType = normalizeChallengeType(req.body?.challenge_type);
  await db.run(
    `INSERT INTO hunt_stops
       (id, hunt_id, poi_id, token_name, token_glyph, hint, position, challenge_type, challenge_config)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    [
      id,
      hunt.id,
      poi.id,
      clean(req.body?.token_name, 80) || `${poi.name} token`,
      clean(req.body?.token_glyph, 30) || 'crystal',
      clean(req.body?.hint, 400),
      num(last?.p, -1) + 1,
      challengeType,
      serializeConfig(req.body?.challenge_config),
    ]
  );
  res.status(201).json(await db.get('SELECT * FROM hunt_stops WHERE id = ?', [id]));
});

router.patch('/stops/:id', async (req, res) => {
  const existing = await db.get('SELECT * FROM hunt_stops WHERE id = ?', [req.params.id]);
  if (!existing) return res.status(404).json({ error: 'not_found' });
  const b = req.body || {};
  const challengeType =
    b.challenge_type !== undefined
      ? normalizeChallengeType(b.challenge_type)
      : existing.challenge_type || 'scan';
  const challengeConfig =
    b.challenge_config !== undefined
      ? serializeConfig(b.challenge_config)
      : existing.challenge_config;

  await db.run(
    `UPDATE hunt_stops SET token_name=?, token_glyph=?, hint=?, position=?,
       challenge_type=?, challenge_config=? WHERE id=?`,
    [
      b.token_name !== undefined ? clean(b.token_name, 80) || existing.token_name : existing.token_name,
      b.token_glyph !== undefined ? clean(b.token_glyph, 30) || 'crystal' : existing.token_glyph,
      b.hint !== undefined ? clean(b.hint, 400) : existing.hint,
      b.position !== undefined ? num(b.position, existing.position) : existing.position,
      challengeType,
      challengeConfig,
      existing.id,
    ]
  );
  res.json(await db.get('SELECT * FROM hunt_stops WHERE id = ?', [existing.id]));
});

router.delete('/stops/:id', async (req, res) => {
  await db.run('DELETE FROM hunt_stops WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
});

router.get('/challenge-types', (_req, res) => {
  res.json({ types: CHALLENGE_TYPES });
});

/* ------------------------------ journey touchpoints ---------------------- */

const TOUCH_TYPES = ['threshold', 'guardian', 'monument', 'heart'];

async function uniqueTouchSlug(adventureId, raw, ignoreId = null) {
  const explicit = String(raw || '').trim();
  let candidate = explicit
    ? slugify(explicit, 'stop')
    : shortCode(8).toLowerCase();
  const base = candidate;
  for (let i = 2; i < 200; i++) {
    const clash = await db.get(
      'SELECT id FROM touchpoints WHERE adventure_id = ? AND slug = ?',
      [adventureId, candidate]
    );
    if (!clash || clash.id === ignoreId) return candidate;
    candidate = explicit ? `${base}-${i}` : shortCode(8).toLowerCase();
  }
  return `${base}-${shortCode(4).toLowerCase()}`;
}

router.post('/touchpoints', async (req, res) => {
  const b = req.body || {};
  const adventureId = clean(b.adventure_id, 80);
  if (!adventureId) return res.status(400).json({ error: 'missing_adventure' });
  const type = TOUCH_TYPES.includes(b.type) ? b.type : 'guardian';
  const title = clean(b.title, 120) || 'Untitled stop';
  const published = bool(b.published === undefined ? true : b.published);
  const id = uuid();
  const ts = now();
  await db.run(
    `INSERT INTO touchpoints
       (id, adventure_id, type, slug, title, subtitle, body, discover_body, element, image_url, audio_url,
        poi_id, sort_order, published, challenge_type, config, slug_locked, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      id,
      adventureId,
      type,
      await uniqueTouchSlug(adventureId, b.slug || null),
      title,
      clean(b.subtitle, 200),
      clean(b.body, 8000),
      clean(b.discover_body, 8000),
      clean(b.element, 40),
      clean(b.image_url, 500),
      clean(b.audio_url, 500),
      clean(b.poi_id, 80),
      num(b.sort_order, 0),
      published,
      clean(b.challenge_type, 40),
      b.config ? (typeof b.config === 'string' ? b.config : JSON.stringify(b.config)) : null,
      published,
      ts,
      ts,
    ]
  );
  res.status(201).json(await db.get('SELECT * FROM touchpoints WHERE id = ?', [id]));
});

router.patch('/touchpoints/:id', async (req, res) => {
  const existing = await db.get('SELECT * FROM touchpoints WHERE id = ?', [req.params.id]);
  if (!existing) return res.status(404).json({ error: 'not_found' });
  const b = req.body || {};
  const title = b.title !== undefined ? clean(b.title, 120) || existing.title : existing.title;
  const type = b.type !== undefined && TOUCH_TYPES.includes(b.type) ? b.type : existing.type;
  const locked = existing.slug_locked === 1 || existing.slug_locked === true;
  const published = locked ? 1 : (b.published !== undefined ? bool(b.published) : existing.published);
  const slug = locked
    ? existing.slug
    : b.slug !== undefined
      ? await uniqueTouchSlug(existing.adventure_id, b.slug || null, existing.id)
      : existing.slug;
  await db.run(
    `UPDATE touchpoints SET type=?, slug=?, title=?, subtitle=?, body=?, discover_body=?, element=?,
       image_url=?, audio_url=?, poi_id=?, sort_order=?, published=?, challenge_type=?, config=?,
       slug_locked=?, updated_at=?
     WHERE id=?`,
    [
      type,
      slug,
      title,
      b.subtitle !== undefined ? clean(b.subtitle, 200) : existing.subtitle,
      b.body !== undefined ? clean(b.body, 8000) : existing.body,
      b.discover_body !== undefined ? clean(b.discover_body, 8000) : existing.discover_body,
      b.element !== undefined ? clean(b.element, 40) : existing.element,
      b.image_url !== undefined ? clean(b.image_url, 500) : existing.image_url,
      b.audio_url !== undefined ? clean(b.audio_url, 500) : existing.audio_url,
      b.poi_id !== undefined ? clean(b.poi_id, 80) : existing.poi_id,
      b.sort_order !== undefined ? num(b.sort_order, existing.sort_order) : existing.sort_order,
      published,
      b.challenge_type !== undefined ? clean(b.challenge_type, 40) : existing.challenge_type,
      b.config !== undefined
        ? b.config
          ? typeof b.config === 'string'
            ? b.config
            : JSON.stringify(b.config)
          : null
        : existing.config,
      locked || published ? 1 : 0,
      now(),
      existing.id,
    ]
  );
  res.json(await db.get('SELECT * FROM touchpoints WHERE id = ?', [existing.id]));
});

router.delete('/touchpoints/:id', async (req, res) => {
  const existing = await db.get('SELECT slug_locked FROM touchpoints WHERE id = ?', [req.params.id]);
  if (!existing) return res.status(404).json({ error: 'not_found' });
  if (existing.slug_locked === 1 || existing.slug_locked === true) {
    return res.status(409).json({ error: 'banner_printed' });
  }
  await db.run('DELETE FROM touchpoints WHERE id = ?', [req.params.id]);
  for (const kind of Object.keys(KINDS)) clearRecording(req.params.id, kind);
  res.json({ ok: true });
});

const AUDIO_TYPES = [
  'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac',
  'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/webm', 'audio/ogg',
  'application/octet-stream',
];

router.put(
  '/touchpoints/:id/audio/:kind',
  express.raw({ type: AUDIO_TYPES, limit: '20mb' }),
  async (req, res) => {
    const column = kindColumn(req.params.kind);
    const existing = await db.get('SELECT id FROM touchpoints WHERE id = ?', [req.params.id]);
    if (!column || !existing) return res.status(404).json({ error: 'not_found' });
    const url = saveRecording(req.params.id, req.params.kind, req.body, req.get('content-type'));
    if (!url) return res.status(400).json({ error: 'bad_audio' });
    await db.run(
      `UPDATE touchpoints SET ${column} = ?, updated_at = ? WHERE id = ?`,
      [url, now(), existing.id]
    );
    res.json(await db.get('SELECT * FROM touchpoints WHERE id = ?', [existing.id]));
  }
);

// Whether the server holds an ElevenLabs key and voice, so the admin can offer the button.
router.get('/tts', (req, res) => {
  res.json({ configured: elevenlabs.isConfigured() });
});

function readScripts(row) {
  try {
    const parsed = JSON.parse(row?.voice_scripts || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/** The story a recording reads (French ones read the French guests see), or an error. */
async function storyFor(id, kind) {
  const column = kindColumn(kind);
  const row = await db.get('SELECT id, body, discover_body, voice_scripts FROM touchpoints WHERE id = ?', [id]);
  if (!column || !row) return { status: 404, error: { error: 'not_found' } };
  const english = kind.startsWith('meet') ? row.body : row.discover_body;
  const french = kind.endsWith('_fr');
  const text = french ? frenchFor(english) : english;
  if (french && english && !text) {
    return {
      status: 400,
      error: {
        error: 'no_french',
        message: 'This text has no French in the site’s translation list, so French guests see it in English too.',
      },
    };
  }
  return { row, column, text: text || '', language: french ? 'fr' : 'en' };
}

/**
 * The delivery script a recording uses: a custom one written in the admin, the
 * built-in one for these words, or the automatic direction. A custom script whose
 * words no longer match the story (the story was edited) is set aside.
 */
function deliveryFor(story, kind) {
  const custom = readScripts(story.row)[kind];
  if (custom && voiceScripts.sameWords(custom, story.text)) return { script: custom, source: 'custom', stale: false };
  const written = voiceScripts.writtenScriptFor(story.text);
  return {
    script: written || voiceScripts.autoScript(story.text),
    source: written ? 'written' : 'auto',
    stale: Boolean(custom),
  };
}

// The delivery script the voice would read for this recording, for the admin's script box.
router.get('/touchpoints/:id/audio/:kind/script', async (req, res) => {
  const story = await storyFor(req.params.id, req.params.kind);
  if (story.error) return res.status(story.status).json(story.error);
  const delivery = deliveryFor(story, req.params.kind);
  const written = voiceScripts.writtenScriptFor(story.text);
  res.json({ ...delivery, standard: written || voiceScripts.autoScript(story.text) });
});

// Read the saved Meet or Discover text in the ElevenLabs voice and keep it as that recording.
// Body may carry { script }: the story's words with [delivery cues]. It is kept for next time.
router.post('/touchpoints/:id/audio/:kind/generate', async (req, res) => {
  const kind = req.params.kind;
  const story = await storyFor(req.params.id, kind);
  if (story.error) return res.status(story.status).json(story.error);
  const { row: existing, column } = story;
  if (!String(story.text).trim()) return res.status(400).json({ error: 'no_text', message: 'There is no text to read.' });

  if (typeof req.body?.script === 'string') {
    const posted = req.body.script.replace(/\r\n?/g, '\n').trim().slice(0, 12000);
    if (posted && !voiceScripts.sameWords(posted, story.text)) {
      return res.status(400).json({
        error: 'script_words',
        message: 'The script must say exactly the story’s words. Only add [cues] and pauses.',
      });
    }
    const standard = voiceScripts.writtenScriptFor(story.text) || voiceScripts.autoScript(story.text);
    const scripts = readScripts(existing);
    if (posted && posted !== standard.trim()) scripts[kind] = posted;
    else delete scripts[kind];
    const json = Object.keys(scripts).length ? JSON.stringify(scripts) : null;
    await db.run('UPDATE touchpoints SET voice_scripts = ? WHERE id = ?', [json, existing.id]);
    existing.voice_scripts = json;
  }

  const { script } = deliveryFor(story, kind);
  let audio;
  try {
    audio = await elevenlabs.synthesize(script, { language: story.language });
  } catch (err) {
    const status = err.code === 'not_configured' ? 503 : err.code === 'tts_failed' ? 502 : 400;
    return res.status(status).json({ error: err.code || 'tts_failed', message: err.message });
  }
  const url = saveRecording(existing.id, req.params.kind, audio, 'audio/mpeg');
  if (!url) return res.status(502).json({ error: 'tts_failed', message: 'ElevenLabs sent back audio that could not be saved.' });
  await db.run(
    `UPDATE touchpoints SET ${column} = ?, updated_at = ? WHERE id = ?`,
    [url, now(), existing.id]
  );
  res.json(await db.get('SELECT * FROM touchpoints WHERE id = ?', [existing.id]));
});

router.delete('/touchpoints/:id/audio/:kind', async (req, res) => {
  const column = kindColumn(req.params.kind);
  const existing = await db.get('SELECT id FROM touchpoints WHERE id = ?', [req.params.id]);
  if (!column || !existing) return res.status(404).json({ error: 'not_found' });
  clearRecording(existing.id, req.params.kind);
  await db.run(
    `UPDATE touchpoints SET ${column} = NULL, updated_at = ? WHERE id = ?`,
    [now(), existing.id]
  );
  res.json(await db.get('SELECT * FROM touchpoints WHERE id = ?', [existing.id]));
});

/* --------------------------------- QR codes ------------------------------ */

function originOf(req) {
  const base = process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get('host')}`;
  return base.replace(/\/$/, '');
}

function scanUrl(req, code, locationSlug) {
  const root = originOf(req);
  if (locationSlug) return `${root}/${locationSlug}/s/${code}`;
  return `${root}/s/${code}`;
}

function stationUrl(req, venueCode, slug) {
  return `${originOf(req)}/${venueCode || 'nh'}/${slug}`;
}

const STATION_QR = { margin: 4, errorCorrectionLevel: 'H', width: 2400 };

async function qrPng(text, options = {}) {
  return QRCode.toBuffer(text, {
    type: 'png',
    margin: options.margin ?? 1,
    errorCorrectionLevel: options.errorCorrectionLevel || 'M',
    width: options.width || 1024,
  });
}

router.get('/qr/:id.svg', async (req, res) => {
  const poi = await db.get(
    `SELECT p.*, l.slug AS location_slug
       FROM pois p
       LEFT JOIN adventures a ON a.id = p.adventure_id
       LEFT JOIN locations l ON l.id = a.location_id
      WHERE p.id = ?`,
    [req.params.id]
  );
  if (!poi || !poi.scan_code) return res.status(404).send('Not found');
  const svg = await QRCode.toString(scanUrl(req, poi.scan_code, poi.location_slug), {
    type: 'svg',
    margin: 1,
    errorCorrectionLevel: 'M',
  });
  res.type('image/svg+xml').send(svg);
});

router.get('/qr/:id.png', async (req, res) => {
  const poi = await db.get(
    `SELECT p.*, l.slug AS location_slug
       FROM pois p
       LEFT JOIN adventures a ON a.id = p.adventure_id
       LEFT JOIN locations l ON l.id = a.location_id
      WHERE p.id = ?`,
    [req.params.id]
  );
  if (!poi || !poi.scan_code) return res.status(404).send('Not found');
  const png = await qrPng(scanUrl(req, poi.scan_code, poi.location_slug));
  res.type('image/png').send(png);
});

router.get('/qr-sheet', async (req, res) => {
  const adventureId = clean(req.query.adventure_id, 80);
  const params = [];
  let sql =
    `SELECT p.*, l.slug AS location_slug
       FROM pois p
       LEFT JOIN adventures a ON a.id = p.adventure_id
       LEFT JOIN locations l ON l.id = a.location_id
      WHERE p.published = 1 AND p.scan_code IS NOT NULL`;
  if (adventureId) {
    sql += ' AND p.adventure_id = ?';
    params.push(adventureId);
  }
  sql += ' ORDER BY p.sort_order, p.name';
  const pois = await db.all(sql, params);

  const cards = await Promise.all(
    pois.map(async (p) => {
      const svg = await QRCode.toString(scanUrl(req, p.scan_code, p.location_slug), {
        type: 'svg',
        margin: 0,
        errorCorrectionLevel: 'M',
      });
      const zone = p.zone ? `<div class="zone">${escapeHtml(p.zone)}</div>` : '';
      return `<section class="card">
        ${zone}
        <h1>${escapeHtml(p.name)}</h1>
        <div class="qr">${svg}</div>
        <p class="hint">Scan with your phone camera</p>
        <p class="code">${escapeHtml(p.scan_code)}</p>
      </section>`;
    })
  );
  res.type('html').send(`<!doctype html><meta charset="utf-8">
<title>Scan signs</title>
<style>
  @page { size: letter; margin: 0.5in; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: ui-sans-serif, system-ui, sans-serif; background: #fff; color: #000; }
  .card { page-break-after: always; height: 10in; display: flex; flex-direction: column;
          align-items: center; justify-content: center; text-align: center; gap: 0.25in; }
  .zone { letter-spacing: .28em; text-transform: uppercase; font-size: 13pt; color: #444; }
  h1 { font-size: 34pt; margin: 0; max-width: 6.5in; line-height: 1.05; }
  .qr { width: 4.6in; height: 4.6in; }
  .qr svg { width: 100%; height: 100%; display: block; }
  .hint { font-size: 15pt; margin: 0; color: #333; }
  .code { font-family: ui-monospace, monospace; font-size: 20pt; letter-spacing: .18em; margin: 0; }
  @media screen { body { padding: 24px; background: #eef2f6; } .card { background:#fff; margin: 0 auto 24px; width: 8.5in; box-shadow: 0 2px 12px rgba(0,0,0,.15); } }
</style>
${cards.join('\n') || '<p style="padding:2rem">No published markers with scan codes yet.</p>'}`);
});

router.get('/station-qr/:id.svg', async (req, res) => {
  const row = await db.get(
    `SELECT t.*, l.venue_code
       FROM touchpoints t
       JOIN adventures a ON a.id = t.adventure_id
       JOIN locations l ON l.id = a.location_id
      WHERE t.id = ?`,
    [req.params.id]
  );
  if (!row) return res.status(404).send('Not found');
  const svg = await QRCode.toString(stationUrl(req, row.venue_code, row.slug), {
    type: 'svg',
    margin: STATION_QR.margin,
    errorCorrectionLevel: STATION_QR.errorCorrectionLevel,
  });
  res.type('image/svg+xml').send(svg);
});

router.get('/station-qr/:id.png', async (req, res) => {
  const row = await db.get(
    `SELECT t.*, l.venue_code
       FROM touchpoints t
       JOIN adventures a ON a.id = t.adventure_id
       JOIN locations l ON l.id = a.location_id
      WHERE t.id = ?`,
    [req.params.id]
  );
  if (!row) return res.status(404).send('Not found');
  const png = await qrPng(stationUrl(req, row.venue_code, row.slug), STATION_QR);
  res.type('image/png').send(png);
});

router.get('/station-sheet', async (req, res) => {
  const adventureId = clean(req.query.adventure_id, 80);
  if (!adventureId) return res.status(400).send('missing adventure');
  const rows = await db.all(
    `SELECT t.*, l.venue_code
       FROM touchpoints t
       JOIN adventures a ON a.id = t.adventure_id
       JOIN locations l ON l.id = a.location_id
      WHERE t.adventure_id = ? AND t.published = 1
      ORDER BY t.sort_order, t.title`,
    [adventureId]
  );
  const cards = await Promise.all(
    rows.map(async (t) => {
      const url = stationUrl(req, t.venue_code, t.slug);
      const svg = await QRCode.toString(url, {
        type: 'svg',
        margin: STATION_QR.margin,
        errorCorrectionLevel: STATION_QR.errorCorrectionLevel,
      });
      return `<section class="card">
        <div class="zone">${escapeHtml(t.type)}</div>
        <h1>${escapeHtml(t.title)}</h1>
        <div class="qr">${svg}</div>
        <p class="hint">Scan with your phone camera</p>
        <p class="code">${escapeHtml(url)}</p>
      </section>`;
    })
  );
  res.type('html').send(`<!doctype html><meta charset="utf-8">
<title>Castle Quest signs</title>
<style>
  @page { size: letter; margin: 0.5in; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: ui-sans-serif, system-ui, sans-serif; background: #fff; color: #000; }
  .card { page-break-after: always; height: 10in; display: flex; flex-direction: column;
          align-items: center; justify-content: center; text-align: center; gap: 0.25in; }
  .zone { letter-spacing: .28em; text-transform: uppercase; font-size: 13pt; color: #444; }
  h1 { font-size: 34pt; margin: 0; max-width: 6.5in; line-height: 1.05; }
  .qr { width: 4.6in; height: 4.6in; }
  .qr svg { width: 100%; height: 100%; display: block; }
  .hint { font-size: 15pt; margin: 0; color: #333; }
  .code { font-family: ui-monospace, monospace; font-size: 13pt; letter-spacing: .04em; margin: 0; word-break: break-all; max-width: 7in; }
  @media screen { body { padding: 24px; background: #eef2f6; } .card { background:#fff; margin: 0 auto 24px; width: 8.5in; box-shadow: 0 2px 12px rgba(0,0,0,.15); } }
</style>
${cards.join('\n') || '<p style="padding:2rem">No published quest stations yet.</p>'}`);
});

/* -------------------------------- park map -------------------------------- */

// A park has a shared park map and the maps its users have made. `?map=`
// says which one; without it, the park map. Everyone may open every map.
// Only the person a map belongs to may change it.
const mapOf = (req) => clean(req.query.map, 40) || drawings.PARK;

async function sendMap(res, locationId, result) {
  if (!result) return res.status(404).json({ error: 'not_found' });
  if (result.error) return res.status(result.error === 'not_yours' ? 403 : 400).json(result);
  return res.json({ ...result, live: await mapHistory.liveInfo(locationId) });
}

router.get('/locations/:id/maps', async (req, res) => {
  const maps = await drawings.listMaps(req.params.id, req.user);
  if (!maps) return res.status(404).json({ error: 'not_found' });
  res.json({ maps, live: await mapHistory.liveInfo(req.params.id) });
});

// A new map of your own: blank, or a copy of any map of this park.
router.post('/locations/:id/maps', async (req, res) => {
  const made = await drawings.createMap(req.params.id, req.user, { name: req.body?.name, copyOf: clean(req.body?.copy_of, 40) || null });
  if (made && !made.error) res.status(201);
  return sendMap(res, req.params.id, made);
});

router.patch('/locations/:id/maps/:map', async (req, res) => {
  sendMap(res, req.params.id, await drawings.renameMap(req.params.id, req.params.map, req.body?.name, req.user));
});

router.delete('/locations/:id/maps/:map', async (req, res) => {
  const gone = await drawings.deleteMap(req.params.id, req.params.map, req.user);
  if (!gone) return res.status(404).json({ error: 'not_found' });
  if (gone.error) return res.status(403).json(gone);
  res.json(gone);
});

router.get('/locations/:id/map', async (req, res) => {
  sendMap(res, req.params.id, await drawings.openMap(req.params.id, mapOf(req), req.user));
});

router.put('/locations/:id/map', async (req, res) => {
  sendMap(res, req.params.id, await drawings.saveMap(req.params.id, mapOf(req), req.body?.document || req.body, req.user));
});

router.put('/locations/:id/map/skin', async (req, res) => {
  sendMap(res, req.params.id, await drawings.saveMapSkin(req.params.id, mapOf(req), req.body?.skin, req.user));
});

// The picture for one reference image. A picture never changes once added, so the browser may keep it.
router.get('/locations/:id/map/references/:ref', async (req, res) => {
  const found = await readReference(req.params.id, req.params.ref);
  if (!found) return res.status(404).json({ error: 'not_found' });
  res.set('Cache-Control', 'private, max-age=604800').type(found.mime).sendFile(found.file);
});

// An editor left open from before reference images came in layers asks for "the" photo.
router.get('/locations/:id/map/reference', async (req, res) => {
  const found = await readReference(req.params.id);
  if (!found) return res.status(404).json({ error: 'not_found' });
  res.set('Cache-Control', 'no-store').type(found.mime).sendFile(found.file);
});

router.post(
  '/locations/:id/map/references',
  express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '30mb' }),
  async (req, res) => {
    const mime = String(req.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const map = await saveReference(req.params.id, req.body, mime, String(req.query.name || ''));
    if (!map) return res.status(400).json({ error: 'bad_reference' });
    if (map.error) return res.status(409).json({ error: map.error });
    // Reference images are the park's. The editor gets back the map it has open, with the new image on it.
    const open = await drawings.openMap(req.params.id, mapOf(req), req.user);
    res.json({ ...(open || map), added: map.added });
  }
);

router.delete('/locations/:id/map/references/:ref', async (req, res) => {
  const map = await clearReference(req.params.id, req.params.ref);
  if (!map) return res.status(404).json({ error: 'not_found' });
  res.json((await drawings.openMap(req.params.id, mapOf(req), req.user)) || map);
});

// Publishing changes what guests see. It takes a publisher, and a ticket from
// their own password. Both are checked before the picture is read, so a
// refusal costs nothing.
router.post(
  '/locations/:id/map/publish',
  requireTicket,
  express.raw({ type: ['image/webp', 'image/png', 'application/x-ice-map'], limit: '13mb' }),
  async (req, res) => {
    let mime = String(req.get('content-type') || '').split(';')[0].trim().toLowerCase();
    let body = req.body;
    let motion = null;
    // A skinned map comes with what moves in it: a line of JSON, then the picture.
    if (mime === 'application/x-ice-map') {
      const bundle = splitBundle(req.body);
      if (!bundle) return res.status(400).json({ error: 'bad_publish' });
      ({ motion } = bundle);
      body = bundle.image;
      mime = req.query.type === 'png' ? 'image/png' : 'image/webp';
    }
    // skin=1 or skin=0 says whether the picture was baked with the skin on.
    const skinned = req.query.skin === '1' ? true : req.query.skin === '0' ? false : undefined;
    const published = await mapHistory.publish(req.params.id, body, mime, req.query.border, {
      skinned,
      mapId: mapOf(req),
      user: req.user,
      sig: clean(req.query.sig, 40),
      motion,
    });
    if (!published) return res.status(400).json({ error: 'bad_publish' });
    res.json(published);
  }
);

/* ------------------------------ map history ------------------------------ */

router.get('/locations/:id/map/history', async (req, res) => {
  const history = await mapHistory.listBuilds(req.params.id);
  if (!history) return res.status(404).json({ error: 'not_found' });
  res.json(history);
});

router.get('/locations/:id/map/history/:build/:which(image|thumb)', async (req, res) => {
  const found = await mapHistory.readBuildFile(req.params.id, req.params.build, req.params.which);
  if (!found) return res.status(404).json({ error: 'not_found' });
  res.set('Cache-Control', 'private, max-age=604800').type(found.mime).sendFile(found.file);
});

router.post(
  '/locations/:id/map/history/:build/thumb',
  express.raw({ type: ['image/webp', 'image/jpeg', 'image/png'], limit: '500kb' }),
  async (req, res) => {
    const mime = String(req.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const saved = await mapHistory.saveThumb(req.params.id, req.params.build, req.body, mime);
    if (!saved) return res.status(400).json({ error: 'bad_thumb' });
    res.json(saved);
  }
);

// Putting an older picture back in front of guests is a publish like any other.
router.post('/locations/:id/map/history/:build/live', requireTicket, async (req, res) => {
  const live = await mapHistory.putBuildLive(req.params.id, req.params.build, req.user);
  if (!live) return res.status(404).json({ error: 'not_found' });
  if (live.error) return res.status(400).json(live);
  res.json({ ...live, history: await mapHistory.listBuilds(req.params.id) });
});

// Opening an older drawing makes a new map of your own. It changes nothing for guests, or for anyone else's map.
router.post('/locations/:id/map/history/:build/open', async (req, res) => {
  const made = await mapHistory.openBuildAsMap(req.params.id, req.params.build, req.user, clean(req.body?.name, 60));
  if (made && !made.error) res.status(201);
  return sendMap(res, req.params.id, made);
});

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}

module.exports = { router, requireAdmin };
