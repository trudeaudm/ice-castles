/**
 * The maps of a park, and whose they are.
 *
 * A park has one shared map, the park map, and any number of maps that
 * belong to the people who draw them. Everyone signed in can open every map
 * and copy it into a map of their own, which is how people work together:
 * nobody edits a map under somebody else's hands.
 *
 * A map can be changed only by the person it belongs to. The park map, and
 * the maps of users who have since been removed, belong to nobody and are
 * looked after by owners.
 *
 * Reference images are the park's, not a map's: every map of a park is traced
 * over the same pictures.
 */
const db = require('./db');
const { now, clean } = require('./helpers');
const parkMap = require('./parkMap');

const PARK = 'park';
const MAP_ID = /^m[a-z0-9]{6,24}$/;
const MAX_MAPS = 200;

const newId = () => `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const isOwnerRole = (user) => user?.role === 'owner';

/** Whether this person may change this map. */
function canEdit(user, map) {
  if (!user) return false;
  if (map.owner_id) return map.owner_id === user.id;
  return isOwnerRole(user);
}

/** The part of a document that is a map's own: its canvas, its pieces and its look. */
function ownPart(document) {
  const part = { width: document.width, height: document.height, features: document.features };
  if (document.skin) part.skin = document.skin;
  return part;
}

function parse(row, locationId) {
  try {
    return ownPart(parkMap.normalizeDocument(JSON.parse(row.document), locationId));
  } catch {
    return ownPart(parkMap.normalizeDocument({}, locationId));
  }
}

function describe(meta, document, user) {
  return {
    id: meta.id,
    name: meta.name,
    owner_id: meta.owner_id || null,
    owner_name: meta.owner_id || meta.owner_name ? meta.owner_name || '' : 'Shared',
    shared: !meta.owner_id,
    mine: Boolean(user?.id) && meta.owner_id === user.id,
    can_edit: canEdit(user, meta),
    updated_at: meta.updated_at || null,
    features: document.features.length,
    skinned: Boolean(document.skin?.active),
  };
}

/** One map of a park: `{ meta, document }` with the map's own part of the document, or null. */
async function findMap(locationId, mapId) {
  if (!parkMap.locationOk(locationId)) return null;
  const id = String(mapId || PARK);
  if (id === PARK) {
    const park = await parkMap.getParkMap(locationId);
    if (!park) return null;
    const row = await db.get('SELECT updated_at FROM park_maps WHERE location_id = ?', [locationId]);
    return { meta: { id: PARK, name: 'Park map', owner_id: null, owner_name: '', updated_at: row?.updated_at || null }, document: ownPart(park.document) };
  }
  if (!MAP_ID.test(id)) return null;
  const row = await db.get('SELECT * FROM park_drawings WHERE id = ? AND location_id = ?', [id, locationId]);
  if (!row) return null;
  return { meta: row, document: parse(row, locationId) };
}

/** Every map of a park, the park map first, then the newest. */
async function listMaps(locationId, user) {
  const park = await findMap(locationId, PARK);
  if (!park) return null;
  const rows = await db.all('SELECT * FROM park_drawings WHERE location_id = ? ORDER BY updated_at DESC, id DESC', [locationId]);
  return [describe(park.meta, park.document, user), ...rows.map((row) => describe(row, parse(row, locationId), user))];
}

/**
 * A map as the editor wants it: the map's own drawing, laid over the park's
 * reference images, with who it belongs to and whether this person may change it.
 */
async function openMap(locationId, mapId, user) {
  const found = await findMap(locationId, mapId);
  const park = found && await parkMap.getParkMap(locationId);
  if (!park) return null;
  const document = { ...park.document, ...found.document };
  if (!found.document.skin) delete document.skin;
  return { location_id: locationId, document, published_url: park.published_url, map: describe(found.meta, found.document, user) };
}

/** Saves a map's drawing. The reference images in the same save go to the park. */
async function saveMap(locationId, mapId, input, user) {
  const found = await findMap(locationId, mapId);
  if (!found) return null;
  if (!canEdit(user, found.meta)) return { error: 'not_yours' };
  if (found.meta.id === PARK) {
    await parkMap.saveParkMap(locationId, input);
  } else {
    const own = ownPart(parkMap.normalizeDocument(input, locationId));
    // The editor can hold an older skin. Only saveMapSkin changes it.
    delete own.skin;
    if (found.document.skin) own.skin = found.document.skin;
    await db.run('UPDATE park_drawings SET document = ?, updated_at = ? WHERE id = ?', [JSON.stringify(own), now(), found.meta.id]);
    // Which reference images show, and where, is the park's.
    const park = await parkMap.getParkMap(locationId);
    if (Array.isArray(input?.references)) await parkMap.saveParkMap(locationId, { ...park.document, references: input.references });
  }
  return openMap(locationId, found.meta.id, user);
}

/**
 * Saves a map's skin settings. `force` is for the server itself, noting on a
 * map that it was just published with its skin on or off.
 */
async function saveMapSkin(locationId, mapId, input, user, { force = false } = {}) {
  const found = await findMap(locationId, mapId);
  if (!found) return null;
  if (!force && !canEdit(user, found.meta)) return { error: 'not_yours' };
  if (found.meta.id === PARK) {
    await parkMap.saveSkin(locationId, input);
  } else {
    const own = { ...found.document };
    const skin = parkMap.normalizeSkin(input);
    if (skin) own.skin = skin;
    else delete own.skin;
    // Noting a publish does not make a map newer.
    await db.run('UPDATE park_drawings SET document = ?, updated_at = ? WHERE id = ?', [JSON.stringify(own), force ? found.meta.updated_at : now(), found.meta.id]);
  }
  return openMap(locationId, found.meta.id, user);
}

/**
 * Makes a new map for this person: blank, a copy of another map, or the
 * drawing a published build was baked from. A blank map takes the park map's
 * canvas, so reference images line up on it.
 */
async function createMap(locationId, user, { name, copyOf, document } = {}) {
  const park = await findMap(locationId, PARK);
  if (!park || !user) return null;
  const count = await db.get('SELECT COUNT(*) AS n FROM park_drawings WHERE location_id = ?', [locationId]);
  if (Number(count?.n) >= MAX_MAPS) return { error: 'too_many_maps' };
  let own = null;
  let fallback = 'New map';
  if (document) {
    own = ownPart(parkMap.normalizeDocument(document, locationId));
  } else if (copyOf) {
    const source = await findMap(locationId, copyOf);
    if (!source) return { error: 'no_such_map' };
    own = source.document;
    fallback = `Copy of ${source.meta.name}`;
  } else {
    own = { width: park.document.width, height: park.document.height, features: [] };
  }
  const ts = now();
  const id = newId();
  await db.run(
    'INSERT INTO park_drawings (id, location_id, owner_id, owner_name, name, document, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)',
    [id, locationId, user.id || null, user.id ? user.name : '', clean(name, 60) || fallback, JSON.stringify(own), ts, ts]
  );
  return openMap(locationId, id, user);
}

async function renameMap(locationId, mapId, name, user) {
  const found = await findMap(locationId, mapId);
  if (!found || found.meta.id === PARK) return null;
  if (!canEdit(user, found.meta)) return { error: 'not_yours' };
  const next = clean(name, 60);
  if (!next) return { error: 'bad_name' };
  await db.run('UPDATE park_drawings SET name = ? WHERE id = ?', [next, found.meta.id]);
  return openMap(locationId, found.meta.id, user);
}

/** Deletes a map. Its person can, and so can an owner. The park map cannot be deleted. */
async function deleteMap(locationId, mapId, user) {
  const found = await findMap(locationId, mapId);
  if (!found || found.meta.id === PARK) return null;
  if (!canEdit(user, found.meta) && !isOwnerRole(user)) return { error: 'not_yours' };
  await db.run('DELETE FROM park_drawings WHERE id = ?', [found.meta.id]);
  return { ok: true };
}

module.exports = { PARK, canEdit, findMap, listMaps, openMap, saveMap, saveMapSkin, createMap, renameMap, deleteMap };
