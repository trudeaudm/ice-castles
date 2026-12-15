/**
 * One drawing per park (location). Reference images are tracing guides: any
 * number of photos or plans, kept as layers that can be shown or hidden.
 * Publish writes a WebP and points every adventure at that park to it.
 */
const fs = require('fs');
const path = require('path');
const db = require('./db');
const { now, num, MAX_MAP_BORDER } = require('./helpers');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const MAPS_DIR = path.join(DATA_DIR, 'maps');

const STAMPS = new Set(['fir1', 'fir2', 'fir3', 'hut', 'lamp', 'tower', 'tower2', 'turret', 'keep', 'wall', 'sleigh', 'firepit', 'fountain', 'throne', 'icebar']);
const PATH_STYLES = new Set(['ground', 'snow', 'walkway', 'sleighway', 'boardwalk', 'bridge', 'wall', 'tubing', 'slide', 'parking', 'fence', 'river', 'arch']);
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
const REF_ID = /^[A-Za-z0-9_-]{1,24}$/;
const MAX_REFERENCES = 12;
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
  return { width: 2000, height: 1400, references: [], features: [] };
}

const referenceUrl = (locationId, id) => `/api/admin/locations/${locationId}/map/references/${id}`;

/** One reference image: where its picture sits over the drawing, and whether it shows. */
function normalizeReference(raw, locationId, width, height, index) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '');
  if (!REF_ID.test(id)) return null;
  const name = String(raw.name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 60) || `Reference ${index + 1}`;
  const reference = {
    id,
    name,
    url: referenceUrl(locationId, id),
    x: num(raw.x),
    y: num(raw.y),
    w: clamp(num(raw.w, width), 10, 20000),
    h: clamp(num(raw.h, height), 10, 20000),
    rotation: num(raw.rotation),
    opacity: clamp(num(raw.opacity, 0.55), 0, 1),
    locked: Boolean(raw.locked),
    visible: raw.visible !== false,
  };
  // The photo that ships with the site, which is put back if its file is ever lost.
  if (raw.shipped === true) reference.shipped = true;
  return reference;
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
    // A point marked up is on the upper level: raised over the ground, or a wall that can be passed under.
    const points = raw.points.slice(0, 500).map((p) => (p?.up === true ? { x: num(p?.x), y: num(p?.y), up: true } : p?.tunnel === true ? { x: num(p?.x), y: num(p?.y), tunnel: true } : { x: num(p?.x), y: num(p?.y) })).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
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
    // One-way traffic goes along the line in the order of its points.
    if (raw.oneway === true && raw.style !== 'ground' && raw.style !== 'parking') feature.oneway = true;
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
  const seen = new Set();
  const references = (Array.isArray(src.references) ? src.references : [])
    .slice(0, MAX_REFERENCES)
    .map((raw, index) => normalizeReference(raw, locationId, width, height, index))
    .filter((reference) => {
      if (!reference || seen.has(reference.id)) return false;
      seen.add(reference.id);
      return true;
    });
  const bundleRevision = String(src.bundleRevision || '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 64);
  const pictureRevision = String(src.pictureRevision || '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 64);
  const document = { width, height, references, features, baseSeeded: Boolean(src.baseSeeded) };
  // Where a path or slide crosses a castle wall and was set to go under or over it.
  const crossings = (Array.isArray(src.crossings) ? src.crossings : []).slice(0, 400).map((raw) => {
    if (!raw || typeof raw !== 'object' || (raw.mode !== 'under' && raw.mode !== 'over')) return null;
    const wall = String(raw.wall || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
    const path = String(raw.path || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
    const x = Number(raw.x);
    const y = Number(raw.y);
    if (!wall || !path || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { wall, path, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, mode: raw.mode };
  }).filter(Boolean);
  if (crossings.length) document.crossings = crossings;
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

/**
 * Saves a drawing. Reference images are added and removed through their own
 * routes, so a save can move, rename, hide and reorder the ones the server
 * already holds, and nothing else: an editor that sends none, or leaves one
 * out, changes none of them. `trusted` is for the site's own copy of a
 * drawing, which brings its reference images with it.
 */
async function saveParkMap(locationId, input, { trusted = false } = {}) {
  const current = await getParkMap(locationId);
  if (!current) return null;
  const document = normalizeDocument(input, locationId);
  if (!trusted) {
    const held = new Map(current.document.references.map((reference) => [reference.id, reference]));
    const sent = Array.isArray(input?.references)
      ? document.references.filter((reference) => held.has(reference.id)).map((reference) => {
        const kept = { ...reference };
        delete kept.shipped;
        if (held.get(reference.id).shipped) kept.shipped = true;
        return kept;
      })
      : [];
    const named = new Set(sent.map((reference) => reference.id));
    document.references = [...sent, ...current.document.references.filter((reference) => !named.has(reference.id))];
  }
  // An image whose file has gone has nothing to show.
  document.references = document.references.filter((reference) => referenceFileSync(locationId, reference.id));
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

function referenceFileSync(locationId, id) {
  if (!REF_ID.test(String(id || ''))) return null;
  const dir = mapDir(locationId);
  for (const ext of Object.values(REF_EXTS)) {
    const file = path.join(dir, `ref-${id}${ext}`);
    if (fs.existsSync(file)) return file;
  }
  return null;
}

/** Writes the picture for a reference image, replacing any it had in another format. */
function writeReferenceFile(locationId, id, ext, source) {
  const dir = mapDir(locationId);
  fs.mkdirSync(dir, { recursive: true });
  for (const other of Object.values(REF_EXTS)) {
    const file = path.join(dir, `ref-${id}${other}`);
    if (other !== ext && fs.existsSync(file)) fs.unlinkSync(file);
  }
  const dest = path.join(dir, `ref-${id}${ext}`);
  if (Buffer.isBuffer(source)) fs.writeFileSync(dest, source);
  else fs.copyFileSync(source, dest);
  return dest;
}

/** Adds a reference image on top of the others. Nothing already there is touched. */
async function saveReference(locationId, buffer, mime, name) {
  const current = await getParkMap(locationId);
  if (!current) return null;
  const ext = REF_EXTS[mime];
  if (!ext || !Buffer.isBuffer(buffer) || buffer.length < 32) return null;
  const { document } = current;
  if (document.references.length >= MAX_REFERENCES) return { error: 'too_many' };
  const id = `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  writeReferenceFile(locationId, id, ext, buffer);
  const added = normalizeReference(
    { id, name, x: 0, y: 0, w: document.width, h: document.height, rotation: 0, opacity: 0.55, locked: false, visible: true },
    locationId,
    document.width,
    document.height,
    document.references.length
  );
  const saved = await writeRow(locationId, { ...document, references: [...document.references, added] });
  return { ...saved, added: id };
}

/** The picture for one reference image. With no id, the bottom one: what an editor from before layers asks for. */
async function readReference(locationId, id) {
  if (!locationOk(locationId)) return null;
  const current = await getParkMap(locationId);
  if (!current) return null;
  const wanted = id === undefined ? current.document.references[0]?.id : id;
  if (!current.document.references.some((reference) => reference.id === wanted)) return null;
  const file = referenceFileSync(locationId, wanted);
  if (!file) return null;
  const ext = path.extname(file);
  const mime = Object.entries(REF_EXTS).find(([, value]) => value === ext)?.[0] || 'application/octet-stream';
  return { file, mime };
}

/** Removes one reference image and its picture. */
async function clearReference(locationId, id) {
  const current = await getParkMap(locationId);
  if (!current) return null;
  if (!current.document.references.some((reference) => reference.id === id)) return null;
  const dir = mapDir(locationId);
  for (const ext of Object.values(REF_EXTS)) {
    const file = path.join(dir, `ref-${id}${ext}`);
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }
  return writeRow(locationId, { ...current.document, references: current.document.references.filter((reference) => reference.id !== id) });
}

/**
 * Moves each park's single tracing photo into its list of reference images.
 *
 * Before layers, a park had one photo, saved as reference.jpg, .png or .webp
 * by whatever it was uploaded as, and the photo that ships with the site was
 * put back whenever reference.jpg was missing. So a newer photo uploaded as a
 * PNG or WebP ended up beside the shipped JPEG after the next deploy, and the
 * JPEG was the one shown. Here both are kept: the upload stays switched on
 * and the shipped photo joins it switched off. The old files are left where
 * they are, so nothing is lost if this ever has to be undone.
 *
 * `isShipped(file)` says whether a file is the copy that ships with the site.
 */
async function migrateReferences(isShipped = () => false) {
  const rows = await db.all('SELECT location_id, document FROM park_maps');
  let moved = 0;
  for (const row of rows) {
    try {
      const raw = JSON.parse(row.document);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw.references)) continue;
      const locationId = row.location_id;
      const placed = raw.reference && typeof raw.reference === 'object' ? raw.reference : null;
      const references = [];
      if (placed && locationOk(locationId)) {
        const old = Object.values(REF_EXTS).map((ext) => path.join(mapDir(locationId), `reference${ext}`)).filter((file) => fs.existsSync(file));
        const uploads = old.filter((file) => !isShipped(file)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
        const shipped = old.filter((file) => isShipped(file));
        const keep = (file, id, name, more) => {
          writeReferenceFile(locationId, id, path.extname(file), file);
          references.push({ ...placed, id, name, ...more });
        };
        // Bottom to top: the shipped photo, then whatever was uploaded since, newest on top.
        shipped.slice(0, 1).forEach((file) => keep(file, 'shipped', 'Original photo', { shipped: true, visible: uploads.length === 0 }));
        uploads.slice().reverse().forEach((file, i) => keep(file, `photo${i + 1}`, uploads.length > 1 ? `Reference photo ${i + 1}` : 'Reference photo', { visible: i === uploads.length - 1 }));
      }
      delete raw.reference;
      raw.references = references;
      await writeRow(locationId, normalizeDocument(raw, locationId));
      moved += references.length;
      if (references.length) console.log(`[map] ${locationId}: ${references.map((reference) => reference.name).join(' and ')} kept as ${references.length === 1 ? 'a reference image' : 'reference images'}`);
    } catch (err) {
      console.error(`[map] could not move the tracing photo for ${row.location_id}:`, err.message);
    }
  }
  return moved;
}

async function publishedFor(locationId) {
  const row = await db.get(
    'SELECT published_url, width, height FROM park_maps WHERE location_id = ?',
    [locationId]
  );
  if (!row?.published_url) return null;
  return row;
}

/**
 * Puts a picture in front of guests: it becomes the park's published map and
 * every season at the park is pointed at it. `source` is the picture, as
 * bytes or as a file to copy. `border` is how far the picture runs past the
 * drawing on every side, and `size` is the drawing's own pixel space, both in
 * drawing pixels. This is the one place the guest map changes.
 */
async function putLive(locationId, source, mime, border, size) {
  const current = await getParkMap(locationId);
  if (!current) return null;
  if (mime !== 'image/webp' && mime !== 'image/png') return null;
  const ext = mime === 'image/png' ? '.png' : '.webp';
  const dir = mapDir(locationId);
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, `published${ext}`);
  if (Buffer.isBuffer(source)) fs.writeFileSync(dest, source);
  else if (source && fs.existsSync(source)) fs.copyFileSync(source, dest);
  else return null;
  for (const other of ['.webp', '.png']) {
    if (other !== ext) {
      const stale = path.join(dir, `published${other}`);
      if (fs.existsSync(stale)) fs.unlinkSync(stale);
    }
  }
  const edge = clamp(Math.round(num(border, 0)), 0, MAX_MAP_BORDER);
  const width = clamp(Math.round(num(size?.width, current.document.width)), 400, 8000);
  const height = clamp(Math.round(num(size?.height, current.document.height)), 400, 8000);
  const publishedUrl = `/maps/${locationId}/published${ext}?v=${Date.now()}${edge ? `&border=${edge}` : ''}`;
  await writeRow(locationId, current.document, publishedUrl);
  const result = await db.run(
    `UPDATE adventures SET map_image_url=?, map_width=?, map_height=?, updated_at=? WHERE location_id=?`,
    [publishedUrl, String(width), String(height), now(), locationId]
  );
  return { published_url: publishedUrl, width, height, border: edge, adventures: result.changes || 0 };
}

/**
 * Publishes a newly baked map. The work is in mapHistory, which keeps the
 * build as well as putting it live. It is loaded here, when called, because
 * the history needs this file too.
 */
function publishMap(...args) {
  return require('./mapHistory').publish(...args);
}

module.exports = {
  MAPS_DIR,
  locationOk,
  putLive,
  normalizeDocument,
  normalizeSkin,
  getParkMap,
  saveParkMap,
  saveSkin,
  saveReference,
  readReference,
  clearReference,
  migrateReferences,
  referenceFile: referenceFileSync,
  writeReferenceFile,
  publishedFor,
  publishMap,
};
