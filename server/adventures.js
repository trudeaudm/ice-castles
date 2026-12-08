const db = require('./db');
const { publishedFor } = require('./parkMap');
const { uuid, now, clean, num, bool, slugify, shortCode, mapBorder } = require('./helpers');
const { ensureQuestStations } = require('./questStations');

const {
  publicColors,
  lanternAnswerMatches,
  SPIRIT_STATION_CONFIG,
} = require('./spiritStationConfig');

const CHALLENGE_TYPES = [
  'scan',
  'acknowledge',
  'code_entry',
  'multiple_choice',
  'reflection',
  'image_select',
  'sequence',
  'multi_sequence',
  'button_lantern',
  'quiz',
  'shape_match',
];

function parseConfig(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

function serializeConfig(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'string') {
    try {
      JSON.parse(value);
      return value;
    } catch {
      return JSON.stringify({ value });
    }
  }
  return JSON.stringify(value);
}

function normalizeChallengeType(value) {
  const t = String(value || 'scan').toLowerCase();
  return CHALLENGE_TYPES.includes(t) ? t : 'scan';
}

/** Resolve venue code or location slug (+ optional year) to the adventure package. */
async function resolveAdventure({ venueCode, locationSlug, year } = {}) {
  const select = `SELECT a.*, l.name AS location_name, l.slug AS location_slug,
                         l.venue_code, l.region
                    FROM adventures a JOIN locations l ON l.id = a.location_id`;

  if (!venueCode && !locationSlug) {
    const nh = await db.get(
      `${select} WHERE a.is_active = 1 AND l.venue_code = 'nh' ORDER BY a.year DESC LIMIT 1`
    );
    if (nh) return nh;
    return db.get(`${select} WHERE a.is_active = 1 ORDER BY a.year DESC LIMIT 1`);
  }

  const key = venueCode || locationSlug;
  let location = await db.get(
    'SELECT * FROM locations WHERE venue_code = ? OR slug = ?',
    [String(key).toLowerCase(), key]
  );
  if (!location && String(key).toLowerCase() === 'nh') {
    location = await db.get(`SELECT * FROM locations WHERE slug = 'NHAdventure'`);
    if (!location) {
      const only = await db.get('SELECT COUNT(*) AS n FROM locations');
      if (Number(only.n) === 1) {
        location = await db.get('SELECT * FROM locations LIMIT 1');
      }
    }
  }
  if (!location) return null;

  if (year) {
    const byYear = await db.get(
      `${select} WHERE a.location_id = ? AND a.year = ?`,
      [location.id, Number(year)]
    );
    if (byYear) return byYear;
  }

  const active = await db.get(
    `${select} WHERE a.location_id = ? AND a.is_active = 1 ORDER BY a.year DESC LIMIT 1`,
    [location.id]
  );
  if (active) return active;

  return db.get(
    `${select} WHERE a.location_id = ? ORDER BY a.year DESC LIMIT 1`,
    [location.id]
  );
}

async function adventureById(id) {
  return db.get(
    `SELECT a.*, l.name AS location_name, l.slug AS location_slug, l.venue_code, l.region
       FROM adventures a JOIN locations l ON l.id = a.location_id
      WHERE a.id = ?`,
    [id]
  );
}

function publicAdventure(row) {
  return {
    id: row.id,
    name: row.name,
    year: Number(row.year),
    isActive: row.is_active === 1 || row.is_active === true,
    locationId: row.location_id,
    locationName: row.location_name,
    locationSlug: row.location_slug,
    venueCode: row.venue_code || 'nh',
    region: row.region,
    path: `/${row.venue_code || 'nh'}`,
    yearPath: `/${row.venue_code || 'nh'}/${row.year}`,
  };
}

function parkFromAdventure(row) {
  return {
    name: row.location_name,
    locationName: row.region || '',
    adventureName: row.name,
    year: Number(row.year),
    welcomeHeadline: row.welcome_headline,
    welcomeBody: row.welcome_body,
    hoursNote: row.hours_note,
    safetyNote: row.safety_note,
    badgeTitle: row.badge_title || 'Winter Keeper',
    badgeBody: row.badge_body || 'You completed the journey.',
    badgeRedemption: row.badge_redemption || 'Show this screen at the Gift Shop to receive your Winter Keeper medallion.',
  };
}

function mapFromAdventure(row) {
  return {
    imageUrl: row.map_image_url || '/assets/park-map.webp',
    width: Number(row.map_width) || 2000,
    height: Number(row.map_height) || 1400,
    // How far the picture runs past that width and height on every side.
    border: mapBorder(row.map_image_url),
    gridCell: Number(row.grid_cell) || 100,
  };
}

async function listTree() {
  const locations = await db.all('SELECT * FROM locations ORDER BY name');
  const adventures = await db.all('SELECT * FROM adventures ORDER BY year DESC');
  return locations.map((loc) => ({
    ...loc,
    adventures: adventures.filter((a) => a.location_id === loc.id),
  }));
}

/** Make this adventure the sole active package for its location. */
async function setActiveAdventure(adventureId) {
  const adventure = await db.get('SELECT * FROM adventures WHERE id = ?', [adventureId]);
  if (!adventure) return null;
  await db.run('UPDATE adventures SET is_active = 0, updated_at = ? WHERE location_id = ?', [
    now(),
    adventure.location_id,
  ]);
  await db.run('UPDATE adventures SET is_active = 1, updated_at = ? WHERE id = ?', [
    now(),
    adventureId,
  ]);
  return adventureById(adventureId);
}

async function createLocation({ name, slug, region, venue_code: venueCode }) {
  const id = uuid();
  const ts = now();
  const finalSlug = slugify(slug || name, 'location');
  const inferred = finalSlug.toLowerCase().startsWith('nh') ? 'nh' : finalSlug;
  const code = slugify(venueCode || inferred, 'nh').replace(/-/g, '').slice(0, 8) || 'nh';
  await db.run(
    `INSERT INTO locations (id, name, slug, venue_code, region, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?)`,
    [id, clean(name, 120) || 'New location', finalSlug, code, clean(region, 160), ts, ts]
  );
  return db.get('SELECT * FROM locations WHERE id = ?', [id]);
}

/**
 * Montreal gets its own venue code so its banners never open New Hampshire.
 * Station slugs match NH (`/mtl/cascade`, `/mtl/heart`, …). The map stays the
 * placeholder until that park’s artwork and markers are placed.
 */
async function ensureMontreal() {
  let location = await db.get(
    `SELECT * FROM locations WHERE venue_code = 'mtl' OR slug = 'Montreal'`
  );
  if (!location) {
    location = await createLocation({
      name: 'Ice Castles Montreal',
      slug: 'Montreal',
      venue_code: 'mtl',
      region: 'Montreal, Canada',
    });
  }

  const year = new Date().getFullYear();
  const existing = await db.get(
    'SELECT id FROM adventures WHERE location_id = ? AND year = ?',
    [location.id, year]
  );
  if (existing) {
    await ensureQuestStations(existing.id);
    return existing.id;
  }

  const adventure = await createAdventure(location.id, {
    name: `${year} Montreal`,
    year,
    is_active: true,
    welcome_headline: 'Welcome, Winter Keeper',
    welcome_body:
      'Explore the castle. Discover the five Guardians, complete their challenges in any order, then scan the Winter Keeper Throne to become a Winter Keeper.',
    hours_note: 'Open nightly, weather permitting. Check the front gate for tonight’s closing time.',
    safety_note: 'Ice is uneven and slippery. Walk, don’t run, and keep little ones in reach.',
    map_image_url: '/assets/park-map.webp',
    map_width: 2000,
    map_height: 1400,
    grid_cell: 100,
  });
  return adventure?.id || null;
}

async function createAdventure(locationId, fields = {}) {
  const location = await db.get('SELECT * FROM locations WHERE id = ?', [locationId]);
  if (!location) return null;
  const ts = now();
  const id = uuid();
  const year = num(fields.year, new Date().getFullYear());
  const name = clean(fields.name, 120) || `${year} ${location.name}`;
  const others = await db.get(
    'SELECT COUNT(*) AS n FROM adventures WHERE location_id = ?',
    [locationId]
  );
  const makeActive = fields.is_active === undefined ? Number(others.n) === 0 : Boolean(fields.is_active);

  if (makeActive) {
    await db.run('UPDATE adventures SET is_active = 0, updated_at = ? WHERE location_id = ?', [
      ts,
      locationId,
    ]);
  }

  const published = await publishedFor(locationId);

  await db.run(
    `INSERT INTO adventures
       (id, location_id, name, year, is_active,
        welcome_headline, welcome_body, hours_note, safety_note,
        map_image_url, map_width, map_height, grid_cell,
        created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      id,
      locationId,
      name,
      year,
      makeActive ? 1 : 0,
      clean(fields.welcome_headline, 120),
      clean(fields.welcome_body, 2000),
      clean(fields.hours_note, 600),
      clean(fields.safety_note, 600),
      published?.published_url || clean(fields.map_image_url, 500) || '/assets/park-map.webp',
      String(published?.width || fields.map_width || 2000),
      String(published?.height || fields.map_height || 1400),
      String(fields.grid_cell || 100),
      ts,
      ts,
    ]
  );
  await carryStationUrls(locationId, id);
  return adventureById(id);
}

/**
 * Printed Castle Quest signs encode /{venue}/{slug}. A new season keeps those
 * slugs so last year's plaques still open this year's station. Map links are
 * not copied; catalog stations reattach when this adventure has matching markers.
 */
async function carryStationUrls(locationId, adventureId) {
  const previous = await db.get(
    `SELECT id FROM adventures
      WHERE location_id = ? AND id != ?
      ORDER BY year DESC, created_at DESC
      LIMIT 1`,
    [locationId, adventureId]
  );
  if (previous) {
    const rows = await db.all(
      'SELECT * FROM touchpoints WHERE adventure_id = ? ORDER BY sort_order, created_at',
      [previous.id]
    );
    const ts = now();
    for (const row of rows) {
      await db.run(
        `INSERT INTO touchpoints
           (id, adventure_id, type, slug, title, subtitle, body, discover_body, element, image_url, audio_url,
            discover_audio_url, audio_url_fr, discover_audio_url_fr, voice_scripts, poi_id, sort_order, published, challenge_type, config,
            slug_locked, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          uuid(),
          adventureId,
          row.type,
          row.slug,
          row.title,
          row.subtitle,
          row.body,
          row.discover_body,
          row.element,
          row.image_url,
          row.audio_url,
          row.discover_audio_url,
          row.audio_url_fr || null,
          row.discover_audio_url_fr || null,
          row.voice_scripts || null,
          null,
          row.sort_order,
          row.published,
          row.challenge_type,
          row.config,
          row.slug_locked || row.published ? 1 : 0,
          ts,
          ts,
        ]
      );
    }
  }
  await ensureQuestStations(adventureId);
}

async function updateAdventure(id, patch = {}) {
  const existing = await db.get('SELECT * FROM adventures WHERE id = ?', [id]);
  if (!existing) return null;

  const pick = (key, max) =>
    patch[key] !== undefined ? clean(patch[key], max) : existing[key];

  await db.run(
    `UPDATE adventures SET
       name=?, year=?, welcome_headline=?, welcome_body=?, hours_note=?, safety_note=?,
       map_image_url=?, map_width=?, map_height=?, grid_cell=?,
       badge_title=?, badge_body=?, badge_redemption=?, updated_at=?
     WHERE id=?`,
    [
      pick('name', 120) || existing.name,
      patch.year !== undefined ? num(patch.year, existing.year) : existing.year,
      pick('welcome_headline', 120),
      pick('welcome_body', 2000),
      pick('hours_note', 600),
      pick('safety_note', 600),
      pick('map_image_url', 500) || existing.map_image_url,
      patch.map_width !== undefined ? String(patch.map_width) : existing.map_width,
      patch.map_height !== undefined ? String(patch.map_height) : existing.map_height,
      patch.grid_cell !== undefined ? String(patch.grid_cell) : existing.grid_cell,
      pick('badge_title', 120) || existing.badge_title,
      pick('badge_body', 1000) || existing.badge_body,
      pick('badge_redemption', 1000) || existing.badge_redemption,
      now(),
      id,
    ]
  );

  if (patch.is_active) await setActiveAdventure(id);
  return adventureById(id);
}

/**
 * Award a hunt stop to a guest. Shared by QR scan (scan-type stops) and
 * POST /api/challenge (acknowledge / code / quiz / reflection).
 */
async function awardStop(guestId, stop, ts = now()) {
  const existingToken = await db.get(
    'SELECT id FROM guest_tokens WHERE guest_id = ? AND hunt_stop_id = ?',
    [guestId, stop.id]
  );
  if (existingToken) {
    return { already: true, awards: [], completed: [] };
  }

  await db.run(
    'INSERT INTO guest_tokens (id, guest_id, hunt_id, hunt_stop_id, earned_at) VALUES (?, ?, ?, ?, ?)',
    [uuid(), guestId, stop.hunt_id, stop.id, ts]
  );

  const total = await db.get(
    `SELECT COUNT(*) AS n FROM hunt_stops s JOIN pois p ON p.id = s.poi_id
      WHERE s.hunt_id = ? AND p.published = 1`,
    [stop.hunt_id]
  );
  const earned = await db.get(
    'SELECT COUNT(*) AS n FROM guest_tokens WHERE guest_id = ? AND hunt_id = ?',
    [guestId, stop.hunt_id]
  );

  const earnedCount = Number(earned.n);
  const totalCount = Number(total.n);
  const awards = [
    {
      huntId: stop.hunt_id,
      huntTitle: stop.hunt_title,
      stopId: stop.id,
      tokenName: stop.token_name,
      tokenGlyph: stop.token_glyph,
      earnedCount,
      totalCount,
    },
  ];
  const completed = [];

  if (totalCount > 0 && earnedCount >= totalCount) {
    const already = await db.get(
      'SELECT id, redeem_code FROM hunt_completions WHERE guest_id = ? AND hunt_id = ?',
      [guestId, stop.hunt_id]
    );
    const redeemCode = already?.redeem_code || stop.reward_code || null;
    if (!already) {
      await db.run(
        'INSERT INTO hunt_completions (id, guest_id, hunt_id, completed_at, redeem_code) VALUES (?, ?, ?, ?, ?)',
        [uuid(), guestId, stop.hunt_id, ts, redeemCode]
      );
    }
    completed.push({
      huntId: stop.hunt_id,
      huntTitle: stop.hunt_title,
      rewardTitle: stop.reward_title,
      rewardBody: stop.reward_body,
      redeemCode,
    });
  }

  return { already: false, awards, completed };
}

function validateChallengeAnswer(type, config, answer, context = {}) {
  const cfg = parseConfig(config);
  switch (type) {
    case 'acknowledge':
      return { ok: true };
    case 'reflection': {
      const text = String(answer?.text || answer || '').trim();
      if (!text) return { ok: false, error: 'empty_reflection' };
      return { ok: true };
    }
    case 'code_entry': {
      const expected = String(cfg.code || '').trim().toUpperCase();
      const got = String(answer?.code || answer || '')
        .trim()
        .toUpperCase();
      if (!expected || got !== expected) return { ok: false, error: 'bad_code' };
      return { ok: true };
    }
    case 'multiple_choice': {
      const correct = Number(cfg.correctIndex);
      const got = Number(answer?.choiceIndex ?? answer);
      if (!Number.isFinite(got) || got !== correct) return { ok: false, error: 'bad_choice' };
      return { ok: true };
    }
    case 'image_select': {
      const need = (cfg.correctIds || []).map(String).sort();
      const got = (answer?.ids || answer?.selected || []).map(String).sort();
      if (!need.length || got.length !== need.length || got.join('|') !== need.join('|')) {
        return { ok: false, error: 'bad_images' };
      }
      return { ok: true };
    }
    case 'sequence': {
      const expected = (cfg.correct || []).map((v) => String(v).toLowerCase());
      const got = (answer?.sequence || []).map((v) => String(v).toLowerCase());
      if (!expected.length || got.join('|') !== expected.join('|')) {
        return { ok: false, error: 'bad_sequence' };
      }
      return { ok: true };
    }
    case 'multi_sequence': {
      const accepted = (cfg.accepted || []).map((seq) =>
        (seq || []).map((v) => String(v).toLowerCase()).join('|')
      );
      const got = (answer?.sequence || []).map((v) => String(v).toLowerCase()).join('|');
      if (!accepted.length || !accepted.includes(got)) {
        return { ok: false, error: 'bad_sequence' };
      }
      return { ok: true };
    }
    case 'button_lantern': {
      // Session assignment is authoritative — never trust a client-supplied id alone.
      const challengeId = String(context.spiritChallengeId || '').trim();
      if (!challengeId) return { ok: false, error: 'no_spirit_challenge' };
      if (
        answer?.challengeId
        && String(answer.challengeId).trim()
        && String(answer.challengeId).trim() !== challengeId
      ) {
        return { ok: false, error: 'bad_sequence' };
      }
      if (!lanternAnswerMatches(challengeId, answer?.sequence)) {
        return { ok: false, error: 'bad_sequence' };
      }
      return { ok: true };
    }
    case 'quiz':
      return { ok: true };
    case 'shape_match': {
      const need = (cfg.correctIds || []).map(String).sort();
      const got = (answer?.ids || []).map(String).sort();
      if (!need.length || got.length !== need.length || got.join('|') !== need.join('|')) {
        return { ok: false, error: 'bad_shapes' };
      }
      return { ok: true };
    }
    default:
      return { ok: false, error: 'wrong_type' };
  }
}

function publicChallengeConfig(type, config) {
  const cfg = parseConfig(config);
  switch (type) {
    case 'acknowledge':
      return { prompt: cfg.prompt || 'Mark this stop complete when you find it.' };
    case 'reflection':
      return { prompt: cfg.prompt || 'What will you remember from this stop?' };
    case 'code_entry':
      return {
        prompt: cfg.prompt || 'Enter the code at this stop.',
        hint: cfg.hint || '',
        retry: cfg.retry || '',
        success: cfg.success || '',
        fieldLabel: cfg.fieldLabel || '',
        placeholder: cfg.placeholder || '',
        submitLabel: cfg.submitLabel || '',
      };
    case 'multiple_choice':
      return {
        question: cfg.question || 'Choose the right answer.',
        choices: Array.isArray(cfg.choices) ? cfg.choices : [],
      };
    case 'image_select':
      return {
        prompt: cfg.prompt || 'Choose the matching details.',
        hint: cfg.hint || '',
        retry: cfg.retry || '',
        success: cfg.success || '',
        selectCount: Number(cfg.selectCount) || (cfg.correctIds || []).length || 3,
        images: (cfg.images || []).map((img) => ({
          id: img.id,
          url: img.url || null,
          label: img.label || '',
          color: img.color || null,
        })),
      };
    case 'sequence':
    case 'multi_sequence':
      return {
        prompt: cfg.prompt || 'Repeat the sequence you see.',
        hint: cfg.hint || '',
        retry: cfg.retry || '',
        success: cfg.success || '',
        kind: cfg.kind || 'symbol',
        options: cfg.options || [],
        length: Number(cfg.length) || (cfg.correct || [])[0]?.length || 5,
        submitLabel: cfg.submitLabel || '',
        clearLabel: cfg.clearLabel || '',
      };
    case 'button_lantern':
      return {
        prompt: cfg.prompt || 'Press the buttons at the Spirit station, watch the lanterns, then enter what you saw.',
        hint: cfg.hint || '',
        retry: cfg.retry || '',
        success: cfg.success || '',
        pressPrompt: cfg.pressPrompt || '',
        watchPrompt: cfg.watchPrompt || '',
        enterPrompt: cfg.enterPrompt || '',
        partyNote: cfg.partyNote || '',
        replayNote: cfg.replayNote || '',
        submitLabel: cfg.submitLabel || 'Awaken Spirit',
        clearLabel: cfg.clearLabel || 'Clear',
        undoLabel: cfg.undoLabel || 'Undo',
        continueLabel: cfg.continueLabel || 'I pressed the buttons',
        replayLabel: cfg.replayLabel || 'Show button sequence again',
        length: Number(cfg.length) || SPIRIT_STATION_CONFIG.sequenceLength,
        configVersion: SPIRIT_STATION_CONFIG.version,
        colors: publicColors(),
      };
    case 'quiz':
      return {
        prompt: cfg.prompt || 'A short quiz — any answers count.',
        questions: (cfg.questions || []).map((q) => ({
          question: q.question,
          choices: q.choices || [],
          correctIndex: Number.isFinite(Number(q.correctIndex)) ? Number(q.correctIndex) : null,
          fact: q.fact || '',
        })),
      };
    case 'shape_match':
      return {
        prompt: cfg.prompt || 'Drag the matching shapes together.',
        retry: cfg.retry || '',
        success: cfg.success || '',
        pieces: (cfg.pieces || []).map((piece) => ({
          id: piece.id,
          label: piece.label || '',
          fits: Boolean(piece.fits),
        })),
      };
    default:
      return {};
  }
}

module.exports = {
  CHALLENGE_TYPES,
  parseConfig,
  serializeConfig,
  normalizeChallengeType,
  resolveAdventure,
  adventureById,
  publicAdventure,
  parkFromAdventure,
  mapFromAdventure,
  listTree,
  setActiveAdventure,
  createLocation,
  createAdventure,
  ensureMontreal,
  updateAdventure,
  awardStop,
  validateChallengeAnswer,
  publicChallengeConfig,
  shortCode,
  bool,
};
