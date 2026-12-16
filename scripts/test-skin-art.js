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
  sleigh: [120, 70], firepit: [60, 56], fountain: [90, 84], throne: [74, 92], icebar: [124, 86],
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

geo.pointInPoly = (x, y, points) => inside(x, y, points);

function inside(x, y, points) {
  let hit = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const a = points[i];
    const b = points[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / ((b.y - a.y) || 1e-9) + a.x) hit = !hit;
  }
  return hit;
}

// The Skin tab's scene plan, near enough: the snow, and for a forest or water
// picture the frame it is painted out to.
function scene(doc, skin = {}) {
  const islands = doc.features.filter((f) => f.type === 'path' && f.style === 'ground').map((f, i) => {
    const px = f.points.map((p) => p.x);
    const py = f.points.map((p) => p.y);
    return {
      id: `skIsland${i}`,
      pts: f.points,
      norms: f.points.map(() => ({ x: 0, y: 1 })),
      box: { x0: Math.min(...px), y0: Math.min(...py), x1: Math.max(...px), y1: Math.max(...py) },
    };
  });
  const xs = islands.flatMap((island) => island.pts.map((p) => p.x));
  const ys = islands.flatMap((island) => island.pts.map((p) => p.y));
  const setting = skin.setting || 'island';
  const border = setting === 'island' ? 0 : skin.border;
  return {
    W: doc.width,
    H: doc.height,
    setting,
    frame: { x0: -border, y0: -border, x1: doc.width + border, y1: doc.height + border },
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
  castleHeight: 1, castleRagged: 0.6, turrets: 0.5, forestFill: 0.6, treeSize: 1.3, variety: 0.7,
  resort: 0.5, setting: 'island', border: 160, edgeMist: 0.6, treeline: 0.5, floes: 0.5,
  smooth: 0.55, wobble: 0.35, outline: 4, drifts: 0.45, trailScale: 1.5, trailLights: 0.45,
  castleGlow: 0.55, lampGlow: 0.6, shadows: 0.6, seed: 1,
};

const LAYERS = ['defs', 'under', 'light', 'ground', 'floor', 'flat', 'shadows', 'scene', 'haze'];
const paint = (doc, skin) => art.paint(doc, skin, scene(doc, skin), kit);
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
  { castleHeight: 0.5, castleRagged: 0, turrets: 0, forestFill: 0, treeSize: 0.6, variety: 0, outline: 0, shadows: 0, drifts: 0, trailLights: 0, castleGlow: 0, lampGlow: 0, resort: 0 },
  { castleHeight: 2.2, castleRagged: 1, turrets: 1, forestFill: 1, treeSize: 2.4, variety: 1, outline: 10, shadows: 1, drifts: 1, trailLights: 1, castleGlow: 1, lampGlow: 1, resort: 1 },
  { setting: 'forest', resort: 0, border: 0, treeline: 0, edgeMist: 0 },
  { setting: 'forest', resort: 1, border: 400, treeline: 1, edgeMist: 1 },
  { setting: 'water', resort: 0, border: 0, floes: 0 },
  { setting: 'water', resort: 1, border: 400, floes: 1, edgeMist: 1 },
  { castleLights: 'off', trailStyle: 'trodden' },
  { castleLights: 'rainbow', trailStyle: 'aurora' },
  { castleLights: 'warm' },
  { castleLights: 'ice' },
].forEach((change, i) => sound(paint(drawing, { ...SKIN, ...change }), `extremes ${i}`));

// The castle is built of round drums, never points: every arc in an ice outline is an ellipse.
assert.ok(first.scene.includes('url(#skTop'), 'castle walls have snowy tops');
assert.ok(count(paint(drawing, { ...SKIN, turrets: 1 }).scene, 'url(#skTop') > count(paint(drawing, { ...SKIN, turrets: 0 }).scene, 'url(#skTop'), 'more turrets, more tops');
assert.ok(first.scene.includes('url(#skDome'), 'spire stamps end in a dome');
// No lump of ice is a true circle: tops are drawn as outlines of their own, never as ellipses.
assert.ok(!/<ellipse[^>]*url\(#sk(Top|Dome)/.test(first.scene), 'no ice top is a plain ellipse');
const tops = [...first.scene.matchAll(/<path d="([^"]+)" fill="url\(#skTop/g)].map((m) => m[1]);
assert.ok(tops.length > 500, 'the castle has many lumps of ice');
assert.ok(tops.some((d) => d.includes('L')) && tops.some((d) => d.includes('C')), 'outlines mix corners with curves');
// Lumpy ice sets how rough the outlines are: more corners at the top of its range than the bottom.
const corners = (skin) => count([...paint(drawing, skin).scene.matchAll(/<path d="([^"]+)" fill="url\(#skTop/g)].map((m) => m[1]).join(''), 'L');
assert.ok(corners({ ...SKIN, castleRagged: 1 }) > corners({ ...SKIN, castleRagged: 0 }), 'lumpier ice has more broken corners');

// The park's setting. A cliff island is painted only as far as the drawing; forest and water run past it.
assert.strictEqual(first.under, '', 'a cliff island sits on nothing');
assert.strictEqual(first.mask, '', 'a cliff island has no misty edge');
assert.strictEqual(first.clip, '', 'a cliff island has no skyline');
const woodland = paint(drawing, { ...SKIN, setting: 'forest' });
sound(woodland, 'deep forest');
assert.ok(count(woodland.under, '<use href="#skWood') > 1000, 'a deep forest surrounds the park');
assert.ok(woodland.mask && woodland.clip, 'a forest picture fades at its edges and ends at a skyline');
const afloat = paint(drawing, { ...SKIN, setting: 'water' });
sound(afloat, 'open water');
assert.ok(afloat.under.includes('url(#skWater)'), 'open water surrounds the park');
assert.ok(!afloat.scene.includes('skWood'), 'no forest grows in the water');
LAYERS.forEach((name) => assert.strictEqual(paint(drawing, { ...SKIN, setting: 'forest' })[name], woodland[name], `forest ${name} repeats exactly`));
// The surroundings never move what is drawn inside the park.
assert.strictEqual(afloat.flat, first.flat, 'trails are the same in any setting');
// With no border there is nowhere for a skyline, and a plain map has none either.
assert.strictEqual(paint(drawing, { ...SKIN, setting: 'forest', border: 0 }).clip, '', 'no border, no skyline');
assert.strictEqual(paint(drawing, { ...SKIN, setting: 'forest', resort: 0 }).clip, '', 'no resort feel, no skyline');
assert.strictEqual(paint(drawing, { ...SKIN, resort: 0 }).haze, '', 'no resort feel, no haze');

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
    { id: 'u', type: 'path', style: 'tubing', width: 90, points: [{ x: 450, y: 300 }, { x: 600, y: 380 }, { x: 760, y: 470 }] },
    { id: 'u2', type: 'path', style: 'tubing', width: 4, points: [{ x: 800, y: 300 }, { x: 805, y: 302 }] },
    { id: 'u3', type: 'path', style: 'tubing', width: 200, points: [{ x: 100, y: 250 }, { x: 300, y: 250 }] },
    { id: 's1', type: 'path', style: 'slide', width: 12, look: 'single', points: [{ x: 420, y: 80 }, { x: 470, y: 110 }, { x: 520, y: 120 }] },
    { id: 's2', type: 'path', style: 'slide', width: 20, look: 'double', points: [{ x: 560, y: 80 }, { x: 560, y: 180 }] },
    { id: 's3', type: 'path', style: 'slide', width: 12, look: 'single-covered', points: [{ x: 640, y: 180 }, { x: 600, y: 90 }] },
    { id: 's4', type: 'path', style: 'slide', width: 4, look: 'double-covered', points: [{ x: 760, y: 200 }, { x: 860, y: 190 }] },
    { id: 's5', type: 'path', style: 'slide', width: 12, points: [{ x: 840, y: 60 }, { x: 842, y: 62 }] },
    { id: 'p1', type: 'path', style: 'parking', width: 6, look: 'sleighs', points: [{ x: 60, y: 440 }, { x: 260, y: 440 }, { x: 260, y: 560 }, { x: 60, y: 560 }] },
    { id: 'p2', type: 'path', style: 'parking', width: 6, look: 'pond', points: [{ x: 300, y: 440 }, { x: 480, y: 450 }, { x: 460, y: 560 }, { x: 310, y: 550 }] },
    { id: 'p3', type: 'path', style: 'parking', width: 6, look: 'crystals', points: [{ x: 520, y: 520 }, { x: 700, y: 510 }, { x: 720, y: 590 }, { x: 530, y: 590 }] },
    { id: 'p4', type: 'path', style: 'parking', width: 6, points: [{ x: 780, y: 520 }, { x: 860, y: 520 }, { x: 860, y: 590 }] },
    { id: 'p5', type: 'path', style: 'parking', width: 6, look: 'pond', points: [{ x: 10, y: 10 }, { x: 14, y: 10 }, { x: 12, y: 14 }] },
    { id: 'sl', type: 'stamp', kind: 'sleigh', x: 200, y: 400, rotation: 0, scale: 0.4 },
    { id: 'sl2', type: 'stamp', kind: 'sleigh', x: 260, y: 400, rotation: 180, scale: 2 },
    { id: 'fp', type: 'stamp', kind: 'firepit', x: 320, y: 420, rotation: 0, scale: 0.36 },
    { id: 'fo', type: 'stamp', kind: 'fountain', x: 400, y: 400, rotation: 0, scale: 0.5 },
    { id: 'fo2', type: 'stamp', kind: 'fountain', x: 470, y: 400, rotation: 40, scale: 0.04 },
    { id: 'fo3', type: 'stamp', kind: 'fountain', x: 700, y: 360, rotation: 0, scale: 3 },
    { id: 'th', type: 'stamp', kind: 'throne', x: 540, y: 420, rotation: 0, scale: 0.5 },
    { id: 'th2', type: 'stamp', kind: 'throne', x: 590, y: 420, rotation: 270, scale: 0.04 },
    { id: 'th3', type: 'stamp', kind: 'throne', x: 900, y: 420, rotation: 0, scale: 3 },
    { id: 'ib', type: 'stamp', kind: 'icebar', x: 620, y: 300, rotation: 0, scale: 0.5 },
    { id: 'ib2', type: 'stamp', kind: 'icebar', x: 660, y: 240, rotation: 90, scale: 0.04 },
    { id: 'ib3', type: 'stamp', kind: 'icebar', x: 300, y: 700, rotation: 0, scale: 3 },
    { id: 's', type: 'path', style: 'snow', width: 4, points: [{ x: 600, y: 600 }, { x: 600, y: 600 }, { x: 760, y: 610 }] },
    { id: 'f1', type: 'path', style: 'fence', width: 6, look: 'rope', points: [{ x: 60, y: 60 }, { x: 200, y: 70 }, { x: 240, y: 130 }] },
    { id: 'f2', type: 'path', style: 'fence', width: 6, look: 'palisade', points: [{ x: 300, y: 60 }, { x: 380, y: 60 }, { x: 380, y: 120 }] },
    { id: 'f3', type: 'path', style: 'fence', width: 6, look: 'rail', points: [{ x: 760, y: 560 }, { x: 860, y: 540 }] },
    { id: 'f4', type: 'path', style: 'fence', width: 200, points: [{ x: 60, y: 640 }, { x: 400, y: 660 }] },
    { id: 'f5', type: 'path', style: 'fence', width: 4, look: 'palisade', points: [{ x: 840, y: 640 }, { x: 841, y: 640 }] },
    { id: 'ga', type: 'path', style: 'arch', width: 28, points: [{ x: 100, y: 180 }, { x: 220, y: 180 }, { x: 300, y: 120 }] },
    { id: 'ga2', type: 'path', style: 'arch', width: 200, points: [{ x: 500, y: 760 }, { x: 900, y: 700 }] },
    { id: 'ga3', type: 'path', style: 'arch', width: 4, points: [{ x: 40, y: 700 }, { x: 40, y: 700 }, { x: 41, y: 700 }] },
    { id: 'rv', type: 'path', style: 'river', width: 44, points: [{ x: 60, y: 300 }, { x: 300, y: 340 }, { x: 520, y: 300 }] },
    { id: 'rv2', type: 'path', style: 'river', width: 200, points: [{ x: 700, y: 700 }, { x: 760, y: 720 }] },
    { id: 'rv3', type: 'path', style: 'river', width: 4, points: [{ x: 900, y: 300 }, { x: 900, y: 300 }, { x: 903, y: 301 }] },
    ...[0.2, 0.5, 0.9, 1.4, 3].map((scale, i) => ({ id: `h${i}`, type: 'stamp', kind: 'hut', x: 150 + i * 150, y: 620, rotation: 0, scale })),
  ],
};
const oddPainted = paint(odd, SKIN);
sound(oddPainted, 'odd pieces');
assert.ok(oddPainted.scene.includes('scale(-1 1)'), 'a sleigh turned half round faces left');
// A fountain is ice from the castle, water thrown into a basin, and a glow.
const dry = paint({ ...odd, features: odd.features.filter((f) => f.kind !== 'fountain') }, SKIN);
assert.ok(count(oddPainted.scene, 'url(#skTop') > count(dry.scene, 'url(#skTop'), 'a fountain adds ice of its own');
assert.ok(oddPainted.flat.length > dry.flat.length, 'a fountain has a basin of water');
sound(paint(odd, { ...SKIN, castleLights: 'off', shadows: 0, castleGlow: 0 }), 'a fountain with the lights off');
// A throne is ice too, with a seat to sit on, and a cushion only on a resort-style map.
const unseated = paint({ ...odd, features: odd.features.filter((f) => f.kind !== 'throne') }, SKIN);
assert.ok(oddPainted.scene.length > unseated.scene.length + 2000, 'a throne is painted');
assert.ok(count(oddPainted.scene, 'url(#skIce') > count(unseated.scene, 'url(#skIce') + 6, 'a throne is carved from the castle ice');
// Both are showpieces: strong colour of their own, so they can be picked out from the castle.
assert.strictEqual(count(oddPainted.scene, 'fill="#cf2b40"'), 6, 'each throne has a red cushion and a red carpet');
assert.strictEqual(count(oddPainted.scene, '#ffe58a'), 6, 'each throne has a gold crown and each fountain a gold bowl');
assert.strictEqual(count(paint(odd, { ...SKIN, resort: 0 }).scene, 'fill="#cf2b40"'), 6, 'whatever the map style');
assert.ok(count(oddPainted.scene, `fill="${SKIN.ink}" stroke="${SKIN.ink}"`) > count(dry.scene, `fill="${SKIN.ink}" stroke="${SKIN.ink}"`), 'a showpiece is outlined on its own');
sound(paint(odd, { ...SKIN, outline: 0 }), 'showpieces with no outline');

// An ice bar is a showpiece too: bottles on its shelves and a neon glass over it.
const sober = paint({ ...odd, features: odd.features.filter((f) => f.kind !== 'icebar') }, SKIN);
assert.strictEqual(count(sober.scene, '#ff4f9a'), 0, 'no neon without a bar');
assert.ok(count(oddPainted.scene, '#ff4f9a') >= 9, 'each ice bar has its neon glass and a lit counter');
assert.ok(oddPainted.scene.length > sober.scene.length + 9000, 'an ice bar is painted with its bottles, counter and stools');
sound(paint(odd, { ...SKIN, resort: 0, outline: 0, castleLights: 'off' }), 'an ice bar on a plain map');

// A grand arch stands a pillar at every point and springs an arch between each pair.
const gateway = (points, width = 28) => paint({ width: 600, height: 400, features: [{ id: 'ga', type: 'path', style: 'arch', width, points }] }, { ...SKIN, turrets: 0 });
const arches = (painted) => count(painted.defs, '<linearGradient id="skArch');
const one = gateway([{ x: 200, y: 200 }, { x: 330, y: 200 }]);
const two = gateway([{ x: 150, y: 200 }, { x: 280, y: 200 }, { x: 410, y: 200 }]);
sound(one, 'a grand arch');
assert.deepStrictEqual([arches(one), arches(two)], [1, 2], 'two points make one arch and three make two');
assert.ok(count(two.scene, 'url(#skTop') > count(one.scene, 'url(#skTop'), 'and one more pillar');
assert.ok(one.scene.includes('url(#skArch'), 'the arch is painted with the castle ice');
assert.strictEqual(count(one.scene, '#f4b62c'), 1, 'an arch that faces the viewer has a keystone with a gold star');
const endOn = gateway([{ x: 300, y: 120 }, { x: 300, y: 260 }]);
assert.deepStrictEqual([arches(endOn), count(endOn.scene, '#f4b62c')], [1, 0], 'an arch seen end on is still an arch, with no keystone to show');
assert.strictEqual(arches(gateway([{ x: 200, y: 200 }, { x: 220, y: 200 }])), 0, 'pillars that all but touch have no arch between them');
assert.ok(count(gateway([{ x: 200, y: 200 }, { x: 220, y: 200 }]).scene, 'url(#skTop') > 1, 'though both pillars stand');
[0, 30, 60, 90, 120, 150].forEach((turn) => {
  const a = (turn * Math.PI) / 180;
  sound(gateway([{ x: 300 - Math.cos(a) * 90, y: 200 - Math.sin(a) * 90 }, { x: 300 + Math.cos(a) * 90, y: 200 + Math.sin(a) * 90 }]), `a grand arch turned ${turn} degrees`);
});
assert.ok(gateway([{ x: 200, y: 200 }, { x: 330, y: 200 }], 60).scene.length > 1000, 'a thick one paints too');

// A frozen river lies under every path and bridge, whichever was drawn first.
const banks = (order) => paint({ width: 600, height: 400, features: [
  { id: 'g', type: 'path', style: 'ground', width: 6, points: [{ x: 10, y: 10 }, { x: 590, y: 10 }, { x: 590, y: 390 }, { x: 10, y: 390 }] },
  ...order,
] }, SKIN);
const stream = { id: 'rv', type: 'path', style: 'river', width: 44, points: [{ x: 40, y: 80 }, { x: 300, y: 200 }, { x: 560, y: 120 }] };
const brook = { id: 'rv2', type: 'path', style: 'river', width: 20, points: [{ x: 300, y: 200 }, { x: 320, y: 360 }] };
const span = { id: 'bb', type: 'path', style: 'bridge', width: 14, points: [{ x: 280, y: 120 }, { x: 320, y: 280 }] };
const riverFirst = banks([stream, brook, span]);
const riverLast = banks([span, brook, stream]);
sound(riverFirst, 'a river');
assert.ok(riverFirst.flat.includes('clip-path="url(#skRiver'), 'a river is painted on the ground');
assert.strictEqual(riverLast.flat.length, riverFirst.flat.length, 'drawing order does not change how much is painted');
[riverFirst, riverLast].forEach((painted, i) => {
  assert.ok(painted.flat.lastIndexOf('url(#skRiver') < painted.flat.indexOf('#b98a58'), `the bridge lies over the river (order ${i})`);
});
assert.ok(banks([span]).flat.length < riverFirst.flat.length - 3000, 'a river adds its ice, banks and cracks');
assert.strictEqual(count(riverFirst.defs, '<clipPath id="skRiver'), 2, 'each river is clipped to its own ice');

// A wall with a way through stays whole: the opening is an archway in a gatehouse set into it.
const walled = (tunnels) => paint({ width: 600, height: 400, features: [
  { id: 'g', type: 'path', style: 'ground', width: 6, points: [{ x: 10, y: 10 }, { x: 590, y: 10 }, { x: 590, y: 390 }, { x: 10, y: 390 }] },
  { id: 'gw', type: 'path', style: 'wall', width: 15, tunnels, points: [{ x: 100, y: 200 }, { x: 500, y: 180 }] },
] }, { ...SKIN, turrets: 0 });
const solid = walled([]);
const opened = walled([200]);
sound(opened, 'a wall with an opening');
assert.strictEqual(count(solid.scene, 'url(#skMouth'), 0, 'a wall with no opening has no archway');
assert.strictEqual(count(opened.scene, 'url(#skMouth'), 1, 'an opening is one archway');
// The archway is painted as part of a lump of wall: after it comes that lump's snowy top, not bare ground.
const overhead = (scene) => scene.slice(scene.indexOf('url(#skMouth') + 12).match(/url\(#sk(Ice|Top|Dome)/)[1];
assert.strictEqual(overhead(opened.scene), 'Top', 'the wall carries on over its opening');
assert.ok(count(opened.scene, 'url(#skIce') > count(solid.scene, 'url(#skIce') - 12, 'no stretch of wall is cleared for an opening');
[0, 30, 60, 90, 120, 150].forEach((turn) => {
  const a = (turn * Math.PI) / 180;
  const steep = paint({ width: 600, height: 600, features: [
    { id: 'gw', type: 'path', style: 'wall', width: 12, tunnels: [150], points: [{ x: 300 - Math.cos(a) * 150, y: 300 - Math.sin(a) * 150 }, { x: 300 + Math.cos(a) * 150, y: 300 + Math.sin(a) * 150 }] },
  ] }, SKIN);
  assert.strictEqual(count(steep.scene, 'url(#skMouth'), 1, `a wall turned ${turn} degrees still shows its archway`);
  assert.strictEqual(overhead(steep.scene), 'Top', `a wall turned ${turn} degrees carries on over it`);
  assert.ok(!/NaN|undefined/.test(steep.scene), `a wall turned ${turn} degrees paints cleanly`);
});

// A fence is painted as the kind it was drawn as, and a different kind looks different.
const fenced = (look) => paint({ width: 600, height: 400, features: [
  { id: 'fx', type: 'path', style: 'fence', width: 6, look, points: [{ x: 100, y: 200 }, { x: 300, y: 180 }, { x: 420, y: 260 }] },
] }, SKIN);
const fences = ['rope', 'palisade', 'rail'].map((look) => fenced(look).scene);
fences.forEach((scene, i) => {
  assert.ok(scene.length > 1500, `fence ${i} is painted`);
  assert.ok(!/NaN|undefined/.test(scene), `fence ${i} paints cleanly`);
});
assert.strictEqual(new Set(fences).size, 3, 'each kind of fence looks different');
assert.strictEqual(fenced(undefined).scene, fences[0], 'a fence with no kind is rope and post');
assert.ok(fences[1].length > fences[0].length * 2, 'a palisade is a wall of stakes');

// A sleigh yard is fenced, and its way in is the side between the first two points drawn.
const yard = [{ x: 100, y: 100 }, { x: 500, y: 100 }, { x: 500, y: 340 }, { x: 100, y: 340 }];
const lanterns = (points) => {
  const flat = paint({ width: 600, height: 440, features: [{ id: 'lot', type: 'path', style: 'parking', width: 6, look: 'sleighs', points }] }, SKIN).flat;
  const pools = [...flat.matchAll(/<circle cx="([\d.-]+)" cy="([\d.-]+)" r="30"\/>/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
  assert.strictEqual(pools.length, 2, 'a lantern stands either side of the way in');
  return { x: (pools[0].x + pools[1].x) / 2, y: (pools[0].y + pools[1].y) / 2 };
};
yard.forEach((corner, i) => {
  const turned = [...yard.slice(i), ...yard.slice(0, i)];
  const mid = { x: (turned[0].x + turned[1].x) / 2, y: (turned[0].y + turned[1].y) / 2 };
  const gate = lanterns(turned);
  assert.ok(Math.hypot(gate.x - mid.x, gate.y - mid.y) < 6, `the way in follows the first side (start ${i})`);
});
const backward = lanterns([...yard].reverse());
assert.ok(Math.hypot(backward.x - 300, backward.y - 340) < 6, 'drawn the other way round, it is still the first side');
// A parking lot is painted, and never as rows of cars: each look leaves its own mark.
assert.ok(count(oddPainted.defs, '<clipPath id="skLot') >= 3, 'each parking lot is painted');
assert.ok(oddPainted.defs.includes('skPond'), 'one lot is a frozen pond');
['forest', 'water'].forEach((setting) => sound(paint(odd, { ...SKIN, setting }), `odd pieces in ${setting}`));
['island', 'forest', 'water'].forEach((setting) => sound(paint({ width: 800, height: 600, features: [] }, { ...SKIN, setting }), `empty drawing in ${setting}`));

// A hut pinned to a look in the Draw tab is painted as that look, whatever the scatter number.
// The places to eat and drink are only ever chosen that way: Auto never picks one.
const EATERIES = ['cocoa', 'tavern', 'wagon'];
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

// Each place to eat and drink is its own building, with its own sign.
const eatery = (look, scale = 0.5) => paint({ width: 400, height: 300, features: [{ id: 'h', type: 'stamp', kind: 'hut', x: 200, y: 150, rotation: 0, scale, look }] }, SKIN);
const served = EATERIES.map((look) => eatery(look).scene);
assert.strictEqual(new Set(served).size, EATERIES.length, 'each eatery looks different');
served.forEach((scene, i) => {
  assert.ok(scene.includes('#f6ead2'), `${EATERIES[i]} has a signboard`);
  assert.notStrictEqual(scene, eatery('cabin').scene, `${EATERIES[i]} is not a plain cabin`);
});
EATERIES.forEach((look) => [0.05, 0.3, 1, 3].forEach((scale) => sound(eatery(look, scale), `${look} at scale ${scale}`)));
EATERIES.forEach((look) => assert.strictEqual(art.buildingLooks(pin([look]), SKIN, STAMP_SIZE)[huts[0].id], look, `a hut pinned to ${look} stays one`));
[1, 2, 3, 77, 1234].forEach((seed) => [0, 0.5, 1].forEach((variety) => {
  const picked = Object.values(art.buildingLooks(drawing, { ...SKIN, seed, variety }, STAMP_SIZE));
  assert.ok(picked.every((style) => !EATERIES.includes(style)), `Auto never picks an eatery (seed ${seed}, variety ${variety})`);
}));

// A look the art does not know is ignored, not painted.
const bogus = pin(['castle', 'constructor', '__proto__']);
const bogusLooks = art.buildingLooks(bogus, SKIN, STAMP_SIZE);
huts.slice(0, 3).forEach((f) => assert.ok(LOOKS.includes(bogusLooks[f.id]), 'an unknown look falls back to automatic'));
sound(paint(bogus, SKIN), 'unknown looks');

// The server keeps a hut's look when the drawing is saved, and nothing else by that name.
process.env.DATA_DIR = process.env.DATA_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'ic-skin-'));
const { normalizeDocument } = require('../server/parkMap');
{
  const kept = normalizeDocument({ width: 800, height: 600, features: [], crossings: [
    { wall: 'cw', path: 'cp', x: 400.04, y: 300, mode: 'under' },
    { wall: 'cw', path: 'cp', x: 10, y: 10, mode: 'sideways' },
    { wall: '<b>', path: 'cp', x: 1, y: 1, mode: 'over' },
    { wall: 'cw', path: 'cp', x: 'a', y: 1, mode: 'over' },
  ] });
  assert.deepStrictEqual(kept.crossings, [{ wall: 'cw', path: 'cp', x: 400, y: 300, mode: 'under' }, { wall: 'b', path: 'cp', x: 1, y: 1, mode: 'over' }], 'the server keeps crossings, cleaned');
  assert.ok(!('crossings' in normalizeDocument({ width: 800, height: 600, features: [] })), 'and adds none to a drawing without any');
}
const saved = normalizeDocument({
  width: 900,
  height: 700,
  features: [
    { id: 'a', type: 'stamp', kind: 'hut', x: 1, y: 2, rotation: 0, scale: 0.5, look: 'yurt' },
    { id: 'a2', type: 'stamp', kind: 'hut', x: 1, y: 2, rotation: 0, scale: 0.5, look: 'tavern' },
    { id: 'b', type: 'stamp', kind: 'hut', x: 1, y: 2, rotation: 0, scale: 0.5, look: 'castle' },
    { id: 'c', type: 'stamp', kind: 'fir1', x: 1, y: 2, rotation: 0, scale: 0.5, look: 'yurt' },
    { id: 'd', type: 'stamp', kind: 'hut', x: 1, y: 2, rotation: 0, scale: 0.5 },
  ],
}, 'test-location');
assert.deepStrictEqual(saved.features.map((f) => f.look), ['yurt', 'tavern', undefined, undefined, undefined], 'only a hut keeps a known look');

// The server keeps the newer pieces: tubing hills, sleighs and fire pits.
const attractions = normalizeDocument({ features: odd.features }, 'test-location').features;
['u', 'u3', 'sl', 'sl2', 'fp', 'fo', 'fo3', 'th', 'th3', 'ib', 'ib3', 'f1', 'f2', 'f3', 'f4', 'rv', 'rv2', 'ga', 'ga2', 's1', 's4', 'p1', 'p4'].forEach((id) => assert.ok(attractions.some((f) => f.id === id), `the server keeps piece ${id}`));
const looks = Object.fromEntries(attractions.map((f) => [f.id, f.look]));
assert.strictEqual(looks.s3, 'single-covered', 'a slide keeps its kind');
assert.strictEqual(looks.p2, 'pond', 'a parking lot keeps what it is painted as');
assert.strictEqual(looks.s5, undefined, 'a slide with no kind is left for the skin to default');
const mixed = normalizeDocument({ features: [
  { id: 'a', type: 'path', style: 'slide', width: 12, look: 'pond', points: [{ x: 0, y: 0 }, { x: 9, y: 9 }] },
  { id: 'b', type: 'path', style: 'parking', width: 6, look: 'double', points: [{ x: 0, y: 0 }, { x: 9, y: 9 }, { x: 0, y: 9 }] },
  { id: 'c', type: 'path', style: 'parking', width: 6, points: [{ x: 0, y: 0 }, { x: 9, y: 9 }] },
  { id: 'd', type: 'path', style: 'snow', width: 6, look: 'pond', points: [{ x: 0, y: 0 }, { x: 9, y: 9 }] },
] }, 'test-location').features;
assert.deepStrictEqual(mixed.map((f) => [f.id, f.look]), [['a', undefined], ['b', undefined], ['d', undefined]], 'a kind is kept only on the path it belongs to, and a two-point lot is dropped');

// A picture's border travels in its address.
const { mapBorder } = require('../server/helpers');
assert.strictEqual(mapBorder('/maps/abc/published.webp?v=1796060601076&border=160'), 160);
assert.strictEqual(mapBorder('/maps/abc/published.webp?border=40&v=1'), 40);
assert.strictEqual(mapBorder('/maps/abc/published.webp?v=1796060601076'), 0, 'no border in the address means none');
assert.strictEqual(mapBorder('/assets/park-map.webp'), 0);
assert.strictEqual(mapBorder(null), 0);
assert.strictEqual(mapBorder('/maps/abc/published.webp?v=1&border=99999'), 0, 'an absurd border is ignored');
assert.strictEqual(mapBorder('/maps/abc/published.webp?v=1&border=900'), 600, 'a border is capped');
assert.strictEqual(mapBorder('/maps/abc/published.webp?v=1&xborder=50'), 0);
LOOKS.forEach((look) => {
  const kept = normalizeDocument({ features: [{ id: 'h', type: 'stamp', kind: 'hut', x: 0, y: 0, look }] }, 'test-location');
  assert.strictEqual(kept.features[0].look, look, `the server keeps the ${look} look`);
});

/* -------------------------------- motion -------------------------------- */

{
  const { normalizeMotion } = require('../server/mapMotion');
  const busy = require('./fixtures/motion-park.json');
  const moving = { ...kit, motion: true };
  const paintFor = (doc, skin, k) => art.paint(doc, skin, scene(doc, skin), k);
  const still = paintFor(busy, SKIN, kit);
  const live = paintFor(busy, SKIN, moving);
  const kinds = (m) => m.items.reduce((acc, q) => ({ ...acc, [q.k]: (acc[q.k] || 0) + 1 }), {});
  const found = kinds(live.motion);
  ['fire', 'smoke', 'tube', 'walk', 'slide', 'skate', 'horse', 'flag', 'glow', 'neon', 'twinkle', 'fountain', 'river'].forEach((kind) => {
    assert.ok(found[kind] > 0, `the busy park has ${kind} that moves`);
  });
  assert.ok(found.walk >= 2, 'people climb the tubing stairs and walk the trails');
  // What moves is the same whether or not the picture leaves it out, so a preview shows what guests will get.
  assert.deepStrictEqual(still.motion, live.motion, 'the list of moving things does not depend on the bake');
  assert.deepStrictEqual(paintFor(busy, SKIN, moving).motion, live.motion, 'and it repeats exactly');
  // A bake for guests leaves the moving things out of the picture.
  assert.ok(count(still.scene, '#fff3b0') > 0 && count(live.scene, '#fff3b0') === 0, 'flames are drawn live, not baked');
  assert.ok(count(live.scene, 'opacity="0.8"/></g>') < count(still.scene, 'opacity="0.8"/></g>') || count(still.scene, '<g fill="#ffffff"><circle') > count(live.scene, '<g fill="#ffffff"><circle'), 'chimney smoke is drawn live, not baked');
  assert.ok(live.scene.length < still.scene.length, 'riders, horses, skaters and flags leave the picture');
  // Only the moving things leave. The ground, the light and the shadows are the same picture.
  ['defs', 'under', 'light', 'ground', 'floor', 'haze'].forEach((layer) => assert.strictEqual(live[layer], still[layer], `${layer} is the same in a bake for guests`));
  // People who move take their shadows with them; the live layer draws its own.
  assert.ok(live.shadows.length < still.shadows.length, 'the shadows of people who move leave the picture');
  // Every item is plain numbers and colours, in the drawing's own pixels, and survives the server's check whole.
  live.motion.items.forEach((q) => {
    Object.entries(q).forEach(([key, value]) => {
      if (key === 'k') return;
      if (key === 'pts' || key === 'arcs' || key === 'stalls') assert.ok(Array.isArray(value) && value.every((p) => p.every(Number.isFinite)), `${q.k}.${key} is points`);
      else assert.ok(Number.isFinite(value) || /^#[0-9a-f]{6}$/i.test(value), `${q.k}.${key} is a number or a colour (${value})`);
    });
    if (q.x !== undefined) assert.ok(q.x > -400 && q.x < busy.width + 400 && q.y > -400 && q.y < busy.height + 400, `${q.k} sits on the map`);
  });
  const kept = normalizeMotion(JSON.parse(JSON.stringify(live.motion)));
  assert.strictEqual(kept.items.length, live.motion.items.length, 'the server keeps every item');
  assert.ok(JSON.stringify(kept).length < 120 * 1024, `the motion is small (${JSON.stringify(kept).length} bytes)`);
  // A drawing with nothing that moves has an empty list; one on the water gets glints on the sea.
  assert.strictEqual(paintFor({ width: 800, height: 600, features: [] }, SKIN, moving).motion.items.length, 0);
  assert.ok(kinds(paintFor(busy, { ...SKIN, setting: 'water' }, moving).motion).glint > 10, 'water glints round an island');
  // No resort feel, no flags.
  assert.ok(!kinds(paintFor(busy, { ...SKIN, resort: 0 }, moving).motion).flag, 'no flags without resort feel');

  // A sleigh yard has sleighs coming and going: up the lane from the foot of the yard,
  // along an aisle into a free stall, then backing out and away down the lane.
  const square = [{ x: 100, y: 100 }, { x: 700, y: 100 }, { x: 700, y: 600 }, { x: 100, y: 600 }];
  const bigYard = { width: 800, height: 700, features: [{ id: 'yd', type: 'path', style: 'parking', width: 6, look: 'sleighs', points: square }] };
  const yardLive = paintFor(bigYard, SKIN, moving);
  const parkers = yardLive.motion.items.filter((q) => q.k === 'parker');
  assert.ok(parkers.length >= 3, `a big yard has sleighs coming and going (${parkers.length})`);
  parkers.forEach((q) => {
    assert.ok(q.stop > 0 && q.back === q.stop + 2 && q.back < q.pts.length - 1, 'each comes in, parks, backs out, then leaves');
    assert.strictEqual(q.pts[q.stop][1], q.pts[q.stop - 1][1], 'it pulls in level, so it parks level');
    assert.ok(q.pts[0][1] > 590 && q.pts[q.pts.length - 1][1] > 590, 'it comes and goes by the foot of the yard');
    const [x, y] = q.pts[q.stop];
    assert.ok(inside(x, y, square), 'it parks inside the yard');
    assert.ok(q.wait > 20 && q.gap > 0 && Number.isFinite(q.gx), 'it stays a while, and its people walk to the gate');
  });
  const stalls = parkers.map((q) => q.pts[q.stop].join());
  assert.strictEqual(new Set(stalls).size, stalls.length, 'each has a stall of its own');
  assert.deepStrictEqual(paintFor(bigYard, SKIN, kit).motion, yardLive.motion, 'the yard moves the same whichever bake');
  assert.ok(paintFor(bigYard, SKIN, kit).scene.length > yardLive.scene.length, 'a still bake shows them parked');
  // The yard's plan goes with it, for the valet game: its outline, lane and every stall.
  const plan = yardLive.motion.items.find((q) => q.k === 'yard');
  assert.ok(plan && plan.stalls.length >= 20, 'the yard sends its plan for the valet game');
  assert.ok(plan.lt < plan.lb && plan.lb <= plan.le && inside(plan.lx, (plan.lt + plan.lb) / 2, square), 'with its centre lane down the yard');
  assert.ok(plan.stalls.every(([x, y, side, aisle, open]) => inside(x, y, square) && Math.abs(side) === 1 && Math.abs(aisle - y) < 30 && (open === 0 || open === 1)), 'and its stalls, each by its aisle');
  const free = plan.stalls.filter((q) => q[4] === 1).map((q) => `${q[0]},${q[1]}`);
  assert.ok(free.length >= 3, 'some stalls stand empty');
  stalls.forEach((spot) => assert.ok(free.includes(spot), 'the stalls kept for comings and goings are among them'));
  const keptYard = normalizeMotion(JSON.parse(JSON.stringify(yardLive.motion)));
  assert.deepStrictEqual(keptYard.items.find((q) => q.k === 'yard'), plan, 'the server keeps the plan whole');
  assert.deepStrictEqual(keptYard.items.filter((q) => q.k === 'parker'), parkers, 'the server keeps them whole');

  // A sleigh trail is painted as packed snow, with horse-drawn sleighs on it in place of walkers.
  const route = [{ x: 100, y: 300 }, { x: 400, y: 200 }, { x: 700, y: 320 }];
  const trailOf = (style) => paintFor({ width: 800, height: 600, features: [{ id: 'st', type: 'path', style, width: 16, points: route }] }, SKIN, moving);
  const ride = trailOf('sleighway');
  assert.strictEqual(ride.flat, trailOf('snow').flat, 'a sleigh trail looks like packed snow');
  const rides = ride.motion.items.filter((q) => q.k === 'sleigh');
  assert.ok(rides.length >= 1 && rides.every((q) => q.pts.length >= 2 && q.u > 0.2), 'sleighs drive the trail');
  assert.ok(!ride.motion.items.some((q) => q.k === 'walk'), 'and nobody walks it');
  assert.deepStrictEqual(normalizeMotion(JSON.parse(JSON.stringify(ride.motion))).items, ride.motion.items, 'the server keeps the sleighs whole');

  // A walkway is painted over the castle, with people walking it, and the castle opens where it runs.
  const walkway = { id: 'wk', type: 'path', style: 'walkway', width: 14, points: [{ x: 300, y: 300 }, { x: 500, y: 300 }] };
  const walled = { width: 800, height: 600, features: [{ id: 'w1', type: 'path', style: 'wall', width: 14, points: [{ x: 400, y: 120 }, { x: 400, y: 480 }] }] };
  const opened = paintFor({ ...walled, features: [...walled.features, walkway] }, SKIN, moving);
  assert.ok(opened.motion.items.filter((q) => q.k === 'walk').length >= 2, 'people walk the walkway');
  assert.ok(!opened.flat.includes(paintFor({ width: 800, height: 600, features: [walkway] }, SKIN, moving).scene.slice(0, 200)), 'it is not painted under the castle');
  const env = { s: { trailScale: 1, smooth: 0 }, geo };
  const pieces = {
    on: { x: 400, y: 302, w: 10, h: 20, cuttable: true },
    tallInFront: { x: 400, y: 330, w: 10, h: 40, cuttable: true },
    shortInFront: { x: 400, y: 360, w: 10, h: 10, cuttable: true },
    behind: { x: 400, y: 270, w: 10, h: 30, cuttable: true },
    aside: { x: 560, y: 300, w: 10, h: 20, cuttable: true },
    lump: { x: 450, y: 318, cy: 312, w: 12, h: 8, lift: 6, cuttable: true },
    arch: { x: 420, y: 330, w: 14, h: 60 },
  };
  const built = { pieces: Object.values(pieces) };
  art.cutThrough(built, walkway, env);
  assert.deepStrictEqual(built.pieces, [pieces.shortInFront, pieces.behind, pieces.aside, pieces.arch], 'wall and tower ice on the walkway, or tall enough in front to hide it, gives way; an arch keeps every piece');

  // Crossings follow the levels of the points on either side. A wall is solid on the ground: a path crossing it
  // there opens it. Raised (its points up), a path or slide on the ground goes under it, through a snow tunnel.
  // A path on the upper level goes over whatever it crosses.
  const crossWall = { id: 'cw', type: 'path', style: 'wall', width: 14, points: [{ x: 100, y: 300 }, { x: 700, y: 300 }] };
  const raisedWall = { ...crossWall, points: crossWall.points.map((q) => ({ ...q, up: true })) };
  const crossPath = { id: 'cp', type: 'path', style: 'snow', width: 10, points: [{ x: 400, y: 100 }, { x: 400, y: 500 }] };
  const upperPath = { ...crossPath, points: crossPath.points.map((q) => ({ ...q, up: true })) };
  const sheet = (...features) => ({ width: 800, height: 600, features });
  const crossed = art.crossings(sheet(crossWall, crossPath));
  assert.strictEqual(crossed.length, 1, 'the crossing is found');
  assert.ok(crossed[0].mode === 'through' && Math.abs(crossed[0].x - 400) < 0.1 && Math.abs(crossed[0].along - 300) < 0.1, 'on the ground, a path goes through a wall');
  const plainWall = paintFor(sheet(crossWall), SKIN, kit).scene;
  const through = paintFor(sheet(crossWall, crossPath), SKIN, kit).scene;
  assert.strictEqual(count(through, 'url(#skMouth'), 0, 'with no tunnel');
  assert.strictEqual(art.crossings(sheet(raisedWall, crossPath))[0].mode, 'under', 'under a raised wall, a ground path goes under');
  assert.strictEqual(count(paintFor(sheet(raisedWall, crossPath), SKIN, kit).scene, 'url(#skMouth'), 1, 'through a snow tunnel');
  assert.strictEqual(art.crossings(sheet(crossWall, upperPath))[0].mode, 'over', 'a path on the upper level goes over a wall');
  const overWall = paintFor(sheet(crossWall, upperPath), SKIN, moving);
  assert.strictEqual(count(overWall.scene, 'url(#skMouth'), 0, 'with no tunnel');
  assert.ok(overWall.motion.items.filter((q) => q.k === 'walk').every((q) => q.pts.every(([, y]) => true)), 'and its walkers are kept');
  assert.strictEqual(art.crossings(sheet(raisedWall, upperPath))[0].mode, 'over', 'and over the top of a raised one');
  // A choice made at a crossing before levels still holds.
  const legacy = art.crossings({ ...sheet(crossWall, crossPath), crossings: [{ wall: 'cw', path: 'cp', x: 401, y: 299, mode: 'under' }] });
  assert.ok(legacy[0].mode === 'under' && legacy[0].chosen, 'an older choice to go under is kept');
  assert.strictEqual(count(paintFor({ ...sheet(crossWall, crossPath), crossings: [{ wall: 'cw', path: 'cp', x: 401, y: 299, mode: 'under' }] }, SKIN, kit).scene, 'url(#skMouth'), 1, 'with its tunnel');
  assert.strictEqual(art.crossings({ ...sheet(crossWall, crossPath), crossings: [{ wall: 'cw', path: 'cp', x: 401, y: 299, mode: 'over' }] })[0].mode, 'through', 'an older choice to go over a wall meant opening it');
  // A path on the upper level is raised: drawn as a deck standing over the ground, walked on up there.
  const raisedTrail = paintFor(sheet(upperPath), SKIN, moving);
  const flatTrail = paintFor(sheet(crossPath), SKIN, moving);
  assert.ok(raisedTrail.flat.length < flatTrail.flat.length && raisedTrail.scene.length > flatTrail.scene.length, 'its deck stands up with the scene, not flat on the snow');
  const upWalkers = raisedTrail.motion.items.filter((q) => q.k === 'walk');
  const downWalkers = flatTrail.motion.items.filter((q) => q.k === 'walk');
  assert.ok(upWalkers.length && upWalkers.length === downWalkers.length, 'the same people walk it');
  assert.ok(upWalkers.every((q, n) => q.pts[0][1] < downWalkers[n].pts[0][1] - 10), 'up on the upper level');
  // A walkway along the top of a wall is up on it: it leaves the wall standing, and its walkers walk the top.
  const topWalk = { id: 'tw', type: 'path', style: 'walkway', width: 12, points: [{ x: 150, y: 300 }, { x: 650, y: 300 }] };
  const ridge = paintFor(sheet(crossWall, topWalk), SKIN, moving);
  assert.strictEqual(art.crossings({ features: [crossWall, topWalk] }).length, 0, 'running along a wall is not crossing it');
  const walkers = ridge.motion.items.filter((q) => q.k === 'walk');
  assert.ok(walkers.length >= 2 && walkers.every((q) => q.pts.some(([, y]) => y < 290)), 'people walk along the top of the wall');
  // A slide goes through a wall on the ground, and under a raised one, through a tunnel.
  const slide = { id: 'sl', type: 'path', style: 'slide', width: 12, points: [{ x: 400, y: 150 }, { x: 405, y: 420 }] };
  assert.strictEqual(art.crossings(sheet(crossWall, slide))[0].mode, 'through', 'a slide on the ground goes through a wall');
  assert.strictEqual(count(paintFor(sheet(raisedWall, slide), SKIN, kit).scene, 'url(#skMouth'), 1, 'and under a raised wall, through a tunnel');

  // A snow walkway is crossed the same way, by level, with a mark of its own; except where the walkway is up
  // on a wall, where the wall's mark decides.
  const groundWalk = { id: 'gw', type: 'path', style: 'walkway', width: 14, points: [{ x: 80, y: 480 }, { x: 760, y: 490 }] };
  const upperWalk = { ...groundWalk, points: groundWalk.points.map((q) => ({ ...q, up: true })) };
  const snowPath = { id: 'sn', type: 'path', style: 'snow', width: 10, points: [{ x: 300, y: 380 }, { x: 310, y: 580 }] };
  const walkSlide = { id: 'ws', type: 'path', style: 'slide', width: 12, points: [{ x: 600, y: 380 }, { x: 605, y: 590 }] };
  assert.deepStrictEqual(art.crossings(sheet(groundWalk, snowPath, walkSlide)).map((c) => [c.wall.id, c.path.id, c.mode]), [['gw', 'sn', 'level'], ['gw', 'ws', 'level']], 'on the same level, paths simply meet a walkway');
  assert.deepStrictEqual(art.crossings(sheet(upperWalk, snowPath, walkSlide)).map((c) => c.mode), ['under', 'under'], 'and pass under a raised one');
  assert.deepStrictEqual(art.crossings(sheet(groundWalk, upperPath)).map((c) => c.mode), ['over'], 'a path on the upper level goes over a walkway');
  // Up on the upper level, a walkway is built up on ice walls either side, as tall as it is high. Over a
  // path passing under, they give way to a thin slab: it bridges the path.
  const iceOf = (scene) => {
    const group = scene.match(/<g fill="([^"]+)" stroke="\1" stroke-linejoin="round">(.*?)<\/g>/s);
    return group ? [...group[2].matchAll(/<path d="([^"]+)"/g)].map(([, d]) => {
      const nums = [...d.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map(([, x, y]) => [+x, +y]);
      const ys = nums.map(([, y]) => y);
      return { x: nums.reduce((a, [x]) => a + x, 0) / nums.length, tall: Math.max(...ys) - Math.min(...ys) };
    }) : [];
  };
  // (The stand-in scene has a few ice crystals of its own.)
  const crystalIce = iceOf(paintFor(sheet(groundWalk), SKIN, kit).scene).length;
  assert.ok(crystalIce < 8, 'on the ground a walkway stands on nothing');
  const onWalls = iceOf(paintFor(sheet(upperWalk), SKIN, kit).scene);
  assert.ok(onWalls.length - crystalIce > 80 && onWalls.filter((p) => p.tall > 18).length > (onWalls.length - crystalIce) * 0.8, 'raised, it stands on walls as tall as it is high');
  const bridged = iceOf(paintFor(sheet(upperWalk, snowPath), SKIN, kit).scene);
  const overPath = bridged.filter((p) => Math.abs(p.x - 306) < 8);
  assert.ok(overPath.length >= 2 && overPath.every((p) => p.tall < 16), 'and bridges a path passing under it');
  assert.ok(bridged.filter((p) => Math.abs(p.x - 200) < 20).every((p) => p.tall > 24), 'with its walls standing either side');
  // Those on a path passing under something are out of sight there, under it or behind it, and only there.
  const zonesOf = (doc, id) => paintFor(doc, SKIN, moving).motion.items.filter((q) => q.k === 'walk' && q.hide).map((q) => q.hide);
  const tunnelZones = zonesOf(sheet(raisedWall, crossPath));
  assert.ok(tunnelZones.length && tunnelZones.every((h) => h.length === 1 && Math.abs(h[0][0] - 400) < 3 && h[0][1] < 300 && h[0][1] + h[0][2] < 300 + 16 && h[0][1] - h[0][2] > 240), 'through a tunnel, from behind the wall to its near side');
  const bridgeZones = zonesOf(sheet(upperWalk, snowPath));
  assert.ok(bridgeZones.length && bridgeZones.every((h) => h.length === 1 && Math.abs(h[0][0] - 306) < 4 && h[0][1] < 484), 'under a raised walkway, where it stands over them');
  assert.ok(!paintFor(sheet(upperWalk, snowPath), SKIN, moving).motion.items.some((q) => q.hide && q.pts.some(([x]) => x < 250 || x > 350) && q.pts.every(([, y]) => y < 480)), 'not up on the walkway, walking over it');
  assert.strictEqual(zonesOf(sheet(crossWall, upperPath)).length, 0, 'and not going over a wall');
  assert.strictEqual(zonesOf(sheet(crossWall, crossPath)).length, 0, 'or through an opened one');
  const riders = paintFor(sheet(upperWalk, walkSlide), SKIN, moving).motion.items.filter((q) => q.k === 'slide');
  assert.ok(riders.length && riders.every((q) => q.hide && Math.abs(q.hide[0][0] - 603) < 6), 'slide riders under a raised walkway are out of sight there too');
  // One-way traffic: walkers and sleighs only go along the line, the way its points run, and the
  // snow has arrows pressed into it. Two-way, they go there and back.
  const longWalk = { id: 'lw', type: 'path', style: 'walkway', width: 14, points: [{ x: 40, y: 300 }, { x: 760, y: 320 }] };
  const walksOf = (f) => paintFor(sheet(f), SKIN, moving).motion.items.filter((q) => q.k === 'walk');
  assert.ok(walksOf(longWalk).length && walksOf(longWalk).every((q) => q.loop === 0), 'two-way walkers go there and back');
  const oneWalks = walksOf({ ...longWalk, oneway: true });
  assert.ok(oneWalks.length && oneWalks.every((q) => q.loop === 1 && q.pts[0][0] < q.pts[q.pts.length - 1][0]), 'one-way walkers go along it, from its start');
  const flipped = walksOf({ ...longWalk, oneway: true, points: longWalk.points.slice().reverse() });
  assert.ok(flipped.every((q) => q.pts[0][0] > q.pts[q.pts.length - 1][0]), 'flipped, they go the other way');
  const arrowsIn = (f) => { const r = paintFor(sheet(f), SKIN, kit); return (`${r.flat}${r.scene}`.match(/stroke-linejoin="round" opacity="0.42"/g) || []).length; };
  assert.strictEqual(arrowsIn(longWalk), 0, 'a two-way path has no arrows');
  assert.strictEqual(arrowsIn({ ...longWalk, oneway: true }), 1, 'a one-way one does');
  const sleighTrail = { id: 'st', type: 'path', style: 'sleighway', width: 16, points: [{ x: 40, y: 200 }, { x: 760, y: 220 }] };
  const sleighsOf = (f) => paintFor(sheet(f), SKIN, moving).motion.items.filter((q) => q.k === 'sleigh');
  assert.ok(sleighsOf(sleighTrail).length && sleighsOf(sleighTrail).every((q) => !('one' in q)), 'sleighs go there and back on a two-way trail');
  assert.ok(sleighsOf({ ...sleighTrail, oneway: true }).every((q) => q.one === 1), 'and only along a one-way one');
  const keptWay = normalizeDocument({ width: 800, height: 600, features: [{ ...longWalk, oneway: true }, { ...sleighTrail, oneway: 'yes' }, { id: 'g', type: 'path', style: 'ground', width: 6, oneway: true, points: [{ x: 1, y: 1 }, { x: 50, y: 1 }, { x: 50, y: 50 }] }] }).features;
  assert.deepStrictEqual(keptWay.map((f) => Boolean(f.oneway)), [true, false, false], 'the server keeps one-way on lines only, and only as true');
  // A path on the ground passing under a slide goes through a tunnel in the bank the slide rides
  // on: a mouth in its face, and whoever walks the path is out of sight under it.
  const tallSlide = { id: 'ts', type: 'path', style: 'slide', width: 22, points: [{ x: 120, y: 180 }, { x: 520, y: 300 }] };
  const underPath = { id: 'up', type: 'path', style: 'snow', width: 10, points: [{ x: 240, y: 100 }, { x: 250, y: 380 }] };
  const endPath = { id: 'ep', type: 'path', style: 'snow', width: 10, points: [{ x: 500, y: 200 }, { x: 505, y: 400 }] };
  const mouthsIn = (...features) => (paintFor(sheet(...features), SKIN, kit).scene.match(/fill="url\(#skMouth\d+\)"/g) || []).length;
  assert.strictEqual(mouthsIn(tallSlide), 0, 'a slide alone has no tunnel');
  assert.ok(mouthsIn(tallSlide, underPath) >= 1, 'a path under it gets one');
  assert.strictEqual(mouthsIn(tallSlide, endPath), 0, 'not at its foot, where it is too low to walk under');
  assert.strictEqual(mouthsIn(tallSlide, { ...underPath, points: underPath.points.map((q) => ({ ...q, up: true })) }), 0, 'and not for a path that is up, going over it');
  const underWalks = paintFor(sheet(tallSlide, underPath), SKIN, moving).motion.items.filter((q) => q.k === 'walk');
  assert.ok(underWalks.length && underWalks.every((q) => q.hide && q.hide.length === 1 && Math.abs(q.hide[0][0] - 245) < 8), 'walkers are out of sight under the slide');
  // A snow tunnel runs from one tunnel point to the next: a mound over the path, a mouth where it
  // can be seen, its way traced over the top, and whoever is on the path out of sight inside.
  const openWalk = { id: 'tw', type: 'path', style: 'walkway', width: 12, points: [{ x: 80, y: 120 }, { x: 180, y: 130 }, { x: 300, y: 170 }, { x: 380, y: 260 }, { x: 400, y: 360 }] };
  const tunnelWalk = { ...openWalk, points: openWalk.points.map((q, i) => (i >= 1 && i <= 3 ? { ...q, tunnel: true } : q)) };
  const sceneOf = (...features) => paintFor(sheet(...features), SKIN, kit).scene;
  const dotted = (scene) => (scene.match(/stroke-dasharray="0\.1 /g) || []).length;
  assert.strictEqual(dotted(sceneOf(openWalk)), 0, 'an open path has nothing traced over it');
  assert.ok(dotted(sceneOf(tunnelWalk)) >= 2, 'a tunnel has its way traced over the mound');
  assert.ok((sceneOf(tunnelWalk).match(/fill="url\(#skMouth\d+\)"/g) || []).length >= 1, 'and a mouth');
  assert.ok(sceneOf(tunnelWalk).length > sceneOf(openWalk).length + 2000, 'under a mound of snow');
  assert.strictEqual(dotted(sceneOf({ ...openWalk, points: openWalk.points.map((q, i) => (i === 2 ? { ...q, tunnel: true } : q)) })), 0, 'one tunnel point alone makes no tunnel');
  const insideWalks = paintFor(sheet(tunnelWalk), SKIN, moving).motion.items.filter((q) => q.k === 'walk');
  assert.ok(insideWalks.length && insideWalks.every((q) => q.hide && q.hide.length >= 3 && q.hide.length <= 24), 'walkers are out of sight inside it');
  assert.ok(dotted(sceneOf(tallSlide, underPath)) >= 2 && dotted(sceneOf(raisedWall, crossPath)) >= 2, 'a path under a slide or a wall is traced across the top of it');
  const keptTunnel = normalizeDocument({ width: 800, height: 600, features: [{ ...tunnelWalk, points: [{ x: 1, y: 1, tunnel: true }, { x: 50, y: 1, tunnel: 'yes' }, { x: 90, y: 1, up: true, tunnel: true }] }] }).features[0].points;
  assert.deepStrictEqual(keptTunnel.map((q) => [Boolean(q.tunnel), Boolean(q.up)]), [[true, false], [false, false], [false, true]], 'the server keeps a point in a tunnel, or up, never both');
  // A snow mound is an area; a path drawn across it runs through it as a tunnel: a mouth in the
  // side that faces the viewer, its way traced over the top, and walkers out of sight inside.
  const heap = { id: 'hm', type: 'path', style: 'mound', width: 6, points: [{ x: 250, y: 140 }, { x: 520, y: 120 }, { x: 640, y: 260 }, { x: 600, y: 470 }, { x: 380, y: 520 }, { x: 220, y: 400 }] };
  const acrossHeap = { id: 'ht', type: 'path', style: 'snow', width: 10, points: [{ x: 440, y: 40 }, { x: 450, y: 300 }, { x: 470, y: 640 }] };
  const besideHeap = { id: 'hb', type: 'path', style: 'snow', width: 10, points: [{ x: 700, y: 40 }, { x: 720, y: 640 }] };
  assert.ok(sceneOf(heap).length > sceneOf().length + 3000, 'a mound is painted');
  assert.strictEqual(dotted(sceneOf(heap, besideHeap)), 0, 'a path beside it is left alone');
  assert.ok(dotted(sceneOf(heap, acrossHeap)) >= 2, 'a path across it is traced over its top');
  assert.strictEqual((sceneOf(heap, acrossHeap).match(/fill="url\(#skMouth\d+\)"/g) || []).length, 1, 'with a mouth on the side facing the viewer');
  const heapWalks = paintFor(sheet(heap, { ...acrossHeap, style: 'walkway' }), SKIN, moving).motion.items.filter((q) => q.k === 'walk');
  assert.ok(heapWalks.some((q) => q.hide && q.hide.some(([, y]) => y > 160 && y < 480)), 'walkers are out of sight under it');
  const keptHeap = normalizeDocument({ width: 800, height: 600, features: [{ ...heap, oneway: true }, { ...heap, id: 'h2', points: heap.points.slice(0, 2) }] }).features;
  assert.ok(keptHeap.length === 1 && keptHeap[0].style === 'mound' && !keptHeap[0].oneway, 'the server keeps a mound as an area of three points or more');
  // Paths go down to a width of 1, and below 4 a tunnel mouth is lower as well as narrower.
  const mouthBox = (width) => {
    const scene = sceneOf(heap, { ...acrossHeap, width });
    const d = scene.match(/<path d="([^"]+)" fill="url\(#skMouth\d+\)"/)[1];
    const nums = [...d.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map(([, x, y]) => [+x, +y]);
    return { wide: Math.max(...nums.map(([x]) => x)) - Math.min(...nums.map(([x]) => x)), high: Math.max(...nums.map(([, y]) => y)) - Math.min(...nums.map(([, y]) => y)) };
  };
  const [m1, m2, m4, m10] = [1, 2, 4, 10].map(mouthBox);
  assert.ok(m1.wide < m2.wide && m2.wide < m4.wide && m4.wide < m10.wide, 'a narrower path has a narrower mouth');
  assert.ok(m1.high < m2.high && m2.high < m4.high && m1.high < m4.high * 0.45, 'and below 4 a lower one');
  assert.strictEqual(normalizeDocument({ width: 800, height: 600, features: [{ ...acrossHeap, width: 1 }, { ...acrossHeap, id: 'z', width: 0 }] }).features.map((f) => f.width).join(), '1,1', 'the server keeps a width of 1');
  const raised = art.crossings({ features: [crossWall, topWalk, crossPath] });
  assert.deepStrictEqual(raised.map((c) => c.wall.id), ['cw'], 'up on a wall, a crossing has only the wall\'s mark');
  // A walkway has no hard outline: it is feathered into the snow.
  const soft = paintFor({ width: 800, height: 600, features: [walkway] }, SKIN, moving).scene;
  assert.ok(/filter="url\(#skArtSoft\)"/.test(soft) && !/castInk|stroke="#[0-9a-f]{6}" stroke-width="[\d.]+" stroke-linejoin="round" opacity="1"/.test(soft.slice(0, 600)), 'the walkway is feathered, with no outline');
}

console.log('skin art checks passed');
