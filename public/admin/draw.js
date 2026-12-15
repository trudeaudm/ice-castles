/* global window, document, fetch, requestAnimationFrame */

/**
 * Park drawing. One document per location. Reference images are tracing
 * guide and is left out of the picture guests download.
 */
const ParkDraw = (() => {
  const STAMPS = [
    ['turret', 'Turret'],
    ['tower', 'Spire'],
    ['tower2', 'Spire 2'],
    ['fir1', 'Fir'],
    ['fir2', 'Fir 2'],
    ['fir3', 'Small'],
    ['hut', 'Hut'],
    ['lamp', 'Lamp'],
    ['wall', 'Wall'],
    ['sleigh', 'Sleigh'],
    ['firepit', 'Fire pit'],
    ['fountain', 'Fountain'],
    ['throne', 'Ice throne'],
    ['icebar', 'Ice bar'],
  ];
  // What to know about a stamp that is more than a picture.
  const STAMP_TIP = {
    sleigh: 'A horse and sleigh. Rotation 180 turns it to face left. Put a Hut beside it for the station.',
    firepit: 'A fire pit with log benches. It glows in the Skin tab.',
    fountain: 'An ice fountain. In the Skin tab it throws water into a basin and glows in the castle lights.',
    throne: 'An ice throne for photos. The Skin tab carves it from the castle ice and lights it up. It always faces forward.',
    icebar: 'An ice bar: a counter and a back bar of bottles carved from ice, with stools and someone serving. It always faces forward.',
    hut: 'A building. Pick what it is under Building: Auto lets the Skin tab choose, and Cocoa cabin, Tavern and Snack wagon are places to eat and drink.',
  };
  const STAMP_LABEL = Object.fromEntries(STAMPS);
  STAMP_LABEL.keep = 'Castle';
  // How the Skin tab's hand-painted art paints a hut. '' leaves the choice to the skin.
  const HUT_LOOKS = [
    ['', 'Auto'],
    ['cabin', 'Log cabin'],
    ['lodge', 'Lodge'],
    ['stall', 'Stall'],
    ['booth', 'Shed'],
    ['aframe', 'A-frame'],
    ['yurt', 'Yurt'],
    ['cocoa', 'Cocoa cabin'],
    ['tavern', 'Tavern'],
    ['wagon', 'Snack wagon'],
  ];
  const HUT_LOOK_LABEL = Object.fromEntries(HUT_LOOKS);
  const STYLE_LABEL = { ground: 'Snow ground', snow: 'Snow path', walkway: 'Snow walkway', sleighway: 'Sleigh trail', boardwalk: 'Boardwalk', bridge: 'Bridge', wall: 'Castle wall', tubing: 'Tubing hill', slide: 'Ice slide', parking: 'Parking lot', mound: 'Snow mound', fence: 'Fence', river: 'Ice river', arch: 'Grand arch' };
  // Paths that come in more than one kind. The first of each is what a new one starts as.
  const PATH_LOOKS = {
    slide: [['single', 'Single lane'], ['double', 'Double lane'], ['single-covered', 'Single, covered'], ['double-covered', 'Double, covered']],
    parking: [['sleighs', 'Sleigh yard'], ['pond', 'Frozen pond'], ['crystals', 'Crystal garden']],
    fence: [['rope', 'Rope and post'], ['palisade', 'Palisade'], ['rail', 'Split rail']],
  };
  const PATH_LOOK_TITLE = { slide: 'Slide', parking: 'Painted as', fence: 'Fence' };
  const pathLook = (feature) => {
    const looks = PATH_LOOKS[feature?.style];
    if (!looks) return null;
    return looks.find(([id]) => id === feature.look) || looks[0];
  };
  const STAMP_R = { fir1: 44, fir2: 38, fir3: 26, hut: 50, lamp: 39, tower: 55, tower2: 55, turret: 48, keep: 110, wall: 55, sleigh: 58, firepit: 30, fountain: 46, throne: 48, icebar: 64 };
  const STAMP_SIZE = {
    fir1: [71.6, 88],
    fir2: [74.3, 72],
    fir3: [41.4, 52],
    hut: [100, 97.9],
    lamp: [62.2, 78],
    tower: [62.8, 110],
    tower2: [51.9, 110],
    turret: [96, 83.3],
    keep: [168, 150],
    wall: [110, 68.9],
    sleigh: [120, 70],
    firepit: [60, 56],
    fountain: [90, 84],
    throne: [74, 92],
    icebar: [124, 86],
  };
  const WALL_PAINT = {
    ink: '#2c241f',
    ice: '#7ec4ee',
    snow: '#f7fbff',
    flute: '#e7f7ff',
    spot: '#d5e9f4',
    mouthDeep: '#16324c',
    mouthLit: '#3e6d8f',
    shadow: '#06101c',
    shadowOpacity: 0.16,
  };
  const PATH_WIDTH = 6;
  const WALL_WIDTH = 11;
  const TUBING_WIDTH = 90;
  const SLIDE_WIDTH = 12;
  const RIVER_WIDTH = 44;
  const ARCH_WIDTH = 28;
  const WALKWAY_WIDTH = 14;
  const SLEIGH_WIDTH = 16;
  const ISLAND_CURVES = [
    { c: [520, 140], e: [820, 170] },
    { c: [1030, 192], e: [1220, 156] },
    { c: [1470, 110], e: [1620, 246] },
    { c: [1770, 374], e: [1716, 576] },
    { c: [1664, 772], e: [1476, 876] },
    { c: [1286, 980], e: [1006, 998] },
    { c: [706, 1018], e: [446, 964] },
    { c: [186, 910], e: [110, 734] },
    { c: [34, 558], e: [134, 404] },
    { c: [228, 258], e: [300, 250] },
  ];

  const DEFS = `
    <linearGradient id="sky" x1="0" y1="0" x2="0.25" y2="1">
      <stop offset="0" stop-color="#071528"/><stop offset="1" stop-color="#040d1b"/>
    </linearGradient>
    <linearGradient id="snow" x1="0.1" y1="0" x2="0.8" y2="1">
      <stop offset="0" stop-color="#4a749f"/><stop offset="0.5" stop-color="#3a6089"/><stop offset="1" stop-color="#2b4b6e"/>
    </linearGradient>
    <linearGradient id="trail" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f2ddb4"/><stop offset="1" stop-color="#d9be8d"/>
    </linearGradient>
    <linearGradient id="iceFace" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0" stop-color="#eaf9ff"/><stop offset="1" stop-color="#9fd8f2"/>
    </linearGradient>
    <linearGradient id="iceSide" x1="0" y1="0" x2="0.6" y2="1">
      <stop offset="0" stop-color="#8ec9e8"/><stop offset="1" stop-color="#5b9ec4"/>
    </linearGradient>
    <radialGradient id="lampGlow"><stop offset="0" stop-color="#ffc978" stop-opacity=".55"/><stop offset="1" stop-color="#ffc978" stop-opacity="0"/></radialGradient>
    <filter id="soft" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="9"/></filter>
    <g id="fir1">${stampImage('fir1')}</g>
    <g id="fir2">${stampImage('fir2')}</g>
    <g id="fir3">${stampImage('fir3')}</g>
    <g id="hut">${stampImage('hut')}</g>
    <g id="lamp">${stampImage('lamp')}</g>
    <g id="tower">${stampImage('tower')}</g>
    <g id="tower2">${stampImage('tower2')}</g>
    <g id="turret">${stampImage('turret')}</g>
    <g id="keep">
      <ellipse cx="0" cy="48" rx="84" ry="14" fill="#071422" opacity=".25"/>
      <use href="#tower" xlink:href="#tower" transform="translate(0 -16) scale(0.82)"/>
      <path d="M-62 18 L64 10 L60 36 L-58 42 Z" fill="url(#iceSide)" stroke="#2f6f95" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M-66 6 L68 -2 L64 18 L-62 24 Z" fill="url(#iceFace)" stroke="#2f6f95" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M-60 26 L62 18" fill="none" stroke="#eaf9ff" stroke-width="1.1" opacity=".4"/>
      <use href="#tower" xlink:href="#tower" transform="translate(-52 14) scale(0.46)"/>
      <use href="#tower" xlink:href="#tower" transform="translate(56 16) scale(0.4)"/>
    </g>
    <g id="wall">${stampImage('wall')}</g>
    <g id="sleigh" stroke="#2c241f" stroke-linejoin="round" stroke-linecap="round">
      <path d="M-54 29H-6Q6 29 5 17" fill="none" stroke-width="7"/>
      <path d="M-54 29H-6Q6 29 5 17" fill="none" stroke="#c9a04a" stroke-width="3.5"/>
      <path d="M-4 15L15 8" fill="none" stroke-width="3"/>
      <path d="M-50 23Q-55 3 -41 1L-37 13L-14 13Q-7 11 -4 -1L1 1Q-1 18 -9 23Z" fill="#b3342c" stroke-width="3"/>
      <path d="M18 15L15 29M23 16L25 29M37 16L34 29M42 15L45 29" fill="none" stroke-width="5"/>
      <path d="M13 0Q27 -5 40 0L47 -14Q52 -20 57 -16L61 -9Q58 -5 53 -8L46 6Q45 17 40 16Q27 20 15 16Q10 9 13 0Z" fill="#7a4b2e" stroke-width="3"/>
    </g>
    <g id="firepit" stroke="#2c241f" stroke-width="2.5" stroke-linejoin="round">
      <ellipse cx="0" cy="13" rx="25" ry="13" fill="#7d8494"/>
      <ellipse cx="0" cy="11" rx="16" ry="7.5" fill="#3a2a22"/>
      <path d="M-10 11Q-14 -8 2 -25Q15 -6 10 11Z" fill="#f0732e"/>
      <path d="M-4 11Q-7 -1 2 -10Q9 1 5 11Z" fill="#ffc94d" stroke="none"/>
    </g>
    <g id="fountain" stroke="#2c241f" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">
      <ellipse cx="0" cy="22" rx="42" ry="17" fill="#dff3ff"/>
      <ellipse cx="0" cy="20" rx="33" ry="12" fill="#6fc3ee"/>
      <path d="M-9 21V-4H9V21Z" fill="#dff3ff"/>
      <ellipse cx="0" cy="-6" rx="17" ry="6.5" fill="#bfe9ff"/>
      <path d="M0 -8Q-25 -36 -26 16M0 -8Q25 -36 26 16M0 -8Q-12 -32 -13 21M0 -8Q12 -32 13 21" fill="none" stroke="#1f7fb8" stroke-width="2"/>
      <path d="M0 -7Q-5 -30 0 -38Q5 -30 0 -7Z" fill="#ffffff"/>
    </g>
    <g id="throne" stroke="#2c241f" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">
      <ellipse cx="0" cy="30" rx="35" ry="14" fill="#dff3ff"/>
      <path d="M-21 24Q-21 -6 -24 -16Q-24 -30 -15 -30Q-9 -30 -8 -22Q-8 -44 0 -44Q8 -44 8 -22Q9 -30 15 -30Q24 -30 24 -16Q21 -6 21 24Z" fill="#bfe9ff"/>
      <path d="M-17 12H17V34H-17Z" fill="#dff3ff"/>
      <path d="M-17 12H17V20H-17Z" fill="#ffffff"/>
      <path d="M-27 2Q-27 -4 -21.5 -4Q-16 -4 -16 2V36H-27Z" fill="#dff3ff"/>
      <path d="M16 2Q16 -4 21.5 -4Q27 -4 27 2V36H16Z" fill="#dff3ff"/>
      <path d="M0 -19L2.4 -12.4L9 -10L2.4 -7.6L0 -1L-2.4 -7.6L-9 -10L-2.4 -12.4Z" fill="#ffffff" stroke-width="1.4"/>
    </g>
    <g id="icebar" stroke="#2c241f" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">
      <path d="M-50 8V-20H-21Q-21 -40 0 -40Q21 -40 21 -20H50V8Z" fill="#bfe9ff"/>
      <path d="M-43 -15H43V-3H-43Z" fill="#2b5f8f" stroke-width="1.4"/>
      <g stroke-width="1"><path d="M-38 -3V-12H-33V-3Z" fill="#ff5fa2"/><path d="M-27 -3V-13H-22V-3Z" fill="#49c98b"/><path d="M-16 -3V-11H-11V-3Z" fill="#f2b631"/><path d="M-5 -3V-13H0V-3Z" fill="#7a5cff"/><path d="M6 -3V-12H11V-3Z" fill="#ff7a45"/><path d="M17 -3V-13H22V-3Z" fill="#2fb6ea"/><path d="M28 -3V-11H33V-3Z" fill="#e8425a"/></g>
      <path d="M-8 -34H8L0 -26ZM0 -26V-21" fill="#ff5fa2" stroke-width="1.6"/>
      <path d="M-55 20H55V38H-55Z" fill="#dff3ff"/>
      <path d="M-58 11H58V20H-58Z" fill="#ffffff"/>
      <path d="M-36 20V38M-12 20V38M12 20V38M36 20V38" stroke-width="1.2" stroke="#6fb3dd"/>
    </g>
  `;

  /** The same hint for fingers: taps for clicks, a pinch for the scroll wheel, and how to move around. */
  function touchWords(key, text) {
    const said = text
      .replace(/Double-click/g, 'Double-tap')
      .replace(/double-click/g, 'double-tap')
      .replace(/\bClick/g, 'Tap')
      .replace(/\bclick/g, 'tap')
      .replace('Scroll to zoom', 'Pinch to zoom')
      .replace('Delete removes it', 'The Delete button removes it')
      .replace(/, then Delete to remove it/g, ', then the Delete button to remove it');
    if (key === 'pan') return said;
    if (key === 'select') return 'Tap a path or stamp to pick it, then drag it. Drag anywhere else to move around, and pinch to zoom.';
    return `${said} Drag to move around, and pinch to zoom.`;
  }

  const HINTS = {
    pan: 'Drag to move around. Scroll to zoom.',
    select: 'Click a path or stamp, then drag it. Delete removes it. Level sets the picked point (or the whole path) on the ground or the upper level: upper paths are raised, and ground paths pass under a raised wall through a snow tunnel. Click a round crossing mark to change how two things cross there.',
    points: 'Drag a point to move it. Click a point, then Delete to remove it. Drag the line to move the whole path.',
    wallOpen: 'Drag a point to move it. Click a point, then Delete to remove it. Click the wall again to open or close a tunnel.',
    path: 'Click to add points. Double-click or Finish path when the line is done.',
    walkway: 'Click along where guests can walk. Double-click to finish. A snow walkway is painted over everything it crosses, castle walls included, and people walk it back and forth on the guest map.',
    sleighway: 'Click along the sleigh ride. Double-click to finish. It looks like packed snow, and horse-drawn sleighs drive it on the guest map: there and back, or round and round if it ends where it starts.',
    ground: 'Click around the snow. Double-click to close the shape. Opacity fades this base layer.',
    wall: 'Click along the wall. The pale band is the top of the ice, and the blue face hangs toward the bottom of the map. Double-click to finish.',
    tubing: 'Click at the top of the hill, then down the slope to the bottom. The arrows point downhill. Width is the whole hill from side to side. Double-click to finish.',
    slide: 'Click where riders start, then along the slide to where they come out. The arrows point downhill. Width is the whole slide. Double-click to finish.',
    parking: 'Click around the lot. Double-click to close the shape. A sleigh yard is fenced, and its way in is the side between the first two points you click, marked in yellow. The Skin tab never paints it as a car park.',
    mound: 'Click around the snow mound. Double-click to close the shape. Any path drawn across it runs through it as a snow tunnel, with a mouth where it goes in and comes out.',
    lot: 'Drag a point to move it. Click a point, then Delete to remove it. The yellow mark is the way in to a sleigh yard: Move way in steps it round to the next side.',
    fence: 'Click along the fence line. Double-click to finish. Width sets how big the fence stands.',
    arch: 'Click where each pillar stands. A great arch of ice spans between every two pillars, so three clicks make two arches. Double-click to finish. Width is how thick the pillars are, and thicker ones stand taller.',
    river: 'Click along the river. Double-click to finish. Width is the ice from bank to bank. Its ends taper away, so run one past the edge of the snow to carry it off the map. Paths, boardwalks and bridges that cross it are painted on top.',
    stamp: 'Click the map to place the chosen stamp. Drag it with Select.',
    reference: 'Drag the image until it lines up, then lock it. Tick the images to show under Reference images. Publish leaves them all out.',
    noReference: 'Add a reference image, or pick one under Reference images, to line it up.',
  };

  const $ = (id) => document.getElementById(id);
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const num = (value, fallback = 0) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  };
  const r1 = (value) => Math.round(num(value) * 10) / 10;

  let deps = null;
  let doc = null;
  let currentId = null;
  // Which map of the park is open, whose it is, the park's other maps, and what guests are looking at.
  let mapId = 'park';
  let mapMeta = null;
  let mapList = [];
  let live = null;
  // A map that belongs to someone else can be looked at, never changed.
  const readOnly = () => !mapMeta?.can_edit;
  const mapQ = () => `map=${encodeURIComponent(mapId)}`;
  // The pictures for the reference images, fetched when each is first shown.
  let refBlobs = new Map();
  // The reference image being lined up.
  let refId = null;
  let tool = 'pan';
  let stampKind = 'turret';
  let selectedId = null;
  let vertexIndex = null;
  let draft = [];
  let undo = [];
  let pointer = null;
  let view = { x: 0, y: 0, z: 0.4 };
  let rev = 0;
  let saveTimer = null;
  let saveChain = Promise.resolve();
  let fittedFor = null;
  let syncing = false;
  let idSeq = 1;

  const stage = $('drawStage');
  const viewport = $('drawViewport');
  const svg = $('drawSvg');

  /* ------------------------------ touch gestures ----------------------------- */

  // How far a finger may wander and still be a tap, in screen pixels.
  const TAP_SLOP = 9;
  // Whether the last thing to touch the stage was a finger. It picks the wording of the hints.
  let touchInput = Boolean(window.matchMedia?.('(pointer: coarse)').matches);
  let lastTap = null;

  /**
   * The fingers on a stage. Two of them make a pinch: `move` says how far
   * apart they have come and where the point between them went, so the view
   * can zoom about that point and follow it.
   */
  function fingerTracker() {
    const down = new Map();
    let last = null;
    const read = () => {
      const [a, b] = [...down.values()];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, span: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
    };
    return {
      add(event) {
        down.set(event.pointerId, { x: event.clientX, y: event.clientY });
        last = down.size >= 2 ? read() : null;
        return down.size;
      },
      move(event) {
        if (!down.has(event.pointerId)) return null;
        down.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (down.size < 2) return null;
        const now = read();
        const step = last ? { scale: now.span / last.span, dx: now.x - last.x, dy: now.y - last.y, x: now.x, y: now.y } : null;
        last = now;
        return step;
      },
      remove(event) {
        down.delete(event.pointerId);
        last = down.size >= 2 ? read() : null;
        return down.size;
      },
      count: () => down.size,
    };
  }

  /** A view after one step of a pinch: what was under the fingers stays under them. */
  function pinched(at, step, rect, min, max) {
    const px = step.x - rect.left;
    const py = step.y - rect.top;
    const wx = (px - step.dx - at.x) / at.z;
    const wy = (py - step.dy - at.y) / at.z;
    const z = clamp(at.z * step.scale, min, max);
    return { x: px - wx * z, y: py - wy * z, z };
  }

  const fingers = fingerTracker();

  function nextId() {
    idSeq += 1;
    return `f${Date.now().toString(36)}${idSeq}`;
  }

  function selectedFeature() {
    return doc?.features?.find((f) => f.id === selectedId) || null;
  }

  function snapshot() {
    if (!doc) return;
    undo.push(JSON.stringify(doc));
    if (undo.length > 40) undo.shift();
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveChain = saveChain.then(() => saveNow()).catch((err) => {
        deps?.toast?.(err.message === 'unauthorized' ? 'Sign in again.' : 'Couldn’t save the drawing.', true);
      });
    }, 400);
  }

  function flush() {
    clearTimeout(saveTimer);
    saveChain = saveChain.then(() => saveNow());
    return saveChain;
  }

  async function saveNow() {
    if (!doc || !currentId || !deps || readOnly()) return;
    const id = currentId;
    const map = mapId;
    const sent = rev;
    const body = await deps.api(`/locations/${id}/map?${mapQ()}`, {
      method: 'PUT',
      body: JSON.stringify({ document: doc }),
    });
    if (id !== currentId || map !== mapId || sent !== rev) return;
    doc = body.document;
    mapMeta = body.map || mapMeta;
    render();
    deps.flashSaved?.('Saved');
  }

  // Crossing marks are drawn to suit the zoom, so once a zoom settles they are drawn again.
  let markZoom = null;
  let markTimer = 0;
  function applyView() {
    viewport.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.z})`;
    clearTimeout(markTimer);
    markTimer = setTimeout(() => {
      if (!doc || markZoom === null || Math.abs(view.z / markZoom - 1) < 0.15) return;
      render();
    }, 160);
  }

  function fit() {
    if (!doc || !stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 40) return;
    view.z = Math.min(rect.width / doc.width, rect.height / doc.height) * 0.94;
    view.x = (rect.width - doc.width * view.z) / 2;
    view.y = (rect.height - doc.height * view.z) / 2;
    applyView();
  }

  function toWorld(event) {
    const rect = stage.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left - view.x) / view.z,
      y: (event.clientY - rect.top - view.y) / view.z,
    };
  }

  function distToSeg(px, py, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy || 1;
    let t = ((px - a.x) * dx + (py - a.y) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
  }

  function pointInPoly(x, y, points) {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
      const xi = points[i].x;
      const yi = points[i].y;
      const xj = points[j].x;
      const yj = points[j].y;
      const crosses = (yi > y) !== (yj > y);
      const xCross = ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-9) + xi;
      if (crosses && x < xCross) inside = !inside;
    }
    return inside;
  }

  function hitFeature(x, y) {
    const hitOne = (feature) => {
      if (feature.type === 'stamp') {
        const radius = (STAMP_R[feature.kind] || 30) * feature.scale;
        return Math.hypot(x - feature.x, y - feature.y) <= radius;
      }
      if (feature.type !== 'path') return false;
      if (isArea(feature)) {
        if (pointInPoly(x, y, feature.points)) return true;
        for (let p = 0; p < feature.points.length; p += 1) {
          const next = feature.points[(p + 1) % feature.points.length];
          if (distToSeg(x, y, feature.points[p], next) <= 14) return true;
        }
        return false;
      }
      const pad = feature.style === 'wall' ? Math.max(12, feature.width * 0.65) : 8;
      const limit = feature.width / 2 + pad;
      for (let p = 1; p < feature.points.length; p += 1) {
        if (distToSeg(x, y, feature.points[p - 1], feature.points[p]) <= limit) return true;
      }
      return false;
    };
    for (let pass = 0; pass < 2; pass += 1) {
      for (let i = doc.features.length - 1; i >= 0; i -= 1) {
        const feature = doc.features[i];
        if (isArea(feature) !== (pass === 1)) continue;
        if (hitOne(feature)) return feature;
      }
    }
    return null;
  }

  function pathD(points) {
    return points.map((p, i) => `${i ? 'L' : 'M'}${r1(p.x)} ${r1(p.y)}`).join(' ');
  }

  function polyLength(points) {
    let total = 0;
    for (let i = 1; i < points.length; i += 1) {
      total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    }
    return total;
  }

  function pointAlong(points, dist) {
    let remain = Math.max(0, dist);
    for (let i = 1; i < points.length; i += 1) {
      const a = points[i - 1];
      const b = points[i];
      const seg = Math.hypot(b.x - a.x, b.y - a.y);
      if (seg < 0.001) continue;
      if (remain <= seg) {
        const tx = (b.x - a.x) / seg;
        const ty = (b.y - a.y) / seg;
        const t = remain / seg;
        return {
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          tx,
          ty,
          nx: -ty,
          ny: tx,
          d: dist,
        };
      }
      remain -= seg;
    }
    const a = points[points.length - 2];
    const b = points[points.length - 1];
    const seg = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const tx = (b.x - a.x) / seg;
    const ty = (b.y - a.y) / seg;
    return { x: b.x, y: b.y, tx, ty, nx: -ty, ny: tx, d: dist };
  }

  function roundCorners(points, radius) {
    if (points.length < 3) return points;
    const out = [points[0]];
    for (let i = 1; i < points.length - 1; i += 1) {
      const prev = points[i - 1];
      const curr = points[i];
      const next = points[i + 1];
      const inLen = Math.hypot(curr.x - prev.x, curr.y - prev.y);
      const outLen = Math.hypot(next.x - curr.x, next.y - curr.y);
      const cut = Math.min(radius, inLen * 0.46, outLen * 0.46);
      if (cut < 6 || inLen < 1 || outLen < 1) {
        out.push(curr);
        continue;
      }
      const inX = (curr.x - prev.x) / inLen;
      const inY = (curr.y - prev.y) / inLen;
      const outX = (next.x - curr.x) / outLen;
      const outY = (next.y - curr.y) / outLen;
      const start = { x: curr.x - inX * cut, y: curr.y - inY * cut };
      const end = { x: curr.x + outX * cut, y: curr.y + outY * cut };
      const steps = 7;
      for (let s = 0; s <= steps; s += 1) {
        const t = s / steps;
        const u = 1 - t;
        out.push({
          x: u * u * start.x + 2 * u * t * curr.x + t * t * end.x,
          y: u * u * start.y + 2 * u * t * curr.y + t * t * end.y,
        });
      }
    }
    out.push(points[points.length - 1]);
    return out;
  }

  function roundCap(from, to, outward, radius) {
    const len = Math.hypot(outward.x, outward.y) || 1;
    const ox = outward.x / len;
    const oy = outward.y / len;
    const pts = [];
    const steps = 5;
    for (let i = 1; i < steps; i += 1) {
      const t = i / steps;
      const bulge = Math.sin(Math.PI * t) * radius;
      pts.push({
        x: from.x + (to.x - from.x) * t + ox * bulge,
        y: from.y + (to.y - from.y) * t + oy * bulge,
      });
    }
    return pts;
  }

  function ringPath(parts) {
    const pts = parts.flat();
    if (pts.length < 3) return '';
    return `${pathD(pts)} Z`;
  }

  function ribbonPath(railA, railB, outwardStart, outwardEnd) {
    const chord = Math.hypot(railA[0].x - railB[0].x, railA[0].y - railB[0].y);
    const capR = chord * 0.34;
    const endCap = roundCap(railA[railA.length - 1], railB[railB.length - 1], outwardEnd, capR);
    const startCap = roundCap(railB[0], railA[0], outwardStart, capR);
    return ringPath([railA, endCap, [...railB].reverse(), startCap]);
  }

  function closestAlong(points, x, y) {
    let best = null;
    let walked = 0;
    for (let i = 1; i < points.length; i += 1) {
      const a = points[i - 1];
      const b = points[i];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy || 1;
      const seg = Math.sqrt(len2);
      let t = ((x - a.x) * dx + (y - a.y) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const px = a.x + dx * t;
      const py = a.y + dy * t;
      const dist = Math.hypot(x - px, y - py);
      if (!best || dist < best.dist) best = { d: walked + seg * t, dist };
      walked += seg;
    }
    return best;
  }

  function tunnelMetrics(thick) {
    const faceH = Math.max(3, thick * 0.58);
    const mouthW = Math.max(thick * 2.4, 9);
    return { faceH, mouthW, span: mouthW * 0.55 };
  }

  function tunnelArch(cx, cy, ox, oy, radius) {
    const tx = oy;
    const ty = -ox;
    const x0 = cx - tx * radius;
    const y0 = cy - ty * radius;
    const x1 = cx + tx * radius;
    const y1 = cy + ty * radius;
    const r = r1(radius);
    const dome = `M${r1(x0)} ${r1(y0)} A${r} ${r} 0 0 1 ${r1(x1)} ${r1(y1)}`;
    return { dome, shape: `${dome} Z` };
  }

  function wallMarkup(feature, paint = WALL_PAINT) {
    const thick = Math.max(feature.width, 4);
    const rounded = roundCorners(feature.points, Math.max(8, thick * 0.65));
    const total = polyLength(rounded);
    if (total < 6 || rounded.length < 2) return '';
    const step = Math.max(4, Math.min(9, thick * 0.16));
    const raw = [];
    for (let d = 0; d <= total; d += step) raw.push(pointAlong(rounded, Math.min(d, total)));
    if (raw[raw.length - 1].d < total - 0.4) raw.push(pointAlong(rounded, total));
    const samples = raw.map((sample, index) => {
      const prev = raw[Math.max(0, index - 1)];
      const next = raw[Math.min(raw.length - 1, index + 1)];
      let nx = prev.nx + sample.nx + next.nx;
      let ny = prev.ny + sample.ny + next.ny;
      const mag = Math.hypot(nx, ny) || 1;
      nx /= mag;
      ny /= mag;
      return { ...sample, nx, ny };
    });

    const half = thick * 0.5;
    const { faceH, mouthW, span } = tunnelMetrics(thick);
    const left = samples.map((s) => ({ x: s.x + s.nx * half, y: s.y + s.ny * half }));
    const right = samples.map((s) => ({ x: s.x - s.nx * half, y: s.y - s.ny * half }));
    const rawLen = polyLength(feature.points) || 1;
    const tunnelPts = (feature.tunnels || []).map((dist, index) => ({
      at: pointAlong(rounded, (dist / rawLen) * total),
      dist: (dist / rawLen) * total,
      index,
    }));
    const sunkLeft = left.map((point) => ({ x: point.x, y: point.y + faceH }));
    const sunkRight = right.map((point) => ({ x: point.x, y: point.y + faceH }));
    const start = samples[0];
    const end = samples[samples.length - 1];
    const capStart = { x: -start.tx, y: -start.ty };
    const capEnd = { x: end.tx, y: end.ty };
    const snow = ribbonPath(left, right, capStart, capEnd);
    const ice = ribbonPath(sunkLeft, sunkRight, capStart, capEnd);
    const arches = tunnelPts.map((tunnel) => {
      let best = 0;
      for (let i = 1; i < samples.length; i += 1) {
        if (Math.abs(samples[i].d - tunnel.dist) < Math.abs(samples[best].d - tunnel.dist)) best = i;
      }
      const sample = samples[best];
      let ox = sample.nx;
      let oy = sample.ny;
      if (oy < 0) {
        ox = -ox;
        oy = -oy;
      }
      const mag = Math.hypot(ox, oy) || 1;
      ox /= mag;
      oy /= mag;
      const extra = faceH * oy;
      const radius = Math.max(half * 1.15, faceH * 0.9);
      const cx = sample.x + ox * (half + extra);
      const cy = sample.y + oy * (half + extra);
      return {
        id: `tunnel-${feature.id || 'draft'}-${tunnel.index}`,
        cx,
        cy,
        radius,
        ox,
        oy,
        ...tunnelArch(cx, cy, ox, oy, radius),
      };
    });
    const clip = `wall-${feature.id || 'draft'}`;
    const { ink } = paint;
    const stroke = r1(Math.max(2.2, thick * 0.1));
    const flutes = [];
    const spots = [];
    const nearest = (dist) => samples.reduce((best, sample, index) => (
      Math.abs(sample.d - dist) < Math.abs(samples[best].d - dist) ? index : best
    ), 0);
    for (let dist = thick * 0.65; dist < total - thick * 0.3; dist += Math.max(14, thick * 0.7)) {
      if (tunnelPts.some((opening) => Math.abs(opening.dist - dist) < span)) continue;
      const index = nearest(dist);
      const low = left[index].y >= right[index].y ? left[index] : right[index];
      flutes.push(`<path d="M${r1(low.x)} ${r1(low.y)} L${r1(low.x)} ${r1(low.y + faceH)}" fill="none" stroke="${paint.flute}" stroke-width="${r1(Math.max(1.5, thick * 0.12))}" stroke-linecap="round" opacity="0.75"/>`);
    }
    for (let dist = thick * 0.85; dist < total - thick * 0.2; dist += Math.max(28, thick * 1.8)) {
      const index = nearest(dist);
      const midX = (left[index].x + right[index].x) / 2;
      const midY = (left[index].y + right[index].y) / 2;
      spots.push(`<ellipse cx="${r1(midX)}" cy="${r1(midY)}" rx="${r1(thick * 0.18)}" ry="${r1(Math.max(1.3, thick * 0.07))}" fill="${paint.spot}" opacity="0.5"/>`);
    }
    const shadow = pathD(samples.map((s) => ({ x: s.x, y: s.y + faceH + half * 0.35 })));
    const hole = `${clip}-hole`;
    const holes = arches.map((arch) => `<path d="${arch.shape}" fill="black"/>`).join('');
    const mouths = arches.map((arch) => `<linearGradient id="${arch.id}" gradientUnits="userSpaceOnUse" x1="${r1(arch.cx - arch.ox * arch.radius)}" y1="${r1(arch.cy - arch.oy * arch.radius)}" x2="${r1(arch.cx)}" y2="${r1(arch.cy)}">
        <stop offset="0" stop-color="${paint.mouthDeep}"/>
        <stop offset="1" stop-color="${paint.mouthLit}"/>
      </linearGradient>
      <path d="${arch.shape}" fill="url(#${arch.id})"/>`).join('');
    const lips = arches.map((arch) => `<path d="${arch.dome}" fill="none" stroke="${ink}" stroke-width="${stroke}" stroke-linecap="round"/>`).join('');

    return `<g>
      <defs>
        <clipPath id="${clip}"><path d="${snow}"/><path d="${ice}"/></clipPath>
        <mask id="${hole}" maskUnits="userSpaceOnUse">
          <rect x="-500" y="-500" width="4000" height="4000" fill="white"/>
          ${holes}
        </mask>
      </defs>
      <path d="${shadow}" fill="none" stroke="${paint.shadow}" stroke-width="${r1(thick * 0.45)}" stroke-linecap="round" opacity="${paint.shadowOpacity}" filter="url(#soft)"/>
      <g mask="url(#${hole})">
        <path d="${ice}" fill="${ink}" stroke="${ink}" stroke-width="${stroke}" stroke-linejoin="round" stroke-linecap="round"/>
        <path d="${snow}" fill="${ink}" stroke="${ink}" stroke-width="${stroke}" stroke-linejoin="round" stroke-linecap="round"/>
        <path d="${ice}" fill="${paint.ice}"/>
        <path d="${snow}" fill="${paint.snow}"/>
        <g clip-path="url(#${clip})">
          ${flutes.join('')}
          ${spots.join('')}
        </g>
      </g>
      <g clip-path="url(#${clip})">${mouths}</g>
      <g clip-path="url(#${clip})">${lips}</g>
    </g>`;
  }

  /** A tubing hill in the drawing: a pale slope with arrows pointing down it. */
  function tubingMarkup(feature) {
    const d = pathD(feature.points);
    const w = feature.width;
    const total = polyLength(feature.points);
    const a = clamp(w * 0.16, 5, 14);
    let arrows = '';
    for (let dist = Math.max(18, a * 2); dist < total - a; dist += Math.max(36, w * 0.5)) {
      const at = pointAlong(feature.points, dist);
      arrows += `M${r1(at.x - at.tx * a + at.nx * a)} ${r1(at.y - at.ty * a + at.ny * a)}L${r1(at.x + at.tx * a)} ${r1(at.y + at.ty * a)}L${r1(at.x - at.tx * a - at.nx * a)} ${r1(at.y - at.ty * a - at.ny * a)}`;
    }
    return `<g>
      <path d="${d}" fill="none" stroke="#2f5fae" stroke-width="${w + 8}" stroke-linejoin="round"/>
      <path d="${d}" fill="none" stroke="#eaf5ff" stroke-width="${w}" stroke-linejoin="round"/>
      <path d="${arrows}" fill="none" stroke="#2f5fae" stroke-width="${r1(Math.max(2, a * 0.3))}" stroke-linecap="round" stroke-linejoin="round"/>
    </g>`;
  }

  function pathMarkup(feature) {
    const d = pathD(feature.points);
    const w = feature.width;
    if (feature.style === 'ground') return groundShape(feature);
    if (feature.style === 'parking') return parkingShape(feature);
    if (feature.style === 'mound') return moundShape(feature);
    if (feature.style === 'slide') return slideShape(feature);
    if (feature.style === 'fence') return fenceShape(feature);
    if (feature.style === 'river') return riverShape(feature);
    if (feature.style === 'arch') return archShape(feature);
    if (feature.style === 'wall') return wallMarkup(feature);
    if (feature.style === 'tubing') return tubingMarkup(feature);
    if (feature.style === 'bridge') {
      return `<g>
        <path d="${d}" fill="none" stroke="#1c3348" stroke-width="${w + 16}" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="${d}" fill="none" stroke="#e7d3b0" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="${d}" fill="none" stroke="#8d6a4f" stroke-width="2" stroke-dasharray="10 16" stroke-linecap="butt"/>
      </g>`;
    }
    if (feature.style === 'walkway') {
      // Bright and dotted with footprints, so it stands out from the snow paths it may cross.
      return `<g>
        <path d="${d}" fill="none" stroke="#2f6fa8" stroke-width="${w + 6}" stroke-linecap="round" stroke-linejoin="round" opacity="0.55"/>
        <path d="${d}" fill="none" stroke="#ffffff" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="${d}" fill="none" stroke="#7fb3d9" stroke-width="2.4" stroke-dasharray="2 9" stroke-linecap="round"/>
      </g>`;
    }
    if (feature.style === 'sleighway') {
      return `<g>
        <path d="${d}" fill="none" stroke="#3a2415" stroke-width="${w + 10}" stroke-linecap="round" stroke-linejoin="round" opacity="0.35"/>
        <path d="${d}" fill="none" stroke="url(#trail)" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="${d}" fill="none" stroke="#b3342c" stroke-width="2.6" stroke-dasharray="8 26" stroke-linecap="round" opacity="0.7"/>
      </g>`;
    }
    if (feature.style === 'boardwalk') {
      return `<g>
        <path d="${d}" fill="none" stroke="#3a2415" stroke-width="${w + 8}" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="${d}" fill="none" stroke="#c4a574" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="${d}" fill="none" stroke="#6b4e32" stroke-width="2" stroke-dasharray="3 11"/>
      </g>`;
    }
    return `<g>
      <path d="${d}" fill="none" stroke="#3a2415" stroke-width="${w + 10}" stroke-linecap="round" stroke-linejoin="round" opacity="0.35"/>
      <path d="${d}" fill="none" stroke="url(#trail)" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="${d}" fill="none" stroke="#ffffff" stroke-width="3" stroke-dasharray="14 20" stroke-linecap="round" opacity="0.45"/>
    </g>`;
  }

  function stampMarkup(feature) {
    return `<use href="#${feature.kind}" xlink:href="#${feature.kind}" transform="translate(${r1(feature.x)} ${r1(feature.y)}) rotate(${r1(feature.rotation)}) scale(${r1(feature.scale)})"/>`;
  }

  function featureMarkup(feature, selected) {
    if (feature.type === 'stamp') {
      const mark = stampMarkup(feature);
      if (!selected) return mark;
      const radius = (STAMP_R[feature.kind] || 30) * feature.scale + 8;
      return `${mark}<circle cx="${r1(feature.x)}" cy="${r1(feature.y)}" r="${r1(radius)}" fill="none" stroke="#5df0cf" stroke-width="2" stroke-dasharray="5 4"/>`;
    }
    const body = pathMarkup(feature);
    if (!selected) return body;
    const d = `${pathD(feature.points)}${isArea(feature) ? ' Z' : ''}`;
    const halo = feature.style === 'wall' ? feature.width * 1.7 : isArea(feature) ? 16 : feature.width + 14;
    const handleR = 7 / Math.max(view.z, 0.05);
    const handleStroke = 1.6 / Math.max(view.z, 0.05);
    const handles = feature.points.map((point, index) => {
      const hot = index === vertexIndex;
      // A point on the upper level has a gold handle.
      return `<circle cx="${r1(point.x)}" cy="${r1(point.y)}" r="${r1(handleR)}" fill="${hot ? '#5df0cf' : point.up ? '#ffd24a' : point.tunnel ? '#7d8cff' : '#f7fbff'}" stroke="#16324c" stroke-width="${r1(handleStroke)}"/>`;
    }).join('');
    return `<path d="${d}" fill="none" stroke="#5df0cf" stroke-width="${r1(halo)}" stroke-linecap="round" stroke-linejoin="round" opacity="0.45"/>${body}${handles}`;
  }

  /** A closed shape, drawn as an outline: the snow ground or a parking lot. */
  function isArea(feature) {
    return feature?.type === 'path' && (feature.style === 'ground' || feature.style === 'parking' || feature.style === 'mound');
  }

  const areaStyle = (style) => style === 'ground' || style === 'parking' || style === 'mound';

  /**
   * A snow mound in the drawing: a pale heap you can see through, so the paths drawn across it,
   * which run through it as tunnels, stay easy to see and to pick.
   */
  function moundShape(feature) {
    const d = `${pathD(feature.points)} Z`;
    return `<g>
      <path d="${d}" fill="#c9b8ff" fill-opacity="0.3" stroke="#7d6bd6" stroke-width="4" stroke-dasharray="14 8" stroke-linejoin="round"/>
      <path d="${d}" fill="none" stroke="#ffffff" stroke-width="1.5" stroke-linejoin="round" opacity="0.8"/>
    </g>`;
  }

  /** A parking lot in the drawing: plainly a car park here, so the layout is easy to read. */
  function parkingShape(feature) {
    const d = `${pathD(feature.points)} Z`;
    const cx = feature.points.reduce((sum, p) => sum + p.x, 0) / feature.points.length;
    const cy = feature.points.reduce((sum, p) => sum + p.y, 0) / feature.points.length;
    return `<g>
      <path d="${d}" fill="#5d6f8a" fill-opacity="0.85" stroke="#f7fbff" stroke-width="3" stroke-dasharray="10 7" stroke-linejoin="round"/>
      <text x="${r1(cx)}" y="${r1(cy + 12)}" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="34" fill="#f7fbff">P</text>
    </g>`;
  }

  /**
   * Where the sleighs drive in to a sleigh yard: the middle of the side between
   * its first two points, marked with a bar across the gap and an arrow inward.
   * It is a guide for whoever is drawing, so it never goes into a published picture.
   */
  /* Where paths and slides cross castle walls, and which way each goes. */
  function crossingsOf(drawing) {
    const art = typeof ParkSkinArt !== 'undefined' ? ParkSkinArt : window.ParkSkinArt;
    try {
      return art?.crossings ? art.crossings(drawing) : [];
    } catch {
      return [];
    }
  }

  /**
   * A round mark on each crossing, for whoever is drawing: blue with an arch
   * where the path goes under the wall through a tunnel, gold with a bar where
   * it goes over. A ring marks one nobody has chosen yet.
   */
  function crossingMarks(drawing) {
    const z = Math.max(view.z, 0.05);
    markZoom = null;
    const r = 9 / z;
    const LOOK = { under: '#2f6fa8', over: '#ffd24a', through: '#e8f1fa', level: '#9db3c6' };
    return crossingsOf(drawing).map((c) => {
      let icon;
      if (c.mode === 'under') icon = `<path d="M${r1(c.x - r * 0.5)} ${r1(c.y + r * 0.45)}V${r1(c.y)}A${r1(r * 0.5)} ${r1(r * 0.5)} 0 0 1 ${r1(c.x + r * 0.5)} ${r1(c.y)}V${r1(c.y + r * 0.45)}" fill="none" stroke="#ffffff" stroke-width="${r1(2 / z)}" stroke-linecap="round"/>`;
      else if (c.mode === 'over') icon = `<path d="M${r1(c.x - r * 0.55)} ${r1(c.y)}H${r1(c.x + r * 0.55)}" stroke="#16324c" stroke-width="${r1(2.6 / z)}" stroke-linecap="round"/>`;
      // Through: the wall opens, two posts with a gap between.
      else if (c.mode === 'through') icon = `<path d="M${r1(c.x - r * 0.45)} ${r1(c.y - r * 0.45)}V${r1(c.y + r * 0.45)}M${r1(c.x + r * 0.45)} ${r1(c.y - r * 0.45)}V${r1(c.y + r * 0.45)}" stroke="#16324c" stroke-width="${r1(2.4 / z)}" stroke-linecap="round"/>`;
      else icon = `<circle cx="${r1(c.x)}" cy="${r1(c.y)}" r="${r1(r * 0.25)}" fill="#16324c"/>`;
      const ring = c.chosen ? `<circle cx="${r1(c.x)}" cy="${r1(c.y)}" r="${r1(r + 3 / z)}" fill="none" stroke="#ffffff" stroke-width="${r1(1.2 / z)}" stroke-dasharray="${r1(3 / z)} ${r1(2 / z)}"/>` : '';
      markZoom = z;
      return `<g class="drawCrossing">${ring}<circle cx="${r1(c.x)}" cy="${r1(c.y)}" r="${r1(r)}" fill="${LOOK[c.mode] || LOOK.level}" stroke="#16324c" stroke-width="${r1(1.6 / z)}"/>${icon}</g>`;
    }).join('');
  }

  /** A gold line along every stretch on the upper level, dashed where it ramps up or down. */
  // Lines that only ever run one way, downhill from their first point.
  const DOWNHILL = new Set(['slide', 'tubing']);

  /** Arrows along each one-way line, pointing the way traffic goes. */
  function flowMarks(drawing) {
    const z = Math.max(view.z, 0.05);
    const gap = 110 / z;
    const size = 7 / z;
    let marks = '';
    drawing.features.forEach((f) => {
      if (f.type !== 'path' || isArea(f) || !Array.isArray(f.points) || f.points.length < 2) return;
      // Slides and tubing hills draw their own arrows downhill.
      if (!f.oneway || DOWNHILL.has(f.style)) return;
      let next = gap * 0.5;
      let walked = 0;
      for (let i = 1; i < f.points.length; i += 1) {
        const a = f.points[i - 1];
        const b = f.points[i];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 0.01) continue;
        const tx = (b.x - a.x) / len;
        const ty = (b.y - a.y) / len;
        while (next <= walked + len) {
          const k = next - walked;
          const x = a.x + tx * k;
          const y = a.y + ty * k;
          const tip = `${r1(x + tx * size)} ${r1(y + ty * size)}`;
          marks += `M${r1(x - tx * size - ty * size)} ${r1(y - ty * size + tx * size)}L${tip}L${r1(x - tx * size + ty * size)} ${r1(y - ty * size - tx * size)}`;
          next += gap;
        }
        walked += len;
      }
    });
    if (!marks) return '';
    return `<path d="${marks}" fill="none" stroke="#0c1f3d" stroke-width="${r1(5 / z)}" stroke-linecap="round" stroke-linejoin="round" opacity="0.55"/>
      <path d="${marks}" fill="none" stroke="#7ff0c6" stroke-width="${r1(2.6 / z)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }

  // Lines that cannot run through a snow tunnel.
  const NO_TUNNEL = new Set(['wall', 'slide', 'tubing', 'fence', 'arch', 'bridge', 'river']);

  function levelMarks(drawing) {
    const z = Math.max(view.z, 0.05);
    let solid = '';
    let ramps = '';
    drawing.features.forEach((f) => {
      if (f.type !== 'path' || !Array.isArray(f.points) || !f.points.some((q) => q.up)) return;
      for (let i = 1; i < f.points.length; i += 1) {
        const a = f.points[i - 1];
        const b = f.points[i];
        if (!a.up && !b.up) continue;
        const seg = `M${r1(a.x)} ${r1(a.y)}L${r1(b.x)} ${r1(b.y)}`;
        if (a.up && b.up) solid += seg;
        else ramps += seg;
      }
    });
    // Stretches in a snow tunnel: a violet dashed line, from each tunnel point to the next.
    let under = '';
    drawing.features.forEach((f) => {
      if (f.type !== 'path' || !Array.isArray(f.points) || !f.points.some((q) => q.tunnel)) return;
      for (let i = 1; i < f.points.length; i += 1) {
        const a = f.points[i - 1];
        const b = f.points[i];
        if (a.tunnel && b.tunnel) under += `M${r1(a.x)} ${r1(a.y)}L${r1(b.x)} ${r1(b.y)}`;
      }
    });
    const tunnels = under ? `<path d="${under}" fill="none" stroke="#0c1f3d" stroke-width="${r1(6 / z)}" stroke-linecap="round" opacity="0.5"/>
      <path d="${under}" fill="none" stroke="#9aa6ff" stroke-width="${r1(3.4 / z)}" stroke-dasharray="${r1(2 / z)} ${r1(6 / z)}" stroke-linecap="round"/>` : '';
    if (!solid && !ramps) return tunnels;
    return `${tunnels}<path d="${solid}" fill="none" stroke="#ffd24a" stroke-width="${r1(3 / z)}" stroke-linecap="round" opacity="0.85"/>
      <path d="${ramps}" fill="none" stroke="#ffd24a" stroke-width="${r1(3 / z)}" stroke-dasharray="${r1(6 / z)} ${r1(5 / z)}" opacity="0.85"/>`;
  }

  /** The crossing mark under a point, if there is one. */
  function crossingAt(x, y, reach) {
    let best = null;
    crossingsOf(doc).forEach((c) => {
      const d = Math.hypot(c.x - x, c.y - y);
      if (d <= reach && (!best || d < best.d)) best = { ...c, d };
    });
    return best;
  }

  /**
   * Puts a stretch of a line, around a spot on its segment ending at point
   * `seg`, on the upper level or the ground. The first time, it adds points
   * either side of the spot (and a short ramp beyond), so only that stretch
   * changes; after that it moves the points already there.
   */
  function setLevelAround(feature, seg, x, y, up, reach) {
    const pts = feature.points;
    const near = pts.map((q, i) => [i, Math.hypot(q.x - x, q.y - y)]).filter(([, d]) => d <= reach + 2);
    if (near.length) {
      near.forEach(([i]) => {
        if (up) { pts[i].up = true; delete pts[i].tunnel; }
        else delete pts[i].up;
      });
      return;
    }
    const a = pts[seg - 1];
    const b = pts[seg];
    if (!a || !b) return;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const at = clamp(((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / len, 0, len);
    const RAMP = 16;
    const made = [];
    const add = (d, lift) => {
      if (d <= 2 || d >= len - 2) return;
      const q = { x: Math.round((a.x + ((b.x - a.x) * d) / len) * 10) / 10, y: Math.round((a.y + ((b.y - a.y) * d) / len) * 10) / 10 };
      if (lift) q.up = true;
      made.push([d, q]);
    };
    const base = (d) => Boolean(d / len < 0.5 ? a.up : b.up);
    add(at - reach - RAMP, base(at - reach - RAMP));
    add(at - reach, up);
    add(at + reach, up);
    add(at + reach + RAMP, base(at + reach + RAMP));
    // Where the stretch reaches an end of the segment, that end point changes instead.
    if (at - reach <= 2) {
      if (up) a.up = true;
      else delete a.up;
    }
    if (at + reach >= len - 2) {
      if (up) b.up = true;
      else delete b.up;
    }
    pts.splice(seg, 0, ...made.sort((m, n) => m[0] - n[0]).map((m) => m[1]));
  }

  /**
   * Steps a crossing on to the next way it can go, by changing the levels
   * right around it. Across a wall: through it on the ground, then under it
   * (the wall raised there, a tunnel), then over it (the path raised). Across
   * a walkway: meeting it, then over it, then under it.
   */
  function flipCrossing(c) {
    const isWall = c.wall.style === 'wall';
    const order = isWall ? ['through', 'under', 'over'] : ['level', 'over', 'under'];
    const mode = order[(order.indexOf(c.mode) + 1) % order.length];
    const wallReach = Math.max(10, c.path.width / 2 + 10);
    const pathReach = Math.max(12, (isWall ? Math.max(c.wall.width * 0.8, 3.4) : c.wall.width / 2) + 12);
    edit(() => {
      // An older choice for this crossing gives way to the levels.
      if (Array.isArray(doc.crossings)) {
        doc.crossings = doc.crossings.filter((q) => !(q.wall === c.wall.id && q.path === c.path.id && Math.hypot(q.x - c.x, q.y - c.y) < 30));
        if (!doc.crossings.length) delete doc.crossings;
      }
      const wallUp = mode === 'under';
      const pathUp = mode === 'over';
      // The path's points first: adding points to the wall moves its segment numbers, not the path's.
      setLevelAround(c.path, c.seg, c.x, c.y, pathUp, pathReach);
      setLevelAround(c.wall, c.wseg, c.x, c.y, wallUp, wallReach);
    });
    const what = c.path.style === 'slide' ? 'The slide' : 'The path';
    const SAY = isWall
      ? { through: `${what} goes through the wall, on the ground.`, under: `The wall is raised there: ${what.toLowerCase()} goes under it, through a snow tunnel.`, over: `${what} is raised there, over the wall.` }
      : { level: `${what} meets the walkway, on the ground.`, over: `${what} is raised there, over the walkway.`, under: `The walkway is raised there: ${what.toLowerCase()} goes under it.` };
    deps?.toast?.(SAY[mode]);
  }

  function wayIn(feature) {
    if (feature?.type !== 'path' || feature.style !== 'parking' || pathLook(feature)[0] !== 'sleighs' || feature.points.length < 2) return '';
    const [a, b] = feature.points;
    const side = Math.hypot(b.x - a.x, b.y - a.y);
    if (side < 1) return '';
    const cx = feature.points.reduce((sum, p) => sum + p.x, 0) / feature.points.length;
    const cy = feature.points.reduce((sum, p) => sum + p.y, 0) / feature.points.length;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const tx = (b.x - a.x) / side;
    const ty = (b.y - a.y) / side;
    // The arrow points to whichever side of the edge the lot lies on.
    const turn = (cx - mx) * -ty + (cy - my) * tx < 0 ? -1 : 1;
    const nx = -ty * turn;
    const ny = tx * turn;
    const half = Math.min(side * 0.4, side < 70 ? 15 : 30);
    const tip = 16;
    const bar = `<path d="M${r1(mx - tx * half)} ${r1(my - ty * half)}L${r1(mx + tx * half)} ${r1(my + ty * half)}" fill="none" stroke="#16324c" stroke-width="9" stroke-linecap="round"/>
      <path d="M${r1(mx - tx * half)} ${r1(my - ty * half)}L${r1(mx + tx * half)} ${r1(my + ty * half)}" fill="none" stroke="#ffd24a" stroke-width="5" stroke-linecap="round"/>`;
    // Until the shape has a third point there is no inside for the arrow to point at.
    if (feature.points.length < 3) return bar;
    return `${bar}
      <path d="M${r1(mx + nx * 5)} ${r1(my + ny * 5)}L${r1(mx + nx * (tip + 6))} ${r1(my + ny * (tip + 6))}M${r1(mx + nx * tip - tx * 6)} ${r1(my + ny * tip - ty * 6)}L${r1(mx + nx * (tip + 7))} ${r1(my + ny * (tip + 7))}L${r1(mx + nx * tip + tx * 6)} ${r1(my + ny * tip + ty * 6)}" fill="none" stroke="#ffd24a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
  }

  /** A grand arch in the drawing: a pillar at every point and a bow of ice between each pair. */
  function archShape(feature) {
    const w = feature.width;
    let bows = '';
    for (let i = 1; i < feature.points.length; i += 1) {
      const a = feature.points[i - 1];
      const b = feature.points[i];
      const span = Math.hypot(b.x - a.x, b.y - a.y);
      const lift = Math.min(span * 0.4, 30 + w);
      bows += `M${r1(a.x)} ${r1(a.y)}Q${r1((a.x + b.x) / 2)} ${r1((a.y + b.y) / 2 - lift * 2)} ${r1(b.x)} ${r1(b.y)}`;
    }
    const pillars = feature.points.map((p) => `<circle cx="${r1(p.x)}" cy="${r1(p.y)}" r="${r1(w / 2)}"/>`).join('');
    return `<g fill="none" stroke-linecap="round" stroke-linejoin="round">
      <path d="${pathD(feature.points)}" stroke="#2c241f" stroke-width="2" stroke-dasharray="5 5" opacity="0.5"/>
      <path d="${bows}" stroke="#2c241f" stroke-width="${r1(w * 0.5 + 4)}"/>
      <path d="${bows}" stroke="#bfe9ff" stroke-width="${r1(w * 0.5)}"/>
      <path d="${bows}" stroke="#ffffff" stroke-width="${r1(Math.max(1.5, w * 0.14))}" transform="translate(0 ${r1(-w * 0.12)})"/>
      <g fill="#7ec4ee" stroke="#2c241f" stroke-width="2.5">${pillars}</g>
      <g fill="#f7fbff" stroke="none">${feature.points.map((p) => `<circle cx="${r1(p.x)}" cy="${r1(p.y - w * 0.08)}" r="${r1(w * 0.3)}"/>`).join('')}</g>
    </g>`;
  }

  /** A frozen river in the drawing: a blue band between white banks, with streaks down its length. */
  function riverShape(feature) {
    const d = pathD(feature.points);
    const w = feature.width;
    return `<g fill="none" stroke-linecap="round" stroke-linejoin="round">
      <path d="${d}" stroke="#2b5f8f" stroke-width="${w + 9}"/>
      <path d="${d}" stroke="#f7fbff" stroke-width="${w + 6}"/>
      <path d="${d}" stroke="#58b4ea" stroke-width="${w}"/>
      <path d="${d}" stroke="#2f8fd0" stroke-width="${r1(w * 0.5)}" opacity="0.55"/>
      <path d="${d}" stroke="#eaf7ff" stroke-width="${r1(Math.max(1.4, w * 0.06))}" stroke-dasharray="${r1(w * 0.5)} ${r1(w * 0.36)}"/>
    </g>`;
  }

  const isRiver = (feature) => feature?.type === 'path' && feature.style === 'river';

  /** A fence in the drawing: posts along a line, drawn to show which kind it is. */
  function fenceShape(feature) {
    const d = pathD(feature.points);
    const w = feature.width;
    const look = pathLook(feature)[0];
    const total = polyLength(feature.points);
    if (look === 'palisade') {
      return `<g>
        <path d="${d}" fill="none" stroke="#2c241f" stroke-width="${w + 4}" stroke-linejoin="round" stroke-linecap="butt"/>
        <path d="${d}" fill="none" stroke="#a9794c" stroke-width="${w}" stroke-linejoin="round" stroke-dasharray="${r1(Math.max(3, w * 0.6))} 1.6"/>
      </g>`;
    }
    const gap = Math.max(14, w * 2.6);
    const count = Math.max(1, Math.round(total / gap));
    let posts = '';
    for (let i = 0; i <= count; i += 1) {
      const at = pointAlong(feature.points, (i / count) * total);
      posts += `<circle cx="${r1(at.x)}" cy="${r1(at.y)}" r="${r1(Math.max(2.4, w * 0.5))}"/>`;
    }
    const rails = look === 'rail'
      ? `<path d="${d}" fill="none" stroke="#2c241f" stroke-width="${r1(Math.max(4, w * 0.9))}" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#c9a36a" stroke-width="${r1(Math.max(1.6, w * 0.36))}" stroke-linejoin="round"/>`
      : `<path d="${d}" fill="none" stroke="#2c241f" stroke-width="2.6" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#e6c88a" stroke-width="1.2" stroke-linejoin="round" stroke-dasharray="4 3"/>`;
    return `<g>${rails}<g fill="#8a5a32" stroke="#2c241f" stroke-width="1.4">${posts}</g></g>`;
  }

  /** An ice slide in the drawing: a pale blue run with arrows pointing down it. */
  function slideShape(feature) {
    const d = pathD(feature.points);
    const w = feature.width;
    const look = pathLook(feature)[0];
    const total = polyLength(feature.points);
    const a = clamp(w * 0.3, 3, 8);
    let arrows = '';
    for (let dist = Math.max(10, a * 2); dist < total - a; dist += Math.max(20, w * 1.6)) {
      const at = pointAlong(feature.points, dist);
      arrows += `M${r1(at.x - at.tx * a + at.nx * a)} ${r1(at.y - at.ty * a + at.ny * a)}L${r1(at.x + at.tx * a)} ${r1(at.y + at.ty * a)}L${r1(at.x - at.tx * a - at.nx * a)} ${r1(at.y - at.ty * a - at.ny * a)}`;
    }
    return `<g>
      <path d="${d}" fill="none" stroke="#1f7fb8" stroke-width="${w + 5}" stroke-linejoin="round" stroke-linecap="round"/>
      <path d="${d}" fill="none" stroke="#bfe9ff" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>
      ${look.startsWith('double') ? `<path d="${d}" fill="none" stroke="#1f7fb8" stroke-width="1.4" stroke-linejoin="round"/>` : ''}
      ${look.endsWith('covered') ? `<path d="${d}" fill="none" stroke="#f7fbff" stroke-width="${r1(w * 0.7)}" stroke-dasharray="5 6" stroke-linejoin="round" opacity="0.85"/>` : ''}
      <path d="${arrows}" fill="none" stroke="#1f7fb8" stroke-width="${r1(Math.max(1.4, a * 0.34))}" stroke-linecap="round" stroke-linejoin="round"/>
    </g>`;
  }

  function isGround(feature) {
    return feature?.type === 'path' && feature.style === 'ground';
  }

  function islandPoints(width, height) {
    const sx = width / 2000;
    const sy = height / 1400;
    let x = 300;
    let y = 250;
    const points = [];
    ISLAND_CURVES.forEach((curve) => {
      for (let step = 0; step < 6; step += 1) {
        const t = step / 6;
        const u = 1 - t;
        points.push({
          x: (u * u * x + 2 * u * t * curve.c[0] + t * t * curve.e[0]) * sx,
          y: (u * u * y + 2 * u * t * curve.c[1] + t * t * curve.e[1]) * sy,
        });
      }
      x = curve.e[0];
      y = curve.e[1];
    });
    return points;
  }

  function groundShape(feature) {
    const d = `${pathD(feature.points)} Z`;
    const opacity = clamp(num(feature.opacity, 1), 0, 1);
    return `<g opacity="${opacity}">
      <path d="${d}" fill="#1a4a6e" transform="translate(6 8)" filter="url(#soft)" opacity="0.22"/>
      <path d="${d}" fill="#ffffff" stroke="#3d8ec4" stroke-width="5" stroke-linejoin="round"/>
    </g>`;
  }

  function skyMarkup() {
    // The page is already the ice sky. A painted backdrop becomes a hard
    // dark rectangle around the park once the picture is on that page.
    return '';
  }

  const references = () => doc?.references || [];
  const activeReference = () => references().find((ref) => ref.id === refId) || null;
  /** The image a newly opened drawing lines up first: the topmost one showing. */
  const topReference = () => references().slice().reverse().find((ref) => ref.visible) || references()[references().length - 1] || null;

  /**
   * Every reference image that is switched on, bottom to top. The one being
   * lined up is framed, and so is one whose picture has not arrived yet.
   */
  function referenceMarkup() {
    return references().map((ref) => {
      if (!ref.visible) return '';
      const url = refBlobs.get(ref.id);
      const cx = ref.w / 2;
      const cy = ref.h / 2;
      const framed = !url || (tool === 'reference' && ref.id === refId);
      return `<g transform="translate(${r1(ref.x + cx)} ${r1(ref.y + cy)}) rotate(${r1(ref.rotation)}) translate(${r1(-cx)} ${r1(-cy)})">
        ${url ? `<image href="${url}" x="0" y="0" width="${r1(ref.w)}" height="${r1(ref.h)}" opacity="${ref.opacity}" preserveAspectRatio="none"/>` : ''}
        ${framed ? `<rect x="0" y="0" width="${r1(ref.w)}" height="${r1(ref.h)}" fill="none" stroke="#5df0cf" stroke-width="${r1(1.5 / Math.max(view.z, 0.05))}" stroke-dasharray="8 6"/>` : ''}
      </g>`;
    }).join('');
  }

  /** The list of reference images, top one first, each with a box to show or hide it. */
  function renderReferenceList() {
    const list = $('drawRefList');
    if (!list) return;
    list.textContent = '';
    const items = references().slice().reverse();
    if (!items.length) {
      const none = document.createElement('p');
      none.textContent = 'None yet. Add a drone photo, a site plan or a sketch to trace over.';
      list.append(none);
      return;
    }
    items.forEach((ref) => {
      const row = document.createElement('div');
      row.className = `drawRef${tool === 'reference' && ref.id === refId ? ' is-active' : ''}`;
      const show = document.createElement('input');
      show.type = 'checkbox';
      show.checked = ref.visible;
      show.dataset.refShow = ref.id;
      show.title = ref.visible ? 'Hide this image' : 'Show this image';
      show.setAttribute('aria-label', `Show ${ref.name}`);
      const pick = document.createElement('button');
      pick.type = 'button';
      pick.dataset.refPick = ref.id;
      pick.title = 'Line this image up';
      pick.textContent = `${ref.name}${ref.locked ? ' · locked' : ''}`;
      row.append(show, pick);
      list.append(row);
    });
  }

  function sceneMarkup(drawing, { reference = false, editor = false } = {}) {
    // A wall shows a tunnel wherever something goes under it.
    const tunnelled = new Map();
    crossingsOf(drawing).forEach((c) => {
      if (c.mode !== 'under' || c.wall.style !== 'wall') return;
      const list = tunnelled.get(c.wall.id) || [...(c.wall.tunnels || [])];
      if (!list.some((d) => Math.abs(d - c.along) < 14)) list.push(Math.round(c.along * 10) / 10);
      tunnelled.set(c.wall.id, list);
    });
    const paint = (feature) => featureMarkup(tunnelled.has(feature.id) ? { ...feature, tunnels: tunnelled.get(feature.id) } : feature, editor && feature.id === selectedId);
    // Guides for whoever is drawing lie over everything, and stay out of a published picture.
    const guides = editor ? `${drawing.features.map(wayIn).join('')}${levelMarks(drawing)}${flowMarks(drawing)}${crossingMarks(drawing)}` : '';
    const grounds = drawing.features.filter(isGround).map(paint).join('');
    const features = drawing.features.filter((feature) => !isGround(feature)).map(paint).join('');
    let draftMarkup = '';
    if (editor && draft.length) {
      const style = $('drawPathStyle').value;
      draftMarkup = featureMarkup({
        type: 'path',
        style,
        width: clamp(Math.round(num($('drawPathWidth').value, style === 'wall' ? WALL_WIDTH : PATH_WIDTH)), 4, 200),
        opacity: style === 'ground' ? clamp(num($('drawGroundOpacity').value, 1), 0, 1) : 1,
        look: PATH_LOOKS[style] ? $('drawPathLook').value : undefined,
        points: draft.length === 1 ? [draft[0], draft[0]] : draft,
      }, false);
      if (style === 'parking' && draft.length > 1) draftMarkup += wayIn({ type: 'path', style, look: $('drawPathLook').value, points: draft });
    }
    const frame = editor
      ? `<rect x="1" y="1" width="${drawing.width - 2}" height="${drawing.height - 2}" fill="none" stroke="rgba(166,203,226,0.45)" stroke-width="${r1(2 / Math.max(view.z, 0.05))}"/>`
      : '';
    const photo = reference ? referenceMarkup() : '';
    return `${skyMarkup(drawing)}${grounds}${photo}${features}${guides}${draftMarkup}${frame}`;
  }

  function svgText(markup, drawing) {
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${drawing.width}" height="${drawing.height}" viewBox="0 0 ${drawing.width} ${drawing.height}">
      <defs>${DEFS}</defs>
      ${markup}
    </svg>`;
  }

  function render() {
    if (!doc || !svg) return;
    svg.setAttribute('width', String(doc.width));
    svg.setAttribute('height', String(doc.height));
    svg.setAttribute('viewBox', `0 0 ${doc.width} ${doc.height}`);
    svg.innerHTML = `<defs>${DEFS}</defs>${sceneMarkup(doc, { reference: true, editor: true })}`;
    applyView();
  }

  function exportSvg(drawing) {
    return svgText(sceneMarkup(drawing, { reference: false, editor: false }), drawing);
  }

  function drawActive() {
    return document.querySelector('.view[data-view="draw"]')?.classList.contains('is-active');
  }

  function updateChrome() {
    document.querySelectorAll('#drawTools button, #drawStageTools button').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.tool === tool);
    });
    document.querySelectorAll('#drawStamps button').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.kind === stampKind);
    });
    stage?.classList.toggle('is-select', tool === 'select');
    stage?.classList.toggle('is-path', tool === 'path');
    stage?.classList.toggle('is-stamp', tool === 'stamp');
    stage?.classList.toggle('is-ref', tool === 'reference');
    renderReferenceList();
    const lining = activeReference();
    $('drawRefSettings').hidden = !lining;
    $('drawRefNone').hidden = Boolean(lining);

    const selected = selectedFeature();
    const showPath = tool === 'path' || selected?.type === 'path';
    const showStamp = tool === 'stamp' || selected?.type === 'stamp';
    $('drawPathOptions').hidden = !showPath;
    $('drawStampOptions').hidden = !showStamp;
    const kindShown = selected?.type === 'stamp' ? selected.kind : stampKind;
    $('drawStampLookRow').hidden = kindShown !== 'hut';
    $('drawStampTip').hidden = !STAMP_TIP[kindShown];
    $('drawStampTip').textContent = STAMP_TIP[kindShown] || '';
    $('drawRefOptions').hidden = tool !== 'reference';
    const style = selected?.type === 'path' ? selected.style : $('drawPathStyle').value;
    const ground = showPath && style === 'ground';
    $('drawPathWidth').closest('label').hidden = showPath && areaStyle(style);
    $('drawGroundOpacity').closest('label').hidden = !ground;
    $('drawPathLookRow').hidden = !(showPath && PATH_LOOKS[style]);
    $('drawPathLookTitle').textContent = PATH_LOOK_TITLE[style] || '';
    const yard = selected?.type === 'path' && selected.style === 'parking' && pathLook(selected)[0] === 'sleighs';
    $('drawWayIn').hidden = !yard;
    // A line's level, for the point picked on it or the whole of it.
    const levelled = selected?.type === 'path' && !isArea(selected) && selected.style !== 'river';
    $('drawLevelRow').hidden = !levelled;
    if (levelled) {
      const point = vertexIndex !== null && selected.points[vertexIndex] ? selected.points[vertexIndex] : null;
      const levelOf = (q) => (q.up ? 'up' : q.tunnel ? 'tunnel' : 'down');
      const first = levelOf(point || selected.points[0]);
      const mixed = !point && selected.points.some((q) => levelOf(q) !== first);
      $('drawLevelWhat').textContent = point ? 'Point level' : mixed ? 'Level (mixed)' : 'Level';
      // A snow tunnel is for paths people use; walls, slides and the like have no tunnel level.
      const canTunnel = !NO_TUNNEL.has(selected.style);
      document.querySelectorAll('#drawLevelRow [data-level]').forEach((btn) => {
        if (btn.dataset.level === 'tunnel') btn.hidden = !canTunnel;
        btn.classList.toggle('is-active', !mixed && btn.dataset.level === first);
      });
    }
    // Which way traffic goes on a line: both ways, or one way along it. Slides and tubing only ever run downhill.
    const flowing = selected?.type === 'path' && !isArea(selected);
    $('drawFlowRow').hidden = !flowing;
    if (flowing) {
      const downhill = DOWNHILL.has(selected.style);
      $('drawFlowWhat').textContent = downhill ? 'Runs one way' : 'Traffic';
      document.querySelectorAll('#drawFlowRow [data-flow]').forEach((btn) => {
        btn.hidden = downhill;
        btn.classList.toggle('is-active', (btn.dataset.flow === 'one') === Boolean(selected.oneway));
      });
      $('drawFlowFlip').hidden = !downhill && !selected.oneway;
    }
    const finish = $('drawFinishPath');
    finish.hidden = tool !== 'path' || draft.length < (areaStyle(style) ? 3 : 2);
    finish.textContent = areaStyle(style) ? 'Finish shape' : 'Finish path';
    if ($('drawStageFinish')) $('drawStageFinish').hidden = finish.hidden;
    $('drawDelete').hidden = !selected;
    $('drawFront').hidden = !selected;

    const hint = $('drawHint');
    if (hint) {
      let hintKey = tool;
      if (tool === 'select' && selected?.type === 'path') hintKey = selected.style === 'wall' ? 'wallOpen' : yard ? 'lot' : 'points';
      else if (tool === 'path' && HINTS[style]) hintKey = style;
      if (tool === 'reference' && !lining) hintKey = 'noReference';
      const words = HINTS[hintKey] || '';
      // The hint lets clicks through to the map under it. Only its fold button takes them.
      const folded = hint.classList.contains('is-folded');
      hint.innerHTML = `<button class="mapHint__fold" type="button" aria-label="${folded ? 'Show the hint' : 'Hide the hint'}">${folded ? '?' : '×'}</button><strong>${tool === 'reference' ? 'Line up the image.' : 'Draw what the photo can’t show.'}</strong><span>${touchInput ? touchWords(hintKey, words) : words}</span>`;
    }

    const list = $('drawFeatureList');
    if (!list || !doc) return;
    const scroll = list.scrollTop;
    if (!doc.features.length) {
      list.innerHTML = '<p>Nothing drawn yet.</p>';
      return;
    }
    list.innerHTML = [...doc.features].reverse().map((feature) => {
      const look = feature.kind === 'hut' && feature.look ? ` · ${HUT_LOOK_LABEL[feature.look] || ''}` : '';
      const kind = pathLook(feature);
      const label = feature.type === 'path' ? `${STYLE_LABEL[feature.style]}${kind ? ` · ${kind[1]}` : ''}` : `${STAMP_LABEL[feature.kind]}${look}`;
      const on = feature.id === selectedId ? ' is-active' : '';
      return `<button type="button" data-id="${feature.id}" class="${on.trim()}">${label}</button>`;
    }).join('');
    list.scrollTop = scroll;
  }

  function syncInputs() {
    if (!doc) return;
    syncing = true;
    $('drawCanvasW').value = String(doc.width);
    $('drawCanvasH').value = String(doc.height);
    const selected = selectedFeature();
    if (selected?.type === 'path') {
      $('drawPathStyle').value = selected.style;
      $('drawPathWidth').value = String(selected.width);
      if (selected.style === 'ground') $('drawGroundOpacity').value = String(num(selected.opacity, 1));
      fillPathLooks(selected.style, pathLook(selected)?.[0]);
    }
    if (selected?.type === 'stamp') {
      stampKind = selected.kind;
      $('drawStampScale').value = String(selected.scale);
      $('drawStampRotation').value = String(selected.rotation);
      if (selected.kind === 'hut') $('drawStampLook').value = HUT_LOOK_LABEL[selected.look] ? selected.look : '';
    }
    const lining = activeReference();
    if (lining) {
      $('drawRefName').value = lining.name;
      $('drawRefOpacity').value = String(lining.opacity);
      $('drawRefWidth').value = String(Math.round(lining.w));
      $('drawRefRotation').value = String(Math.round(lining.rotation));
      $('drawRefLock').checked = Boolean(lining.locked);
    }
    syncing = false;
  }

  function edit(fn) {
    if (readOnly()) return;
    snapshot();
    fn();
    rev += 1;
    render();
    updateChrome();
    scheduleSave();
  }

  function setTool(next) {
    // Someone else's map can be moved around, and that is all.
    if (readOnly()) next = 'pan';
    if (tool === 'path' && next !== tool) finishDraft();
    if (next !== tool) vertexIndex = null;
    tool = next;
    updateChrome();
  }

  function finishDraft() {
    if (draft.length < 2) {
      draft = [];
      render();
      updateChrome();
      return;
    }
    const points = draft.map((p) => ({ x: p.x, y: p.y }));
    const style = $('drawPathStyle').value;
    if (areaStyle(style) && points.length < 3) {
      draft = [];
      render();
      updateChrome();
      return;
    }
    const width = clamp(Math.round(num($('drawPathWidth').value, style === 'wall' ? WALL_WIDTH : PATH_WIDTH)), 4, 200);
    const opacity = clamp(num($('drawGroundOpacity').value, 1), 0, 1);
    draft = [];
    edit(() => {
      const id = nextId();
      const feature = { id, type: 'path', style, width, points };
      if (PATH_LOOKS[style]) feature.look = $('drawPathLook').value || PATH_LOOKS[style][0][0];
      if (style === 'ground') feature.opacity = opacity;
      layDown(feature);
      selectedId = id;
    });
  }

  /**
   * Adds a piece on top of its own kind. Snow ground lies under everything, a
   * parking lot lies on the snow, a river lies over those and under the paths
   * and stamps, and the rest stack in the order they were drawn.
   */
  function layDown(feature) {
    const above = isGround(feature)
      ? (item) => !isGround(item)
      : isArea(feature)
        ? (item) => !isArea(item)
        : isRiver(feature)
          ? (item) => !isArea(item) && !isRiver(item)
          : null;
    const at = above ? doc.features.findIndex(above) : -1;
    doc.features.splice(at < 0 ? doc.features.length : at, 0, feature);
  }

  /** Fills the kind picker for a path style, and picks `chosen` or the first. */
  function fillPathLooks(style, chosen) {
    const select = $('drawPathLook');
    const looks = PATH_LOOKS[style];
    if (!looks) return;
    if (select.dataset.style !== style) {
      select.innerHTML = looks.map(([id, label]) => `<option value="${id}">${label}</option>`).join('');
      select.dataset.style = style;
    }
    if (chosen) select.value = chosen;
  }

  function placeStamp(x, y) {
    const scale = clamp(num($('drawStampScale').value, 0.2), 0.04, 8);
    const rotation = num($('drawStampRotation').value, 0);
    edit(() => {
      const id = nextId();
      const feature = { id, type: 'stamp', kind: stampKind, x, y, rotation, scale };
      const look = $('drawStampLook').value;
      if (stampKind === 'hut' && look) feature.look = look;
      doc.features.push(feature);
      selectedId = id;
    });
  }

  function deleteSelected() {
    if (!selectedId) return;
    const id = selectedId;
    edit(() => {
      doc.features = doc.features.filter((feature) => feature.id !== id);
      selectedId = null;
    });
  }

  function bringFront() {
    if (!selectedId) return;
    const id = selectedId;
    edit(() => {
      const index = doc.features.findIndex((feature) => feature.id === id);
      if (index < 0) return;
      const [item] = doc.features.splice(index, 1);
      layDown(item);
    });
  }

  function doUndo() {
    if (readOnly()) return;
    const prev = undo.pop();
    if (!prev) return;
    doc = JSON.parse(prev);
    selectedId = null;
    vertexIndex = null;
    draft = [];
    rev += 1;
    syncInputs();
    render();
    updateChrome();
    scheduleSave();
    // Undoing may have switched a reference image back on.
    showReferences();
  }

  function scaleAll(sx, sy) {
    doc.features.forEach((feature) => {
      if (feature.type === 'stamp') {
        feature.x *= sx;
        feature.y *= sy;
      } else if (feature.type === 'path') {
        feature.points.forEach((p) => {
          p.x *= sx;
          p.y *= sy;
        });
      }
    });
    references().forEach((ref) => {
      ref.x *= sx;
      ref.y *= sy;
      ref.w *= sx;
      ref.h *= sy;
    });
  }

  function applySize() {
    if (!doc) return;
    const width = clamp(Math.round(num($('drawCanvasW').value, doc.width)), 400, 8000);
    const height = clamp(Math.round(num($('drawCanvasH').value, doc.height)), 400, 8000);
    if (width === doc.width && height === doc.height) return;
    const ok = window.confirm('Pins are placed in this pixel space. Changing the size means they will need to be dragged again.');
    if (!ok) {
      syncInputs();
      return;
    }
    const sx = width / doc.width;
    const sy = height / doc.height;
    edit(() => {
      scaleAll(sx, sy);
      doc.width = width;
      doc.height = height;
    });
    fit();
    fittedFor = currentId;
  }

  /** Lets go of every reference picture, when another park is opened. */
  function dropReferences() {
    refBlobs.forEach((url) => URL.revokeObjectURL(url));
    refBlobs = new Map();
  }

  /**
   * Fetches the pictures for the reference images that are switched on and not
   * here yet. A hidden image costs nothing until it is shown.
   */
  async function loadReferences(id) {
    const wanted = references().filter((ref) => ref.visible && !refBlobs.has(ref.id));
    await Promise.all(wanted.map(async (ref) => {
      const res = await fetch(ref.url, { headers: { Authorization: `Bearer ${deps.getToken()}` } });
      if (currentId !== id || !res.ok) return;
      const url = URL.createObjectURL(await res.blob());
      if (currentId !== id || refBlobs.has(ref.id)) URL.revokeObjectURL(url);
      else refBlobs.set(ref.id, url);
    }));
  }

  /** Shows any picture that has just been switched on, once it arrives. */
  function showReferences() {
    const id = currentId;
    loadReferences(id).then(() => {
      if (currentId === id) render();
    }).catch(() => deps?.toast('Couldn’t load that reference image.', true));
  }

  function ensureBase() {
    if (!doc || doc.baseSeeded || readOnly()) return;
    doc.baseSeeded = true;
    if (!doc.features.some(isGround)) {
      doc.features.unshift({
        id: nextId(),
        type: 'path',
        style: 'ground',
        width: 4,
        opacity: 1,
        points: islandPoints(doc.width, doc.height),
      });
    }
    rev += 1;
    scheduleSave();
  }

  // Where the browser remembers which map a person had open at a park. Two people at one computer each get their own.
  const mapMemory = (id) => `ic_map_${deps.me?.()?.id || 'owner'}_${id}`;

  /** Which map to open: the one asked for, the one this person had open last, their newest, or the park map. */
  function pickMap(id, wanted) {
    const has = (map) => mapList.some((item) => item.id === map);
    if (wanted && has(wanted)) return wanted;
    let kept = null;
    try {
      kept = localStorage.getItem(mapMemory(id));
    } catch {
      kept = null;
    }
    if (kept && has(kept)) return kept;
    return mapList.find((item) => item.mine)?.id || 'park';
  }

  async function load(id, wanted) {
    currentId = id;
    fittedFor = null;
    undo = [];
    draft = [];
    selectedId = null;
    pointer = null;
    const listed = await deps.api(`/locations/${id}/maps`);
    if (currentId !== id) return;
    mapList = listed.maps || [];
    mapId = pickMap(id, wanted);
    const body = await deps.api(`/locations/${id}/map?${mapQ()}`);
    if (currentId !== id) return;
    doc = body.document;
    mapMeta = body.map;
    live = body.live || null;
    try {
      localStorage.setItem(mapMemory(id), mapId);
    } catch {
      /* The choice just lasts until the page is reloaded. */
    }
    if (readOnly()) tool = 'pan';
    dropReferences();
    refId = topReference()?.id || null;
    ensureBase();
    await loadReferences(id);
    if (currentId !== id) return;
    syncInputs();
    render();
    updateChrome();
    renderMapPick();
  }

  async function open() {
    if (!deps) return;
    const id = deps.locationId();
    if (!id) return;
    const needsFit = id !== currentId || fittedFor !== id;
    if (id !== currentId) await load(id);
    if (needsFit) {
      setTimeout(() => {
        if (currentId === id) {
          fit();
          fittedFor = id;
        }
      }, 60);
    }
  }

  /* ----------------------------------- maps ---------------------------------- */

  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /** The map picker, whose map this is, and everything that is locked when it is someone else's. */
  function renderMapPick() {
    const select = $('mapSelect');
    if (!select || !mapMeta) return;
    const option = (map) => `<option value="${map.id}"${map.id === mapId ? ' selected' : ''}>${esc(map.name)}${map.mine || map.shared ? '' : ` · ${esc(map.owner_name)}`}${live?.map_id === map.id ? ' · live' : ''}</option>`;
    const group = (label, maps) => (maps.length ? `<optgroup label="${label}">${maps.map(option).join('')}</optgroup>` : '');
    select.innerHTML = group('Mine', mapList.filter((map) => map.mine))
      + group('Shared', mapList.filter((map) => map.shared))
      + group('Everyone else’s', mapList.filter((map) => !map.mine && !map.shared));
    const whose = mapMeta.shared ? (mapMeta.owner_name === 'Shared' ? 'the shared park map' : `${mapMeta.owner_name}’s map, now shared`) : `${mapMeta.owner_name}’s map`;
    const locked = readOnly();
    $('mapWho').textContent = mapMeta.mine
      ? 'Your map. Changes save by themselves. Everyone else can open it and copy it.'
      : locked
        ? `This is ${whose}. Look around as much as you like. To change it, make your own copy.`
        : `This is ${whose}. Owners look after it, and changes save by themselves.`;
    $('mapWho').classList.toggle('is-locked', locked);
    const owner = deps.me?.()?.role === 'owner';
    $('mapRename').hidden = locked || mapId === 'park';
    $('mapDelete').hidden = mapId === 'park' || (locked && !owner);
    document.querySelectorAll('#drawForm fieldset.formLock').forEach((lock) => { lock.disabled = locked; });
    document.querySelectorAll('#drawStageTools button').forEach((button) => { button.disabled = locked && button.dataset.tool !== 'pan'; });
    if ($('drawStageUndo')) $('drawStageUndo').disabled = locked;
    const note = $('drawStageNote');
    if (note) {
      note.hidden = !locked;
      note.textContent = locked ? `View only · ${whose}` : '';
    }
    // Only a publisher can put a map live. Anyone's map, as it stands.
    const can = Boolean(window.PublishGate?.canPublish());
    $('drawPublish').disabled = !can;
    $('drawPublishNote').hidden = can;
    $('drawPublishNote').textContent = can ? '' : 'Only publishers and owners can put a map live. Ask one to open this map and publish it.';
    updateChrome();
  }

  /** Opens another map of this park, keeping the view where it is. */
  async function switchMap(next) {
    if (!currentId) return;
    const kept = fittedFor;
    try {
      await flush();
    } catch {
      deps.toast('Couldn’t save this map first, so it is still open.', true);
      renderMapPick();
      return;
    }
    clearTimeout(saveTimer);
    rev += 1;
    try {
      await load(currentId, next);
      fittedFor = kept;
    } catch (err) {
      deps.toast(err.message === 'unauthorized' ? 'Sign in again.' : 'Couldn’t open that map.', true);
    }
  }

  async function makeMap(copy) {
    if (!currentId || !mapMeta) return;
    const suggested = copy ? `My copy of ${mapMeta.name}`.slice(0, 60) : 'New map';
    const name = window.prompt(copy ? `Name for your copy of “${mapMeta.name}”` : 'Name for your new map', suggested);
    if (name == null) return;
    try {
      await flush();
      const made = await deps.api(`/locations/${currentId}/maps`, {
        method: 'POST',
        body: JSON.stringify({ name, copy_of: copy ? mapId : undefined }),
      });
      await switchMap(made.map.id);
      deps.toast(copy ? `“${made.map.name}” is yours to change.` : `“${made.map.name}” is ready.`);
    } catch (err) {
      deps.toast(err.message === 'unauthorized' ? 'Sign in again.' : 'Couldn’t make that map.', true);
    }
  }

  async function renameMap() {
    if (!currentId || readOnly() || mapId === 'park') return;
    const name = window.prompt('New name for this map', mapMeta.name);
    if (name == null || !name.trim()) return;
    try {
      const body = await deps.api(`/locations/${currentId}/maps/${mapId}`, { method: 'PATCH', body: JSON.stringify({ name }) });
      mapMeta = body.map;
      mapList = mapList.map((map) => (map.id === mapId ? { ...map, name: body.map.name } : map));
      renderMapPick();
    } catch (err) {
      deps.toast(err.message === 'unauthorized' ? 'Sign in again.' : 'Couldn’t rename that map.', true);
    }
  }

  async function deleteMap() {
    if (!currentId || mapId === 'park') return;
    const isLive = live?.map_id === mapId;
    if (!window.confirm(`Delete “${mapMeta.name}” for good?${isLive ? ' Guests keep seeing the picture that was published from it, and the map history keeps its drawing.' : ''}`)) return;
    try {
      clearTimeout(saveTimer);
      rev += 1;
      await saveChain.catch(() => {});
      await deps.api(`/locations/${currentId}/maps/${mapId}`, { method: 'DELETE' });
      const kept = fittedFor;
      await load(currentId);
      fittedFor = kept;
      deps.toast('That map is deleted.');
    } catch (err) {
      deps.toast(err.message === 'unauthorized' ? 'Sign in again.' : window.PublishGate?.explain(err) || 'Couldn’t delete that map.', true);
    }
  }

  function contain(natW, natH, boxW, boxH) {
    const scale = Math.min(boxW / natW, boxH / natH);
    const w = natW * scale;
    const h = natH * scale;
    return { x: (boxW - w) / 2, y: (boxH - h) / 2, w, h };
  }

  function measure(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
      img.onerror = () => reject(new Error('image'));
      img.src = url;
    });
  }

  async function postBinary(path, blob, type, headers = {}) {
    const res = await fetch(`/api/admin${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${deps.getToken()}`,
        'Content-Type': type,
        ...headers,
      },
      body: blob,
    });
    if (res.status === 401) {
      deps.onAuthFail?.();
      throw new Error('unauthorized');
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(body.error || `http_${res.status}`), { status: res.status, body });
    return body;
  }

  /** Adds a picture as a new reference image on top of the others, fitted to the canvas. */
  async function importReference(file) {
    if (!currentId || !doc || readOnly()) return;
    await flush();
    const type = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ? file.type : 'image/jpeg';
    const name = String(file.name || '').replace(/\.[A-Za-z0-9]+$/, '').slice(0, 60);
    const body = await postBinary(`/locations/${currentId}/map/references?${mapQ()}&name=${encodeURIComponent(name)}`, file, type);
    if (!body?.document || !body.added) throw new Error('bad_reference');
    doc = body.document;
    // What came before can no longer be undone into: the list of images has changed.
    undo = [];
    refId = body.added;
    await loadReferences(currentId);
    const added = activeReference();
    if (!added) throw new Error('bad_reference');
    const dims = await measure(refBlobs.get(added.id));
    const placed = contain(dims.w, dims.h, doc.width, doc.height);
    added.x = placed.x;
    added.y = placed.y;
    added.w = placed.w;
    added.h = placed.h;
    rev += 1;
    syncInputs();
    render();
    updateChrome();
    scheduleSave();
    setTool('reference');
  }

  /** Removes the reference image being lined up, and its picture, for good. */
  async function removeReference() {
    const gone = activeReference();
    if (!currentId || !gone || readOnly()) return;
    if (!window.confirm(`Remove “${gone.name}”? Its picture is deleted from the server, for every map of this park. To put it away for now, untick it instead.`)) return;
    await flush();
    clearTimeout(saveTimer);
    rev += 1;
    const body = await deps.api(`/locations/${currentId}/map/references/${gone.id}?${mapQ()}`, { method: 'DELETE' });
    doc = body.document;
    undo = [];
    const url = refBlobs.get(gone.id);
    if (url) URL.revokeObjectURL(url);
    refBlobs.delete(gone.id);
    refId = topReference()?.id || null;
    syncInputs();
    render();
    updateChrome();
  }

  const stampData = new Map();

  function stampImage(kind) {
    const [width, height] = STAMP_SIZE[kind];
    const href = `/admin/stamps/${kind}.png`;
    const x = Math.round((-width / 2) * 10) / 10;
    const y = Math.round((-height / 2) * 10) / 10;
    return `<image href="${href}" xlink:href="${href}" x="${x}" y="${y}" width="${width}" height="${height}"/>`;
  }

  // An SVG drawn into a canvas cannot fetch, so every picture it uses goes in as data.
  const LOCAL_ART = /\/(?:admin\/stamps|assets\/art)\/[a-z0-9-]+\.(?:png|svg)(?:\?v=\d+)?/g;

  async function inlineStampArt(markup) {
    const urls = [...new Set(markup.match(LOCAL_ART) || [])];
    await Promise.all(urls.map(async (url) => {
      if (stampData.has(url)) return;
      const response = await fetch(url);
      if (!response.ok) throw new Error('stamp');
      const blob = await response.blob();
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('stamp'));
        reader.readAsDataURL(blob);
      });
      stampData.set(url, data);
    }));
    return markup.replace(LOCAL_ART, (url) => stampData.get(url) || url);
  }

  async function rasterize(svgMarkup, width, height) {
    const inlined = await inlineStampArt(svgMarkup);
    return new Promise((resolve, reject) => {
      const blob = new Blob([inlined], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        URL.revokeObjectURL(url);
        canvas.toBlob((webp) => {
          if (webp) resolve(webp);
          else canvas.toBlob((png) => (png ? resolve(png) : reject(new Error('encode'))), 'image/png');
        }, 'image/webp', 0.86);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('svg'));
      };
      img.src = url;
    });
  }

  function plainImage(drawing) {
    return rasterize(exportSvg(drawing), drawing.width, drawing.height);
  }

  async function publish() {
    if (!doc || !currentId || !mapMeta) return;
    if (!window.PublishGate.canPublish()) {
      deps.toast('Only publishers and owners can put a map live.', true);
      return;
    }
    // Going live takes a publisher's own password. It is asked for, and checked, before the map is baked.
    const withSkin = Boolean(doc.skin?.active && window.ParkSkin);
    const asked = await window.PublishGate.ask({
      title: 'Publish to guests',
      text: `“${mapMeta.name}”${mapMeta.mine || mapMeta.shared ? '' : `, ${mapMeta.owner_name}’s map,`} goes live for every season at this park${withSkin ? ', with its look from the Skin tab' : ''}. Reference images stay off the guest map.`,
      action: 'Publish',
    });
    if (!asked) return;
    const button = $('drawPublish');
    button.disabled = true;
    try {
      await flush();
      const id = currentId;
      const drawing = doc;
      const skinned = Boolean(drawing.skin?.active && window.ParkSkin);
      // A skinned map goes with what moves in it, which the guest map draws live.
      const baked = skinned ? await window.ParkSkin.bakeForGuests(drawing, drawing.skin) : { image: await plainImage(drawing), motion: null };
      const { image } = baked;
      const sent = skinned ? window.ParkSkin.publishBody(image, baked.motion) : { body: image, type: image.type === 'image/png' ? 'image/png' : 'image/webp', query: '' };
      // A forest or water skin paints past the drawing; the server has to know by how much.
      const border = skinned ? window.ParkSkin.border(drawing.skin) : 0;
      // A fingerprint of what was baked, so any tab can tell whether its map is the one guests see.
      const sig = window.ParkSkin?.signatureFor?.(drawing, skinned) || '';
      const published = await postBinary(
        `/locations/${id}/map/publish?${mapQ()}&skin=${skinned ? 1 : 0}&sig=${encodeURIComponent(sig)}${border ? `&border=${border}` : ''}${sent.query}`,
        sent.body,
        sent.type,
        window.PublishGate.header(asked.ticket)
      );
      if (id === currentId) {
        live = published.live || live;
        if (drawing.skin || skinned) drawing.skin = { ...(drawing.skin || {}), active: skinned };
        renderMapPick();
      }
      window.ParkSkin?.reload?.();
      // A small copy of the picture for the History tab. The map is live whether or not this lands.
      window.MapHistory?.addThumb(id, published.build, image).catch(() => {});
      await deps.onPublished?.();
      deps.toast(skinned ? 'Published with the skin. Guests at this park now see this map.' : 'Published. Guests at this park now see this map.');
    } catch (err) {
      const turnedAway = window.PublishGate.refused(err) ? window.PublishGate.explain(err) : '';
      const blank = window.ParkSkin?.blankWords?.(err) || '';
      deps.toast(err.message === 'unauthorized' ? 'Sign in again.' : blank || turnedAway || 'Couldn’t publish that map.', true);
    } finally {
      button.disabled = !window.PublishGate.canPublish();
    }
  }

  function vertexAt(feature, x, y, reach = 10) {
    if (!feature || feature.type !== 'path' || !feature.points) return -1;
    const limit = reach / Math.max(view.z, 0.05);
    let best = -1;
    let bestDist = limit;
    feature.points.forEach((point, index) => {
      const dist = Math.hypot(x - point.x, y - point.y);
      if (dist <= bestDist) {
        best = index;
        bestDist = dist;
      }
    });
    return best;
  }

  function trimTunnels(feature) {
    if (feature?.style !== 'wall' || !Array.isArray(feature.tunnels)) return;
    const total = polyLength(feature.points);
    feature.tunnels = feature.tunnels.filter((dist) => dist > 0 && dist < total - 0.5);
  }

  function deleteVertex() {
    const feature = selectedFeature();
    if (!feature || feature.type !== 'path' || vertexIndex == null) return false;
    const min = isArea(feature) ? 3 : 2;
    if (feature.points.length <= min) return false;
    const index = vertexIndex;
    vertexIndex = Math.min(index, feature.points.length - 2);
    edit(() => {
      feature.points.splice(index, 1);
      trimTunnels(feature);
    });
    return true;
  }

  /** Drops a drag a second finger has interrupted, and puts the piece back where it was. */
  function abandonGesture() {
    if (!pointer) return;
    const { mode, moved } = pointer;
    pointer = null;
    if (mode !== 'ref' && mode !== 'feature' && mode !== 'vertex') return;
    const before = undo.pop();
    if (before && moved) {
      doc = JSON.parse(before);
      rev += 1;
      render();
    }
  }

  function onPointerDown(event) {
    if (!doc || event.button === 2) return;
    if (event.target.closest?.('#drawHint, .stageBar')) return;
    const touch = event.pointerType === 'touch';
    if (touch !== touchInput) {
      touchInput = touch;
      updateChrome();
    }
    stage.setPointerCapture?.(event.pointerId);
    if (touch && fingers.add(event) >= 2) {
      // A second finger turns whatever the first was doing into a pinch.
      abandonGesture();
      pointer = { mode: 'pinch' };
      stage.classList.add('is-grabbing');
      return;
    }
    const world = toWorld(event);
    const panning = () => ({ mode: 'pan', sx: event.clientX, sy: event.clientY, vx: view.x, vy: view.y });
    // A finger that lands may be about to drag the view, or be joined by a second one.
    // So on a touch screen a tap only lands when the finger lifts without having moved.
    const tapping = (act) => ({ ...panning(), mode: 'tap', act, x0: world.x, y0: world.y });
    if (event.button === 1 || event.altKey || tool === 'pan' || readOnly()) {
      pointer = panning();
      stage.classList.add('is-grabbing');
      return;
    }
    if (tool === 'reference') {
      const lining = activeReference();
      if (!lining || lining.locked || !lining.visible) {
        // Nothing to line up, so a drag moves the view.
        pointer = panning();
        stage.classList.add('is-grabbing');
        return;
      }
      snapshot();
      pointer = { mode: 'ref', x0: world.x, y0: world.y, sx: event.clientX, sy: event.clientY, ox: lining.x, oy: lining.y, moved: false, touch };
      return;
    }
    if (tool === 'stamp') {
      if (touch) pointer = tapping('stamp');
      else placeStamp(world.x, world.y);
      return;
    }
    if (tool === 'path') {
      if (touch) {
        pointer = tapping('path');
        return;
      }
      draft.push({ x: world.x, y: world.y });
      render();
      updateChrome();
      return;
    }
    // A crossing mark sends its path under the wall or over it.
    const crossing = crossingAt(world.x, world.y, (touch ? 20 : 12) / Math.max(view.z, 0.05));
    if (crossing) {
      if (touch) pointer = { ...tapping('crossing'), crossing };
      else flipCrossing(crossing);
      return;
    }
    const hit = hitFeature(world.x, world.y);
    const selected = selectedFeature();
    if (selected?.type === 'path') {
      const index = vertexAt(selected, world.x, world.y, touch ? 24 : 10);
      if (index >= 0) {
        vertexIndex = index;
        snapshot();
        pointer = {
          mode: 'vertex',
          id: selected.id,
          index,
          x0: world.x,
          y0: world.y,
          sx: event.clientX,
          sy: event.clientY,
          ox: selected.points[index].x,
          oy: selected.points[index].y,
          moved: false,
          touch,
        };
        syncInputs();
        updateChrome();
        render();
        return;
      }
    }
    if (touch && (!hit || hit.id !== selectedId)) {
      // The snow ground lies under everything, so a finger nearly always lands on a piece.
      // A drag only moves the piece already picked. Anywhere else it moves the view, and a tap picks.
      pointer = tapping('select');
      return;
    }
    vertexIndex = null;
    const tunnel = Boolean(hit && hit.id === selectedId && hit.type === 'path' && hit.style === 'wall');
    selectedId = hit?.id || null;
    syncInputs();
    updateChrome();
    render();
    if (!hit) {
      // Empty space: a drag moves the view.
      pointer = panning();
      stage.classList.add('is-grabbing');
      return;
    }
    snapshot();
    pointer = {
      mode: 'feature',
      id: hit.id,
      x0: world.x,
      y0: world.y,
      sx: event.clientX,
      sy: event.clientY,
      ox: hit.x,
      oy: hit.y,
      points: hit.points ? hit.points.map((p) => ({ ...p })) : null,
      moved: false,
      tunnel,
      touch,
    };
  }

  /** A finger lifted without moving: do what the tool does with a tap. */
  function landTap(tap) {
    if (tap.act === 'crossing') {
      flipCrossing(tap.crossing);
      return;
    }
    if (tap.act === 'stamp') {
      placeStamp(tap.x0, tap.y0);
      return;
    }
    if (tap.act === 'path') {
      const before = lastTap;
      lastTap = { at: Date.now(), sx: tap.sx, sy: tap.sy };
      // A second tap on the same spot finishes the line, as a double-click does.
      if (before && lastTap.at - before.at < 400 && Math.hypot(tap.sx - before.sx, tap.sy - before.sy) < 30 && draft.length >= 2) {
        lastTap = null;
        finishDraft();
        return;
      }
      draft.push({ x: tap.x0, y: tap.y0 });
      render();
      updateChrome();
      return;
    }
    const hit = hitFeature(tap.x0, tap.y0);
    vertexIndex = null;
    selectedId = hit?.id || null;
    syncInputs();
    updateChrome();
    render();
  }

  function onPointerMove(event) {
    if (event.pointerType === 'touch') {
      const step = fingers.move(event);
      if (pointer?.mode === 'pinch') {
        if (step) {
          view = pinched(view, step, stage.getBoundingClientRect(), 0.05, 6);
          applyView();
        }
        return;
      }
    }
    if (!pointer || !doc) return;
    if (pointer.mode === 'tap') {
      if (Math.hypot(event.clientX - pointer.sx, event.clientY - pointer.sy) < TAP_SLOP) return;
      // The finger is dragging, so it is moving the view from where it is now.
      pointer = { mode: 'pan', sx: event.clientX, sy: event.clientY, vx: view.x, vy: view.y };
      stage.classList.add('is-grabbing');
      return;
    }
    if (pointer.mode === 'pan') {
      view.x = pointer.vx + (event.clientX - pointer.sx);
      view.y = pointer.vy + (event.clientY - pointer.sy);
      applyView();
      return;
    }
    const world = toWorld(event);
    const dx = world.x - pointer.x0;
    const dy = world.y - pointer.y0;
    const screenDx = event.clientX - (pointer.sx ?? event.clientX);
    const screenDy = event.clientY - (pointer.sy ?? event.clientY);
    if (Math.hypot(screenDx, screenDy) > (pointer.touch ? TAP_SLOP : 4)) pointer.moved = true;
    // A finger is never quite still. Until it has plainly moved, the piece stays put.
    if (pointer.touch && !pointer.moved) return;
    if (pointer.mode === 'ref') {
      const lining = activeReference();
      if (!lining) return;
      lining.x = pointer.ox + dx;
      lining.y = pointer.oy + dy;
      rev += 1;
      render();
      return;
    }
    if (pointer.mode === 'vertex') {
      const feature = doc.features.find((item) => item.id === pointer.id);
      const point = feature?.points?.[pointer.index];
      if (!point) return;
      point.x = pointer.ox + dx;
      point.y = pointer.oy + dy;
      rev += 1;
      render();
      return;
    }
    if (pointer.mode === 'feature') {
      const feature = doc.features.find((item) => item.id === pointer.id);
      if (!feature) return;
      if (feature.type === 'stamp') {
        feature.x = pointer.ox + dx;
        feature.y = pointer.oy + dy;
      } else if (pointer.points) {
        feature.points = pointer.points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
      }
      rev += 1;
      render();
    }
  }

  function toggleTunnel(id, x, y) {
    const feature = doc.features.find((item) => item.id === id);
    if (!feature || feature.type !== 'path' || feature.style !== 'wall') return;
    const along = closestAlong(feature.points, x, y);
    const total = polyLength(feature.points);
    if (!along || total < 8) return;
    const thick = Math.max(feature.width, 4);
    const mouth = tunnelMetrics(thick).span;
    const edge = Math.min(mouth * 0.55, total * 0.2);
    const dist = clamp(along.d, edge, Math.max(edge, total - edge));
    edit(() => {
      const tunnels = Array.isArray(feature.tunnels) ? feature.tunnels.slice() : [];
      const index = tunnels.findIndex((item) => Math.abs(item - dist) < mouth * 0.55);
      if (index >= 0) tunnels.splice(index, 1);
      else tunnels.push(Math.round(dist * 10) / 10);
      feature.tunnels = tunnels;
    });
  }

  function onPointerUp(event) {
    if (event?.pointerType === 'touch') {
      const left = fingers.remove(event);
      if (pointer?.mode === 'pinch') {
        // The finger still down does nothing more until it lifts too.
        if (left > 0) return;
        pointer = null;
        stage?.classList.remove('is-grabbing');
        // Handles are drawn to suit the zoom.
        render();
        return;
      }
    }
    stage?.classList.remove('is-grabbing');
    if (!pointer) return;
    if (pointer.mode === 'tap') {
      const tap = pointer;
      pointer = null;
      if (event?.type !== 'pointercancel') landTap(tap);
      return;
    }
    const { moved, mode, tunnel, id, x0, y0 } = pointer;
    pointer = null;
    if ((mode === 'ref' || mode === 'feature' || mode === 'vertex') && !moved && undo.length) {
      if (undo[undo.length - 1] === JSON.stringify(doc)) undo.pop();
    } else if (moved && (mode === 'ref' || mode === 'feature' || mode === 'vertex')) {
      if (mode === 'vertex') trimTunnels(doc.features.find((item) => item.id === id));
      scheduleSave();
    }
    if (tunnel && !moved) toggleTunnel(id, x0, y0);
  }

  function onWheel(event) {
    if (!doc) return;
    event.preventDefault();
    const rect = stage.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    const beforeX = (px - view.x) / view.z;
    const beforeY = (py - view.y) / view.z;
    const factor = event.deltaY < 0 ? 1.08 : 1 / 1.08;
    view.z = clamp(view.z * factor, 0.05, 6);
    view.x = px - beforeX * view.z;
    view.y = py - beforeY * view.z;
    render();
  }

  /** Zooms about the middle of the stage, for the buttons on it. */
  function zoomBy(factor) {
    if (!doc) return;
    const rect = stage.getBoundingClientRect();
    const px = rect.width / 2;
    const py = rect.height / 2;
    const wx = (px - view.x) / view.z;
    const wy = (py - view.y) / view.z;
    view.z = clamp(view.z * factor, 0.05, 6);
    view.x = px - wx * view.z;
    view.y = py - wy * view.z;
    render();
  }

  function onDoubleClick() {
    if (tool !== 'path' || draft.length < 2) return;
    const last = draft[draft.length - 1];
    const prev = draft[draft.length - 2];
    if (Math.hypot(last.x - prev.x, last.y - prev.y) < 12) draft.pop();
    finishDraft();
  }

  function onKey(event) {
    if (!drawActive() || !doc || readOnly()) return;
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !event.shiftKey) {
      event.preventDefault();
      doUndo();
      return;
    }
    if (typing) return;
    if (event.key === 'Escape') {
      draft = [];
      selectedId = null;
      vertexIndex = null;
      render();
      updateChrome();
    } else if (event.key === 'Enter' && tool === 'path') {
      finishDraft();
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      if (vertexIndex != null) deleteVertex();
      else deleteSelected();
    }
  }

  function wire() {
    if (!stage || !svg) return;
    const stampBox = $('drawStamps');
    STAMPS.forEach(([kind, label]) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = label;
      btn.dataset.kind = kind;
      btn.addEventListener('click', () => {
        stampKind = kind;
        const selected = selectedFeature();
        if (selected?.type === 'stamp') {
          edit(() => {
            selected.kind = kind;
            if (kind !== 'hut') delete selected.look;
          });
        } else {
          setTool('stamp');
        }
        updateChrome();
      });
      stampBox.appendChild(btn);
    });

    [$('drawTools'), $('drawStageTools')].forEach((bar) => bar?.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-tool]');
      if (!btn) return;
      setTool(btn.dataset.tool);
    }));
    $('mapSelect')?.addEventListener('change', (event) => { switchMap(event.target.value); });
    $('mapCopy')?.addEventListener('click', () => { makeMap(true); });
    $('mapNew')?.addEventListener('click', () => { makeMap(false); });
    $('mapRename')?.addEventListener('click', renameMap);
    $('mapDelete')?.addEventListener('click', deleteMap);
    $('drawZoomIn')?.addEventListener('click', () => zoomBy(1.3));
    $('drawZoomOut')?.addEventListener('click', () => zoomBy(1 / 1.3));
    $('drawFit')?.addEventListener('click', () => {
      fit();
      render();
    });
    $('drawStageUndo')?.addEventListener('click', doUndo);
    $('drawStageFinish')?.addEventListener('click', finishDraft);
    // A long hint covers a good part of a small screen, so it folds away. A phone starts with it folded.
    const hint = $('drawHint');
    if (hint) {
      let kept = null;
      try {
        kept = localStorage.getItem('ic_draw_hint');
      } catch {
        kept = null;
      }
      const small = Boolean(window.matchMedia?.('(max-width: 860px)').matches);
      hint.classList.toggle('is-folded', kept ? kept === 'folded' : small);
      hint.addEventListener('click', (event) => {
        if (!event.target.closest('.mapHint__fold')) return;
        const folded = hint.classList.toggle('is-folded');
        try {
          localStorage.setItem('ic_draw_hint', folded ? 'folded' : 'open');
        } catch {
          /* The choice just lasts until the page is reloaded. */
        }
        updateChrome();
      });
    }
    $('drawFeatureList').addEventListener('click', (event) => {
      const btn = event.target.closest('[data-id]');
      if (!btn) return;
      if (tool === 'path') finishDraft();
      vertexIndex = null;
      selectedId = btn.dataset.id;
      tool = 'select';
      syncInputs();
      render();
      updateChrome();
    });
    $('drawFinishPath').addEventListener('click', finishDraft);
    $('drawUndo').addEventListener('click', doUndo);
    $('drawDelete').addEventListener('click', deleteSelected);
    $('drawFront').addEventListener('click', bringFront);
    $('drawApplySize').addEventListener('click', applySize);
    $('drawPublish').addEventListener('click', () => { publish(); });
    $('drawRefImport').addEventListener('click', () => $('drawRefFile').click());
    $('drawRefFile').addEventListener('change', async (event) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      try {
        await importReference(file);
        deps?.toast('Reference image added. Drag it into place, then lock it.');
      } catch (err) {
        deps?.toast(err.message === 'too_many' ? 'That is the most reference images a park can hold. Remove one first.' : 'Couldn’t add that image.', true);
      }
    });
    $('drawRefClear').addEventListener('click', () => {
      removeReference().catch(() => deps?.toast('Couldn’t remove that image.', true));
    });
    $('drawRefList').addEventListener('change', (event) => {
      const id = event.target.dataset?.refShow;
      const ref = references().find((item) => item.id === id);
      if (!ref) return;
      const visible = event.target.checked;
      if (readOnly()) {
        // On someone else's map this is only for your own eyes. Nothing is saved.
        ref.visible = visible;
        render();
      } else {
        edit(() => { ref.visible = visible; });
      }
      if (visible) showReferences();
    });
    $('drawRefList').addEventListener('click', (event) => {
      const id = event.target.closest?.('[data-ref-pick]')?.dataset.refPick;
      const ref = references().find((item) => item.id === id);
      if (!ref) return;
      if (readOnly()) return;
      // Picking an image is asking to line it up, so it shows itself if it was hidden.
      refId = ref.id;
      if (!ref.visible) {
        edit(() => { ref.visible = true; });
        showReferences();
      }
      setTool('reference');
      syncInputs();
      render();
    });
    $('drawRefName').addEventListener('change', () => {
      const lining = activeReference();
      if (syncing || !lining) return;
      const name = $('drawRefName').value.replace(/[<>]/g, '').trim().slice(0, 60);
      if (!name) {
        $('drawRefName').value = lining.name;
        return;
      }
      edit(() => { lining.name = name; });
    });
    $('drawRefFront').addEventListener('click', () => {
      const lining = activeReference();
      if (!lining) return;
      edit(() => {
        doc.references = [...references().filter((ref) => ref.id !== lining.id), lining];
      });
    });
    $('drawPathStyle').addEventListener('change', () => {
      if (syncing) return;
      const style = $('drawPathStyle').value;
      const selected = selectedFeature();
      fillPathLooks(style);
      if (selected?.type === 'path') {
        // A closed shape needs three corners. A two-point path cannot become one.
        if (areaStyle(style) && selected.points.length < 3) {
          deps?.toast?.('That needs at least three points. Draw it with the Path tool instead.', true);
          syncInputs();
          return;
        }
        edit(() => {
          selected.style = style;
          if (style === 'ground') selected.opacity = clamp(num(selected.opacity, 1), 0, 1);
          else delete selected.opacity;
          if (style !== 'wall') delete selected.tunnels;
          if (PATH_LOOKS[style]) selected.look = PATH_LOOKS[style][0][0];
          else delete selected.look;
          // Keep the drawing in layers: ground, then lots, then everything else.
          const index = doc.features.indexOf(selected);
          doc.features.splice(index, 1);
          layDown(selected);
        });
        syncInputs();
        return;
      }
      // Each kind of path starts at a width that suits it, unless one was typed in.
      const width = Number($('drawPathWidth').value);
      const stock = [WALL_WIDTH, PATH_WIDTH, TUBING_WIDTH, SLIDE_WIDTH, RIVER_WIDTH, ARCH_WIDTH, WALKWAY_WIDTH, SLEIGH_WIDTH].includes(width);
      if (style === 'wall') $('drawPathWidth').value = String(WALL_WIDTH);
      else if (style === 'arch') $('drawPathWidth').value = String(stock ? ARCH_WIDTH : width);
      else if (style === 'river') $('drawPathWidth').value = String(stock ? RIVER_WIDTH : width);
      else if (style === 'tubing') $('drawPathWidth').value = String(stock ? TUBING_WIDTH : Math.max(width, 24));
      else if (style === 'slide') $('drawPathWidth').value = String(stock ? SLIDE_WIDTH : width);
      else if (style === 'walkway') $('drawPathWidth').value = String(stock ? WALKWAY_WIDTH : width);
      else if (style === 'sleighway') $('drawPathWidth').value = String(stock ? SLEIGH_WIDTH : width);
      else if (stock) $('drawPathWidth').value = String(PATH_WIDTH);
      render();
      updateChrome();
    });
    document.querySelectorAll('#drawLevelRow [data-level]').forEach((btn) => btn.addEventListener('click', () => {
      const selected = selectedFeature();
      if (selected?.type !== 'path') return;
      const level = btn.dataset.level;
      if (level === 'tunnel' && NO_TUNNEL.has(selected.style)) return;
      const set = (q) => {
        delete q.up;
        delete q.tunnel;
        if (level === 'up') q.up = true;
        else if (level === 'tunnel') q.tunnel = true;
      };
      const one = vertexIndex !== null && selected.points[vertexIndex];
      edit(() => {
        if (one) set(selected.points[vertexIndex]);
        else selected.points.forEach(set);
      });
      if (level === 'tunnel' && one) {
        const i = vertexIndex;
        const joined = selected.points[i - 1]?.tunnel || selected.points[i + 1]?.tunnel;
        if (!joined) deps?.toast('Tunnel start set. Set the next point to Tunnel too: the snow tunnel runs between tunnel points.');
      }
    }));
    document.querySelectorAll('#drawFlowRow [data-flow]').forEach((btn) => btn.addEventListener('click', () => {
      const selected = selectedFeature();
      if (selected?.type !== 'path' || isArea(selected)) return;
      const one = btn.dataset.flow === 'one';
      if (Boolean(selected.oneway) === one) return;
      edit(() => {
        if (one) selected.oneway = true;
        else delete selected.oneway;
      });
      deps?.toast(one ? 'One-way: traffic goes the way the arrows point. Flip direction turns it round.' : 'Two-way: traffic goes both ways.');
    }));
    $('drawFlowFlip').addEventListener('click', () => {
      const selected = selectedFeature();
      if (selected?.type !== 'path' || isArea(selected) || selected.points.length < 2) return;
      const n = selected.points.length;
      edit(() => {
        // The line runs the other way: its points in reverse, each keeping its level,
        // and a wall's tunnels measured from what is now its start.
        if (selected.style === 'wall' && Array.isArray(selected.tunnels)) {
          let total = 0;
          for (let i = 1; i < n; i += 1) total += Math.hypot(selected.points[i].x - selected.points[i - 1].x, selected.points[i].y - selected.points[i - 1].y);
          selected.tunnels = selected.tunnels.map((dist) => Math.round((total - dist) * 10) / 10);
        }
        selected.points.reverse();
        if (vertexIndex !== null) vertexIndex = n - 1 - vertexIndex;
      });
    });
    $('drawWayIn').addEventListener('click', () => {
      const selected = selectedFeature();
      if (selected?.type !== 'path' || selected.style !== 'parking') return;
      // The way in is the side after the first point, so starting the shape one point later moves it on a side.
      vertexIndex = null;
      edit(() => { selected.points.push(selected.points.shift()); });
    });
    $('drawPathLook').addEventListener('change', () => {
      if (syncing) return;
      const selected = selectedFeature();
      if (selected?.type === 'path' && PATH_LOOKS[selected.style]) {
        const look = $('drawPathLook').value;
        edit(() => { selected.look = look; });
      } else {
        render();
      }
    });
    $('drawGroundOpacity').addEventListener('pointerdown', () => {
      if (isGround(selectedFeature())) snapshot();
    });
    $('drawGroundOpacity').addEventListener('input', () => {
      if (syncing) return;
      const opacity = clamp(num($('drawGroundOpacity').value, 1), 0, 1);
      const selected = selectedFeature();
      if (isGround(selected)) {
        selected.opacity = opacity;
        rev += 1;
        render();
      } else if ($('drawPathStyle').value === 'ground' && draft.length) {
        render();
      }
    });
    $('drawGroundOpacity').addEventListener('change', () => {
      if (isGround(selectedFeature())) scheduleSave();
    });
    $('drawPathWidth').addEventListener('change', () => {
      if (syncing) return;
      const width = clamp(Math.round(num($('drawPathWidth').value, PATH_WIDTH)), 4, 200);
      const selected = selectedFeature();
      if (selected?.type === 'path') edit(() => { selected.width = width; });
      else $('drawPathWidth').value = String(width);
    });
    $('drawStampScale').addEventListener('change', () => {
      if (syncing) return;
      const scale = clamp(num($('drawStampScale').value, 0.2), 0.04, 8);
      const selected = selectedFeature();
      if (selected?.type === 'stamp') edit(() => { selected.scale = scale; });
      $('drawStampScale').value = String(scale);
    });
    $('drawStampRotation').addEventListener('change', () => {
      if (syncing) return;
      const rotation = num($('drawStampRotation').value, 0);
      const selected = selectedFeature();
      if (selected?.type === 'stamp') edit(() => { selected.rotation = rotation; });
    });
    const lookSelect = $('drawStampLook');
    lookSelect.innerHTML = HUT_LOOKS.map(([id, label]) => `<option value="${id}">${label}</option>`).join('');
    lookSelect.addEventListener('change', () => {
      if (syncing) return;
      const look = lookSelect.value;
      const selected = selectedFeature();
      if (selected?.type !== 'stamp' || selected.kind !== 'hut') return;
      edit(() => {
        if (look) selected.look = look;
        else delete selected.look;
      });
    });
    $('drawRefOpacity').addEventListener('pointerdown', () => {
      if (activeReference()) snapshot();
    });
    $('drawRefOpacity').addEventListener('input', () => {
      const lining = activeReference();
      if (syncing || !lining) return;
      lining.opacity = clamp(num($('drawRefOpacity').value, 0.55), 0, 1);
      rev += 1;
      render();
    });
    $('drawRefOpacity').addEventListener('change', scheduleSave);
    $('drawRefWidth').addEventListener('change', () => {
      const lining = activeReference();
      if (syncing || !lining) return;
      const aspect = lining.h / lining.w || 1;
      const width = clamp(num($('drawRefWidth').value, lining.w), 10, 20000);
      edit(() => {
        lining.w = width;
        lining.h = width * aspect;
      });
    });
    $('drawRefRotation').addEventListener('change', () => {
      const lining = activeReference();
      if (syncing || !lining) return;
      const rotation = num($('drawRefRotation').value, 0);
      edit(() => { lining.rotation = rotation; });
    });
    $('drawRefLock').addEventListener('change', () => {
      const lining = activeReference();
      if (syncing || !lining) return;
      const locked = $('drawRefLock').checked;
      edit(() => { lining.locked = locked; });
    });

    stage.addEventListener('pointerdown', onPointerDown);
    stage.addEventListener('pointermove', onPointerMove);
    stage.addEventListener('pointerup', onPointerUp);
    stage.addEventListener('pointercancel', onPointerUp);
    stage.addEventListener('wheel', onWheel, { passive: false });
    // Safari has its own pinch that would zoom the whole page.
    stage.addEventListener('gesturestart', (event) => event.preventDefault());
    stage.addEventListener('dblclick', onDoubleClick);
    window.addEventListener('keydown', onKey);
    updateChrome();
  }

  wire();

  /**
   * Loads the open map again from the server, dropping what is in hand. For
   * when something other than this editor has changed what it should show.
   */
  async function reload(wanted) {
    clearTimeout(saveTimer);
    // A save still on its way must not put the old drawing back in the editor.
    rev += 1;
    await saveChain.catch(() => {});
    if (!currentId) return;
    const kept = fittedFor;
    await load(currentId, wanted);
    fittedFor = kept;
  }

  /** Makes sure this park's maps are loaded, and says which one is open. The Skin tab paints that one. */
  async function ready() {
    const id = deps?.locationId();
    if (id && id !== currentId) await load(id);
    return { id: currentId, mapId, map: mapMeta, live };
  }

  return {
    attach(next) { deps = next; },
    open,
    flush,
    reload,
    ready,
    /** Opens a map of this park by id, such as one the History tab has just made. */
    openMap: (id) => (currentId ? switchMap(id) : Promise.resolve()),
    /** What guests are looking at changed somewhere else. */
    setLive(next) {
      live = next || null;
      renderMapPick();
    },
    /** Forgets everything, for when somebody else signs in. */
    reset() {
      clearTimeout(saveTimer);
      rev += 1;
      currentId = null;
      doc = null;
      mapMeta = null;
      mapList = [];
      live = null;
    },
    plainImage,
    inlineArt: inlineStampArt,
    postBinary,
    // The Skin tab's stage pinches the same way.
    fingerTracker,
    pinched,
    wallMarkup,
    // How a path looks in the plain drawing, for skins that leave a kind of path as drawn.
    plainPath: pathMarkup,
    defs: () => DEFS,
    STAMP_R,
    STAMP_SIZE,
    WALL_PAINT,
    geometry: { pathD, polyLength, pointAlong, roundCorners, pointInPoly, distToSeg, isGround },
  };
})();

window.ParkDraw = ParkDraw;
