/**
 * Hand-painted skin art: paints the bundled New Hampshire drawing without a
 * browser and checks the result is sound and repeatable.
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const art = require('../public/admin/skin-art.js');
const drawing = require('../server/bundled-maps/nh/document.json');

const STAMP_SIZE = {
  fir1: [71.6, 88], fir2: [74.3, 72], fir3: [41.4, 52], hut: [100, 97.9], lamp: [62.2, 78],
  tower: [62.8, 110], tower2: [51.9, 110], turret: [96, 83.3], keep: [168, 150], wall: [110, 68.9],
};

// Stand-ins for the Draw tab's geometry, which only loads in a browser.
const geo = {
  pathD: (points) => points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' '),
  roundCorners: (points) => points,
  polyLength(points) {
    let total = 0;
    for (let i = 1; i < points.length; i += 1) total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    return total;
  },
  distToSeg(px, py, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
  },
};

function inside(x, y, points) {
  let hit = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const a = points[i];
    const b = points[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / ((b.y - a.y) || 1e-9) + a.x) hit = !hit;
  }
  return hit;
}

function scene(doc) {
  const islands = doc.features.filter((f) => f.type === 'path' && f.style === 'ground').map((f) => ({ pts: f.points }));
  const xs = islands.flatMap((island) => island.pts.map((p) => p.x));
  const ys = islands.flatMap((island) => island.pts.map((p) => p.y));
  return {
    W: doc.width,
    H: doc.height,
    islands,
    box: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) },
    area: (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)) * 0.6,
    crystals: [{ x: 500, y: 900, h: 30, wall: 0 }],
  };
}

const kit = { geo, STAMP_SIZE, onSnow: (ctx, x, y) => ctx.islands.some((island) => inside(x, y, island.pts)) };

const SKIN = {
  snow: '#ffffff', shade: '#c9e2f4', cliff: '#8fd0f4', cliffDeep: '#2f6fa8', ice: '#7ec4ee',
  trail: '#f3e3c3', glow: '#7ef3ff', lamp: '#ffc56b', ink: '#2c241f',
  trailStyle: 'lantern', castleLights: 'aurora',
  castleHeight: 1, castleRagged: 0.6, forestFill: 0.6, treeSize: 1.3, variety: 0.7,
  smooth: 0.55, wobble: 0.35, outline: 4, drifts: 0.45, trailScale: 1.5, trailLights: 0.45,
  castleGlow: 0.55, lampGlow: 0.6, shadows: 0.6, seed: 1,
};

const LAYERS = ['defs', 'ground', 'floor', 'flat', 'shadows', 'scene'];
const paint = (doc, skin) => art.paint(doc, skin, scene(doc), kit);
const count = (text, piece) => text.split(piece).length - 1;

function sound(layers, label) {
  LAYERS.forEach((name) => {
    assert.strictEqual(typeof layers[name], 'string', `${label}: ${name} is a string`);
    assert.ok(!/NaN|undefined|Infinity|\[object/.test(layers[name]), `${label}: ${name} has no broken numbers`);
    assert.strictEqual(count(layers[name], '<g'), count(layers[name], '</g>'), `${label}: ${name} closes every group`);
  });
}

const before = JSON.stringify(drawing);
const first = paint(drawing, SKIN);
sound(first, 'default');
assert.strictEqual(JSON.stringify(drawing), before, 'painting leaves the drawing untouched');
assert.ok(first.scene.length > 100000, 'the scene holds the castle, the trees and the buildings');
assert.ok(first.flat.includes('<path'), 'trails and boardwalks are painted');

// The same drawing and settings always paint the same picture, or a publish would not match its preview.
LAYERS.forEach((name) => assert.strictEqual(paint(drawing, SKIN)[name], first[name], `${name} repeats exactly`));

// Shuffle repaints the art.
assert.notStrictEqual(paint(drawing, { ...SKIN, seed: 2 }).scene, first.scene, 'a new scatter number repaints the scene');

// Forest fill grows more trees than the stamps alone.
const bare = paint(drawing, { ...SKIN, forestFill: 0 });
assert.ok(first.shadows.length > bare.shadows.length, 'forest fill adds trees');

// Every setting at each end of its range still paints a sound picture.
[
  { castleHeight: 0.5, castleRagged: 0, forestFill: 0, treeSize: 0.6, variety: 0, outline: 0, shadows: 0, drifts: 0, trailLights: 0, castleGlow: 0, lampGlow: 0 },
  { castleHeight: 2.2, castleRagged: 1, forestFill: 1, treeSize: 2.4, variety: 1, outline: 10, shadows: 1, drifts: 1, trailLights: 1, castleGlow: 1, lampGlow: 1 },
  { castleLights: 'off', trailStyle: 'trodden' },
  { castleLights: 'rainbow', trailStyle: 'aurora' },
  { castleLights: 'warm' },
  { castleLights: 'ice' },
].forEach((change, i) => sound(paint(drawing, { ...SKIN, ...change }), `extremes ${i}`));

// Pieces the New Hampshire drawing does not use, and shapes too small to paint.
const odd = {
  width: 900,
  height: 700,
  features: [
    { id: 'g', type: 'path', style: 'ground', width: 6, points: [{ x: 20, y: 20 }, { x: 880, y: 20 }, { x: 880, y: 680 }, { x: 20, y: 680 }] },
    { id: 'k', type: 'stamp', kind: 'keep', x: 300, y: 300, rotation: 12, scale: 0.6 },
    { id: 'w', type: 'stamp', kind: 'wall', x: 500, y: 300, rotation: 0, scale: 8 },
    { id: 'l', type: 'stamp', kind: 'lamp', x: 600, y: 400, rotation: 0, scale: 0.04 },
    { id: 'b', type: 'path', style: 'bridge', width: 200, points: [{ x: 100, y: 500 }, { x: 400, y: 520 }] },
    { id: 't', type: 'path', style: 'wall', width: 30, tunnels: [60], points: [{ x: 100, y: 150 }, { x: 400, y: 160 }] },
    { id: 'z', type: 'path', style: 'wall', width: 4, points: [{ x: 700, y: 100 }, { x: 700, y: 100 }] },
    { id: 's', type: 'path', style: 'snow', width: 4, points: [{ x: 600, y: 600 }, { x: 600, y: 600 }, { x: 760, y: 610 }] },
    ...[0.2, 0.5, 0.9, 1.4, 3].map((scale, i) => ({ id: `h${i}`, type: 'stamp', kind: 'hut', x: 150 + i * 150, y: 620, rotation: 0, scale })),
  ],
};
sound(paint(odd, SKIN), 'odd pieces');
sound(paint({ width: 800, height: 600, features: [] }, SKIN), 'empty drawing');

// A hut pinned to a look in the Draw tab is painted as that look, whatever the scatter number.
const LOOKS = ['cabin', 'lodge', 'stall', 'booth', 'aframe', 'yurt'];
const huts = drawing.features.filter((f) => f.type === 'stamp' && f.kind === 'hut');
assert.ok(huts.length >= LOOKS.length, 'the drawing has a hut for every look');
const pin = (looks) => ({
  ...drawing,
  features: drawing.features.map((f) => {
    const at = huts.indexOf(f);
    return at >= 0 && looks[at] ? { ...f, look: looks[at] } : f;
  }),
});
const allPinned = pin(LOOKS);
[1, 2, 77].forEach((seed) => {
  const looks = art.buildingLooks(allPinned, { ...SKIN, seed }, STAMP_SIZE);
  LOOKS.forEach((look, i) => assert.strictEqual(looks[huts[i].id], look, `seed ${seed}: hut ${i} stays a ${look}`));
});
sound(paint(allPinned, SKIN), 'every look pinned');
assert.strictEqual(art.buildingLooks(allPinned, { ...SKIN, variety: 0 }, STAMP_SIZE)[huts[1].id], 'lodge', 'a pinned look beats zero variety');

// Pinning one hut leaves it the same building apart from its look: same place, same colours.
const auto = art.buildingLooks(drawing, SKIN, STAMP_SIZE);
LOOKS.forEach((look) => assert.ok(Object.values(auto).every((style) => LOOKS.includes(style)), `automatic huts use real looks (${look})`));
const samePin = pin([auto[huts[0].id]]);
assert.strictEqual(paint(samePin, SKIN).scene, first.scene, 'pinning a hut to the look it already had changes nothing');

// A look the art does not know is ignored, not painted.
const bogus = pin(['castle', 'constructor', '__proto__']);
const bogusLooks = art.buildingLooks(bogus, SKIN, STAMP_SIZE);
huts.slice(0, 3).forEach((f) => assert.ok(LOOKS.includes(bogusLooks[f.id]), 'an unknown look falls back to automatic'));
sound(paint(bogus, SKIN), 'unknown looks');

// The server keeps a hut's look when the drawing is saved, and nothing else by that name.
process.env.DATA_DIR = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'ic-skin-'));
const { normalizeDocument } = require('../server/parkMap');
const saved = normalizeDocument({
  width: 900,
  height: 700,
  features: [
    { id: 'a', type: 'stamp', kind: 'hut', x: 1, y: 2, rotation: 0, scale: 0.5, look: 'yurt' },
    { id: 'b', type: 'stamp', kind: 'hut', x: 1, y: 2, rotation: 0, scale: 0.5, look: 'castle' },
    { id: 'c', type: 'stamp', kind: 'fir1', x: 1, y: 2, rotation: 0, scale: 0.5, look: 'yurt' },
    { id: 'd', type: 'stamp', kind: 'hut', x: 1, y: 2, rotation: 0, scale: 0.5 },
  ],
}, 'test-location');
assert.deepStrictEqual(saved.features.map((f) => f.look), ['yurt', undefined, undefined, undefined], 'only a hut keeps a known look');
LOOKS.forEach((look) => {
  const kept = normalizeDocument({ features: [{ id: 'h', type: 'stamp', kind: 'hut', x: 0, y: 0, look }] }, 'test-location');
  assert.strictEqual(kept.features[0].look, look, `the server keeps the ${look} look`);
});

console.log('skin art checks passed');
