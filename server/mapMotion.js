/**
 * The motion that goes with a published map: a list of the things in the
 * picture that move, which the guest map draws live over it.
 *
 * The list comes from the editor that baked the map, so it is checked hard
 * before it is kept: known kinds only, numbers that are numbers, colours that
 * are #rrggbb, short lists of points, and nothing else. Guests' browsers only
 * ever read numbers and colours out of it.
 */
const db = require('./db');

const KINDS = new Set(['fire', 'smoke', 'tube', 'slide', 'walk', 'skate', 'horse', 'sleigh', 'parker', 'yard', 'flag', 'glow', 'neon', 'twinkle', 'glint', 'fountain', 'river']);
const NUMBERS = ['x', 'y', 'r', 'u', 'fly', 'peak', 'R', 'plume', 'w', 'rx', 'ry', 'dir', 'dur', 'wait', 'at', 'size', 'loop', 'one', 'left', 'stop', 'back', 'gap', 'gx', 'gy', 'lx', 'lt', 'lb', 'le'];
const COLOURS = ['c', 'coat', 'hat', 'face', 'tube', 'rug'];
const HEX = /^#[0-9a-f]{6}$/i;
const MAX_ITEMS = 600;
const MAX_POINTS = 200;
const MAX_BYTES = 400 * 1024;

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const tidy = (v) => Math.round(Math.max(-100000, Math.min(100000, v)) * 1000) / 1000;

function pointList(raw, width, max) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  for (const q of raw.slice(0, max)) {
    if (!Array.isArray(q) || q.length < width) continue;
    const row = q.slice(0, width);
    if (!row.every(finite)) continue;
    out.push(row.map(tidy));
  }
  return out;
}

function item(raw) {
  if (!raw || typeof raw !== 'object' || !KINDS.has(raw.k)) return null;
  const out = { k: raw.k };
  NUMBERS.forEach((key) => { if (finite(raw[key])) out[key] = tidy(raw[key]); });
  COLOURS.forEach((key) => { if (typeof raw[key] === 'string' && HEX.test(raw[key])) out[key] = raw[key].toLowerCase(); });
  if (raw.pts !== undefined) {
    const pts = pointList(raw.pts, 2, MAX_POINTS);
    if (!pts || pts.length < 2) return null;
    out.pts = pts;
  }
  if (raw.stalls !== undefined) {
    // A sleigh yard's stalls: x, y, which side of the lane, its aisle, and whether it stands empty.
    const stalls = pointList(raw.stalls, 5, 400);
    if (stalls) out.stalls = stalls;
  }
  if (raw.hide !== undefined) {
    // Where something moving passes out of sight, under a bridge or through a tunnel: x, y and a radius.
    const hide = pointList(raw.hide, 3, 24);
    if (hide && hide.length) out.hide = hide;
  }
  if (raw.arcs !== undefined) {
    const arcs = pointList(raw.arcs, 3, 16);
    if (arcs) out.arcs = arcs;
  }
  return out;
}

/** A checked copy of a motion list, or null if there is nothing usable in it. */
function normalizeMotion(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) return null;
  const items = raw.items.slice(0, MAX_ITEMS).map(item).filter(Boolean);
  if (!items.length) return null;
  const motion = {
    v: 1,
    ink: typeof raw.ink === 'string' && HEX.test(raw.ink) ? raw.ink.toLowerCase() : '#2c241f',
    outline: raw.outline === 1 ? 1 : 0,
    items,
  };
  return JSON.stringify(motion).length <= MAX_BYTES ? motion : null;
}

/**
 * A publish can carry its motion with the picture: one line of JSON, a
 * newline, then the picture's bytes. Returns { motion, image }, or null if
 * the body is not in that form.
 */
function splitBundle(buffer) {
  if (!Buffer.isBuffer(buffer)) return null;
  const end = buffer.indexOf(0x0a);
  if (end < 2 || end > MAX_BYTES * 2) return null;
  let parsed = null;
  try {
    parsed = JSON.parse(buffer.subarray(0, end).toString('utf8'));
  } catch {
    return null;
  }
  return { motion: normalizeMotion(parsed), image: buffer.subarray(end + 1) };
}

/**
 * What goes with a season's live map, for guests: where to fetch what moves in
 * it, and a small preview that shows while the full picture loads. Each is
 * null when the live build has none, or when the season is pointed at some
 * other picture by hand, since neither would line up with it.
 */
async function liveExtrasFor(adventure) {
  const none = { motionUrl: null, previewUrl: null };
  if (!adventure?.location_id) return none;
  const row = await db.get(
    `SELECT p.live_build, p.published_url, CASE WHEN b.motion IS NULL THEN 0 ELSE 1 END AS has
       FROM park_maps p LEFT JOIN map_builds b ON b.id = p.live_build
      WHERE p.location_id = ?`,
    [adventure.location_id]
  );
  if (!row?.live_build || row.published_url !== adventure.map_image_url) return none;
  const base = `/maps/${adventure.location_id}`;
  // Required here, not at the top: the history needs this file too.
  const preview = require('./mapHistory').previewFile(adventure.location_id, row.live_build);
  return {
    motionUrl: Number(row.has) === 1 ? `${base}/motion/${row.live_build}.json` : null,
    previewUrl: preview ? `${base}/preview/${row.live_build}` : null,
  };
}

/** Where guests fetch the motion for a season's map, or null when it has none. */
async function motionUrlFor(adventure) {
  return (await liveExtrasFor(adventure)).motionUrl;
}

/** The motion of a park's live build, as kept. Null for any other build. */
async function liveMotion(locationId, buildId) {
  const row = await db.get(
    `SELECT b.motion FROM park_maps p JOIN map_builds b ON b.id = p.live_build
      WHERE p.location_id = ? AND p.live_build = ?`,
    [locationId, buildId]
  );
  return row?.motion || null;
}

module.exports = { normalizeMotion, splitBundle, motionUrlFor, liveExtrasFor, liveMotion, KINDS };
