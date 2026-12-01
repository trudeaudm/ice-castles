/**
 * Map history: every map that goes in front of guests is kept, picture and
 * drawing together, with who published it and from which map.
 *
 * A build is one publish: the baked picture, and the drawing (with its skin
 * settings) as it stood at that moment. Any build's picture can be put back
 * in front of guests, and any build's drawing can be opened as a new map, so
 * going back never overwrites anybody's work.
 *
 * Pictures sit on disk beside the park's other map files, under history/.
 * Only the published picture is ever served to guests.
 */
const fs = require('fs');
const path = require('path');
const db = require('./db');
const { now, num, mapBorder } = require('./helpers');
const parkMap = require('./parkMap');
const drawings = require('./drawings');
const { normalizeMotion } = require('./mapMotion');

const KEEP = Math.min(1000, Math.max(2, Math.round(Number(process.env.MAP_HISTORY_KEEP) || 100)));
const BUILD_ID = /^b[a-z0-9]{6,24}$/;
const IMAGE_EXT = { 'image/webp': '.webp', 'image/png': '.png' };
const THUMB_EXT = { 'image/webp': '.webp', 'image/jpeg': '.jpg', 'image/png': '.png' };
const MAX_THUMB = 400 * 1024;
const SIG = /^[a-z0-9]{1,40}$/;
const WHEN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

const historyDir = (locationId) => path.join(parkMap.MAPS_DIR, locationId, 'history');
const mimeOf = (file, table) => Object.entries(table).find(([, ext]) => file.endsWith(ext))?.[0] || 'application/octet-stream';
const nameOf = (user) => (user ? user.name || user.username || '' : '');

function thumbFile(locationId, id) {
  for (const ext of Object.values(THUMB_EXT)) {
    const file = path.join(historyDir(locationId), `${id}.thumb${ext}`);
    if (fs.existsSync(file)) return file;
  }
  return null;
}

/** What the admin is told about a build. The drawing itself stays on the server until it is opened as a map. */
function describe(row) {
  return {
    id: row.id,
    created_at: row.created_at,
    note: row.note || '',
    by_name: row.by_name || '',
    map_id: row.map_id || drawings.PARK,
    map_name: row.map_name || '',
    width: num(row.width),
    height: num(row.height),
    border: num(row.border),
    features: num(row.features),
    skinned: row.skinned === 1 || row.skinned === true,
    has_image: Boolean(row.image_file),
    image_bytes: num(row.image_bytes),
    has_thumb: Boolean(thumbFile(row.location_id, row.id)),
    moves: Boolean(row.has_motion),
  };
}

/**
 * What guests are looking at: which build, who published it from which map,
 * and who put it live and when (the same person and moment, unless an older
 * build was brought back). `sig` is the editor's fingerprint of the drawing
 * and look that were baked, so a tab can tell whether its map is the live one.
 */
async function liveInfo(locationId) {
  const row = await db.get('SELECT live_build, live_at, live_by FROM park_maps WHERE location_id = ?', [locationId]);
  if (!row?.live_build) return null;
  const build = await db.get('SELECT id, created_at, by_name, map_id, map_name, sig, skinned FROM map_builds WHERE id = ? AND location_id = ?', [row.live_build, locationId]);
  if (!build) return null;
  return {
    build: build.id,
    map_id: build.map_id || drawings.PARK,
    map_name: build.map_name || '',
    sig: build.sig || '',
    skinned: build.skinned === 1 || build.skinned === true,
    published_at: build.created_at,
    published_by: build.by_name || '',
    at: row.live_at || build.created_at,
    by: row.live_by || build.by_name || '',
  };
}

const markLive = (locationId, buildId, user) =>
  db.run('UPDATE park_maps SET live_build = ?, live_at = ?, live_by = ? WHERE location_id = ?', [buildId, now(), nameOf(user), locationId]);

/** Drops the oldest builds past what is kept. The one that is live is never dropped. */
async function prune(locationId, keep = KEEP) {
  const live = (await db.get('SELECT live_build FROM park_maps WHERE location_id = ?', [locationId]))?.live_build || null;
  const rows = await db.all('SELECT id, image_file FROM map_builds WHERE location_id = ? ORDER BY created_at DESC, id DESC', [locationId]);
  for (const row of rows.slice(keep)) {
    if (row.id === live) continue;
    for (const file of [row.image_file && path.join(historyDir(locationId), row.image_file), thumbFile(locationId, row.id)]) {
      if (file && fs.existsSync(file)) fs.unlinkSync(file);
    }
    await db.run('DELETE FROM map_builds WHERE id = ?', [row.id]);
  }
}

/**
 * Keeps a build and makes it the live one. `source` is the picture, as bytes
 * or as a file to copy. `user` published it from `map`.
 */
async function recordBuild(locationId, { source, mime, border = 0, document, note = '', user = null, by = '', map = null, sig = '', at = '', motion = null }) {
  if (!parkMap.locationOk(locationId) || !document || !source) return null;
  const ext = IMAGE_EXT[mime];
  if (!ext) return null;
  const id = `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  fs.mkdirSync(historyDir(locationId), { recursive: true });
  const imageFile = `${id}${ext}`;
  const dest = path.join(historyDir(locationId), imageFile);
  if (Buffer.isBuffer(source)) fs.writeFileSync(dest, source);
  else fs.copyFileSync(source, dest);
  const row = {
    id,
    location_id: locationId,
    // `at` is for a map that went live before history was kept, when the moment is known.
    created_at: WHEN.test(String(at || '')) && String(at) < now() ? String(at) : now(),
    note: String(note || '').slice(0, 200),
    by_id: user?.id || null,
    by_name: nameOf(user) || String(by || '').slice(0, 60),
    map_id: map?.id || drawings.PARK,
    map_name: String(map?.name || 'Park map').slice(0, 60),
    sig: SIG.test(String(sig || '')) ? String(sig) : '',
    motion: motion ? JSON.stringify(motion) : null,
    image_file: imageFile,
    image_mime: mime,
    image_bytes: fs.statSync(dest).size,
    width: String(document.width),
    height: String(document.height),
    border: String(num(border)),
    features: Array.isArray(document.features) ? document.features.length : 0,
    skinned: document.skin?.active ? 1 : 0,
  };
  await db.run(
    `INSERT INTO map_builds (id, location_id, created_at, note, by_id, by_name, map_id, map_name, sig, motion, image_file, image_mime, image_bytes, width, height, border, features, skinned, document)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [row.id, row.location_id, row.created_at, row.note, row.by_id, row.by_name, row.map_id, row.map_name, row.sig, row.motion, row.image_file, row.image_mime, row.image_bytes,
      row.width, row.height, row.border, row.features, row.skinned, JSON.stringify(document)]
  );
  await db.run('UPDATE park_maps SET live_build = ?, live_at = ?, live_by = ? WHERE location_id = ?', [id, row.created_at, row.by_name, locationId]);
  await prune(locationId);
  return describe(row);
}

/**
 * Publishes a newly baked map: it goes live, and it is kept in the history
 * with the drawing it was made from. `mapId` is the map that was baked,
 * `skinned` says whether its skin was on, and `sig` is the editor's
 * fingerprint of what was baked.
 */
async function publish(locationId, buffer, mime, border = 0, { note = '', skinned, mapId = drawings.PARK, user = null, by = '', sig = '', motion = null } = {}) {
  const found = await drawings.findMap(locationId, mapId);
  if (!found) return null;
  if (!Buffer.isBuffer(buffer) || buffer.length < 32) return null;
  const live = await parkMap.putLive(locationId, buffer, mime, border, found.document);
  if (!live) return null;
  let build = null;
  try {
    // The map is marked with whether its skin was on. The Draw tab's Publish button goes by that mark.
    let document = found.document;
    if (typeof skinned === 'boolean' && (document.skin || skinned) && Boolean(document.skin?.active) !== skinned) {
      const skin = { ...(document.skin || {}), active: skinned };
      await drawings.saveMapSkin(locationId, found.meta.id, skin, null, { force: true });
      document = { ...document, skin };
    }
    build = await recordBuild(locationId, { source: buffer, mime, border: live.border, document, note, user, by, map: found.meta, sig, motion: normalizeMotion(motion) });
  } catch (err) {
    // The map is live either way. A history that cannot be written must not undo that.
    console.error(`[map] published ${locationId} but could not keep it in the history:`, err.message);
  }
  return { ...live, build: build?.id || null, live: await liveInfo(locationId) };
}

/** Every build kept for a park, newest first, and what guests see now. */
async function listBuilds(locationId) {
  if (!(await parkMap.getParkMap(locationId))) return null;
  const rows = await db.all(
    `SELECT id, location_id, created_at, note, by_name, map_id, map_name, image_file, image_bytes, width, height, border, features, skinned,
            CASE WHEN motion IS NULL THEN 0 ELSE 1 END AS has_motion
       FROM map_builds WHERE location_id = ? ORDER BY created_at DESC, id DESC`,
    [locationId]
  );
  return { live: await liveInfo(locationId), keeps: KEEP, builds: rows.map(describe) };
}

async function findBuild(locationId, id) {
  if (!parkMap.locationOk(locationId) || !BUILD_ID.test(String(id || ''))) return null;
  return db.get('SELECT * FROM map_builds WHERE id = ? AND location_id = ?', [id, locationId]);
}

/** The picture of a build, or its small preview. */
async function readBuildFile(locationId, id, which = 'image') {
  const build = await findBuild(locationId, id);
  if (!build) return null;
  if (which === 'thumb') {
    const file = thumbFile(locationId, build.id);
    return file ? { file, mime: mimeOf(file, THUMB_EXT) } : null;
  }
  if (!build.image_file) return null;
  const file = path.join(historyDir(locationId), build.image_file);
  return fs.existsSync(file) ? { file, mime: build.image_mime || mimeOf(file, IMAGE_EXT) } : null;
}

/** A small preview of a build's picture, made by the editor that published it. */
async function saveThumb(locationId, id, buffer, mime) {
  const build = await findBuild(locationId, id);
  const ext = THUMB_EXT[mime];
  if (!build || !ext || !Buffer.isBuffer(buffer) || buffer.length < 32 || buffer.length > MAX_THUMB) return null;
  fs.mkdirSync(historyDir(locationId), { recursive: true });
  const old = thumbFile(locationId, build.id);
  if (old) fs.unlinkSync(old);
  fs.writeFileSync(path.join(historyDir(locationId), `${build.id}.thumb${ext}`), buffer);
  return { ok: true };
}

/** Puts a kept build's picture back in front of guests. Nothing in any map changes. */
async function putBuildLive(locationId, id, user) {
  const build = await findBuild(locationId, id);
  if (!build) return null;
  const image = await readBuildFile(locationId, id);
  if (!image) return { error: 'no_picture' };
  const live = await parkMap.putLive(locationId, image.file, image.mime, num(build.border), { width: num(build.width), height: num(build.height) });
  if (!live) return { error: 'no_picture' };
  await markLive(locationId, build.id, user);
  return { ...live, build: build.id, live: await liveInfo(locationId) };
}

/** Opens the drawing a build was baked from as a new map belonging to this person. */
async function openBuildAsMap(locationId, id, user, name) {
  const build = await findBuild(locationId, id);
  if (!build) return null;
  let document = null;
  try {
    document = JSON.parse(build.document);
  } catch {
    return { error: 'no_drawing' };
  }
  const stamp = build.created_at.slice(0, 16).replace('T', ' ');
  return drawings.createMap(locationId, user, { name: name || `${build.map_name || 'Map'} as published ${stamp}`, document });
}

/**
 * A park that was publishing before history was kept has a live picture and
 * no builds. Its picture is kept now, with the park map as it stands, so the
 * next publish has something to go back to.
 */
async function seedHistory() {
  const rows = await db.all('SELECT location_id, published_url FROM park_maps');
  let seeded = 0;
  for (const row of rows) {
    try {
      if (!row.published_url || !parkMap.locationOk(row.location_id)) continue;
      const has = await db.get('SELECT id FROM map_builds WHERE location_id = ? LIMIT 1', [row.location_id]);
      if (has) continue;
      const live = Object.entries(IMAGE_EXT).map(([mime, ext]) => ({ mime, file: path.join(parkMap.MAPS_DIR, row.location_id, `published${ext}`) })).find((item) => fs.existsSync(item.file));
      const park = await drawings.findMap(row.location_id, drawings.PARK);
      if (!live || !park) continue;
      await recordBuild(row.location_id, {
        source: live.file,
        mime: live.mime,
        border: mapBorder(row.published_url),
        document: park.document,
        note: 'Live when map history began. Its drawing is the park map as it stood at that moment.',
        map: park.meta,
        // The editor used to note its fingerprint, and when it published, on the skin itself.
        sig: park.document.skin?.active ? park.document.skin.bakedSig : '',
        at: park.document.skin?.active ? park.document.skin.bakedAt : '',
      });
      seeded += 1;
    } catch (err) {
      console.error(`[map] could not start the history for ${row.location_id}:`, err.message);
    }
  }
  if (seeded) console.log(`[map] history started for ${seeded} park${seeded === 1 ? '' : 's'}`);
  return seeded;
}

/**
 * The small preview of a park's live build, which guests see while the full
 * picture loads. It is the same preview the History tab shows. Null for any
 * other build, or when the live build has none yet.
 */
function previewFile(locationId, buildId) {
  if (!parkMap.locationOk(locationId) || !BUILD_ID.test(String(buildId || ''))) return null;
  return thumbFile(locationId, buildId);
}

module.exports = { previewFile, publish, recordBuild, listBuilds, liveInfo, readBuildFile, saveThumb, putBuildLive, openBuildAsMap, seedHistory, prune, KEEP };
