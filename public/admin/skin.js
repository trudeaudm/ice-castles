/* global window, document, localStorage, URL, Blob, Image */

/**
 * Skin tab. Paints a finished picture of the park from the Draw tab's pieces
 * in the guest app's storybook style. The picture keeps the drawing's pixel
 * size, so every pin stays where it was placed.
 *
 * This file owns the settings, the island, the snow and the editor. With
 * "Hand-painted" art, skin-art.js paints the castle, trees, buildings and
 * trails over that; "Drawing stamps" keeps the Draw tab's own pieces.
 *
 * Hand-painted art can also set the park in a deep forest or in open water.
 * Those pictures run past the drawing by a border on every side. The drawing
 * keeps its place inside the picture, so no pin moves.
 */
const ParkSkin = (() => {
  const PRESETS = {
    storybook: {
      label: 'Storybook snow',
      snow: '#ffffff', shade: '#c9e2f4', cliff: '#8fd0f4', cliffDeep: '#2f6fa8', ice: '#7ec4ee',
      trail: '#f3e3c3', glow: '#7ef3ff', lamp: '#ffc56b', ink: '#2c241f',
      trailStyle: 'lantern', castleLights: 'aurora',
    },
    cliffs: {
      label: 'Snowy cliffs',
      snow: '#ffffff', shade: '#d2daf2', cliff: '#9a9cc6', cliffDeep: '#4a4670', ice: '#86cff2',
      trail: '#f0dcb6', glow: '#8be9ff', lamp: '#ffc56b', ink: '#2c241f',
      trailStyle: 'lantern', castleLights: 'warm',
    },
    moonlit: {
      label: 'Moonlit night',
      snow: '#e4ecfb', shade: '#98acdc', cliff: '#6c7cc0', cliffDeep: '#242a5e', ice: '#8fd8ff',
      trail: '#f6d9a4', glow: '#9ff6ff', lamp: '#ffb85c', ink: '#1b1838',
      trailStyle: 'lantern', castleLights: 'rainbow',
    },
    aurora: {
      label: 'Aurora glow',
      snow: '#f7fdff', shade: '#bde8ee', cliff: '#79d9e6', cliffDeep: '#25628f', ice: '#7fe3f0',
      trail: '#dffcf6', glow: '#5df0cf', lamp: '#b9fff0', ink: '#163047',
      trailStyle: 'aurora', castleLights: 'aurora',
    },
  };

  const BASE = {
    preset: 'storybook',
    art: 'painted',
    motion: 'on',
    resort: 0.5,
    setting: 'island',
    border: 160,
    edgeMist: 0.6,
    treeline: 0.5,
    floes: 0.5,
    castleHeight: 1,
    castleRagged: 0.6,
    turrets: 0.5,
    forestFill: 0.6,
    treeSize: 1.3,
    variety: 0.7,
    depth: 44,
    drips: 0.6,
    smooth: 0.55,
    wobble: 0.35,
    outline: 4,
    grain: 0.45,
    drifts: 0.45,
    sparkles: 0.4,
    trailScale: 1.5,
    trailLights: 0.45,
    castleGlow: 0.55,
    crystals: 0.5,
    lampGlow: 0.6,
    shadows: 0.6,
    clouds: 0.55,
    compass: 'bottom-left',
    compassSize: 170,
    seed: 1,
    scale: 1.5,
    quality: 0.9,
    active: false,
  };

  const RAINBOW = ['#7ef3ff', '#b993ff', '#ff94d2', '#8dffc4', '#ffd27a'];

  const SECTIONS = [
    ['look', 'Look', true],
    ['art', 'Painted art', true],
    ['island', 'Setting', true],
    ['snow', 'Snow', false],
    ['trails', 'Trails', false],
    ['lights', 'Castle and lights', false],
    ['scenery', 'Scenery', false],
    ['bake', 'Bake', false],
  ];

  const painted = (s) => s.art === 'painted';
  /** What the park sits in. Only hand-painted art can paint a forest or water. */
  const settingOf = (s) => (painted(s) ? s.setting : 'island');
  const surrounded = (s) => settingOf(s) !== 'island';
  /** How far the picture runs past the drawing on every side. */
  const borderOf = (s) => (surrounded(s) ? Math.round(s.border) : 0);

  const pct = (value) => `${Math.round(value * 100)}%`;
  const px = (value) => `${Math.round(value)} px`;
  const FIELDS = [
    { key: 'preset', section: 'look', type: 'select', label: 'Preset', options: Object.entries(PRESETS).map(([id, p]) => [id, p.label]) },
    { key: 'snow', section: 'look', type: 'color', label: 'Snow' },
    { key: 'shade', section: 'look', type: 'color', label: 'Snow shade' },
    { key: 'cliff', section: 'look', type: 'color', label: 'Cliff' },
    { key: 'cliffDeep', section: 'look', type: 'color', label: 'Cliff base' },
    { key: 'ice', section: 'look', type: 'color', label: 'Castle ice' },
    { key: 'trail', section: 'look', type: 'color', label: 'Trail' },
    { key: 'glow', section: 'look', type: 'color', label: 'Glow' },
    { key: 'lamp', section: 'look', type: 'color', label: 'Lamplight' },
    { key: 'ink', section: 'look', type: 'color', label: 'Outline' },

    { key: 'art', section: 'art', type: 'select', label: 'Art', options: [['painted', 'Hand-painted'], ['stamps', 'Drawing stamps']] },
    { key: 'resort', section: 'art', needs: painted, type: 'range', label: 'Resort-map feel', min: 0, max: 1, step: 0.05, show: pct },
    { key: 'variety', section: 'art', needs: painted, type: 'range', label: 'Variety', min: 0, max: 1, step: 0.05, show: pct },
    { key: 'castleHeight', section: 'art', needs: painted, type: 'range', label: 'Castle height', min: 0.5, max: 2.2, step: 0.05, show: (v) => `${v.toFixed(2)}×` },
    { key: 'turrets', section: 'art', needs: painted, type: 'range', label: 'Turrets', min: 0, max: 1, step: 0.05, show: pct },
    { key: 'castleRagged', section: 'art', needs: painted, type: 'range', label: 'Lumpy ice', min: 0, max: 1, step: 0.05, show: pct },
    { key: 'forestFill', section: 'art', needs: painted, type: 'range', label: 'Forest fill', min: 0, max: 1, step: 0.05, show: pct },
    { key: 'treeSize', section: 'art', needs: painted, type: 'range', label: 'Tree size', min: 0.6, max: 2.4, step: 0.05, show: (v) => `${v.toFixed(2)}×` },

    { key: 'setting', section: 'island', needs: painted, type: 'select', label: 'Setting', options: [['forest', 'Deep forest'], ['water', 'Open water'], ['island', 'Cliff island']] },
    { key: 'border', section: 'island', needs: surrounded, type: 'range', label: 'Border', min: 0, max: 400, step: 10, show: px },
    { key: 'edgeMist', section: 'island', needs: surrounded, type: 'range', label: 'Edge mist', min: 0, max: 1, step: 0.05, show: pct },
    { key: 'treeline', section: 'island', needs: (s) => settingOf(s) === 'forest', type: 'range', label: 'Trees over the edge', min: 0, max: 1, step: 0.05, show: pct },
    { key: 'floes', section: 'island', needs: (s) => settingOf(s) === 'water', type: 'range', label: 'Ice floes', min: 0, max: 1, step: 0.05, show: pct },
    { key: 'depth', section: 'island', needs: (s) => settingOf(s) !== 'forest', type: 'range', label: 'Cliff height', min: 0, max: 90, step: 1, show: px },
    { key: 'drips', section: 'island', needs: (s) => settingOf(s) !== 'forest', type: 'range', label: 'Snow drips', min: 0, max: 1, step: 0.05, show: pct },
    { key: 'smooth', section: 'island', type: 'range', label: 'Round corners', min: 0, max: 1, step: 0.05, show: pct },
    { key: 'wobble', section: 'island', type: 'range', label: 'Snowbank wobble', min: 0, max: 1, step: 0.05, show: pct },
    { key: 'outline', section: 'island', type: 'range', label: 'Outline', min: 0, max: 10, step: 0.5, show: (v) => `${v} px` },

    { key: 'grain', section: 'snow', type: 'range', label: 'Snow texture', min: 0, max: 1, step: 0.05, show: pct },
    { key: 'drifts', section: 'snow', type: 'range', label: 'Snow drifts', min: 0, max: 1, step: 0.05, show: pct },
    { key: 'sparkles', section: 'snow', type: 'range', label: 'Sparkles', min: 0, max: 1, step: 0.05, show: pct },

    { key: 'trailStyle', section: 'trails', type: 'select', label: 'Trail style', options: [['lantern', 'Lantern walk'], ['trodden', 'Trodden snow'], ['aurora', 'Aurora path']] },
    { key: 'trailScale', section: 'trails', type: 'range', label: 'Trail width', min: 0.6, max: 3, step: 0.1, show: (v) => `${v.toFixed(1)}×` },
    { key: 'trailLights', section: 'trails', type: 'range', label: 'Trail lanterns', min: 0, max: 1, step: 0.05, show: pct },

    { key: 'castleLights', section: 'lights', type: 'select', label: 'Castle lights', options: [['aurora', 'Aurora'], ['rainbow', 'Rainbow'], ['warm', 'Warm gold'], ['ice', 'Moonlight'], ['off', 'Off']] },
    { key: 'castleGlow', section: 'lights', type: 'range', label: 'Castle glow', min: 0, max: 1, step: 0.05, show: pct },
    { key: 'crystals', section: 'lights', type: 'range', label: 'Ice crystals', min: 0, max: 1, step: 0.05, show: pct },
    { key: 'lampGlow', section: 'lights', type: 'range', label: 'Lamp and hut light', min: 0, max: 1, step: 0.05, show: pct },

    { key: 'shadows', section: 'scenery', type: 'range', label: 'Shadows', min: 0, max: 1, step: 0.05, show: pct },
    { key: 'motion', section: 'scenery', needs: painted, type: 'select', label: 'Motion', options: [['on', 'Moving: fires, riders, horses, flags'], ['off', 'Still picture']] },
    { key: 'clouds', section: 'scenery', needs: (s) => !surrounded(s), type: 'range', label: 'Clouds', min: 0, max: 1, step: 0.05, show: pct },
    { key: 'compass', section: 'scenery', type: 'select', label: 'Compass', options: [['off', 'Off'], ['top-left', 'Top left'], ['top-right', 'Top right'], ['bottom-left', 'Bottom left'], ['bottom-right', 'Bottom right']] },
    { key: 'compassSize', section: 'scenery', type: 'range', label: 'Compass size', min: 80, max: 320, step: 5, show: px },

    { key: 'scale', section: 'bake', type: 'select', label: 'Sharpness', numeric: true, options: [[1, '1× — smallest file'], [1.5, '1.5× — sharp on phones'], [2, '2× — sharpest, largest file']] },
    { key: 'quality', section: 'bake', type: 'range', label: 'Picture quality', min: 0.6, max: 0.98, step: 0.01, show: pct },
  ];

  const HINTS = {
    look: 'A preset fills in every colour. Change any swatch after that.',
    art: 'Hand-painted draws every wall, tree and building from scratch, so no two look alike. Castle walls are fused lumps of ice with turrets: Turrets sets how many rise along a wall, Lumpy ice how uneven it stands and how rough its edges are, from smooth and rounded to broken and jutting. Resort-map feel adds long blue shadows, sunlit snow, haze, mountains, flags and snowmen. Fir stamps grow into woods; Forest fill sets how far. Shuffle, under Scenery, repaints them all.',
    island: 'Deep forest and Open water paint past the edge of the drawing by the Border, so the park never ends in a hard line. No pin moves. Cliff island floats the park on the page. In water, Cliff height is the ice bank at the shore.',
    snow: 'Texture adds wind ripples and soft hollows. Drifts are the hummocks and wind marks; hand-painted art adds rocks and animal tracks.',
    trails: 'Packed-snow paths use this style. Boardwalks and bridges stay wooden.',
    lights: 'Crystals stand at the open ends of castle walls and take the castle light colour.',
    scenery: 'Shuffle moves the drifts, sparkles, clouds, and drips, and repaints hand-painted art. The drawing does not move.',
    bake: 'Sharper pictures look better zoomed in but take longer to load on a phone. A forest or water picture is a bigger file than a cliff island; a smaller Border, lower Picture quality or lower Sharpness all trim it.',
  };

  const $ = (id) => document.getElementById(id);
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const num = (value, fallback = 0) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  };
  const r1 = (value) => Math.round(num(value) * 10) / 10;
  const r2 = (value) => Math.round(num(value) * 100) / 100;

  const draw = () => window.ParkDraw;
  const geo = () => window.ParkDraw.geometry;

  /* ------------------------------- settings ------------------------------- */

  function defaults(presetId) {
    const id = PRESETS[presetId] ? presetId : 'storybook';
    const { label, ...look } = PRESETS[id];
    return { ...BASE, ...look, preset: id };
  }

  function cleanSettings(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const out = defaults(src.preset);
    FIELDS.forEach((field) => {
      const value = src[field.key];
      if (value === undefined || value === null) return;
      if (field.type === 'color') {
        if (/^#[0-9a-f]{6}$/i.test(String(value))) out[field.key] = String(value).toLowerCase();
      } else if (field.type === 'range') {
        out[field.key] = clamp(num(value, out[field.key]), field.min, field.max);
      } else if (field.type === 'select') {
        const option = field.options.find(([id]) => String(id) === String(value));
        if (option) out[field.key] = option[0];
      }
    });
    out.seed = Math.round(clamp(num(src.seed, BASE.seed), 1, 99999));
    out.active = Boolean(src.active);
    return out;
  }

  /** Short fingerprint of what a bake would paint, so the panel can say when guests are behind. */
  function signature(drawing, s) {
    const look = {};
    FIELDS.forEach((field) => {
      if (field.section !== 'bake') look[field.key] = s[field.key];
    });
    look.seed = s.seed;
    // Which way paths cross the walls changes the picture too. (Left out when there are none,
    // so a drawing without any keeps the signature it always had.)
    const parts = [drawing.width, drawing.height, drawing.features, look];
    if (Array.isArray(drawing.crossings) && drawing.crossings.length) parts.push(drawing.crossings);
    const text = JSON.stringify(parts);
    let hash = 5381;
    for (let i = 0; i < text.length; i += 1) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
    return `s${hash.toString(36)}`;
  }

  /* -------------------------------- helpers ------------------------------- */

  function rng(seed) {
    let a = (seed >>> 0) || 1;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hexRgb(hex) {
    const n = parseInt(String(hex).slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function mix(a, b, t) {
    const from = hexRgb(a);
    const to = hexRgb(b);
    return `#${from.map((v, i) => Math.round(v + (to[i] - v) * clamp(t, 0, 1)).toString(16).padStart(2, '0')).join('')}`;
  }

  const shadowInk = (s) => mix(s.cliffDeep, '#0a1a33', 0.45);

  function signedArea(points) {
    let area = 0;
    for (let i = 0; i < points.length; i += 1) {
      const p = points[i];
      const q = points[(i + 1) % points.length];
      area += p.x * q.y - q.x * p.y;
    }
    return area / 2;
  }

  function chaikin(points, ratio, rounds) {
    let pts = points;
    for (let round = 0; round < rounds; round += 1) {
      const next = [];
      pts.forEach((p, i) => {
        const q = pts[(i + 1) % pts.length];
        next.push({ x: p.x + (q.x - p.x) * ratio, y: p.y + (q.y - p.y) * ratio });
        next.push({ x: p.x + (q.x - p.x) * (1 - ratio), y: p.y + (q.y - p.y) * (1 - ratio) });
      });
      pts = next;
    }
    return pts;
  }

  function resampleLoop(points, step) {
    const loop = [...points, points[0]];
    const total = geo().polyLength(loop);
    const count = Math.max(12, Math.round(total / step));
    const out = [];
    let seg = 1;
    let segStart = 0;
    let segLen = Math.hypot(loop[1].x - loop[0].x, loop[1].y - loop[0].y);
    for (let i = 0; i < count; i += 1) {
      const d = (i / count) * total;
      while (d > segStart + segLen && seg < loop.length - 1) {
        segStart += segLen;
        seg += 1;
        segLen = Math.hypot(loop[seg].x - loop[seg - 1].x, loop[seg].y - loop[seg - 1].y);
      }
      const t = segLen ? (d - segStart) / segLen : 0;
      const a = loop[seg - 1];
      const b = loop[seg];
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
    return out;
  }

  function loopNormals(points) {
    const outward = signedArea(points) > 0 ? 1 : -1;
    const n = points.length;
    return points.map((_, i) => {
      const a = points[(i - 1 + n) % n];
      const b = points[(i + 1) % n];
      const tx = b.x - a.x;
      const ty = b.y - a.y;
      const len = Math.hypot(tx, ty) || 1;
      return { x: (outward * ty) / len, y: (-outward * tx) / len };
    });
  }

  function wobble(points, amp, rand) {
    if (amp <= 0) return points;
    const n = points.length;
    const knots = Math.max(4, Math.round(n / 5));
    const values = Array.from({ length: knots }, () => rand() * 2 - 1);
    const normals = loopNormals(points);
    return points.map((p, i) => {
      const f = (i / n) * knots;
      const k = Math.floor(f);
      const ease = (1 - Math.cos((f - k) * Math.PI)) / 2;
      const a = values[k % knots];
      const b = values[(k + 1) % knots];
      const off = (a + (b - a) * ease) * amp;
      return { x: p.x + normals[i].x * off, y: p.y + normals[i].y * off };
    });
  }

  const loopD = (points) => `${geo().pathD(points)} Z`;

  /* ------------------------------ scene plan ------------------------------ */

  /**
   * Pushes the shoreline out into bays and headlands, never inward, so nothing
   * drawn near the edge is left hanging over the cliff.
   */
  function swell(points, amp, rand, bounds) {
    if (amp <= 0) return points;
    const n = points.length;
    const wave = (every) => {
      const knots = Math.max(3, Math.round(n / every));
      const values = Array.from({ length: knots }, () => rand());
      return (i) => {
        const f = (i / n) * knots;
        const k = Math.floor(f);
        const ease = (1 - Math.cos((f - k) * Math.PI)) / 2;
        return values[k % knots] + (values[(k + 1) % knots] - values[k % knots]) * ease;
      };
    };
    const broad = wave(20);
    const mid = wave(7);
    const normals = loopNormals(points);
    return points.map((p, i) => {
      const off = amp * (broad(i) * 0.75 + mid(i) * 0.4);
      return {
        x: clamp(p.x + normals[i].x * off, bounds.x0, bounds.x1),
        y: clamp(p.y + normals[i].y * off, bounds.y0, bounds.y1),
      };
    });
  }

  function islandOf(feature, s, index, drawing) {
    let pts = feature.points.map((p) => ({ x: p.x, y: p.y }));
    if (s.smooth > 0) pts = chaikin(pts, 0.25 * s.smooth, 3);
    pts = resampleLoop(pts, 12);
    pts = wobble(pts, s.wobble * 11, rng(s.seed * 31 + 11 + index));
    if (s.art === 'painted') {
      const edge = 6 + s.outline;
      const reach = (lo, hi, min, max) => ({ lo: Math.min(lo, min), hi: Math.max(hi, max) });
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const x = reach(edge, drawing.width - edge, Math.min(...xs), Math.max(...xs));
      const y = reach(edge, drawing.height - edge - s.depth, Math.min(...ys), Math.max(...ys));
      pts = swell(pts, s.wobble * 34, rng(s.seed * 31 + 71 + index), { x0: x.lo, x1: x.hi, y0: y.lo, y1: y.hi });
      pts = chaikin(pts, 0.25, 1);
    }
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    return {
      id: `skIsland${index}`,
      pts,
      norms: loopNormals(pts),
      area: Math.abs(signedArea(pts)),
      box: { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) },
    };
  }

  function obstaclesOf(drawing, s) {
    const segs = [];
    const dots = [];
    drawing.features.forEach((f) => {
      if (f.type === 'stamp') {
        dots.push({ x: f.x, y: f.y, r: (draw().STAMP_R[f.kind] || 30) * f.scale });
      } else if (f.type === 'path' && f.style !== 'ground' && f.style !== 'parking' && f.style !== 'mound') {
        const r = f.style === 'wall' ? f.width * 1.3 + 8 : (f.width * s.trailScale) / 2 + 4;
        for (let i = 1; i < f.points.length; i += 1) segs.push({ a: f.points[i - 1], b: f.points[i], r });
      }
    });
    return { segs, dots };
  }

  function clearOf(obs, x, y, pad) {
    for (const dot of obs.dots) if (Math.hypot(x - dot.x, y - dot.y) < dot.r + pad) return false;
    for (const seg of obs.segs) if (geo().distToSeg(x, y, seg.a, seg.b) < seg.r + pad) return false;
    return true;
  }

  function onSnow(ctx, x, y, pad) {
    return ctx.islands.some((island) => {
      if (!geo().pointInPoly(x, y, island.pts)) return false;
      for (let i = 0; i < island.pts.length; i += 1) {
        const p = island.pts[i];
        if (Math.abs(p.x - x) < pad && Math.abs(p.y - y) < pad && Math.hypot(p.x - x, p.y - y) < pad) return false;
      }
      return true;
    });
  }

  function scatter(ctx, count, seedOffset, pad, test) {
    const rand = rng(ctx.s.seed * 31 + seedOffset);
    const { x0, y0, x1, y1 } = ctx.box;
    const out = [];
    for (let tries = 0; out.length < count && tries < count * 14; tries += 1) {
      const x = x0 + rand() * (x1 - x0);
      const y = y0 + rand() * (y1 - y0);
      const size = rand();
      if (!onSnow(ctx, x, y, pad)) continue;
      if (test && !test(x, y, size)) continue;
      out.push({ x, y, size });
    }
    return out;
  }

  function planDrips(ctx) {
    const { s, islands, lip } = ctx;
    const room = s.depth - lip;
    if (s.drips <= 0 || room < 4) return [];
    const rand = rng(s.seed * 31 + 3);
    const drips = [];
    islands.forEach((island) => {
      let skip = 0;
      island.pts.forEach((p, i) => {
        const roll = rand();
        const len = rand();
        const wide = rand();
        if (skip > 0) {
          skip -= 1;
          return;
        }
        if (island.norms[i].y < 0.45 || roll > s.drips * 0.9) return;
        const rx = 3 + wide * 4.5;
        drips.push({
          x: p.x,
          y: p.y + lip - 1.5,
          rx,
          len: Math.min(room * 0.85, (5 + len * 15) * (0.55 + s.drips * 0.6)),
        });
        skip = rx > 5.5 ? 1 : 0;
      });
    });
    return drips;
  }

  function puffsOf(r, rand) {
    const puffs = [{ x: 0, y: 0, r }];
    const side = 1 + Math.round(rand());
    for (let i = 1; i <= side; i += 1) {
      const k = i / (side + 0.6);
      puffs.push({ x: -r * (0.75 + 0.35 * i), y: r * (0.12 + k * 0.25), r: r * (0.8 - k * 0.35) });
      puffs.push({ x: r * (0.75 + 0.35 * i), y: r * (0.1 + k * 0.22), r: r * (0.78 - k * 0.33) });
    }
    return puffs;
  }

  function coversTop(cloud, islands) {
    return cloud.puffs.some((puff) => {
      for (let a = 200; a <= 340; a += 20) {
        const rad = (a * Math.PI) / 180;
        const x = cloud.x + puff.x + Math.cos(rad) * puff.r;
        const y = cloud.y + puff.y + Math.sin(rad) * puff.r;
        if (islands.some((island) => geo().pointInPoly(x, y, island.pts))) return true;
      }
      return false;
    });
  }

  function planClouds(ctx) {
    const { s, islands, W, H } = ctx;
    if (s.clouds <= 0) return [];
    const rand = rng(s.seed * 31 + 9);
    const spacing = 150 - s.clouds * 50;
    const clouds = [];
    islands.forEach((island) => {
      let walked = spacing * rand();
      island.pts.forEach((p, i) => {
        const prev = island.pts[(i - 1 + island.pts.length) % island.pts.length];
        walked += Math.hypot(p.x - prev.x, p.y - prev.y);
        const n = island.norms[i];
        const roll = rand();
        const size = rand();
        const jitter = rand();
        const front = rand();
        if (walked < spacing) return;
        if (n.y < 0.3 && Math.abs(n.x) < 0.8) return;
        if (roll > 0.35 + s.clouds * 0.6) return;
        walked = 0;
        let r = (24 + size * 30) * (0.7 + s.clouds * 0.6);
        const x = p.x + n.x * r * 0.6 + (jitter - 0.5) * 30;
        const y = p.y + s.depth + (n.y > 0.3 ? r * 0.3 : r * 0.05);
        r = Math.min(r, x / 2.05, (W - x) / 2.05, (H - y) / 1.15, y / 1.1);
        if (r < 14) return;
        const cloud = { x, y, r, front: false, puffs: puffsOf(r, rand) };
        if (n.y > 0.45 && front < 0.6 && s.depth > 6 && !coversTop(cloud, islands)) cloud.front = true;
        clouds.push(cloud);
      });
    });
    return clouds;
  }

  function planScene(drawing, s) {
    const g = geo();
    const islands = drawing.features
      .filter((f) => g.isGround(f) && f.points.length >= 3)
      .map((f, i) => islandOf(f, s, i, drawing));
    const box = islands.length
      ? islands.reduce((acc, island) => ({
        x0: Math.min(acc.x0, island.box.x0),
        y0: Math.min(acc.y0, island.box.y0),
        x1: Math.max(acc.x1, island.box.x1),
        y1: Math.max(acc.y1, island.box.y1),
      }), { ...islands[0].box })
      : { x0: 0, y0: 0, x1: drawing.width, y1: drawing.height };
    const ctx = {
      s,
      W: drawing.width,
      H: drawing.height,
      islands,
      box,
      area: islands.reduce((sum, island) => sum + island.area, 0),
      lip: s.depth > 0 ? clamp(s.depth * 0.22, 3, 12) : 0,
      obs: obstaclesOf(drawing, s),
      walls: drawing.features.filter((f) => f.type === 'path' && f.style === 'wall'),
      stamps: drawing.features.filter((f) => f.type === 'stamp'),
    };
    ctx.drips = planDrips(ctx);
    ctx.clouds = planClouds(ctx);
    ctx.hollows = scatter(ctx, Math.round(ctx.area / 80000), 21, 0);
    ctx.crystals = planCrystals(ctx);
    return ctx;
  }

  function planCrystals(ctx) {
    const { s, walls } = ctx;
    if (s.crystals <= 0) return [];
    const rand = rng(s.seed * 31 + 23);
    const out = [];
    walls.forEach((f, wall) => {
      const first = f.points[0];
      const last = f.points[f.points.length - 1];
      const ends = Math.hypot(first.x - last.x, first.y - last.y) < 2 ? [] : [first, last];
      ends.forEach((p) => {
        const roll = rand();
        const size = rand();
        if (roll > s.crystals) return;
        if (out.some((c) => Math.hypot(c.x - p.x, c.y - p.y) < 64)) return;
        out.push({ x: p.x, y: p.y, wall, h: (18 + f.width * 1.6) * (0.8 + size * 0.5) });
      });
    });
    return out;
  }

  /* ------------------------------- painting ------------------------------- */

  function glowFor(index, s) {
    if (s.castleLights === 'rainbow') return RAINBOW[(index + s.seed) % RAINBOW.length];
    if (s.castleLights === 'warm') return s.lamp;
    if (s.castleLights === 'ice') return mix(s.ice, '#ffffff', 0.35);
    return s.glow;
  }

  function wallPaint(s, glow) {
    const lit = s.castleLights !== 'off';
    return {
      ink: s.ink,
      ice: lit ? mix(s.ice, glow, s.castleGlow * 0.38) : s.ice,
      snow: mix(s.snow, '#ffffff', 0.5),
      flute: mix(s.ice, '#ffffff', 0.75),
      spot: mix(s.shade, '#ffffff', 0.4),
      mouthDeep: mix(s.cliffDeep, s.ink, 0.45),
      mouthLit: lit ? mix(glow, s.cliffDeep, 0.25) : mix(s.ice, s.cliffDeep, 0.5),
      shadow: shadowInk(s),
      shadowOpacity: r2(0.08 + s.shadows * 0.26),
    };
  }

  function skinDefs(ctx) {
    const { s, W, H, islands } = ctx;
    const [r, g, b] = hexRgb(mix(s.shade, s.cliff, 0.4)).map((v) => r2(v / 255));
    const copies = (from) => {
      const steps = ctx.steps;
      const out = [];
      islands.forEach((island) => {
        for (let k = from; k <= steps; k += 1) out.push(`<use href="#${island.id}" y="${r1((s.depth * k) / Math.max(steps, 1))}"/>`);
      });
      return out.join('');
    };
    return `
      ${islands.map((island) => `<path id="${island.id}" d="${loopD(island.pts)}"/>`).join('')}
      <linearGradient id="skSnow" x1="0" y1="0" x2="0.55" y2="1">
        <stop offset="0" stop-color="${s.snow}"/><stop offset="1" stop-color="${mix(s.snow, s.shade, 0.45)}"/>
      </linearGradient>
      <radialGradient id="skPool">
        <stop offset="0" stop-color="${s.lamp}" stop-opacity="0.7"/>
        <stop offset="0.45" stop-color="${s.lamp}" stop-opacity="0.26"/>
        <stop offset="1" stop-color="${s.lamp}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="skPoolGlow">
        <stop offset="0" stop-color="${s.glow}" stop-opacity="0.75"/>
        <stop offset="0.45" stop-color="${s.glow}" stop-opacity="0.28"/>
        <stop offset="1" stop-color="${s.glow}" stop-opacity="0"/>
      </radialGradient>
      <clipPath id="skTop">${useAll(islands)}</clipPath>
      <clipPath id="skCliff">${copies(1)}</clipPath>
      <filter id="skFloat" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="18"/></filter>
      <filter id="skEdge" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="13"/></filter>
      <filter id="skHollow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="24"/></filter>
      <filter id="skGlow" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur stdDeviation="14"/></filter>
      <filter id="skGlowSoft" x="-25%" y="-25%" width="150%" height="150%"><feGaussianBlur stdDeviation="5"/></filter>
      <filter id="skSoftShadow" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="2.4"/></filter>
      <filter id="skDrop" x="-20%" y="-20%" width="140%" height="150%">
        <feDropShadow dx="0" dy="6" stdDeviation="6" flood-color="${shadowInk(s)}" flood-opacity="0.35"/>
      </filter>
      <filter id="skWind" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}">
        <feTurbulence type="fractalNoise" baseFrequency="0.0045 0.016" numOctaves="3" seed="${s.seed}"/>
        <feColorMatrix type="matrix" values="0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 3.2 0 0 0 -1.3"/>
      </filter>`;
  }

  function useAll(islands, attrs = '') {
    return islands.map((island) => `<use href="#${island.id}"${attrs}/>`).join('');
  }

  function islandLayer(ctx) {
    const { s, islands, steps, lip, W, H } = ctx;
    if (!islands.length) return '';
    const depth = s.depth;
    const out = [];
    // A clearing in a forest lies flat: nothing under it, and the trees are its edge.
    if (s.shadows > 0 && !ctx.flat) {
      out.push(`<g fill="${shadowInk(s)}" opacity="${r2(0.1 + s.shadows * 0.24)}" filter="url(#skFloat)">${useAll(islands, ` x="${r1(6 + depth * 0.2)}" y="${r1(depth + 16)}"`)}</g>`);
    }
    if (s.outline > 0 && !ctx.flat) {
      const copies = [];
      islands.forEach((island) => {
        for (let k = 0; k <= steps; k += 1) copies.push(`<use href="#${island.id}" y="${r1(steps ? (depth * k) / steps : 0)}"/>`);
      });
      out.push(`<g fill="${s.ink}" stroke="${s.ink}" stroke-width="${r1(s.outline * 2)}" stroke-linejoin="round">${copies.join('')}</g>`);
    }
    if (steps) {
      const bands = [];
      islands.forEach((island) => {
        for (let k = steps; k >= 1; k -= 1) {
          bands.push(`<use href="#${island.id}" y="${r1((depth * k) / steps)}" fill="${mix(s.cliff, s.cliffDeep, Math.pow(k / steps, 0.85))}"/>`);
        }
      });
      out.push(`<g>${bands.join('')}</g>`);
      out.push(fluteLayer(ctx));
      const lipColor = mix(s.snow, s.shade, 0.7);
      const dripD = ({ x, y, rx, len }) => `M${r1(x - rx)} ${r1(y)}C${r1(x - rx)} ${r1(y + len * 0.75)} ${r1(x - rx * 0.55)} ${r1(y + len)} ${r1(x)} ${r1(y + len)}C${r1(x + rx * 0.55)} ${r1(y + len)} ${r1(x + rx)} ${r1(y + len * 0.75)} ${r1(x + rx)} ${r1(y)}Z`;
      if (s.outline > 0) {
        out.push(`<g fill="${s.ink}" stroke="${s.ink}" stroke-width="${r1(Math.max(1.2, s.outline * 0.6))}" stroke-linejoin="round">${useAll(islands, ` y="${r1(lip)}"`)}${ctx.drips.map((drip) => `<path d="${dripD(drip)}"/>`).join('')}</g>`);
      }
      out.push(`<g fill="${lipColor}">${useAll(islands, ` y="${r1(lip)}"`)}${ctx.drips.map((drip) => `<path d="${dripD(drip)}"/>`).join('')}</g>`);
      if (ctx.drips.length) {
        out.push(`<g fill="#ffffff" opacity="0.65">${ctx.drips.filter((drip) => drip.len > 8).map((drip) => `<ellipse cx="${r1(drip.x - drip.rx * 0.3)}" cy="${r1(drip.y + drip.len * 0.5)}" rx="${r1(drip.rx * 0.26)}" ry="${r1(drip.len * 0.16)}"/>`).join('')}</g>`);
      }
    }
    out.push(`<g fill="url(#skSnow)">${useAll(islands)}</g>`);
    const hollows = ctx.hollows.map(({ x, y, size }) => {
      const rx = 60 + size * 120;
      return `<ellipse cx="${r1(x)}" cy="${r1(y)}" rx="${r1(rx)}" ry="${r1(rx * 0.34)}"/>`;
    }).join('');
    out.push(`<g clip-path="url(#skTop)">
      ${s.grain > 0 && hollows ? `<g fill="${mix(s.shade, s.cliff, 0.2)}" opacity="${r2(s.grain * 0.7)}" filter="url(#skHollow)">${hollows}</g>` : ''}
      <g fill="none" stroke="${s.shade}" stroke-width="44" filter="url(#skEdge)" opacity="0.85">${useAll(islands)}</g>
      ${s.grain > 0 ? `<rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff" filter="url(#skWind)" opacity="${r2(Math.min(1, s.grain * 0.9))}"/>` : ''}
      <g fill="none" stroke="#ffffff" stroke-width="4.5" opacity="0.9">${useAll(islands)}</g>
    </g>`);
    return out.join('');
  }

  function fluteLayer(ctx) {
    const { s, islands, lip } = ctx;
    if (s.depth < 12) return '';
    const rand = rng(s.seed * 31 + 5);
    const light = mix(s.cliff, '#ffffff', 0.5);
    const dark = mix(s.cliffDeep, s.ink, 0.3);
    const lines = [];
    islands.forEach((island) => {
      island.pts.forEach((p, i) => {
        const a = rand();
        const b = rand();
        const c = rand();
        if (i % 3 || island.norms[i].y < 0.4) return;
        const x = p.x + (a - 0.5) * 6;
        const top = p.y + lip + 3;
        const bottom = p.y + s.depth * (0.45 + b * 0.45);
        if (c < 0.72) {
          lines.push(`<path d="M${r1(x)} ${r1(top)}V${r1(bottom)}" stroke="${light}" stroke-width="${r1(2 + c * 3)}" opacity="0.55"/>`);
        } else {
          lines.push(`<path d="M${r1(x)} ${r1(top + s.depth * 0.2)}V${r1(bottom)}" stroke="${dark}" stroke-width="1.6" opacity="0.35"/>`);
        }
      });
    });
    return `<g clip-path="url(#skCliff)" fill="none" stroke-linecap="round">${lines.join('')}</g>`;
  }

  function driftLayer(ctx) {
    const { s } = ctx;
    if (s.drifts <= 0 || !ctx.islands.length) return '';
    const count = Math.round((s.drifts * ctx.area) / 12000);
    const spots = scatter(ctx, count, 13, 26, (x, y, size) => clearOf(ctx.obs, x, y, 8 + size * 16));
    const mound = (x, y, a) => `<path d="M${r1(x - a)} ${r1(y)}Q${r1(x)} ${r1(y + a * 0.6)} ${r1(x + a)} ${r1(y)}Q${r1(x)} ${r1(y + a * 0.24)} ${r1(x - a)} ${r1(y)}Z"/>`;
    const soft = spots.map(({ x, y, size }) => `<ellipse cx="${r1(x)}" cy="${r1(y + 3)}" rx="${r1(11 + size * 20)}" ry="${r1(4 + size * 5)}"/>`).join('');
    const marks = spots.map(({ x, y, size }) => {
      const a = 10 + size * 20;
      return mound(x, y, a) + (size > 0.5 ? mound(x + a * 0.95, y - a * 0.12, a * 0.55) : '');
    }).join('');
    return `<g fill="${s.shade}" opacity="0.5" filter="url(#skSoftShadow)">${soft}</g>
      <g fill="${mix(s.shade, s.cliff, 0.35)}">${marks}</g>`;
  }

  function crystalLayer(ctx) {
    const { s } = ctx;
    if (!ctx.crystals.length) return '';
    const lit = s.castleLights !== 'off';
    const glows = [];
    const gems = [];
    ctx.crystals.forEach(({ x, y, h, wall }) => {
      const color = lit ? glowFor(wall, s) : s.ice;
      const w = h * 0.34;
      const top = y - h;
      const shoulder = y - h * 0.6;
      const foot = w * 0.6;
      const outline = `M${r1(x)} ${r1(top)}L${r1(x + w)} ${r1(shoulder)}L${r1(x + foot)} ${r1(y)}L${r1(x - foot)} ${r1(y)}L${r1(x - w)} ${r1(shoulder)}Z`;
      if (lit) glows.push(`<circle cx="${r1(x)}" cy="${r1(y - h * 0.5)}" r="${r1(h * 0.75)}" fill="${color}"/>`);
      gems.push(`<g>
        <ellipse cx="${r1(x + w * 0.3)}" cy="${r1(y + 1)}" rx="${r1(w * 0.95)}" ry="${r1(Math.max(2, w * 0.3))}" fill="${shadowInk(s)}" opacity="${r2(0.15 + s.shadows * 0.25)}"/>
        <path d="${outline}" fill="${mix(color, s.cliffDeep, 0.3)}"/>
        <path d="M${r1(x)} ${r1(top)}L${r1(x - w)} ${r1(shoulder)}L${r1(x - foot)} ${r1(y)}L${r1(x)} ${r1(y)}Z" fill="${mix(color, '#ffffff', 0.55)}"/>
        <path d="M${r1(x)} ${r1(top)}L${r1(x + w * 0.45)} ${r1(shoulder)}L${r1(x)} ${r1(y - h * 0.12)}Z" fill="${mix(color, '#ffffff', 0.25)}"/>
        <path d="M${r1(x - w * 0.55)} ${r1(shoulder + h * 0.05)}L${r1(x - w * 0.2)} ${r1(top + h * 0.2)}" stroke="#ffffff" stroke-width="${r1(Math.max(1.2, w * 0.18))}" stroke-linecap="round" opacity="0.9"/>
        ${s.outline > 0 ? `<path d="${outline}" fill="none" stroke="${s.ink}" stroke-width="${r1(Math.max(1.2, s.outline * 0.5))}" stroke-linejoin="round"/>` : ''}
      </g>`);
    });
    const halo = glows.length
      ? `<g filter="url(#skGlow)" opacity="${r2(0.25 + s.castleGlow * 0.55)}">${glows.join('')}</g>`
      : '';
    return halo + gems.join('');
  }

  function sparkleLayer(ctx) {
    const { s } = ctx;
    if (s.sparkles <= 0 || !ctx.islands.length) return '';
    const count = Math.round((s.sparkles * ctx.area) / 8000);
    const spots = scatter(ctx, count, 17, 8, (x, y) => clearOf({ segs: [], dots: ctx.obs.dots }, x, y, 2));
    const star = ({ x, y, size }) => {
      const r = 3 + size * 4.5;
      const k = r * 0.22;
      return `<path d="M${r1(x)} ${r1(y - r)}L${r1(x + k)} ${r1(y - k)}L${r1(x + r)} ${r1(y)}L${r1(x + k)} ${r1(y + k)}L${r1(x)} ${r1(y + r)}L${r1(x - k)} ${r1(y + k)}L${r1(x - r)} ${r1(y)}L${r1(x - k)} ${r1(y - k)}Z"/>`;
    };
    return `<g fill="${mix(s.glow, s.cliff, 0.35)}" opacity="0.85">${spots.map(star).join('')}</g>
      <g fill="#ffffff">${spots.map(({ x, y, size }) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(0.8 + size * 0.9)}"/>`).join('')}</g>`;
  }

  function lampLayer(ctx) {
    const { s, stamps } = ctx;
    if (s.lampGlow <= 0) return '';
    const pools = stamps.filter((f) => f.kind === 'lamp' || f.kind === 'hut').map((f) => {
      const [w, h] = draw().STAMP_SIZE[f.kind].map((v) => v * f.scale);
      const r = f.kind === 'lamp' ? (h * 1.7 + 14) * (0.55 + s.lampGlow) : w * (0.55 + s.lampGlow * 0.9);
      const cy = f.y + h * (f.kind === 'lamp' ? 0.32 : 0.4);
      return `<circle cx="${r1(f.x)}" cy="${r1(cy)}" r="${r1(r)}"/>`;
    });
    return pools.length ? `<g fill="url(#skPool)" opacity="${r2(Math.min(1, 0.35 + s.lampGlow * 0.65))}">${pools.join('')}</g>` : '';
  }

  function castleGlowLayer(ctx) {
    const { s, walls } = ctx;
    if (s.castleLights === 'off' || s.castleGlow <= 0 || !walls.length) return '';
    const g = geo();
    const strokes = walls.map((f, i) => `<path d="${g.pathD(g.roundCorners(f.points, Math.max(8, f.width)))}" stroke="${glowFor(i, s)}" stroke-width="${r1(f.width * 2.4 + 26)}"/>`);
    return `<g fill="none" stroke-linecap="round" stroke-linejoin="round" filter="url(#skGlow)" opacity="${r2(0.3 + s.castleGlow * 0.6)}">${strokes.join('')}</g>`;
  }

  function stampShadowLayer(ctx) {
    const { s, stamps } = ctx;
    if (s.shadows <= 0 || !stamps.length) return '';
    const marks = stamps.map((f) => {
      const [w, h] = (draw().STAMP_SIZE[f.kind] || [60, 60]).map((v) => v * f.scale);
      return `<ellipse cx="${r1(f.x + w * 0.14)}" cy="${r1(f.y + h * 0.43)}" rx="${r1(w * 0.5)}" ry="${r1(Math.max(1.5, w * 0.18))}"/>`;
    });
    return `<g fill="${shadowInk(s)}" opacity="${r2(s.shadows * 0.42)}" filter="url(#skSoftShadow)">${marks.join('')}</g>`;
  }

  const ROUND = 'fill="none" stroke-linecap="round" stroke-linejoin="round"';

  function trailLights(points, width, ctx) {
    const { s } = ctx;
    if (s.trailLights <= 0) return '';
    const g = geo();
    const total = g.polyLength(points);
    const spacing = 300 - s.trailLights * 220;
    const aurora = s.trailStyle === 'aurora';
    const post = aurora ? mix(s.glow, '#ffffff', 0.3) : s.lamp;
    const spots = [];
    let side = 1;
    for (let d = spacing * 0.5; d < total; d += spacing) {
      const at = g.pointAlong(points, d);
      spots.push({ x: r1(at.x + at.nx * side * (width / 2 + 8)), y: r1(at.y + at.ny * side * (width / 2 + 8)) });
      side = -side;
    }
    if (!spots.length) return '';
    const dots = (r) => spots.map(({ x, y }) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('');
    return `<g fill="url(#${aurora ? 'skPoolGlow' : 'skPool'})">${dots(24)}</g>
      <g fill="${post}" stroke="${s.ink}" stroke-width="1.5">${dots(4.4)}</g>
      <g fill="#ffffff">${dots(1.6)}</g>`;
  }

  function trailMarkup(feature, ctx) {
    const { s } = ctx;
    const g = geo();
    const points = g.roundCorners(feature.points, 18 + s.smooth * 70);
    const d = g.pathD(points);
    const w = Math.max(1, feature.width * s.trailScale);
    const o = s.outline;
    let body;
    if (s.trailStyle === 'aurora') {
      body = `<path d="${d}" ${ROUND} stroke="${s.glow}" stroke-width="${r1(w * 2.8)}" opacity="0.4" filter="url(#skGlowSoft)"/>
        <path d="${d}" ${ROUND} stroke="${mix(s.glow, s.cliffDeep, 0.55)}" stroke-width="${r1(w + o * 1.2 + 1)}"/>
        <path d="${d}" ${ROUND} stroke="${mix(s.glow, '#ffffff', 0.55)}" stroke-width="${r1(w)}"/>
        <path d="${d}" ${ROUND} stroke="#ffffff" stroke-width="${r1(w * 0.36)}" opacity="0.9"/>`;
    } else if (s.trailStyle === 'trodden') {
      body = `<path d="${d}" ${ROUND} stroke="${mix(s.shade, s.cliffDeep, 0.2)}" stroke-width="${r1(w + 3)}" opacity="0.55"/>
        <path d="${d}" ${ROUND} stroke="${mix(s.shade, s.snow, 0.2)}" stroke-width="${r1(w)}"/>
        <path d="${d}" fill="none" stroke="${mix(s.shade, s.cliffDeep, 0.3)}" stroke-width="${r1(w * 0.22)}" stroke-dasharray="${r1(w * 0.3)} ${r1(w * 0.9)}" stroke-linecap="round" opacity="0.45"/>`;
    } else {
      body = `${o > 0 ? `<path d="${d}" ${ROUND} stroke="${s.ink}" stroke-width="${r1(w + o * 1.5)}"/>` : ''}
        <path d="${d}" ${ROUND} stroke="${mix(s.trail, '#7a5236', 0.38)}" stroke-width="${r1(w)}"/>
        <path d="${d}" ${ROUND} stroke="${s.trail}" stroke-width="${r1(w * 0.78)}"/>
        <path d="${d}" ${ROUND} stroke="${mix(s.trail, '#ffffff', 0.55)}" stroke-width="${r1(w * 0.24)}" opacity="0.85"/>`;
    }
    return `<g>${body}${trailLights(points, w, ctx)}</g>`;
  }

  function woodMarkup(feature, ctx) {
    const { s } = ctx;
    const g = geo();
    const d = g.pathD(g.roundCorners(feature.points, 14 + s.smooth * 50));
    const w = Math.max(4, feature.width * s.trailScale);
    const bridge = feature.style === 'bridge';
    const plank = '#b98a58';
    const seam = '#7d5434';
    return `<g>
      ${bridge && s.shadows > 0 ? `<path d="${d}" ${ROUND} stroke="${shadowInk(s)}" stroke-width="${r1(w + 14)}" opacity="${r2(s.shadows * 0.35)}" filter="url(#skSoftShadow)" transform="translate(4 8)"/>` : ''}
      ${s.outline > 0 ? `<path d="${d}" ${ROUND} stroke="${s.ink}" stroke-width="${r1(w + s.outline * 1.5 + (bridge ? 6 : 0))}"/>` : ''}
      ${bridge ? `<path d="${d}" ${ROUND} stroke="${seam}" stroke-width="${r1(w + 6)}"/>` : ''}
      <path d="${d}" ${ROUND} stroke="${plank}" stroke-width="${r1(w)}"/>
      <path d="${d}" fill="none" stroke="${seam}" stroke-width="${r1(w)}" stroke-dasharray="1.6 ${r1(Math.max(4, w * 0.55))}" opacity="0.55"/>
      <path d="${d}" ${ROUND} stroke="#e2bf8c" stroke-width="${r1(w * 0.3)}" opacity="0.45"/>
    </g>`;
  }

  function featureLayer(drawing, ctx) {
    const { s } = ctx;
    const g = geo();
    let wallIndex = 0;
    return drawing.features.filter((f) => !g.isGround(f)).map((f) => {
      if (f.type === 'stamp') {
        return `<use href="#${f.kind}" transform="translate(${r1(f.x)} ${r1(f.y)}) rotate(${r1(f.rotation)}) scale(${r1(f.scale)})"/>`;
      }
      if (f.style === 'wall') {
        const glow = glowFor(wallIndex, s);
        wallIndex += 1;
        return draw().wallMarkup(f, wallPaint(s, glow));
      }
      if (f.style === 'boardwalk' || f.style === 'bridge') return woodMarkup(f, ctx);
      // Kinds of path the stamps look has no art for stay as the Draw tab shows them.
      if (f.style === 'tubing' || f.style === 'slide' || f.style === 'parking' || f.style === 'mound' || f.style === 'fence' || f.style === 'river' || f.style === 'arch') return draw().plainPath(f);
      return trailMarkup(f, ctx);
    }).join('');
  }

  function cloudLayer(ctx, front) {
    const { s } = ctx;
    const clouds = ctx.clouds.filter((cloud) => cloud.front === front);
    if (!clouds.length) return '';
    const body = mix(s.snow, '#ffffff', 0.6);
    const under = mix(s.shade, s.cliff, 0.25);
    const puffs = (cloud, dy) => cloud.puffs.map((p) => `<circle cx="${r1(cloud.x + p.x)}" cy="${r1(cloud.y + p.y + dy)}" r="${r1(p.r)}"/>`).join('')
      + `<ellipse cx="${r1(cloud.x)}" cy="${r1(cloud.y + cloud.r * 0.45 + dy)}" rx="${r1(cloud.r * 1.75)}" ry="${r1(cloud.r * 0.3)}"/>`;
    return `<g opacity="${front ? 0.97 : 0.92}">${clouds.map((cloud) => `<g>
      <g fill="${under}">${puffs(cloud, cloud.r * 0.12)}</g>
      <g fill="${body}">${puffs(cloud, 0)}</g>
      <circle cx="${r1(cloud.x - cloud.r * 0.28)}" cy="${r1(cloud.y - cloud.r * 0.3)}" r="${r1(cloud.r * 0.38)}" fill="#ffffff" opacity="0.75"/>
    </g>`).join('')}</g>`;
  }

  function compassLayer(ctx) {
    const { s, W, H } = ctx;
    if (s.compass === 'off') return '';
    const size = s.compassSize;
    const margin = 26;
    const x = s.compass.endsWith('left') ? margin : W - margin - size;
    const y = s.compass.startsWith('top') ? margin : H - margin - size;
    return `<image href="/assets/art/logo-mark.svg" x="${r1(x)}" y="${r1(y)}" width="${r1(size)}" height="${r1(size)}" filter="url(#skDrop)"/>`;
  }

  const artKit = (motion = false) => ({ geo: geo(), STAMP_SIZE: draw().STAMP_SIZE, onSnow, motion });
  /** Whether a skin's map moves for guests. Only hand-painted art has things that move. */
  const moves = (s) => painted(s) && s.motion !== 'off';

  /**
   * `wants.motion` asks for a bake for guests: the things that move are left
   * out of the picture, and the list of them is handed back in `wants.list`.
   */
  function sceneSvg(drawing, s, scale, wants = null) {
    const setting = settingOf(s);
    const border = borderOf(s);
    // A forest clearing lies flat. Water keeps a low bank of ice where the cliff would be.
    let plan = s;
    if (setting === 'forest') plan = { ...s, depth: 0, drips: 0, clouds: 0 };
    else if (setting === 'water') plan = { ...s, depth: Math.min(s.depth, 6 + s.depth * 0.2), clouds: 0 };
    const ctx = planScene(drawing, plan);
    ctx.steps = plan.depth > 0 ? Math.max(3, Math.round(plan.depth / 2.5)) : 0;
    ctx.setting = setting;
    ctx.flat = setting === 'forest';
    ctx.frame = { x0: -border, y0: -border, x1: drawing.width + border, y1: drawing.height + border };
    // Hand-painted art draws every piece from scratch. Drawing stamps keeps the Draw tab's own pieces.
    const art = painted(s) && window.ParkSkinArt ? window.ParkSkinArt.paint(drawing, s, ctx, artKit(Boolean(wants?.motion))) : null;
    if (wants) wants.list = wants.motion && art?.motion?.items?.length ? art.motion : null;
    const onSnowOnly = (layer) => (layer ? `<g clip-path="url(#skTop)">${layer}</g>` : '');
    let body;
    if (art) {
      const picture = [
        art.under,
        cloudLayer(ctx, false),
        islandLayer(ctx),
        onSnowOnly(`${art.light}${art.ground}`),
        sparkleLayer(ctx),
        lampLayer(ctx),
        onSnowOnly(art.floor),
        art.flat,
        onSnowOnly(art.shadows),
        art.scene,
        setting === 'island' ? onSnowOnly(art.haze) : art.haze,
        cloudLayer(ctx, true),
      ].join('');
      // The misty edge fades the whole picture, never the compass.
      const land = art.clip ? `<g clip-path="${art.clip}">${picture}</g>` : picture;
      body = `${art.mask ? `<g mask="${art.mask}">${land}</g>` : land}${compassLayer(ctx)}`;
    } else {
      body = [
        cloudLayer(ctx, false),
        islandLayer(ctx),
        driftLayer(ctx),
        sparkleLayer(ctx),
        lampLayer(ctx),
        castleGlowLayer(ctx),
        stampShadowLayer(ctx),
        featureLayer(drawing, ctx),
        crystalLayer(ctx),
        cloudLayer(ctx, true),
        compassLayer(ctx),
      ].join('');
    }
    const fw = drawing.width + border * 2;
    const fh = drawing.height + border * 2;
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${Math.round(fw * scale)}" height="${Math.round(fh * scale)}" viewBox="${-border} ${-border} ${fw} ${fh}">
      <defs>${art ? '' : draw().defs()}${skinDefs(ctx)}${art ? art.defs : ''}</defs>
      ${body}
    </svg>`;
  }

  async function sceneImage(drawing, s, scale, wants = null) {
    return svgImage(await draw().inlineArt(sceneSvg(drawing, s, scale, wants)));
  }

  /** Loads an SVG document as an image that can be drawn onto a canvas. */
  async function svgImage(markup) {
    const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }));
    try {
      return await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('svg'));
        img.src = url;
      });
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // A phone paints the preview whole, but comes back with an empty picture when asked to paint the
  // full-size map in one go. Big pictures are painted in tiles about the preview's size instead.
  const TILE = 1280;
  const WHOLE = 4.2e6;

  async function paintCanvas(drawing, s, scale, target, wants = null) {
    const canvas = target || document.createElement('canvas');
    const border = borderOf(s);
    const fw = drawing.width + border * 2;
    const fh = drawing.height + border * 2;
    canvas.width = Math.round(fw * scale);
    canvas.height = Math.round(fh * scale);
    const c2d = canvas.getContext('2d');
    c2d.clearRect(0, 0, canvas.width, canvas.height);
    if (canvas.width * canvas.height <= WHOLE) {
      const img = await sceneImage(drawing, s, scale, wants);
      c2d.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas;
    }
    // The same picture, seen through one window at a time.
    const markup = await draw().inlineArt(sceneSvg(drawing, s, scale, wants));
    const open = markup.indexOf('<svg');
    const close = markup.indexOf('>', open);
    const rest = markup.slice(close + 1);
    for (let py = 0; py < canvas.height; py += TILE) {
      for (let px = 0; px < canvas.width; px += TILE) {
        const pw = Math.min(TILE, canvas.width - px);
        const ph = Math.min(TILE, canvas.height - py);
        const head = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${pw}" height="${ph}" viewBox="${-border + px / scale} ${-border + py / scale} ${pw / scale} ${ph / scale}" preserveAspectRatio="none">`;
        const img = await svgImage(head + rest);
        c2d.drawImage(img, px, py, pw, ph);
      }
    }
    return canvas;
  }

  /**
   * Whether a painted picture came out empty. A phone that runs out of room
   * hands back a clear canvas without a word, so every bake is looked at
   * before it can go anywhere.
   */
  function looksBlank(canvas) {
    const probe = document.createElement('canvas');
    probe.width = 48;
    probe.height = 64;
    const p2d = probe.getContext('2d', { willReadFrequently: true });
    p2d.drawImage(canvas, 0, 0, probe.width, probe.height);
    const { data } = p2d.getImageData(0, 0, probe.width, probe.height);
    let solid = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 24) solid += 1;
    return solid < (probe.width * probe.height) * 0.04;
  }

  /** A bake that came out empty: nothing is published or downloaded. */
  const BLANK = 'blank_bake';
  const blankWords = 'This device couldn’t paint the full-size map, so nothing was published. Guests still see the map they had. Try again from a computer.';

  function encode(canvas, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((webp) => {
        if (webp) resolve(webp);
        else canvas.toBlob((png) => (png ? resolve(png) : reject(new Error('encode'))), 'image/png');
      }, 'image/webp', quality);
    });
  }

  // Each park starts in its own setting until someone chooses one for it.
  const VENUE_SETTING = { nh: 'forest', mtl: 'water' };

  function forVenue(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    if (src.setting) return src;
    const setting = VENUE_SETTING[deps?.venue?.()];
    return setting ? { ...src, setting } : src;
  }

  /** The finished picture, still, with everything in it: for downloading. */
  async function bake(drawing, raw) {
    const s = cleanSettings(forVenue(raw));
    const canvas = await paintCanvas(drawing, s, s.scale);
    if (looksBlank(canvas)) throw new Error(BLANK);
    return encode(canvas, s.quality);
  }

  /**
   * The picture guests get, and what moves in it. With motion on, the moving
   * things are left out of the picture and come back as a list the guest map
   * draws live. `motion` is null for a still map.
   */
  async function bakeForGuests(drawing, raw) {
    const s = cleanSettings(forVenue(raw));
    const wants = { motion: moves(s) };
    const canvas = await paintCanvas(drawing, s, s.scale, null, wants);
    if (looksBlank(canvas)) throw new Error(BLANK);
    return { image: await encode(canvas, s.quality), motion: wants.list || null };
  }

  /** What a publish sends: the picture alone, or a line of motion and then the picture. */
  function publishBody(image, motion) {
    const kind = image.type === 'image/png' ? 'png' : 'webp';
    if (!motion) return { body: image, type: image.type === 'image/png' ? 'image/png' : 'image/webp', query: '' };
    return { body: new Blob([`${JSON.stringify(motion)}\n`, image]), type: 'application/x-ice-map', query: `&type=${kind}` };
  }

  /* -------------------------------- editor -------------------------------- */

  let deps = null;
  let currentId = null;
  // Which map of the park is being painted, whose it is, and what guests are looking at.
  let mapId = null;
  let mapMeta = null;
  let live = null;
  // Someone else's map can be looked at with its skin, never changed.
  const readOnly = () => !mapMeta?.can_edit;
  let doc = null;
  let settings = cleanSettings({});
  let view = { x: 0, y: 0, z: 0.4 };
  let fittedFor = null;
  let pointer = null;
  let renderTimer = null;
  let rendering = false;
  let renderAgain = false;
  let saveTimer = null;
  let saveChain = Promise.resolve();
  let showPins = localStorage.getItem('ic_skin_pins') !== '0';

  const stage = $('skinStage');
  const viewport = $('skinViewport');
  const canvasEl = $('skinCanvas');
  const pinLayer = $('skinPins');

  function applyView() {
    if (!viewport) return;
    viewport.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.z})`;
    pinLayer?.querySelectorAll('.skinPin').forEach((pin) => {
      const x = view.x + Number(pin.dataset.x) * view.z;
      const y = view.y + Number(pin.dataset.y) * view.z;
      pin.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    });
  }

  function fit() {
    if (!doc || !stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 40) return;
    // The picture is the drawing plus its border; the drawing's corner stays the origin.
    const border = borderOf(settings);
    const fw = doc.width + border * 2;
    const fh = doc.height + border * 2;
    view.z = Math.min(rect.width / fw, rect.height / fh) * 0.94;
    view.x = (rect.width - fw * view.z) / 2 + border * view.z;
    view.y = (rect.height - fh * view.z) / 2 + border * view.z;
    applyView();
  }

  function renderPins() {
    if (!pinLayer) return;
    pinLayer.innerHTML = '';
    if (!showPins || !doc) return;
    (deps?.pins?.() || []).forEach((pin) => {
      const img = document.createElement('img');
      img.className = `skinPin${pin.realm ? ' is-realm' : ''}${pin.published ? '' : ' is-draft'}`;
      img.src = pin.src;
      img.alt = '';
      img.title = pin.name || '';
      img.dataset.x = String(pin.x);
      img.dataset.y = String(pin.y);
      pinLayer.appendChild(img);
    });
    applyView();
  }

  function setBusy(on) {
    const busy = $('skinBusy');
    if (busy) busy.hidden = !on;
  }

  function scheduleRender(delay = 180) {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(renderPreview, delay);
  }

  /** Lays what moves over the preview, exactly where guests will see it. */
  function showMotion(list, drawing, s) {
    viewport?.querySelector('.mapMotion')?.remove();
    if (!list || !window.MapMotion || !viewport) return;
    const border = borderOf(s);
    const frame = { x0: -border, y0: -border, width: drawing.width + border * 2, height: drawing.height + border * 2 };
    const svg = window.MapMotion.build(list, frame, { prefix: 'skm' });
    if (!svg) return;
    Object.assign(svg.style, { left: `${-border}px`, top: `${-border}px`, width: `${frame.width}px`, height: `${frame.height}px` });
    viewport.appendChild(svg);
  }

  /* ----------------------- previews that are kept ------------------------ */

  // Painting a park's preview holds up the whole page for seconds, longer on a phone: the browser
  // reads tens of thousands of shapes and paints them in one go. So a preview is painted only when
  // something in it has changed, and the last one is kept on this device for the next visit.

  // The art code is part of what a preview looks like: a new version of it paints afresh.
  const CODE = [...document.querySelectorAll('script[src]')]
    .map((script) => script.getAttribute('src'))
    .filter((src) => /\/(skin|skin-art|draw|map-motion)\.js/.test(src))
    .join(' ');
  let paintedKey = null;

  /** Everything a preview depends on. Two paints with the same key look the same. */
  function paintKey(drawing, s) {
    return `${currentId}|${mapId}|${signature(drawing, s)}|${moves(s) ? 'moving' : 'still'}|${borderOf(s)}|${CODE}`;
  }

  const KEPT = 8;
  let keptDb = null;
  function previewStore(mode) {
    if (!keptDb) {
      keptDb = new Promise((resolve, reject) => {
        const req = indexedDB.open('ic-skin-previews', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('previews');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      keptDb.catch(() => { keptDb = null; });
    }
    return keptDb.then((db) => db.transaction('previews', mode).objectStore('previews'));
  }
  const ask = (req) => new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  /** The preview kept on this device for this map, if it is still what would be painted. */
  async function keptPreview(key) {
    try {
      const kept = await ask((await previewStore('readonly')).get(`${currentId}|${mapId}`));
      if (!kept || kept.key !== key || !(kept.image instanceof Blob)) return null;
      return { image: await createImageBitmap(kept.image), motion: kept.motion || null };
    } catch {
      return null;
    }
  }

  /** Keeps a freshly painted preview for next time. Only the few most recent maps are kept. */
  function keepPreview(key, canvas, motion) {
    const slot = `${currentId}|${mapId}`;
    canvas.toBlob(async (image) => {
      if (!image) return;
      try {
        const store = await previewStore('readwrite');
        store.put({ key, image, motion: motion || null, at: Date.now() }, slot);
        const all = await ask(store.getAll());
        const slots = await ask(store.getAllKeys());
        const old = slots.map((id, i) => [id, all[i].at || 0]).sort((a, b) => b[1] - a[1]).slice(KEPT);
        old.forEach(([id]) => store.delete(id));
      } catch {
        /* A device that keeps nothing just paints again next time. */
      }
    }, 'image/webp', 0.92);
  }

  /**
   * The live picture, when it is exactly what this map would paint: the same
   * drawing and skin, published from this map. Saves painting it on a device
   * that has nothing kept yet. Null when it is not, or does not come.
   */
  async function livePreview(drawing, s) {
    if (!live || live.map_id !== mapId || !live.skinned || live.sig !== signature(drawing, s) || !deps?.getToken) return null;
    try {
      const res = await fetch(`/api/admin/locations/${currentId}/map/history/${live.build}/image`, {
        headers: { Authorization: `Bearer ${deps.getToken()}` },
      });
      if (!res.ok) return null;
      let motion = null;
      if (moves(s)) {
        const moving = await fetch(`/maps/${currentId}/motion/${live.build}.json`);
        if (!moving.ok) return null;
        motion = await moving.json();
      }
      const image = await createImageBitmap(await res.blob());
      // A live picture that came out empty is no preview: paint it properly instead.
      const probe = document.createElement('canvas');
      probe.width = image.width;
      probe.height = image.height;
      probe.getContext('2d').drawImage(image, 0, 0);
      if (looksBlank(probe)) return null;
      return { image, motion };
    } catch {
      return null;
    }
  }

  // Lets "Painting…" show before the browser is tied up painting.
  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 30)));

  // One paint at a time. Slider drags would otherwise stack up full repaints.
  async function renderPreview() {
    if (!doc || !canvasEl) return;
    if (rendering) {
      renderAgain = true;
      return;
    }
    const drawing = doc;
    const s = { ...settings };
    const key = paintKey(drawing, s);
    // Nothing has changed since it was painted: the preview on screen is already right.
    if (key === paintedKey && canvasEl.width > 10) return;
    rendering = true;
    setBusy(true);
    try {
      let shown = await keptPreview(key);
      const kept = Boolean(shown);
      if (!shown) shown = await livePreview(drawing, s);
      if (drawing !== doc) return;
      if (!shown) {
        await nextFrame();
        const wants = { motion: moves(s) };
        const image = await paintCanvas(drawing, s, 1, null, wants);
        if (drawing !== doc) return;
        shown = { image, motion: wants.list || null, fresh: true };
      }
      const border = borderOf(s);
      const fw = drawing.width + border * 2;
      const fh = drawing.height + border * 2;
      showMotion(shown.motion, drawing, s);
      canvasEl.width = Math.round(fw);
      canvasEl.height = Math.round(fh);
      canvasEl.style.width = `${fw}px`;
      canvasEl.style.height = `${fh}px`;
      canvasEl.style.margin = `${-border}px 0 0 ${-border}px`;
      canvasEl.getContext('2d').drawImage(shown.image, 0, 0, canvasEl.width, canvasEl.height);
      paintedKey = key;
      if (!kept) keepPreview(key, canvasEl, shown.motion);
    } catch (err) {
      console.error('[skin]', err);
      deps?.toast?.('Couldn’t paint the preview.', true);
    } finally {
      rendering = false;
      setBusy(false);
      if (renderAgain) {
        renderAgain = false;
        scheduleRender(0);
      }
    }
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveChain = saveChain.then(saveNow).catch((err) => {
        deps?.toast?.(err.message === 'unauthorized' ? 'Sign in again.' : 'Couldn’t save the skin settings.', true);
      });
    }, 450);
  }

  async function saveNow() {
    if (!currentId || !deps || readOnly()) return;
    await deps.api(`/locations/${currentId}/map/skin?map=${encodeURIComponent(mapId)}`, {
      method: 'PUT',
      body: JSON.stringify({ skin: settings }),
    });
    deps.flashSaved?.('Saved');
  }

  function flushSave() {
    clearTimeout(saveTimer);
    saveChain = saveChain.then(saveNow);
    return saveChain;
  }

  function formatTime(iso) {
    const when = new Date(iso);
    if (Number.isNaN(when.getTime())) return '';
    return when.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }

  /** The fingerprint of a map published without its skin. */
  const plainSignature = (drawing) => `p${signature(drawing, {}).slice(1)}`;

  /** Says what guests see, set against the map that is open here. */
  function updateStatus() {
    const node = $('skinStatus');
    if (!node || !doc) return;
    const when = live ? formatTime(live.published_at) : '';
    const by = live?.published_by ? ` by ${live.published_by}` : '';
    let text;
    let stale = true;
    if (!hasGround(doc)) {
      text = 'Nothing to paint yet. Draw snow ground in the Draw tab first; the skin builds the island from it.';
    } else if (!live) {
      text = 'Nothing from this park is live yet.';
    } else if (live.map_id !== mapId) {
      text = `Guests see “${live.map_name}”, published ${when}${by}, not this map. Publish to send them this one.`;
    } else if (!live.sig) {
      text = `Guests see this map as it was published ${when}${by}.`;
      stale = false;
    } else if (live.skinned && live.sig === signature(doc, settings)) {
      text = `Guests see this skin, published ${when}${by}. The Draw tab’s Publish button uses it too.`;
      stale = false;
    } else if (!live.skinned && live.sig === plainSignature(doc)) {
      text = `Guests see the plain drawing of this map, published ${when}${by}. Publish here to give them this look.`;
    } else {
      text = `Guests see an older version of this map, published ${when}${by}. Publish to send them these changes.`;
    }
    node.textContent = text;
    node.classList.toggle('is-stale', stale);
    updateLocks();
  }

  /** Whose map this is, what is locked when it is someone else's, and who may publish. */
  function updateLocks() {
    if (!mapMeta) return;
    const locked = readOnly();
    const whose = mapMeta.mine ? 'your map' : mapMeta.shared ? (mapMeta.owner_name === 'Shared' ? 'the shared park map' : `${mapMeta.owner_name}’s map, now shared`) : `${mapMeta.owner_name}’s map`;
    const who = $('skinWho');
    if (who) {
      who.textContent = locked
        ? `Painting “${mapMeta.name}”, ${whose}, with the skin it was saved with. To change the look, make your own copy in the Draw tab.`
        : `Painting “${mapMeta.name}”, ${whose}. Pick another map in the Draw tab.`;
      who.classList.toggle('is-locked', locked);
    }
    if ($('skinLock')) $('skinLock').disabled = locked;
    if ($('skinReset')) $('skinReset').disabled = locked;
    const can = Boolean(window.PublishGate?.canPublish());
    // A map that was never given a skin has no saved look to publish from someone else's hands.
    const noLook = locked && !doc?.skin;
    if ($('skinPublish')) $('skinPublish').disabled = !can || noLook;
    if ($('skinPlain')) $('skinPlain').disabled = !can;
    const note = $('skinPublishNote');
    if (note) {
      note.textContent = !can
        ? 'Only publishers and owners can put a map live. Ask one to open this map and publish it.'
        : noLook ? 'This map has no saved skin, so it can only be published as the plain drawing. Its owner can give it one, or you can on your own copy.' : '';
      note.hidden = !note.textContent;
    }
  }

  const hasGround = (drawing) => drawing.features.some((f) => geo().isGround(f) && f.points.length >= 3);

  function fieldMarkup(field) {
    if (field.needs && !field.needs(settings)) return '';
    const value = settings[field.key];
    if (field.type === 'color') {
      return `<label class="skinColor"><input type="color" data-skin="${field.key}" value="${value}"><span>${field.label}</span></label>`;
    }
    if (field.type === 'select') {
      const options = field.options.map(([id, label]) => `<option value="${id}"${String(id) === String(value) ? ' selected' : ''}>${label}</option>`).join('');
      return `<label>${field.label}<select data-skin="${field.key}">${options}</select></label>`;
    }
    return `<label class="skinRange">${field.label}
      <span class="skinRange__row">
        <input type="range" data-skin="${field.key}" min="${field.min}" max="${field.max}" step="${field.step}" value="${value}">
        <output data-skin-out="${field.key}">${field.show(value)}</output>
      </span>
    </label>`;
  }

  function buildFields() {
    const host = $('skinFields');
    if (!host) return;
    const open = new Set([...host.querySelectorAll('details[open]')].map((node) => node.dataset.section));
    const first = !host.children.length;
    host.innerHTML = SECTIONS.map(([id, title, startOpen]) => {
      const fields = FIELDS.filter((field) => field.section === id);
      const colors = fields.filter((field) => field.type === 'color');
      const rest = fields.filter((field) => field.type !== 'color');
      const extra = id === 'scenery'
        ? `<div class="skinSeed"><span>Scatter ${settings.seed}</span><button class="ghostButton" type="button" data-skin-action="shuffle">Shuffle</button></div>`
        : '';
      const isOpen = first ? startOpen : open.has(id);
      return `<details class="skinSection" data-section="${id}"${isOpen ? ' open' : ''}>
        <summary>${title}</summary>
        <div class="skinSection__body">
          ${HINTS[id] ? `<p class="fieldHint skinHintText">${HINTS[id]}</p>` : ''}
          ${rest.map(fieldMarkup).join('')}
          ${colors.length ? `<div class="skinColors">${colors.map(fieldMarkup).join('')}</div>` : ''}
          ${extra}
        </div>
      </details>`;
    }).join('');
  }

  function readField(input) {
    const field = FIELDS.find((item) => item.key === input.dataset.skin);
    if (!field) return;
    if (field.type === 'range') {
      settings[field.key] = clamp(num(input.value, settings[field.key]), field.min, field.max);
      const out = document.querySelector(`[data-skin-out="${field.key}"]`);
      if (out) out.textContent = field.show(settings[field.key]);
    } else if (field.type === 'select') {
      const option = field.options.find(([id]) => String(id) === input.value);
      if (option) settings[field.key] = option[0];
    } else if (/^#[0-9a-f]{6}$/i.test(input.value)) {
      settings[field.key] = input.value.toLowerCase();
    }
  }

  function applyPreset(id) {
    const keep = { active: settings.active };
    const { label, ...look } = PRESETS[id] || PRESETS.storybook;
    settings = cleanSettings({ ...settings, ...look, preset: id, ...keep });
    buildFields();
  }

  function onFieldInput(event) {
    const input = event.target.closest('[data-skin]');
    if (!input) return;
    if (input.dataset.skin === 'preset') return;
    readField(input);
    if (input.dataset.skin === 'scale' || input.dataset.skin === 'quality') return;
    updateStatus();
    scheduleRender(input.type === 'range' ? 220 : 60);
  }

  function onFieldChange(event) {
    const input = event.target.closest('[data-skin]');
    if (!input) return;
    if (input.dataset.skin === 'preset') {
      applyPreset(input.value);
      updateStatus();
      scheduleRender(0);
    } else {
      readField(input);
      // Which sliders show depends on the art and the setting.
      if (input.dataset.skin === 'art' || input.dataset.skin === 'setting') {
        buildFields();
        fit();
      }
    }
    scheduleSave();
  }

  function onFieldClick(event) {
    const action = event.target.closest('[data-skin-action]')?.dataset.skinAction;
    if (action !== 'shuffle') return;
    settings.seed = 1 + Math.floor(Math.random() * 99998);
    buildFields();
    updateStatus();
    scheduleRender(0);
    scheduleSave();
  }

  async function load(id, map) {
    const body = await deps.api(`/locations/${id}/map?map=${encodeURIComponent(map)}`);
    if (deps.locationId() !== id) return false;
    const fresh = id !== currentId || map !== mapId;
    currentId = id;
    mapId = map;
    doc = body.document;
    mapMeta = body.map;
    live = body.live || null;
    if (fresh) {
      settings = cleanSettings(forVenue(doc.skin));
      buildFields();
    }
    return true;
  }

  async function open() {
    if (!deps) return;
    let at = null;
    try {
      // The Draw tab knows which map of the park is open. This tab paints that one.
      at = await draw().ready();
      await draw().flush?.();
    } catch {
      /* The Draw tab reports its own errors. */
    }
    const id = at?.id || deps.locationId();
    if (!id) return;
    try {
      if (!(await load(id, at?.mapId || 'park'))) return;
    } catch (err) {
      deps.toast(err.message === 'unauthorized' ? 'Sign in again.' : 'Couldn’t load the park drawing.', true);
      return;
    }
    updateStatus();
    renderPins();
    if (fittedFor !== id) {
      setTimeout(() => {
        if (currentId === id) {
          fit();
          fittedFor = id;
        }
      }, 60);
    }
    scheduleRender(0);
  }

  async function publish(plain) {
    if (!doc || !currentId || !mapMeta) return;
    if (!window.PublishGate.canPublish()) {
      deps.toast('Only publishers and owners can put a map live.', true);
      return;
    }
    if (!plain && !hasGround(doc)) {
      deps.toast('Draw snow ground in the Draw tab before publishing a skin.', true);
      return;
    }
    // Going live takes a publisher's own password. It is asked for, and checked, before the map is baked.
    const named = `“${mapMeta.name}”${mapMeta.mine || mapMeta.shared ? '' : `, ${mapMeta.owner_name}’s map,`}`;
    const asked = await window.PublishGate.ask({
      title: plain ? 'Publish the plain drawing' : 'Publish to guests',
      text: plain
        ? `The plain drawing of ${named} goes live for every season at this park, without its skin.`
        : `${named} goes live with this skin for every season at this park.`,
      action: 'Publish',
    });
    if (!asked) return;
    const buttons = ['skinPublish', 'skinPlain', 'skinDownload'].map($).filter(Boolean);
    buttons.forEach((button) => { button.disabled = true; });
    setBusy(true);
    try {
      await draw().flush?.().catch(() => {});
      // The look being baked is saved first, so the map history keeps the drawing with the settings that painted it.
      await flushSave().catch(() => {});
      await load(currentId, mapId);
      const id = currentId;
      const baked = plain ? { image: await draw().plainImage(doc), motion: null } : await bakeForGuests(doc, settings);
      const { image } = baked;
      const sent = publishBody(image, baked.motion);
      const border = plain ? 0 : borderOf(settings);
      // A fingerprint of what was baked, so any tab can tell whether its map is the one guests see.
      const sig = plain ? plainSignature(doc) : signature(doc, settings);
      const published = await draw().postBinary(
        `/locations/${id}/map/publish?map=${encodeURIComponent(mapId)}&skin=${plain ? 0 : 1}&sig=${encodeURIComponent(sig)}${border ? `&border=${border}` : ''}${sent.query}`,
        sent.body,
        sent.type,
        window.PublishGate.header(asked.ticket)
      );
      // A small copy of the picture for the History tab. The map is live whether or not this lands.
      window.MapHistory?.addThumb(id, published.build, image).catch(() => {});
      // The server has marked the map as published with its skin on or off. This tab follows.
      settings.active = !plain;
      live = published.live || live;
      // The Draw tab holds this map too, and shows which one is live.
      await draw().reload?.(mapId).catch(() => {});
      await deps.onPublished?.();
      deps.toast(plain
        ? 'Published the plain drawing.'
        : `Published the skinned map (${Math.round(image.size / 1024)} KB).`);
    } catch (err) {
      const turnedAway = window.PublishGate.refused(err) ? window.PublishGate.explain(err) : '';
      deps.toast(err.message === 'unauthorized' ? 'Sign in again.' : err.message === BLANK ? blankWords : turnedAway || 'Couldn’t publish that map.', true);
    } finally {
      buttons.forEach((button) => { button.disabled = false; });
      setBusy(false);
      updateStatus();
    }
  }

  async function download() {
    if (!doc) return;
    const button = $('skinDownload');
    if (button) button.disabled = true;
    setBusy(true);
    try {
      const image = await bake(doc, settings);
      const url = URL.createObjectURL(image);
      const link = document.createElement('a');
      link.href = url;
      link.download = `park-map-skin.${image.type === 'image/png' ? 'png' : 'webp'}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err) {
      deps?.toast?.(err?.message === BLANK ? 'This device couldn’t paint the full-size map. Try again from a computer.' : 'Couldn’t bake that picture.', true);
    } finally {
      if (button) button.disabled = false;
      setBusy(false);
    }
  }

  function resetPreset() {
    const keep = { active: settings.active, seed: settings.seed, scale: settings.scale, quality: settings.quality };
    settings = cleanSettings({ ...defaults(settings.preset), ...keep });
    buildFields();
    updateStatus();
    scheduleRender(0);
    scheduleSave();
  }

  // Two fingers pinch the preview, the same way they do in the Draw tab.
  let fingers = null;

  function onPointerDown(event) {
    if (!doc || event.button === 2) return;
    if (event.target.closest?.('.skinTools, #skinHint')) return;
    stage.setPointerCapture?.(event.pointerId);
    stage.classList.add('is-grabbing');
    if (event.pointerType === 'touch') {
      fingers = fingers || draw().fingerTracker();
      if (fingers.add(event) >= 2) {
        pointer = { pinch: true };
        return;
      }
    }
    pointer = { sx: event.clientX, sy: event.clientY, vx: view.x, vy: view.y };
  }

  function onPointerMove(event) {
    if (event.pointerType === 'touch' && fingers) {
      const step = fingers.move(event);
      if (pointer?.pinch) {
        if (step) {
          view = draw().pinched(view, step, stage.getBoundingClientRect(), 0.05, 4);
          applyView();
        }
        return;
      }
    }
    if (!pointer) return;
    view.x = pointer.vx + (event.clientX - pointer.sx);
    view.y = pointer.vy + (event.clientY - pointer.sy);
    applyView();
  }

  function onPointerUp(event) {
    // After a pinch, the finger still down does nothing more until it lifts too.
    if (event?.pointerType === 'touch' && fingers && fingers.remove(event) > 0 && pointer?.pinch) return;
    pointer = null;
    stage?.classList.remove('is-grabbing');
  }

  /** Zooms about the middle of the stage, for the buttons on it. */
  function zoomBy(factor) {
    if (!doc || !stage) return;
    const rect = stage.getBoundingClientRect();
    const sx = rect.width / 2;
    const sy = rect.height / 2;
    const wx = (sx - view.x) / view.z;
    const wy = (sy - view.y) / view.z;
    view.z = clamp(view.z * factor, 0.05, 4);
    view.x = sx - wx * view.z;
    view.y = sy - wy * view.z;
    applyView();
  }

  function onWheel(event) {
    if (!doc) return;
    event.preventDefault();
    const rect = stage.getBoundingClientRect();
    const sx = event.clientX - rect.left;
    const sy = event.clientY - rect.top;
    const wx = (sx - view.x) / view.z;
    const wy = (sy - view.y) / view.z;
    view.z = clamp(view.z * (event.deltaY < 0 ? 1.1 : 1 / 1.1), 0.05, 4);
    view.x = sx - wx * view.z;
    view.y = sy - wy * view.z;
    applyView();
  }

  function wire() {
    if (!stage) return;
    const host = $('skinFields');
    host?.addEventListener('input', onFieldInput);
    host?.addEventListener('change', onFieldChange);
    host?.addEventListener('click', onFieldClick);
    $('skinPublish')?.addEventListener('click', () => publish(false));
    $('skinPlain')?.addEventListener('click', () => publish(true));
    $('skinDownload')?.addEventListener('click', download);
    $('skinReset')?.addEventListener('click', resetPreset);
    $('skinFit')?.addEventListener('click', fit);
    $('skinZoomIn')?.addEventListener('click', () => zoomBy(1.3));
    $('skinZoomOut')?.addEventListener('click', () => zoomBy(1 / 1.3));
    const pins = $('skinShowPins');
    if (pins) {
      pins.checked = showPins;
      pins.addEventListener('change', () => {
        showPins = pins.checked;
        localStorage.setItem('ic_skin_pins', showPins ? '1' : '0');
        renderPins();
      });
    }
    stage.addEventListener('pointerdown', onPointerDown);
    stage.addEventListener('pointermove', onPointerMove);
    stage.addEventListener('pointerup', onPointerUp);
    stage.addEventListener('pointercancel', onPointerUp);
    stage.addEventListener('wheel', onWheel, { passive: false });
    // Safari has its own pinch that would zoom the whole page.
    stage.addEventListener('gesturestart', (event) => event.preventDefault());
    buildFields();
  }

  wire();

  return {
    attach(next) { deps = next; },
    open,
    bake,
    bakeForGuests,
    /** Why a bake failed, in words, when it came out empty. */
    blankWords: (err) => (err?.message === BLANK ? blankWords : ''),
    publishBody,
    /** How far a skin's picture runs past the drawing, for whoever publishes it. */
    border: (raw) => borderOf(cleanSettings(forVenue(raw))),
    /** The fingerprint of what a publish of this drawing would bake, with its skin or plain. */
    signatureFor: (drawing, skinned) => (skinned ? signature(drawing, cleanSettings(forVenue(drawing.skin))) : plainSignature(drawing)),
    refreshPins: renderPins,
    /** Sends any settings still waiting to be saved. */
    flush: () => (currentId ? flushSave() : Promise.resolve()),
    /**
     * Forgets the drawing and settings in hand, so the tab reads them again
     * when it is next opened. For when something other than this tab has
     * changed them: another map was opened, or published, in the Draw tab.
     */
    reload() {
      clearTimeout(saveTimer);
      currentId = null;
      mapId = null;
      doc = null;
    },
  };
})();

window.ParkSkin = ParkSkin;
