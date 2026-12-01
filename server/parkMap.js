/**
 * One drawing per park (location). The drone photo is a tracing guide.
 * Publish writes a WebP and points every adventure at that park to it.
 */
const fs = require('fs');
const path = require('path');
const db = require('./db');
const { now, num, MAX_MAP_BORDER } = require('./helpers');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const MAPS_DIR = path.join(DATA_DIR, 'maps');

const STAMPS = new Set(['fir1', 'fir2', 'fir3', 'hut', 'lamp', 'tower', 'tower2', 'turret', 'keep', 'wall', 'sleigh', 'firepit', 'fountain', 'throne', 'icebar']);
const PATH_STYLES = new Set(['ground', 'snow', 'boardwalk', 'bridge', 'wall', 'tubing', 'slide', 'parking', 'fence', 'river']);
// Closed shapes, which need three corners.
const AREA_STYLES = new Set(['ground', 'parking']);
// Paths that come in more than one kind. Left off, the first is used.
const PATH_LOOKS = {
  slide: new Set(['single', 'double', 'single-covered', 'double-covered']),
  parking: new Set(['sleighs', 'pond', 'crystals']),
  fence: new Set(['rope', 'palisade', 'rail']),
};
// How the Skin tab paints a hut stamp. Left off, the skin chooses.
const HUT_LOOKS = new Set(['cabin', 'lodge', 'stall', 'booth', 'aframe', 'yurt', 'cocoa', 'tavern', 'wagon']);
const REF_EXTS = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const SKIN_KEY = /^[A-Za-z][A-Za-z0-9]{0,23}$/;
const SKIN_WORD = /^[a-z0-9-]{1,32}$/;
const SKIN_HEX = /^#[0-9a-f]{6}$/i;
const SKIN_TIME = /^\d{4}-\d{2}-\d{2}T[\d:.]{8,15}Z$/;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function locationOk(id) {
  return /^[A-Za-z0-9-]{8,80}$/.test(String(id || ''));
}

function mapDir(locationId) {
  return path.join(MAPS_DIR, locationId);
}

function defaultDocument() {
  return { width: 2000, height: 1400, reference: null, features: [] };
}

function normalizeFeature(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  if (!id) return null;
  if (raw.type === 'stamp' && STAMPS.has(raw.kind)) {
    const feature = {
      id,
      type: 'stamp',
      kind: raw.kind,
      x: num(raw.x),
      y: num(raw.y),
      rotation: num(raw.rotation),
      scale: clamp(num(raw.scale, 0.2), 0.04, 8),
    };
    if (raw.kind === 'hut' && HUT_LOOKS.has(raw.look)) feature.look = raw.look;
    return feature;
  }
  if (raw.type === 'path' && PATH_STYLES.has(raw.style) && Array.isArray(raw.points)) {
    const points = raw.points.slice(0, 500).map((p) => ({ x: num(p?.x), y: num(p?.y) })).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
    if (points.length < (AREA_STYLES.has(raw.style) ? 3 : 2)) return null;
    const feature = {
      id,
      type: 'path',
      style: raw.style,
      width: clamp(Math.round(num(raw.width, 32)), 4, 200),
      points,
    };
    if (raw.style === 'ground') feature.opacity = clamp(num(raw.opacity, 1), 0, 1);
    if (PATH_LOOKS[raw.style]?.has(raw.look)) feature.look = raw.look;
    if (raw.style === 'wall' && Array.isArray(raw.tunnels)) {
      let length = 0;
      for (let i = 1; i < points.length; i += 1) {
        length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
      }
      feature.tunnels = raw.tunnels
        .slice(0, 40)
        .map((item) => num(item))
        .filter((dist) => dist > 0 && dist < length)
        .slice(0, 40);
    }
    return feature;
  }
  return null;
}

// The Skin tab owns its settings and ranges. The server keeps only flat
// numbers, booleans, colours, and short words.
function normalizeSkin(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const skin = {};
  Object.entries(raw).slice(0, 80).forEach(([key, value]) => {
    if (!SKIN_KEY.test(key)) return;
    if (typeof value === 'boolean') skin[key] = value;
    else if (typeof value === 'number' && Number.isFinite(value)) skin[key] = clamp(value, -100000, 100000);
    else if (typeof value === 'string' && (SKIN_HEX.test(value) || SKIN_WORD.test(value) || SKIN_TIME.test(value))) {
      skin[key] = SKIN_TIME.test(value) ? value : value.toLowerCase();
    }
  });
  return Object.keys(skin).length ? skin : null;
}

function normalizeDocument(input, locationId) {
  const src = input && typeof input === 'object' ? input : {};
  const width = clamp(Math.round(num(src.width, 2000)), 400, 8000);
  const height = clamp(Math.round(num(src.height, 1400)), 400, 8000);
  const features = Array.isArray(src.features)
    ? src.features.slice(0, 2000).map(normalizeFeature).filter(Boolean)
    : [];
  let reference = null;
  const ref = src.reference;
  const refUrl = `/api/admin/locations/${locationId}/map/reference`;
  if (ref && typeof ref === 'object' && ref.url === refUrl) {
    reference = {
      url: refUrl,
      x: num(ref.x),
      y: num(ref.y),
      w: clamp(num(ref.w, width), 10, 20000),
      h: clamp(num(ref.h, height), 10, 20000),
      rotation: num(ref.rotation),
      opacity: clamp(num(ref.opacity, 0.55), 0, 1),
      locked: Boolean(ref.locked),
    };
  }
  const bundleRevision = String(src.bundleRevision || '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 64);
  const pictureRevision = String(src.pictureRevision || '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 64);
  const document = { width, height, reference, features, baseSeeded: Boolean(src.baseSeeded) };
  if (bundleRevision) document.bundleRevision = bundleRevision;
  if (pictureRevision) document.pictureRevision = pictureRevision;
  const skin = normalizeSkin(src.skin);
  if (skin) document.skin = skin;
  return document;
}

async function readRow(locationId) {
  return db.get('SELECT * FROM park_maps WHERE location_id = ?', [locationId]);
}

function parseRow(row, locationId) {
  if (!row) {
    return { location_id: locationId, document: defaultDocument(), published_url: null };
  }
  let document = defaultDocument();
  try {
    document = normalizeDocument(JSON.parse(row.document), locationId);
  } catch {
    document = defaultDocument();
  }
  return {
    location_id: locationId,
    document,
    published_url: row.published_url || null,
  };
}

async function getParkMap(locationId) {
  if (!locationOk(locationId)) return null;
  const loc = await db.get('SELECT id FROM locations WHERE id = ?', [locationId]);
  if (!loc) return null;
  return parseRow(await readRow(locationId), locationId);
}

async function writeRow(locationId, document, publishedUrl) {
  const ts = now();
  const existing = await readRow(locationId);
  const published = publishedUrl !== undefined ? publishedUrl : existing?.published_url || null;
  const payload = JSON.stringify(document);
  if (existing) {
    await db.run(
      `UPDATE park_maps SET document=?, published_url=?, width=?, height=?, updated_at=? WHERE location_id=?`,
      [payload, published, String(document.width), String(document.height), ts, locationId]
    );
  } else {
    await db.run(
      `INSERT INTO park_maps (location_id, document, published_url, width, height, updated_at)
       VALUES (?,?,?,?,?,?)`,
      [locationId, payload, published, String(document.width), String(document.height), ts]
    );
  }
  return { location_id: locationId, document, published_url: published };
}

async function saveParkMap(locationId, input) {
  const current = await getParkMap(locationId);
  if (!current) return null;
  const document = normalizeDocument(input, locationId);
  if (document.reference && !(await referenceFile(locationId))) {
    document.reference = null;
  }
  // The Draw tab can hold an older skin. Only saveSkin changes it.
  delete document.skin;
  if (current.document.skin) document.skin = current.document.skin;
  return writeRow(locationId, document);
}

async function saveSkin(locationId, input) {
  const current = await getParkMap(locationId);
  if (!current) return null;
  const document = { ...current.document };
  const skin = normalizeSkin(input);
  if (skin) document.skin = skin;
  else delete document.skin;
  return writeRow(locationId, document);
}

function referenceFileSync(locationId) {
  const dir = mapDir(locationId);
  for (const ext of Object.values(REF_EXTS)) {
    const file = path.join(dir, `reference${ext}`);
    if (fs.existsSync(file)) return file;
  }
  return null;
}

async function referenceFile(locationId) {
  return referenceFileSync(locationId);
}

async function saveReference(locationId, buffer, mime) {
  const current = await getParkMap(locationId);
  if (!current) return null;
  const ext = REF_EXTS[mime];
  if (!ext || !Buffer.isBuffer(buffer) || buffer.length < 32) return null;
  const dir = mapDir(locationId);
  fs.mkdirSync(dir, { recursive: true });
  for (const other of Object.values(REF_EXTS)) {
    const file = path.join(dir, `reference${other}`);
    if (other !== ext && fs.existsSync(file)) fs.unlinkSync(file);
  }
  fs.writeFileSync(path.join(dir, `reference${ext}`), buffer);
  const prev = current.document.reference;
  const document = {
    ...current.document,
    reference: {
      url: `/api/admin/locations/${locationId}/map/reference`,
      x: prev?.x ?? 0,
      y: prev?.y ?? 0,
      w: prev?.w || current.document.width,
      h: prev?.h || current.document.height,
      rotation: prev?.rotation ?? 0,
      opacity: prev?.opacity ?? 0.55,
      locked: Boolean(prev?.locked),
    },
  };
  return writeRow(locationId, document);
}

async function readReference(locationId) {
  if (!locationOk(locationId)) return null;
  const loc = await db.get('SELECT id FROM locations WHERE id = ?', [locationId]);
  if (!loc) return null;
  const file = referenceFileSync(locationId);
  if (!file) return null;
  const ext = path.extname(file);
  const mime = Object.entries(REF_EXTS).find(([, value]) => value === ext)?.[0] || 'application/octet-stream';
  return { file, mime };
}

async function clearReference(locationId) {
  const current = await getParkMap(locationId);
  if (!current) return null;
  const dir = mapDir(locationId);
  for (const ext of Object.values(REF_EXTS)) {
    const file = path.join(dir, `reference${ext}`);
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }
  return writeRow(locationId, { ...current.document, reference: null });
}

async function publishedFor(locationId) {
  const row = await db.get(
    'SELECT published_url, width, height FROM park_maps WHERE location_id = ?',
    [locationId]
  );
  if (!row?.published_url) return null;
  return row;
}

/** `border` is how far the picture runs past the drawing on every side, in drawing pixels. */
async function publishMap(locationId, buffer, mime, border = 0) {
  const current = await getParkMap(locationId);
  if (!current) return null;
  if (!Buffer.isBuffer(buffer) || buffer.length < 32) return null;
  const ext = mime === 'image/png' ? '.png' : '.webp';
  if (mime !== 'image/webp' && mime !== 'image/png') return null;
  const dir = mapDir(locationId);
  fs.mkdirSync(dir, { recursive: true });
  for (const other of ['.webp', '.png']) {
    if (other !== ext) {
      const stale = path.join(dir, `published${other}`);
      if (fs.existsSync(stale)) fs.unlinkSync(stale);
    }
  }
  fs.writeFileSync(path.join(dir, `published${ext}`), buffer);
  const edge = clamp(Math.round(num(border, 0)), 0, MAX_MAP_BORDER);
  const publishedUrl = `/maps/${locationId}/published${ext}?v=${Date.now()}${edge ? `&border=${edge}` : ''}`;
  const saved = await writeRow(locationId, current.document, publishedUrl);
  const result = await db.run(
    `UPDATE adventures SET map_image_url=?, map_width=?, map_height=?, updated_at=? WHERE location_id=?`,
    [publishedUrl, String(saved.document.width), String(saved.document.height), now(), locationId]
  );
  return {
    published_url: publishedUrl,
    width: saved.document.width,
    height: saved.document.height,
    border: edge,
    adventures: result.changes || 0,
  };
}

module.exports = {
  MAPS_DIR,
  normalizeDocument,
  getParkMap,
  saveParkMap,
  saveSkin,
  saveReference,
  readReference,
  clearReference,
  publishedFor,
  publishMap,
};
