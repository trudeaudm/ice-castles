/* global window */

/**
 * Hand-painted art for the Skin tab.
 *
 * The Draw tab's pieces say where things are. This file decides what each one
 * looks like. Every wall, tower, tree and building is painted from its own
 * seed (the piece's id plus the skin's scatter number), so no two come out the
 * same and a piece keeps its look while the rest of the drawing changes.
 *
 * Pure string building: no DOM and no fetches, so it runs anywhere.
 */
const ParkSkinArt = (() => {
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const r1 = (value) => Math.round(value * 10) / 10;
  const r2 = (value) => Math.round(value * 100) / 100;
  const lerp = (a, b, t) => a + (b - a) * t;
  const P = (x, y) => `${r1(x)} ${r1(y)}`;

  /* -------------------------------- numbers ------------------------------- */

  function hashStr(text) {
    let h = 2166136261;
    const str = String(text);
    for (let i = 0; i < str.length; i += 1) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function rng(seed) {
    let a = (seed >>> 0) || 1;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function cell(seed, i, j = 0) {
    let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(seed | 0, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  /** Smooth 1D noise, 0..1. */
  function noise1(seed) {
    return (x) => {
      const i = Math.floor(x);
      const f = x - i;
      const u = f * f * (3 - 2 * f);
      return lerp(cell(seed, i), cell(seed, i + 1), u);
    };
  }

  /** Smooth 2D noise, 0..1. */
  function noise2(seed) {
    return (x, y) => {
      const i = Math.floor(x);
      const j = Math.floor(y);
      const fx = x - i;
      const fy = y - j;
      const u = fx * fx * (3 - 2 * fx);
      const v = fy * fy * (3 - 2 * fy);
      return lerp(
        lerp(cell(seed, i, j), cell(seed, i + 1, j), u),
        lerp(cell(seed, i, j + 1), cell(seed, i + 1, j + 1), u),
        v,
      );
    };
  }

  const pick = (rand, list) => list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
  const span = (rand, min, max) => min + rand() * (max - min);

  /* -------------------------------- colours ------------------------------- */

  function hexRgb(hex) {
    const n = parseInt(String(hex).slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function mix(a, b, t) {
    const from = hexRgb(a);
    const to = hexRgb(b);
    const k = clamp(t, 0, 1);
    return `#${from.map((v, i) => Math.round(v + (to[i] - v) * k).toString(16).padStart(2, '0')).join('')}`;
  }

  function hsl(h, s, l) {
    const a = s * Math.min(l, 1 - l);
    const f = (n) => {
      const k = (n + h / 30) % 12;
      const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return Math.round(c * 255).toString(16).padStart(2, '0');
    };
    return `#${f(0)}${f(8)}${f(4)}`;
  }

  /* --------------------------------- curves ------------------------------- */

  /** Cubic segments through every point after the first (Catmull-Rom). */
  function through(points, closed) {
    const n = points.length;
    const at = (i) => (closed ? points[((i % n) + n) % n] : points[clamp(i, 0, n - 1)]);
    const last = closed ? n : n - 1;
    let d = '';
    for (let i = 0; i < last; i += 1) {
      const p0 = at(i - 1);
      const p1 = at(i);
      const p2 = at(i + 1);
      const p3 = at(i + 2);
      d += `C${P(p1.x + (p2.x - p0.x) / 6, p1.y + (p2.y - p0.y) / 6)} ${P(p2.x - (p3.x - p1.x) / 6, p2.y - (p3.y - p1.y) / 6)} ${P(p2.x, p2.y)}`;
    }
    return d;
  }

  /** A soft closed shape through the points. */
  const blob = (points) => `M${P(points[0].x, points[0].y)}${through(points, true)}Z`;
  /** A soft open line through the points. */
  const line = (points) => `M${P(points[0].x, points[0].y)}${through(points, false)}`;
  const poly = (points) => `${points.map((p, i) => `${i ? 'L' : 'M'}${P(p.x, p.y)}`).join('')}Z`;

  /** Even samples along a polyline, each with its tangent and normal. */
  function resample(points, step) {
    const out = [];
    let total = 0;
    const lens = [];
    for (let i = 1; i < points.length; i += 1) {
      const len = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
      lens.push(len);
      total += len;
    }
    if (total < 0.5) return { samples: out, total: 0 };
    const count = Math.max(1, Math.round(total / step));
    let seg = 0;
    let walked = 0;
    for (let k = 0; k <= count; k += 1) {
      const d = (k / count) * total;
      while (seg < lens.length - 1 && d > walked + lens[seg]) {
        walked += lens[seg];
        seg += 1;
      }
      const a = points[seg];
      const b = points[seg + 1];
      const len = lens[seg] || 1;
      const t = clamp((d - walked) / len, 0, 1);
      const tx = (b.x - a.x) / len;
      const ty = (b.y - a.y) / len;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, tx, ty, nx: -ty, ny: tx, d });
    }
    // Soften the tangents so corners do not kink the pieces set along them.
    const soft = out.map((s, i) => {
      const p = out[Math.max(0, i - 1)];
      const q = out[Math.min(out.length - 1, i + 1)];
      let tx = p.tx + s.tx + q.tx;
      let ty = p.ty + s.ty + q.ty;
      const mag = Math.hypot(tx, ty) || 1;
      tx /= mag;
      ty /= mag;
      return { ...s, tx, ty, nx: -ty, ny: tx };
    });
    return { samples: soft, total };
  }

  /* ------------------------------ castle light ---------------------------- */

  const RAINBOW = ['#7ef3ff', '#b993ff', '#ff94d2', '#8dffc4', '#ffd27a'];

  function lightStops(s) {
    if (s.castleLights === 'rainbow') return RAINBOW;
    if (s.castleLights === 'warm') return [s.lamp, mix(s.lamp, '#ff9a6b', 0.45), mix(s.lamp, '#fff2c4', 0.5)];
    if (s.castleLights === 'ice') return [mix(s.ice, '#ffffff', 0.35), mix(s.ice, '#b7c0ff', 0.45)];
    if (s.castleLights === 'off') return [s.ice];
    return [s.glow, mix(s.glow, '#8f9bff', 0.65), mix(s.glow, '#7dffc0', 0.6), mix(s.glow, '#d9a6ff', 0.55)];
  }

  /** The castle's lights drift from colour to colour across the park. */
  function lightField(s) {
    const stops = lightStops(s);
    const count = stops.length > 1 ? stops.length * 2 : 1;
    const colors = Array.from({ length: count }, (_, k) => {
      const f = (k / count) * stops.length;
      const i = Math.floor(f);
      return mix(stops[i % stops.length], stops[(i + 1) % stops.length], f - i);
    });
    const field = noise2(s.seed * 7 + 5);
    const index = (x, y) => {
      if (count === 1) return 0;
      const v = field(x / 210, y / 210) * 2.6 + field(x / 70, y / 70) * 0.35;
      return Math.floor((v % 1) * count) % count;
    };
    return { colors, index, lit: s.castleLights !== 'off' };
  }

  /* ---------------------------------- ice --------------------------------- */

  // The map looks down on the park from a little to the south, so a round
  // footprint is drawn slightly flattened and height runs straight up the page.
  const SQUASH = 0.8;

  /**
   * A run through points that curves through the smooth ones and turns a corner
   * at the sharp ones. It starts from wherever the path already is.
   */
  function trace(points, closed) {
    const n = points.length;
    const at = (i) => (closed ? points[((i % n) + n) % n] : points[clamp(i, 0, n - 1)]);
    const last = closed ? n : n - 1;
    let d = '';
    for (let i = 0; i < last; i += 1) {
      const p1 = at(i);
      const p2 = at(i + 1);
      if (p1.sharp || p2.sharp) {
        d += `L${P(p2.x, p2.y)}`;
      } else {
        const p0 = at(i - 1);
        const p3 = at(i + 2);
        d += `C${P(p1.x + (p2.x - p0.x) / 6, p1.y + (p2.y - p0.y) / 6)} ${P(p2.x - (p3.x - p1.x) / 6, p2.y - (p3.y - p1.y) / 6)} ${P(p2.x, p2.y)}`;
      }
    }
    return d;
  }

  /**
   * The plan of a lump of ice: how far its edge stands from its centre, all
   * the way round. Ice is never a true circle. Here a rounded section juts
   * out, there a corner sticks out or a face has sheared off flat. `rough`
   * sets how far it strays. The points at 0 and at the halfway mark are its
   * right and left sides, where the south face begins and ends.
   */
  function drumPlan(rand, r, rough) {
    const n = r < 4 ? 6 : r < 9 ? 8 : r < 16 ? 10 : 12;
    const slice = (Math.PI * 2) / n;
    const plan = [];
    for (let i = 0; i < n; i += 1) {
      const side = i === 0 || i === n / 2;
      plan.push({ a: i * slice + (side ? 0 : (rand() - 0.5) * slice * 0.5), m: 1 + (rand() - 0.5) * 0.2 * rough, sharp: false });
    }
    const apart = (a, b) => {
      const d = Math.abs(a - b) % (Math.PI * 2);
      return d > Math.PI ? Math.PI * 2 - d : d;
    };
    // Rounded sections that jut out.
    const lobes = rand() < 0.4 + 0.4 * rough ? 1 + Math.floor(rand() * (r > 7 ? 2.4 : 1.5)) : 0;
    for (let k = 0; k < lobes; k += 1) {
      const where = rand() * Math.PI * 2;
      const wide = 0.5 + rand() * 0.55;
      const out = (0.2 + rand() * 0.34) * rough;
      plan.forEach((q) => {
        const d = apart(q.a, where);
        if (d < wide) q.m += out * Math.pow(Math.cos((d / wide) * (Math.PI / 2)), 2);
      });
    }
    // Angular bits: a corner that sticks out, or a face sheared off flat.
    const breaks = rand() < 0.45 + 0.4 * rough ? 1 + Math.floor(rand() * (r > 7 ? 2.6 : 1.6)) : 0;
    for (let k = 0; k < breaks; k += 1) {
      const i = Math.floor(rand() * n);
      const q = plan[i];
      const next = plan[(i + 1) % n];
      if (rand() < 0.62) {
        q.m += (0.2 + rand() * 0.36) * rough;
        q.sharp = true;
      } else {
        q.sharp = true;
        next.sharp = true;
        q.m -= rand() * 0.1 * rough;
        next.m -= rand() * 0.1 * rough;
      }
    }
    // However rough, a lump stays a lump: nothing thins to a spike or caves in.
    plan.forEach((q) => { q.m = clamp(q.m, 0.62, 1.8); });
    return plan;
  }

  /**
   * The castle is built from drums: lumps of ice with a snowy top. Each shows
   * its top and its south face. Set side by side they fuse into one frilled
   * mass, the way the real walls look from the air. Stood on one another they
   * make turrets. A drum can widen toward its top (`flare`), and then icicles
   * hang off the overhanging rim.
   */
  function drum(rand, x, y, r, h, env, more = {}) {
    const flare = more.flare || 0;
    const rt = r * (1 + flare);
    const plan = drumPlan(rand, r, env.rough * (more.rough || 1));
    const half = plan.length / 2;
    const piece = {
      type: 'drum',
      x,
      cy: y,
      r,
      rt,
      h: Math.max(h, 1.5),
      lift: 0,
      w: Math.max(r, rt) * 2,
      squash: SQUASH * (0.92 + rand() * 0.16),
      tint: env.light.index(x, y),
      ...more,
    };
    // Painted in order of the front edge, so a near lump covers the one behind it.
    const front = Math.max(...plan.map((q) => q.m * Math.sin(q.a)));
    piece.y = more.key !== undefined ? more.key : y + Math.max(r, rt) * front * piece.squash;
    const base = y - piece.lift;
    const top = base - piece.h;
    const ring = (radius, level) => plan.map((q) => ({
      x: x + radius * q.m * Math.cos(q.a),
      y: level + radius * q.m * Math.sin(q.a) * piece.squash,
      sharp: q.sharp,
    }));
    const T = ring(rt, top);
    const B = ring(r, base);
    const start = (q) => `M${P(q.x, q.y)}`;
    const frontOf = (pts) => pts.slice(0, half + 1);
    const backOf = (pts) => [...pts.slice(half), pts[0]];
    const right = T[0];
    const left = T[half];
    // An overhanging top curves in quickly beneath its rim, then stands on a narrower foot.
    const waist = rt > r * 1.03;
    const down = waist ? `Q${P(B[0].x, top + piece.h * 0.34)} ${P(B[0].x, B[0].y)}` : `L${P(B[0].x, B[0].y)}`;
    const up = waist ? `Q${P(B[half].x, top + piece.h * 0.34)} ${P(left.x, left.y)}` : `L${P(left.x, left.y)}`;
    const foot = `${down}${trace(frontOf(B), false)}${up}Z`;
    if (piece.dome) {
      // A cap of snow, heaped unevenly.
      const cap = rt * piece.dome;
      const heap = [left];
      for (let k = 1; k < 6; k += 1) {
        const a = Math.PI - (k / 6) * Math.PI;
        const swell = 1 + (rand() - 0.5) * 0.26 * env.rough;
        heap.push({ x: x + rt * Math.cos(a) * (0.94 + rand() * 0.1), y: top - cap * Math.sin(a) * swell, sharp: rand() < 0.12 * env.rough });
      }
      heap.push(right);
      piece.d = `${start(left)}${trace(heap, false)}${foot}`;
      piece.face = `${start(left)}${trace(heap, false)}${trace(frontOf(T), false)}Z`;
      piece.peak = Math.min(...heap.map((q) => q.y));
    } else {
      piece.d = `${start(left)}${trace(backOf(T), false)}${foot}`;
      piece.face = `${start(right)}${trace(T, true)}Z`;
      piece.peak = top;
    }
    piece.rim = `${start(right)}${trace(frontOf(T), false)}`;

    // A point on the rim or the foot at any angle round the front.
    const on = (pts, a) => {
      let i = 0;
      while (i < half - 1 && plan[i + 1].a < a) i += 1;
      const t = clamp((a - plan[i].a) / (plan[i + 1].a - plan[i].a || 1), 0, 1);
      return { x: lerp(pts[i].x, pts[i + 1].x, t), y: lerp(pts[i].y, pts[i + 1].y, t) };
    };
    if (more.gate) {
      // An archway cut into the face. Its sill follows the foot of the drum, so the
      // opening wraps round with the ice and narrows as it turns away from the viewer.
      const { at: facing, half: reach } = more.gate;
      const high = Math.min(more.gate.tall, piece.h * 0.78);
      const spread = clamp(reach / r, 0.2, 1.2);
      const sill = [];
      const head = [];
      for (let k = 0; k <= 12; k += 1) {
        const u = k / 6 - 1;
        const q = on(B, clamp(facing + u * spread, 0.05, Math.PI - 0.05));
        sill.push(q);
        head.push({ x: q.x, y: q.y - high * (0.5 + 0.5 * Math.sqrt(1 - u * u)) });
      }
      head.reverse();
      piece.mouth = `M${P(sill[0].x, sill[0].y)}${sill.slice(1).map((q) => `L${P(q.x, q.y)}`).join('')}L${P(head[0].x, head[0].y)}${through(head, false)}Z`;
    }
    // Frozen runs down the face, and a hard edge beneath every corner.
    let pale = '';
    let dark = '';
    if (piece.h > 6 && r > 3.2) {
      for (let i = 0; i < 1 + Math.floor(rand() * 3); i += 1) {
        const a = Math.PI * (0.14 + rand() * 0.72);
        const from = on(T, a);
        const to = on(B, a);
        const len = 0.4 + rand() * 0.55;
        const mark = `M${P(from.x, from.y + 1)}L${P(lerp(from.x, to.x, len), lerp(from.y, to.y, len))}`;
        if (rand() < 0.7) pale += mark;
        else dark += mark;
      }
      for (let i = 1; i < half; i += 1) {
        if (!plan[i].sharp) continue;
        dark += `M${P(T[i].x, T[i].y)}L${P(B[i].x, B[i].y)}`;
        pale += `M${P(T[i].x - 1, T[i].y + 1)}L${P(B[i].x - 1, B[i].y - 1)}`;
      }
    }
    piece.pale = pale;
    piece.dark = dark;
    // Icicles hang from a rim that overhangs, and from anything that juts out in mid-air.
    let hang = '';
    if ((flare > 0.04 || piece.drip) && rt > 3 && piece.h > 5) {
      const count = clamp(Math.round(rt / 2.1), 3, 16);
      for (let i = 0; i < count; i += 1) {
        if (rand() < 0.18) continue;
        const q = on(T, Math.PI * (0.05 + (0.9 * (i + rand() * 0.8)) / count));
        const long = rand();
        const reach = piece.drip ? piece.h * 1.5 : piece.h * 0.9;
        const len = clamp(piece.h * (0.14 + long * long * 0.6) * (0.7 + flare * 1.6), 2, reach);
        const wide = clamp(rt * 0.085, 0.6, 2.1) * (0.7 + rand() * 0.6);
        hang += `M${P(q.x - wide, q.y - 0.5)}L${P(q.x + wide * 0.2, q.y + len)}L${P(q.x + wide, q.y - 0.5)}Z`;
      }
    }
    piece.hang = hang;
    return piece;
  }

  function drumMarkup(p, env) {
    const base = p.cy - p.lift;
    const top = base - p.h;
    // A showpiece is outlined on its own, so it stands clear of the castle behind it.
    const out = [`${p.ink ? `<path d="${p.d}" fill="${p.ink}" stroke="${p.ink}" stroke-width="${p.inkWidth}" stroke-linejoin="round"/>` : ''}<path d="${p.d}" fill="url(#skIce${p.tint})"/>`];
    if (p.deepen) out.push(`<path d="${p.d}" fill="${env.iceDeep}" opacity="${p.deepen}"/>`);
    const width = r1(clamp(p.r * 0.13, 0.7, 2));
    if (p.pale) out.push(`<path d="${p.pale}" fill="none" stroke="#ffffff" stroke-width="${width}" stroke-linecap="round" opacity="0.5"/>`);
    if (p.dark) out.push(`<path d="${p.dark}" fill="none" stroke="${env.iceDeep}" stroke-width="${width}" stroke-linecap="round" opacity="0.32"/>`);
    if (p.mouth) {
      // The way through: dark at its head and lit at the sill, with a pale edge where the ice was cut.
      out.push(`<path d="${p.mouth}" fill="none" stroke="#ffffff" stroke-width="${r1(clamp(p.r * 0.22, 1.6, 3.6))}" stroke-linejoin="round" opacity="0.6"/>
        <path d="${p.mouth}" fill="url(#skMouth${p.tint})" stroke="${env.iceEdge}" stroke-width="0.8" stroke-linejoin="round"/>`);
    }
    if (p.rt > p.r * 1.03 && p.h > 6) {
      // The shade under an overhanging rim.
      out.push(`<path d="${p.rim}" fill="none" stroke="${env.iceDeep}" stroke-width="${r1(clamp(p.h * 0.2, 1.4, 5))}" stroke-linejoin="round" opacity="0.38" transform="translate(0 ${r1(clamp(p.h * 0.07, 0.8, 2.4))})"/>`);
    }
    if (p.hang) out.push(`<path d="${p.hang}" fill="${env.icicle}" stroke="${env.iceEdge}" stroke-width="0.45" stroke-linejoin="round"/>`);
    out.push(`<path d="${p.face}" fill="url(#${p.dome ? 'skDome' : 'skTop'}${p.tint})"/>`);
    if (p.ring && !p.dome) {
      // The same outline again, smaller and shaded: the shallow hollow a turret keeps in its crown.
      out.push(`<path d="${p.face}" transform="translate(${P(p.x, top)}) scale(0.52) translate(${P(-p.x, -top)})" fill="${env.topShade}" fill-opacity="0.3" stroke="${env.topShade}" stroke-opacity="0.55" stroke-width="${r1(clamp(p.rt * 0.08, 0.9, 1.8))}" stroke-linejoin="round"/>`);
    }
    if (p.flag) {
      const tip = { x: p.x, y: p.peak };
      const pole = 7 + p.flag.size * 4;
      const fly = (5 + p.flag.size * 4) * p.flag.side;
      const ink = env.s.outline > 0 ? env.s.ink : env.iceEdge;
      out.push(`<path d="M${P(tip.x, tip.y + 1)}V${r1(tip.y - pole)}" stroke="${ink}" stroke-width="1" stroke-linecap="round"/>
        ${env.motion ? '' : `<path d="M${P(tip.x, tip.y - pole)}Q${P(tip.x + fly * 0.5, tip.y - pole - 1.4)} ${P(tip.x + fly, tip.y - pole + 2.2)}Q${P(tip.x + fly * 0.5, tip.y - pole + 3)} ${P(tip.x, tip.y - pole + 4.6)}Z" fill="${p.flag.color}" stroke="${ink}" stroke-width="0.7" stroke-linejoin="round"/>`}`);
    }
    if (p.edge && !p.lift) {
      out.push(`<ellipse cx="${r1(p.x)}" cy="${r1(base + p.r * p.squash * 0.74)}" rx="${r1(p.r * 0.92)}" ry="${r1(Math.max(1, p.r * 0.3))}" fill="${env.bankSnow}"/>`);
    }
    return out.join('');
  }

  /**
   * A round turret. Squat ones spread out at the foot. Tall ones widen toward
   * the top, so the rim overhangs and drips with icicles. `tiers` stacks
   * narrower drums on top, and `dome` rounds off the last one.
   */
  function turret(rand, x, y, R, H, env, opts = {}) {
    const pieces = [];
    const tiers = opts.tiers || 1;
    const flare = opts.flare !== undefined ? opts.flare : clamp((H / R - 1.1) * 0.22, 0, 0.42) * (0.5 + rand());
    const around = (count, dist, make) => {
      const turn = rand() * Math.PI * 2;
      for (let i = 0; i < count; i += 1) {
        const a = turn + (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.5;
        make(x + Math.cos(a) * dist, y + Math.sin(a) * dist * SQUASH);
      }
    };
    // Low lumps the turret spreads out into at its foot.
    around(opts.feet !== undefined ? opts.feet : (R > 5 ? 4 + Math.floor(rand() * 4) : 3), R * 0.92, (px, py) => {
      pieces.push(drum(rand, px, py, R * (0.36 + rand() * 0.2), H * (0.16 + rand() * 0.26), env, { edge: true }));
    });
    // Rounded sections that jut from its side and stop short of the top, like shoulders.
    if (R > 5.5 && opts.feet !== 0) {
      around(Math.floor(rand() * (1.6 + env.rough * 1.6)), R * 0.8, (px, py) => {
        pieces.push(drum(rand, px, py, R * (0.4 + rand() * 0.18), H * (0.5 + rand() * 0.42), env, { flare: flare * 0.7, edge: true }));
      });
    }
    // Whatever stands on the turret is painted after everything at its foot.
    const above = y + R * (1 + flare) * 1.7 * SQUASH;
    let lift = 0;
    let r = R;
    let h = H;
    let lean = flare;
    let top = null;
    for (let k = 0; k < tiers; k += 1) {
      const last = k === tiers - 1;
      const more = { flare: lean, lift, ring: last && !opts.dome && r > 4.5, dome: last && opts.dome ? 0.55 + rand() * 0.35 : 0 };
      if (k) more.key = above + k * 0.01;
      top = drum(rand, x, y, r, h, env, more);
      pieces.push(top);
      const crown = rand();
      if (!top.dome && top.rt > 5 && crown < 0.4) {
        // Rounded lumps along the rim, like battlements softened by a season of spray.
        const from = top.y;
        const stand = lift + h;
        around(5 + Math.floor(rand() * 5), top.rt * 0.76, (px, py) => {
          pieces.push(drum(rand, px, py, top.rt * (0.17 + rand() * 0.09), h * 0.07 + 1.4, env, { lift: stand, key: from + 0.004 + (py - y) * 0.0001 }));
        });
      } else if (!top.dome && last && top.rt > 5 && crown < 0.62) {
        // A single low cap in the middle.
        top.ring = false;
        pieces.push(drum(rand, x, y, top.rt * (0.4 + rand() * 0.14), h * 0.1 + 1.6, env, { lift: lift + h, key: top.y + 0.004, dome: rand() < 0.5 ? 0.4 : 0 }));
      }
      // Bits that come off it: a broken shelf of ice level with the top, all corners,
      // or a rounded knob part-way up. Both drip.
      if (r > 5.5) {
        const juts = rand() < 0.4 + env.rough * 0.35 ? 1 + Math.floor(rand() * 2.4) : 0;
        const order = k ? above + k * 0.01 : top.y;
        for (let j = 0; j < juts; j += 1) {
          const a = rand() * Math.PI * 2;
          const near = Math.sin(a) > -0.15;
          const shelf = rand() < 0.5;
          const size = shelf ? top.rt * (0.34 + rand() * 0.2) : r * (0.3 + rand() * 0.16);
          const tall = shelf ? clamp(h * 0.09, 1.6, 4) : h * (0.2 + rand() * 0.2);
          const reach = shelf ? top.rt * (0.82 + rand() * 0.16) : (r + top.rt) * 0.5 * (0.86 + rand() * 0.12);
          pieces.push(drum(rand, x + Math.cos(a) * reach, y + Math.sin(a) * reach * SQUASH, size, tall, env, {
            lift: shelf ? lift + h - tall : lift + h * (0.3 + rand() * 0.34),
            key: order + (near || shelf ? 0.006 + j * 0.0005 : -0.006),
            drip: true,
            flare: shelf ? 0 : 0.08 + rand() * 0.14,
            rough: shelf ? 2.2 : 1.2,
          }));
        }
      }
      lift += h;
      r = top.rt * (0.54 + rand() * 0.12);
      h *= 0.62 + rand() * 0.2;
      lean = lean * 0.8 + 0.05;
    }
    top.top = true;
    return pieces;
  }

  /** A faceted crystal, the kind that stands at the castle's open ends. */
  function shardPiece(rand, x, y, h, env) {
    const w = h * (0.3 + rand() * 0.14);
    const lean = (rand() - 0.5) * 0.7;
    const tip = { x: x + lean * w, y: y - h };
    const shoulder = y - h * (0.5 + rand() * 0.2);
    const foot = w * (0.45 + rand() * 0.2);
    const pts = [
      tip,
      { x: x + w * 0.5 + lean * w * 0.5, y: shoulder },
      { x: x + foot * 0.5, y },
      { x: x - foot * 0.5, y },
      { x: x - w * 0.5 + lean * w * 0.5, y: shoulder },
    ];
    return { type: 'shard', x, y, w, h, lift: 0, pts, d: poly(pts), tint: env.light.index(x, y), ridge: 0.35 + rand() * 0.3 };
  }

  function shardMarkup(piece, env) {
    const [tip, r, fr, fl, l] = piece.pts;
    const color = env.light.colors[piece.tint];
    const ridge = { x: lerp(l.x, r.x, piece.ridge), y: lerp(l.y, r.y, 0.5) + piece.h * 0.06 };
    const foot = { x: lerp(fl.x, fr.x, piece.ridge), y: fl.y };
    const bright = env.light.lit ? mix(color, env.s.glow, 0.25) : env.s.ice;
    return `<path d="${piece.d}" fill="${mix(bright, env.s.cliffDeep, 0.38)}"/>
      <path d="${poly([tip, ridge, foot, fl, l])}" fill="${mix(bright, '#ffffff', 0.5)}"/>
      <path d="${poly([tip, r, ridge])}" fill="${mix(bright, '#ffffff', 0.12)}"/>
      <path d="M${P(lerp(l.x, tip.x, 0.25), lerp(l.y, tip.y, 0.25))}L${P(lerp(l.x, tip.x, 0.7), lerp(l.y, tip.y, 0.7))}" stroke="#ffffff" stroke-width="${r1(Math.max(0.8, piece.w * 0.13))}" stroke-linecap="round" opacity="0.9"/>
      <path d="${piece.d}" fill="none" stroke="${env.iceEdge}" stroke-width="${r1(clamp(piece.w * 0.09, 0.6, 1.2))}" stroke-linejoin="round"/>
      <ellipse cx="${r1(piece.x)}" cy="${r1(piece.y + piece.w * 0.08)}" rx="${r1(piece.w * 0.6)}" ry="${r1(piece.w * 0.17)}" fill="${env.bankSnow}"/>`;
  }

  const wallHeight = (thick, s) => (thick * 0.95 + 5) * s.castleHeight;
  /** How far a wall's ice reaches to either side of the line it was drawn on. */
  const wallHalf = (thick) => clamp(thick * 0.8, 3.4, 60);

  /**
   * A castle wall, as it looks from the air: one broad frilled mass of fused
   * round lumps that swells here and there, with turrets at its ends and
   * corners and now and then along the way.
   */
  function wallPieces(feature, env) {
    const { s, geo } = env;
    const thick = Math.max(4, feature.width);
    const id = hashStr(feature.id);
    const rand = rng(id ^ Math.imul(s.seed, 40503));
    const rounded = geo.roundCorners(feature.points, Math.max(8, thick));
    const half = wallHalf(thick);
    const { samples, total } = resample(rounded, Math.max(half * 0.66, 3));
    if (total < 4 || samples.length < 2) return [];
    const rag = s.castleRagged;
    const tall = wallHeight(thick, s);
    const swell = noise1(id + 17);
    const rise = noise1(id + 91);
    // Some walls lean out as they climb. The rest stand straight.
    const lean = rand() < 0.6 ? 0.12 + rand() * 0.3 : 0;
    const first = samples[0];
    const last = samples[samples.length - 1];
    const closed = Math.hypot(first.x - last.x, first.y - last.y) < thick;
    const rawLen = geo.polyLength(feature.points) || 1;
    const at = (d) => samples[Math.round(clamp(d / total, 0, 1) * (samples.length - 1))];
    // An opening is an archway through a gatehouse: a broad, smooth drum set into
    // the side of the wall that faces the viewer. The wall carries on over it.
    const gates = (feature.tunnels || []).map((dist) => {
      const d = (dist / rawLen) * total;
      const p = at(d);
      const south = p.ny < 0 ? { x: -p.nx, y: -p.ny } : { x: p.nx, y: p.ny };
      const mouth = clamp(thick * 0.72, 3.6, 48);
      const R = Math.max(half * 1.2, mouth * 1.3);
      return { d, p, south, mouth, R };
    });
    // Turrets keep off a gatehouse, apart from the pair that guard it.
    const clear = (d) => !gates.some((g) => Math.abs(g.d - d) < g.R + half * 1.6);

    // Where turrets rise: the open ends always, then corners and stretches in between.
    const spots = [];
    if (!closed) spots.push({ d: 0, size: 0.6 + s.turrets * 0.4 }, { d: total, size: 0.6 + s.turrets * 0.4 });
    if (s.turrets > 0) {
      let walked = 0;
      for (let i = 1; i < feature.points.length - 1; i += 1) {
        const a = feature.points[i - 1];
        const b = feature.points[i];
        const c = feature.points[i + 1];
        walked += Math.hypot(b.x - a.x, b.y - a.y);
        let turn = Math.abs(Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x));
        if (turn > Math.PI) turn = Math.PI * 2 - turn;
        if (turn > 0.9) spots.push({ d: (walked / rawLen) * total, size: 0.75 });
      }
      const every = (thick * (15 - s.turrets * 9) + 14) * (half < 5 ? 2.2 : 1);
      for (let d = every * (0.35 + rand() * 0.5); d < total - every * 0.3; d += every * (0.7 + rand() * 0.7)) {
        spots.push({ d, size: 0.4 + rand() * 0.5 });
      }
    }
    const kept = [];
    spots.sort((a, b) => b.size - a.size).forEach((spot) => {
      if (!clear(spot.d) || kept.some((k) => Math.abs(k.d - spot.d) < thick * 2.2 + 6)) return;
      kept.push(spot);
    });

    const pieces = [];
    samples.forEach((p) => {
      const gate = gates.find((g) => Math.abs(g.d - p.d) < g.R);
      const wide = half * (0.8 + swell(p.d / (thick * 5 + 24)) * 0.5);
      const up = rise(p.d / (thick * 4 + 18));
      const h = tall * (1 - rag * 0.3 + rag * 0.6 * up);
      // The taller a stretch stands, the further its top leans out.
      const flare = lean * clamp((up - 0.3) * 2.2, 0, 1);
      if (half < 5) {
        // A thin wall is one row of lumps, too small to show a frill.
        const side = (rand() - 0.5) * wide * 0.7;
        pieces.push(drum(rand, p.x + p.nx * side, p.y + p.ny * side, wide * (0.8 + rand() * 0.4), h * (0.9 + rand() * 0.2), env, { flare, edge: true }));
        return;
      }
      const side = (rand() - 0.5) * wide * 0.3;
      pieces.push(drum(rand, p.x + p.nx * side, p.y + p.ny * side, wide * (0.82 + rand() * 0.14), h, env, { flare: flare * 0.6 }));
      [-1, 1].forEach((sign) => {
        // The frill along each edge: scallops of every size, and here and there none.
        if (rand() < 0.22) return;
        const r = wide * (0.3 + rand() * (0.2 + rag * 0.22));
        const off = (wide * (0.92 + rand() * 0.16) - r * 0.45) * sign;
        // No frill stands in front of a gateway.
        if (gate && sign * (p.nx * gate.south.x + p.ny * gate.south.y) > 0) return;
        pieces.push(drum(rand, p.x + p.nx * off, p.y + p.ny * off, r, h * (0.9 + rand() * 0.14), env, { flare, edge: true }));
      });
    });

    kept.forEach((spot) => {
      const p = at(spot.d);
      const R = half * (1.15 + spot.size * 0.75);
      const H = tall * (1.25 + spot.size * 0.75 + rand() * 0.3);
      pieces.push(...turret(rand, p.x, p.y, R, H, env, { tiers: spot.size > 0.8 && rand() < 0.45 ? 2 : 1, dome: rand() < 0.25 }));
    });

    gates.forEach((g) => {
      const { p, south } = g;
      const wide = half * (0.8 + swell(p.d / (thick * 5 + 24)) * 0.5);
      // A wall that runs up the page shows no face of its own, so its gatehouse
      // stands further out from its side, and the opening turns toward the viewer.
      const out = wide * (0.4 + 0.5 * Math.abs(south.x));
      const facing = clamp(Math.atan2(south.y, south.x), Math.PI / 2 - 0.95, Math.PI / 2 + 0.95);
      pieces.push(drum(rand, p.x + south.x * out, p.y + south.y * out, g.R, tall * (1 + rag * 0.3) * 1.12 + 1.5, env, {
        flare: 0.06 + rand() * 0.05,
        rough: 0.3,
        gate: { at: facing, half: g.mouth, tall: clamp(tall * 0.84, 4.5, g.mouth * 2.4) },
      }));
      // A turret stands guard either side of the way through.
      [-1, 1].forEach((sign) => {
        const q = at(g.d + sign * (g.R + half * 0.85));
        pieces.push(...turret(rand, q.x, q.y, half * 0.9, tall * 1.5, env, { feet: 0 }));
      });
    });
    return pieces;
  }

  /** Tower stamps become round turrets, stacked taller for spires. No two match. */
  function towerPieces(feature, env) {
    const { s } = env;
    const rand = rng(hashStr(feature.id) ^ Math.imul(s.seed, 40503));
    const [sw, sh] = env.STAMP_SIZE[feature.kind].map((v) => v * feature.scale);
    const grow = Math.pow(s.castleHeight, 0.75);
    const foot = feature.y + sh * 0.46;
    const stand = (dx, dy, R, H, opts) => turret(rand, feature.x + dx, foot - R * SQUASH + dy, R, H, env, opts);

    if (feature.kind === 'tower' || feature.kind === 'tower2') {
      const slim = feature.kind === 'tower2';
      return stand(0, 0, sw * (slim ? 0.25 : 0.31), sh * 0.34 * grow, {
        tiers: slim ? 2 + Math.floor(rand() * 2) : 3,
        dome: true,
        flare: 0.1 + rand() * 0.22,
      });
    }

    if (feature.kind === 'turret') {
      return stand(0, 0, sw * 0.3, sh * 0.42 * grow, { tiers: rand() < 0.5 ? 2 : 1, dome: rand() < 0.35 });
    }

    if (feature.kind === 'keep') {
      const R = sw * 0.17;
      const H = sh * 0.3 * grow;
      const pieces = [];
      const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([i, j]) => ({ x: i * sw * 0.3, y: j * sw * 0.13 }));
      // Curtain walls run between the corner turrets.
      [[0, 1], [0, 2], [1, 3], [2, 3]].forEach(([from, to]) => {
        for (let k = 1; k < 6; k += 1) {
          const t = k / 6;
          const x = feature.x + lerp(corners[from].x, corners[to].x, t);
          const y = foot - R * SQUASH + lerp(corners[from].y, corners[to].y, t);
          pieces.push(drum(rand, x, y, R * (0.36 + rand() * 0.14), H * (0.5 + rand() * 0.16), env, { edge: true }));
        }
      });
      corners.forEach((c) => pieces.push(...stand(c.x, c.y, R * 0.62, H * 0.82, { dome: rand() < 0.5 })));
      pieces.push(...stand(0, 0, R, H, { tiers: 3, dome: true, flare: 0.16 + rand() * 0.16 }));
      return pieces;
    }

    // The loose curved wall stamp: a short arc of wall with a turret at each end.
    const H = sh * 0.34 * grow;
    const pieces = [];
    for (let i = 0; i <= 10; i += 1) {
      const t = i / 10 - 0.5;
      const dx = t * sw * 0.82;
      const dy = -Math.cos(t * Math.PI) * sw * 0.12;
      if (i === 0 || i === 10) pieces.push(...stand(dx, dy, sw * 0.11, H * 1.5, { feet: 2 }));
      else pieces.push(drum(rand, feature.x + dx, foot - sw * 0.1 + dy, sw * (0.075 + rand() * 0.035), H * (0.8 + rand() * 0.3), env, { edge: true, flare: rand() * 0.2 }));
    }
    return pieces;
  }

  function crystalPieces(ctx, env) {
    const pieces = [];
    ctx.crystals.forEach((crystal) => {
      const rand = rng(hashStr(`c${Math.round(crystal.x)}_${Math.round(crystal.y)}`) ^ Math.imul(env.s.seed, 40503));
      const h = crystal.h * 0.9 * Math.pow(env.s.castleHeight, 0.6);
      // A turret stands on the wall's end, so its crystals stand just in front of it.
      const wall = ctx.walls && ctx.walls[crystal.wall];
      const reach = wallHalf(wall ? Math.max(4, wall.width) : 8) * 2.3;
      const x = crystal.x + (rand() < 0.5 ? -1 : 1) * reach * 0.5;
      const y = crystal.y + reach + 3;
      pieces.push(shardPiece(rand, x, y, h, env));
      const extra = 1 + Math.floor(rand() * 3);
      for (let i = 0; i < extra; i += 1) {
        const side = i % 2 ? 1 : -1;
        pieces.push(shardPiece(rand, x + side * h * (0.2 + rand() * 0.16), y + rand() * 2.5, h * (0.35 + rand() * 0.3), env));
      }
    });
    return pieces;
  }

  const PENNANTS = ['#e2483d', '#f2c14e', '#3d7fd6', '#e86aa6'];

  /** Pennants on the castle's tallest turrets: a resort-map touch. */
  function flagTurrets(pieces, env) {
    const want = Math.round(env.resort * 9);
    if (want <= 0) return;
    const rand = rng(env.s.seed * 31 + 59);
    const reach = (p) => p.lift + p.h;
    const tall = pieces.filter((p) => p.top && reach(p) > 20).sort((a, b) => reach(b) - reach(a));
    const flagged = [];
    for (const piece of tall) {
      if (flagged.length >= want) break;
      if (flagged.some((q) => Math.hypot(q.x - piece.x, q.cy - piece.cy) < 62)) continue;
      piece.flag = { color: pick(rand, PENNANTS), size: rand(), side: rand() < 0.5 ? -1 : 1 };
      flagged.push(piece);
    }
  }

  function pieceMarkup(piece, env) {
    if (piece.type === 'drum') return drumMarkup(piece, env);
    if (piece.type === 'shard') return shardMarkup(piece, env);
    if (piece.type === 'throne') return throneMarkup(piece, env);
    return '';
  }

  const CASTLE_STAMPS = new Set(['tower', 'tower2', 'turret', 'keep', 'wall']);

  function castle(drawing, ctx, env, more = []) {
    const { s } = env;
    const pieces = [];
    const shade = [];
    const glow = [];
    drawing.features.forEach((f) => {
      if (f.type === 'path' && f.style === 'wall') {
        // Something going under the wall goes through a tunnel there.
        const under = (env.crossings || []).filter((c) => c.wall === f && c.mode === 'under')
          .map((c) => Math.round(c.along * 10) / 10)
          .filter((d) => !(f.tunnels || []).some((t) => Math.abs(t - d) < 14));
        const made = wallPieces(under.length ? { ...f, tunnels: [...(f.tunnels || []), ...under] } : f, env);
        if (!made.length) return;
        // A walkway may cut through a wall or a tower. Arches and the rest are built round their paths already.
        made.forEach((p) => { p.cuttable = true; });
        pieces.push(...made);
        const thick = Math.max(4, f.width);
        const d = env.geo.pathD(env.geo.roundCorners(f.points, Math.max(8, thick)));
        const tall = wallHeight(thick, s);
        const throwX = thick * 0.4 + tall * (0.2 + env.resort * 0.42);
        const throwY = thick * 0.5 + tall * (0.12 + env.resort * 0.26);
        shade.push(`<path d="${d}" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="${r1(wallHalf(thick) * 2.4)}" transform="translate(${r1(throwX)} ${r1(throwY)})"/>`);
        const mid = f.points[Math.floor(f.points.length / 2)];
        glow.push({ d, width: thick * 3 + 42, color: env.light.colors[env.light.index(mid.x, mid.y)] });
      } else if (f.type === 'stamp' && CASTLE_STAMPS.has(f.kind)) {
        pieces.push(...towerPieces(f, env).map((p) => Object.assign(p, { cuttable: true })));
        const [sw, sh] = env.STAMP_SIZE[f.kind].map((v) => v * f.scale);
        shade.push(env.resort > 0
          ? cast(env, f.x, f.y + sh * 0.46, sw * 0.9, sh * 0.9)
          : `<ellipse cx="${r1(f.x + sw * 0.16)}" cy="${r1(f.y + sh * 0.48)}" rx="${r1(sw * 0.56)}" ry="${r1(Math.max(2, sw * 0.2))}"/>`);
      }
    });
    pieces.push(...crystalPieces(ctx, env), ...more);
    flagTurrets(pieces, env);
    pieces.sort((a, b) => a.y - b.y);
    return { pieces, shade, glow };
  }

  /* ------------------------------- crossings ------------------------------ */

  // Kinds of path that can cross a castle wall, going over it or under it.
  const CROSSERS = new Set(['snow', 'walkway', 'sleighway', 'boardwalk', 'slide']);

  function segCross(a, b, c, d) {
    const rx = b.x - a.x;
    const ry = b.y - a.y;
    const sx = d.x - c.x;
    const sy = d.y - c.y;
    const den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-9) return null;
    const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / den;
    const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / den;
    if (t < 0 || t > 1 || u < 0 || u > 1) return null;
    return { t, u, x: a.x + rx * t, y: a.y + ry * t };
  }

  /**
   * Every place a path, walkway, sleigh trail, boardwalk or slide crosses a
   * castle wall or a snow walkway, and which of them is on top there. (The
   * wall or walkway is `wall` here, the other one `path`.) The drawing keeps
   * the choices made in the Draw tab. A crossing nobody has chosen for goes
   * the usual way: across a wall, a walkway or a slide goes over and anything
   * else under, through a snow tunnel; across a walkway, a slide goes over and
   * anything else under it. A walkway running along a wall is up on the wall,
   * so it crosses nothing there.
   */
  function crossings(drawing) {
    const lines = (drawing.features || []).filter((f) => f.type === 'path' && Array.isArray(f.points) && f.points.length >= 2);
    const carriers = lines.filter((f) => f.style === 'wall' || f.style === 'walkway');
    const walls = lines.filter((f) => f.style === 'wall');
    const near = (p, a, b) => {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
    };
    // Where a walkway runs along the top of a wall, what crosses there crosses the wall: it has one mark, the wall's.
    const onWall = (hit, a, b) => walls.some((w) => w.points.some((q, i) => {
      if (!i) return false;
      const p0 = w.points[i - 1];
      const len = Math.hypot(q.x - p0.x, q.y - p0.y) || 1;
      const blen = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const cos = Math.abs(((q.x - p0.x) * (b.x - a.x) + (q.y - p0.y) * (b.y - a.y)) / (len * blen));
      return cos > 0.8 && near(hit, p0, q) < wallHalf(Math.max(4, w.width)) + 2;
    }));
    const paths = lines.filter((f) => CROSSERS.has(f.style));
    const saved = Array.isArray(drawing.crossings) ? drawing.crossings : [];
    const out = [];
    carriers.forEach((wall) => {
      const walkway = wall.style === 'walkway';
      paths.forEach((path) => {
        if (path === wall) return;
        // Two walkways cross once, not twice: the one drawn first carries the other.
        if (walkway && path.style === 'walkway' && lines.indexOf(path) < lines.indexOf(wall)) return;
        let along = 0;
        for (let i = 1; i < wall.points.length; i += 1) {
          const a = wall.points[i - 1];
          const b = wall.points[i];
          const len = Math.hypot(b.x - a.x, b.y - a.y);
          for (let j = 1; j < path.points.length; j += 1) {
            const c = path.points[j - 1];
            const d = path.points[j];
            const hit = segCross(a, b, c, d);
            if (!hit) continue;
            const plen = Math.hypot(d.x - c.x, d.y - c.y) || 1;
            const cos = Math.abs(((b.x - a.x) * (d.x - c.x) + (b.y - a.y) * (d.y - c.y)) / ((len || 1) * plen));
            if ((path.style === 'walkway' || walkway) && cos > 0.8) continue;
            if (walkway && onWall(hit, a, b)) continue;
            if (out.some((q) => q.wall === wall && q.path === path && Math.hypot(q.x - hit.x, q.y - hit.y) < 6)) continue;
            // The levels of the two there decide: the higher goes over, the lower under. On the same level
            // a path opens a wall on the ground, or crosses the top of a raised one; two paths simply meet.
            const pl = levelOn(path.points, j, hit.u);
            const cl = levelOn(wall.points, i, hit.t);
            const kept = saved.find((q) => q && q.wall === wall.id && q.path === path.id && Math.hypot(q.x - hit.x, q.y - hit.y) < 30);
            let mode;
            if (kept && (kept.mode === 'under' || kept.mode === 'over')) {
              // A choice made before levels: going over a wall meant opening it, for anything but a slide.
              mode = kept.mode === 'over' && !walkway && path.style !== 'slide' ? 'through' : kept.mode;
            } else if (pl < cl) mode = 'under';
            else if (pl > cl) mode = 'over';
            else if (!walkway) mode = cl ? 'over' : 'through';
            else mode = 'level';
            out.push({ wall, path, x: hit.x, y: hit.y, along: along + len * hit.t, dir: { x: (d.x - c.x) / plen, y: (d.y - c.y) / plen }, mode, pl, cl, seg: j, wseg: i, t: hit.u, wt: hit.t, chosen: Boolean(kept) });
          }
          along += len;
        }
      });
    });
    return out;
  }

  // Paths on the ground that a slide can stand over.
  const UNDER_SLIDES = (style) => !['ground', 'wall', 'river', 'tubing', 'slide', 'parking', 'mound', 'fence', 'arch', 'bridge'].includes(style);

  /** How high a slide stands where it starts: its platform's height. */
  const slideHigh = (total, s) => clamp(total * 0.2, 9, 30) * Math.pow(s.castleHeight, 0.6);

  /**
   * Every place a slide passes over a path that is on the ground there, where
   * the slide still stands tall enough to walk under: the path goes through a
   * tunnel in the bank of ice the slide rides on. Shaped like a crossing, with
   * the slide as the one going over.
   */
  function slideOvers(drawing, s) {
    const lines = (drawing.features || []).filter((f) => f.type === 'path' && Array.isArray(f.points) && f.points.length >= 2);
    const out = [];
    lines.filter((f) => f.style === 'slide').forEach((slide) => {
      let total = 0;
      for (let j = 1; j < slide.points.length; j += 1) total += Math.hypot(slide.points[j].x - slide.points[j - 1].x, slide.points[j].y - slide.points[j - 1].y);
      if (total < 16) return;
      const high = slideHigh(total, s);
      lines.filter((f) => UNDER_SLIDES(f.style)).forEach((path) => {
        let walked = 0;
        for (let j = 1; j < slide.points.length; j += 1) {
          const c = slide.points[j - 1];
          const d = slide.points[j];
          const len = Math.hypot(d.x - c.x, d.y - c.y) || 1;
          for (let i = 1; i < path.points.length; i += 1) {
            const hit = segCross(path.points[i - 1], path.points[i], c, d);
            if (!hit) continue;
            // Up on the upper level, the path goes over the slide instead.
            if (levelAlong(path, hit.x, hit.y) >= 0.3) continue;
            const lift = high * Math.pow(clamp(1 - (walked + len * hit.u) / total, 0, 1), 1.25);
            if (lift < 6) continue;
            if (out.some((q) => q.wall === path && q.path === slide && Math.hypot(q.x - hit.x, q.y - hit.y) < 6)) continue;
            out.push({ wall: path, path: slide, x: hit.x, y: hit.y, dir: { x: (d.x - c.x) / len, y: (d.y - c.y) / len }, mode: 'over', seg: j, lift });
          }
          walked += len;
        }
      });
    });
    return out;
  }

  /** Whether a spot on a line, at `t` along its segment ending at point `i`, is on the upper level. */
  function levelOn(points, i, t) {
    return (t < 0.5 ? points[i - 1] : points[i])?.up ? 1 : 0;
  }

  /**
   * How far up a spot on a path is, from 0 on the ground to 1 on the upper
   * level: it rises and falls evenly between a ground point and an upper one.
   */
  function levelAlong(feature, x, y) {
    const pts = feature.points;
    if (!pts.some((q) => q.up)) return 0;
    let best = Infinity;
    let level = 0;
    for (let i = 1; i < pts.length; i += 1) {
      const a = pts[i - 1];
      const b = pts[i];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      const d = Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t));
      if (d < best) {
        best = d;
        level = (a.up ? 1 : 0) * (1 - t) + (b.up ? 1 : 0) * t;
      }
    }
    return level;
  }

  /** Whether a spot on a path is in a snow tunnel: on a stretch that runs from one tunnel point to the next. */
  function inTunnel(feature, x, y) {
    const pts = feature.points;
    if (!pts.some((q) => q.tunnel)) return false;
    let best = Infinity;
    let inside = false;
    for (let i = 1; i < pts.length; i += 1) {
      const a = pts[i - 1];
      const b = pts[i];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      const d = Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t));
      if (d < best) {
        best = d;
        inside = Boolean(a.tunnel && b.tunnel);
      }
    }
    return inside;
  }

  /** How high the castle wall stands under a spot on a walkway that runs along it, or 0. */
  function wallTop(env, at) {
    let top = { tall: 0, half: 0 };
    (env.wallTops || []).forEach((seg) => {
      if (env.geo.distToSeg(at.x, at.y, seg.a, seg.b) > seg.half * 0.9 + 1) return;
      const cos = Math.abs(at.tx * seg.dx + at.ty * seg.dy);
      if (cos > 0.8 && seg.tall > top.tall) top = { tall: seg.tall, half: seg.half };
    });
    return top;
  }

  /**
   * How high each spot on a walkway is lifted: up on a wall where it runs
   * along one, and on a ramp a stride either side where it climbs on and off.
   */
  function walkwayLifts(samples, env, feature = null, walkway = true) {
    const upper = upperHeight(env);
    const raw = samples.map((at) => {
      const top = walkway ? wallTop(env, at) : { tall: 0, half: 0 };
      // Up on the upper level wherever its points say so, whether or not there is a wall under it.
      const level = feature ? levelAlong(feature, at.x, at.y) * upper : 0;
      return level > top.tall ? { tall: level, half: 6, level: true } : top;
    });
    if (!raw.some((q) => q.tall > 0)) return null;
    // Levels already rise and fall evenly between points; only a wall's top needs a ramp up to it.
    if (raw.every((q) => !q.tall || q.level)) return raw;
    const RAMP = 28;
    return samples.map((at, i) => {
      let best = { tall: 0, half: 0 };
      for (let j = Math.max(0, i - 6); j <= Math.min(samples.length - 1, i + 6); j += 1) {
        if (!raw[j].tall) continue;
        const up = raw[j].tall * clamp(1 - Math.abs(samples[j].d - at.d) / RAMP, 0, 1);
        if (up > best.tall) best = { tall: up, half: raw[j].half };
      }
      return best;
    });
  }

  /** How high the upper level stands: as high as a castle wall of the usual size. */
  const upperHeight = (env) => wallHeight(14, env.s);

  /**
   * What stands over a path where it goes under something: for each crossing
   * where the path is the lower one, the thing over it there, as a band on
   * the ground lifted from `h0` to `L` (solid down to the ground for a castle
   * wall; a deck or a slide is a slab, with a way through under it).
   */
  function coverers(env, feature) {
    const { s } = env;
    const out = [];
    [...(env.crossings || []), ...(env.slideOvers || [])].forEach((c) => {
      let other;
      let dir;
      if (c.path === feature && c.mode === 'under') {
        other = c.wall;
        const a = other.points[c.wseg - 1];
        const b = other.points[c.wseg];
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
      } else if (c.wall === feature && c.mode === 'over') {
        other = c.path;
        dir = c.dir;
      } else return;
      let half;
      let L;
      let near = null;
      const solid = other.style === 'wall';
      if (solid) {
        // A castle wall's ice swells past its line and stands taller here and there, its frills and caps with it.
        const thick = Math.max(4, other.width);
        near = wallHalf(thick) * 1.1;
        half = wallHalf(thick) * 1.5;
        L = wallHeight(thick, s) * (1 + s.castleRagged * 0.3) + wallHalf(thick) * 0.6;
      } else if (other.style === 'slide') {
        const total = env.geo.polyLength(other.points) || 1;
        let walked = 0;
        for (let i = 1; i < c.seg; i += 1) walked += Math.hypot(other.points[i].x - other.points[i - 1].x, other.points[i].y - other.points[i - 1].y);
        const a = other.points[c.seg - 1];
        walked += Math.hypot(c.x - a.x, c.y - a.y);
        half = Math.max(other.width, 7, 6) / 2;
        // Over a path on the ground the slide stands on a bank of ice, solid but for the tunnel through it.
        L = c.lift ? c.lift + 2 : Math.max(slideHigh(total, s) * Math.pow(clamp(1 - walked / total, 0, 1), 1.25), upperHeight(env) * 0.6);
      } else {
        half = Math.max(1, other.width * s.trailScale) / 2;
        L = Math.max(upperHeight(env) * levelAlong(other, c.x, c.y), 6);
      }
      out.push({ x: c.x, y: c.y, dx: dir.x, dy: dir.y, half: half + 1, near: (near || half) + 1, L, h0: solid || c.lift ? 0 : Math.max(0, L - 5), top: solid ? wallHeight(Math.max(4, other.width), s) : c.lift || L, wide: half });
    });
    return out;
  }

  /**
   * Whether someone at a spot is hidden by what stands over their path: the
   * middle of them (`fx`, `fy`, as drawn) is behind it as drawn, and where
   * they stand on the ground (`gx`, `gy`) is under it or behind it, not in front.
   */
  function covered(cov, fx, fy, gx, gy) {
    const EXT = 34;
    const inBand = (x, y) => {
      const along = (x - cov.x) * cov.dx + (y - cov.y) * cov.dy;
      const across = (x - cov.x) * -cov.dy + (y - cov.y) * cov.dx;
      return Math.abs(along) <= EXT && Math.abs(across) <= cov.half;
    };
    let behind = false;
    for (let k = 0; k <= 6 && !behind; k += 1) behind = inBand(fx, fy + cov.h0 + ((cov.L - cov.h0) * k) / 6);
    if (!behind) return false;
    // The nearest the band comes to the viewer, down the column they stand in.
    let front = -Infinity;
    for (let a = -EXT; a <= EXT; a += 1.5) {
      for (let b = -cov.near; b <= cov.near; b += cov.near / 3) {
        const x = cov.x + a * cov.dx - b * cov.dy;
        if (Math.abs(x - gx) > 1.2) continue;
        front = Math.max(front, cov.y + a * cov.dy + b * cov.dx);
      }
    }
    return gy <= front + 0.5;
  }

  /**
   * Where those moving along a path are out of sight, under or behind what
   * goes over it, as circles round each hidden stretch: [x, y, r] in the
   * picture as drawn. `spots` run along the path: where each is drawn, and
   * where it stands on the ground.
   */
  function hideZones(env, feature, spots) {
    const list = coverers(env, feature);
    if (!list.length) return null;
    const zones = [];
    let run = null;
    const close = () => {
      if (run) {
        const a = run[0];
        const b = run[run.length - 1];
        zones.push([round1((a.sx + b.sx) / 2), round1((a.sy + b.sy) / 2), round1(Math.hypot(b.sx - a.sx, b.sy - a.sy) / 2 + 3)]);
      }
      run = null;
    };
    spots.forEach((q) => {
      if (list.some((cov) => covered(cov, q.sx, q.sy - 3, q.gx, q.gy))) (run || (run = [])).push(q);
      else close();
    });
    close();
    return zones.length ? zones.slice(0, 24) : null;
  }

  // Paths painted by trail(), which can be raised to the upper level.
  const TRAILS = (style) => !['ground', 'wall', 'river', 'tubing', 'slide', 'parking', 'mound', 'fence', 'arch', 'boardwalk', 'bridge'].includes(style);

  /**
   * Where a path is up on the upper level, it is built up on two ice walls,
   * one each side, and its snow lies on top between them. The walls rise
   * with its ramps and stand as tall as it is high. They open where
   * something on a lower level passes under it, so it bridges that.
   */
  function raisedWalls(drawing, env) {
    const { s, geo } = env;
    const upper = upperHeight(env);
    const pieces = [];
    const shade = [];
    drawing.features.forEach((f) => {
      if (f.type !== 'path' || !TRAILS(f.style) || !Array.isArray(f.points) || !f.points.some((q) => q.up)) return;
      const w = Math.max(1, f.width * s.trailScale);
      const r = clamp(w * 0.3, 3, 7);
      const rand = rng(hashStr(`${f.id}raised`) ^ Math.imul(s.seed, 40503));
      const points = geo.roundCorners(f.points, 18 + s.smooth * 70);
      const { samples } = resample(points, r * 1.15);
      // What passes under it, and how much room that needs.
      const under = (env.crossings || []).filter((c) => (c.wall === f && c.mode === 'under') || (c.path === f && c.mode === 'over'))
        .map((c) => {
          const other = c.wall === f ? c.path : c.wall;
          const reach = other.style === 'wall' ? wallHalf(Math.max(4, other.width)) * 1.3 : Math.max(1, other.width * s.trailScale) / 2;
          return { x: c.x, y: c.y, room: reach + r + 4 };
        });
      // The walls' shadow, a stretch at a time, cast as far as they stand tall.
      let run = [];
      const cast = () => {
        if (run.length > 1) {
          const tall = Math.max(...run.map((q) => q.up));
          const d = run.map((q, n) => `${n ? 'L' : 'M'}${P(q.x, q.y)}`).join('');
          shade.push(`<path d="${d}" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="${r1(w + r * 2)}" transform="translate(${r1(r * 0.4 + tall * (0.2 + env.resort * 0.42))} ${r1(r * 0.5 + tall * (0.12 + env.resort * 0.26))})"/>`);
        }
        run = [];
      };
      samples.forEach((at) => {
        let up = levelAlong(f, at.x, at.y) * upper;
        // A walkway up on a castle wall already stands on that wall.
        if (f.style === 'walkway' && wallTop(env, at).tall >= up - 0.5) up = 0;
        if (up < 2) {
          cast();
          return;
        }
        run.push({ x: at.x, y: at.y, up });
        // Over what passes under, the walls give way to a slab of ice: the path bridges it.
        const bridge = under.some((c) => Math.hypot(at.x - c.x, at.y - c.y) < c.room);
        up += 0.6;
        [-1, 1].forEach((side) => {
          const off = side * (w / 2 + r * 0.15);
          const x = at.x + at.nx * off + (rand() - 0.5) * r * 0.2;
          const y = at.y + at.ny * off;
          const R = r * (0.9 + rand() * 0.2);
          // Sorted just behind the snow laid on top, so the walkway lies over the walls' tops.
          if (bridge) pieces.push(drum(rand, x, y, R * 0.8, 3.5, env, { edge: true, lift: up - 3.5, key: at.y + 0.5 }));
          else pieces.push(drum(rand, x, y, R, up * (0.97 + rand() * 0.05), env, { edge: true, key: at.y + 0.5 }));
        });
      });
      cast();
    });
    return { pieces, shade };
  }

  /**
   * Opens a wall where a path crosses over it: the pieces of the wall standing
   * on the path, or tall enough in front to hide it, give way.
   */
  function cutAt(built, crossing, env) {
    const reach = wallHalf(Math.max(4, crossing.wall.width)) * 1.6 + 6;
    const { x, y, dir } = crossing;
    const piece = { width: crossing.path.width, points: [{ x: x - dir.x * reach, y: y - dir.y * reach }, { x: x + dir.x * reach, y: y + dir.y * reach }] };
    cutThrough(built, piece, env);
  }

  /**
   * Opens the castle where a walkway runs: every piece of its walls and
   * towers standing on it, or rising up in front of it, is taken away, so the
   * walkway shows clear through them. Arches, fountains, thrones and the
   * like are built round their paths already, and keep every piece.
   */
  function cutThrough(built, feature, env) {
    const half = Math.max(1, feature.width * env.s.trailScale) / 2 + 2;
    const points = env.geo.roundCorners(feature.points, 18 + env.s.smooth * 70);
    const all = resample(points, 4).samples;
    // Where it runs up on a wall, or dips under one through a tunnel, it leaves the wall standing.
    const tunnels = (env.crossings || []).filter((c) => c.path === feature && c.wall.style === 'wall' && (c.mode === 'under' || c.mode === 'over'));
    const samples = all.filter((q) => (!feature.id || (!wallTop(env, q).tall && levelAlong(feature, q.x, q.y) < 0.3))
      // Near a tunnel the wall stands over the path, from its foot right up to its top.
      && !tunnels.some((c) => Math.hypot(q.x - c.x, q.y - c.y) < wallHalf(Math.max(4, c.wall.width)) * 2.4 + wallHeight(Math.max(4, c.wall.width), env.s) + 14));
    // A piece goes if the walkway runs anywhere over it, from its foot to its top: a tall
    // piece standing in front of the walkway would hide it just as much as one on it.
    built.pieces = built.pieces.filter((p) => {
      if (!p.cuttable) return true;
      const w = (p.w || 8) * 0.5;
      // A lump stands on its own base line and may sit lifted on another, its cap above its top.
      const foot = p.cy !== undefined ? p.cy : p.y;
      const x0 = p.x - w - half;
      const x1 = p.x + w + half;
      const y0 = foot - (p.h || 0) - (p.lift || 0) - w * 0.5 - half;
      const y1 = Math.max(p.y, foot) + half * 0.6;
      return !samples.some((q) => q.x > x0 && q.x < x1 && q.y > y0 && q.y < y1);
    });
  }

  // One dark silhouette under the whole castle: ink shows around the mass, never between pieces.
  function castleInk(built, env) {
    const { s } = env;
    if (s.outline <= 0 || !built.pieces.length) return '';
    const weight = (p) => r1(clamp(p.w * 0.12, 0.8, Math.max(1, s.outline * 0.45)));
    return `<g fill="${env.iceInk}" stroke="${env.iceInk}" stroke-linejoin="round">${built.pieces.map((p) => `<path d="${p.d}" stroke-width="${weight(p)}"/>`).join('')}</g>`;
  }

  /** The glow of the lights frozen inside the ice. */
  function castleLights(built, env) {
    const { s } = env;
    if (!env.light.lit || s.castleGlow <= 0 || !built.pieces.length) return '';
    const shards = built.pieces.filter((p) => p.type === 'shard' && p.h > 12)
      .map((p) => `<circle cx="${r1(p.x)}" cy="${r1(p.y - p.h * 0.5)}" r="${r1(p.h * 0.7)}" fill="${env.light.colors[p.tint]}"/>`).join('');
    const inner = built.glow.map((g) => `<path d="${g.d}" fill="none" stroke="${g.color}" stroke-width="${r1(g.width * 0.42)}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
    return `<g style="mix-blend-mode:screen" filter="url(#skArtGlowSoft)" opacity="${r2(0.1 + s.castleGlow * 0.3)}">${inner}</g>
      <g style="mix-blend-mode:screen" filter="url(#skArtGlow)" opacity="${r2(0.2 + s.castleGlow * 0.5)}">${shards}</g>`;
  }

  /** Coloured light pooled on the snow around the walls. */
  function castleFloor(built, env) {
    const { s } = env;
    if (!env.light.lit || s.castleGlow <= 0 || !built.glow.length) return '';
    return `<g fill="none" stroke-linecap="round" stroke-linejoin="round" filter="url(#skArtGlow)" opacity="${r2(Math.min(1, 0.35 + s.castleGlow * 0.75))}">${built.glow.map((g) => `<path d="${g.d}" stroke="${g.color}" stroke-width="${r1(g.width)}"/>`).join('')}</g>`;
  }

  /**
   * Blurs sized to the whole picture. A blur sized to its own piece gets cut
   * off square when that piece is small or thin, like one lantern or a short bridge.
   */
  function blurDefs(env) {
    const f = env.frame;
    const whole = `filterUnits="userSpaceOnUse" x="${f.x0}" y="${f.y0}" width="${f.x1 - f.x0}" height="${f.y1 - f.y0}"`;
    return [['skArtHush', 0.9], ['skArtSoft', 2.4], ['skArtGlowSoft', 5], ['skArtEdge', 13], ['skArtGlow', 14], ['skArtRelief', 22]]
      .map(([id, blur]) => `<filter id="${id}" ${whole}><feGaussianBlur stdDeviation="${blur}"/></filter>`).join('');
  }

  /** The colours of castle ice lit in the `k`th of the castle's lights: its body, and its deep side. */
  function iceTones(env, k) {
    const { s, light } = env;
    const lit = light.lit ? s.castleGlow : 0;
    const body = mix(s.ice, light.colors[k], lit * 0.8);
    const deep = mix(mix(body, light.colors[k], lit * 0.5), s.cliffDeep, 0.34);
    return { body, deep };
  }

  /** Ice shaded as a round column: bright where the light strikes its left, deep on its right. */
  function iceStops(env, k) {
    const { body, deep } = iceTones(env, k);
    return `<stop offset="0" stop-color="${mix(body, deep, 0.35)}"/>
          <stop offset="0.26" stop-color="${mix(body, '#ffffff', 0.46)}"/>
          <stop offset="0.6" stop-color="${mix(body, deep, 0.12)}"/>
          <stop offset="1" stop-color="${mix(deep, env.s.cliffDeep, 0.12)}"/>`;
  }

  function iceDefs(env) {
    const { s, light } = env;
    return light.colors.map((color, k) => {
      const { body } = iceTones(env, k);
      const snow = env.capSnow;
      return `<linearGradient id="skIce${k}" x1="0" y1="0" x2="1" y2="0.18">
          ${iceStops(env, k)}
        </linearGradient>
        <radialGradient id="skTop${k}" cx="0.46" cy="0.42" r="0.6">
          <stop offset="0" stop-color="${snow}"/>
          <stop offset="0.78" stop-color="${snow}"/>
          <stop offset="1" stop-color="${mix(snow, mix(s.shade, body, 0.4), 0.42)}"/>
        </radialGradient>
        <radialGradient id="skDome${k}" cx="0.5" cy="0.6" r="0.62" fx="0.34" fy="0.3">
          <stop offset="0" stop-color="#ffffff"/>
          <stop offset="0.5" stop-color="${snow}"/>
          <stop offset="1" stop-color="${mix(snow, body, 0.5)}"/>
        </radialGradient>
        <linearGradient id="skMouth${k}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="${mix(s.cliffDeep, '#0a1626', 0.72)}"/>
          <stop offset="0.5" stop-color="${mix(s.cliffDeep, '#0a1626', 0.5)}"/>
          <stop offset="0.82" stop-color="${mix(mix(s.cliffDeep, '#0a1626', 0.3), light.lit ? color : s.ice, 0.3)}"/>
          <stop offset="1" stop-color="${light.lit ? mix(color, '#ffffff', 0.15) : mix(s.ice, s.cliffDeep, 0.3)}"/>
        </linearGradient>`;
    }).join('');
  }


  /* --------------------------------- trees -------------------------------- */

  const SPECIES = ['spruce', 'fir', 'jagged', 'pine', 'bare', 'buried'];
  const SPECIES_ODDS = [3, 3, 2.2, 1.6, 0.5, 0.6];
  const STAMP_SPECIES = { fir1: 'spruce', fir2: 'fir', fir3: 'pine' };

  function anySpecies(rand) {
    const total = SPECIES_ODDS.reduce((sum, v) => sum + v, 0);
    let roll = rand() * total;
    for (let i = 0; i < SPECIES.length; i += 1) {
      roll -= SPECIES_ODDS[i];
      if (roll <= 0) return SPECIES[i];
    }
    return SPECIES[0];
  }

  /** Tone 0 is a tree in the open; 1 and 2 stand deeper in the woods, darker and bluer. */
  function treeColors(rand, env, tone = 0) {
    const base = hsl(span(rand, 128, 166), span(rand, 0.36, 0.56), span(rand, 0.26, 0.38));
    const green = tone ? mix(base, '#0d2c3a', tone * 0.24) : base;
    return {
      green,
      dark: mix(green, '#0b2630', 0.45),
      bark: mix('#6b4a34', '#3d2c22', rand() * 0.6),
      // Snow in the deep woods sits in shade, so it never competes with the sunlit clearing.
      snow: tone ? mix(env.capSnow, mix(env.s.shade, env.floor, 0.45), tone * 0.36) : env.capSnow,
      snowShade: mix(env.s.snow, env.s.shade, 0.75),
    };
  }

  /** Stacked skirts of branches. Soft and rounded, or pointed, by species. */
  function conifer(tree, env) {
    const { x, y, w, h, rand } = tree;
    const c = treeColors(rand, env, tree.tone);
    const jagged = tree.species === 'jagged';
    const broad = tree.species === 'fir';
    const tiers = broad ? 2 + Math.floor(rand() * 2) : 3 + Math.floor(rand() * 2) + (h > 34 ? 1 : 0);
    const trunk = h * span(rand, 0.07, 0.15);
    const top = y - h;
    const bottom = y - trunk;
    const lean = (rand() - 0.5) * 0.5;
    const snowy = clamp(span(rand, 0.35, 1) * (0.6 + env.s.variety * 0.4) + (1 - env.s.variety) * 0.25, 0.3, 1);
    const shapes = [];
    for (let k = 0; k < tiers; k += 1) {
      const f1 = (k + 1) / tiers;
      const f0 = (k / tiers) * 0.8;
      const yTop = lerp(top, bottom, f0);
      const yBot = lerp(top, bottom, f1);
      const T = yBot - yTop;
      const cx = x + lean * w * 0.3 * (1 - f1);
      const half = (w / 2) * Math.pow(f1, broad ? 0.6 : 0.85);
      const hl = half * span(rand, 0.86, 1.14);
      const hr = half * span(rand, 0.86, 1.14);
      const droop = T * span(rand, 0.04, 0.14);
      let body;
      let snow;
      if (jagged) {
        body = poly([
          { x: cx, y: yTop },
          { x: cx + hr, y: yBot },
          { x: cx + hr * 0.45, y: yBot - T * 0.12 },
          { x: cx + hr * 0.1, y: yBot + droop },
          { x: cx - hl * 0.4, y: yBot - T * 0.1 },
          { x: cx - hl, y: yBot },
        ]);
        snow = poly([
          { x: cx, y: yTop },
          { x: cx + hr * 0.4 * snowy, y: yTop + T * 0.5 },
          { x: cx - hl * 0.1, y: yBot - T * 0.34 },
          { x: cx - hl * 0.5, y: yBot - T * 0.16 },
          { x: cx - hl * 0.96, y: yBot - T * 0.02 },
        ]);
      } else {
        body = blob([
          { x: cx, y: yTop },
          { x: cx + hr * 0.5, y: yTop + T * 0.45 },
          { x: cx + hr, y: yBot - T * 0.1 },
          { x: cx + hr * 0.45, y: yBot + droop },
          { x: cx, y: yBot - T * 0.08 },
          { x: cx - hl * 0.45, y: yBot + droop },
          { x: cx - hl, y: yBot - T * 0.1 },
          { x: cx - hl * 0.5, y: yTop + T * 0.45 },
        ]);
        snow = blob([
          { x: cx, y: yTop + T * 0.02 },
          { x: cx + hr * 0.42, y: yTop + T * 0.42 },
          { x: cx + hr * 0.82 * snowy, y: yBot - T * 0.24 },
          { x: cx + hr * 0.2, y: yBot - T * (0.3 + rand() * 0.12) },
          { x: cx - hl * 0.3, y: yBot - T * (0.14 + rand() * 0.1) },
          { x: cx - hl * 0.9, y: yBot - T * 0.16 },
          { x: cx - hl * 0.5, y: yTop + T * 0.44 },
        ]);
      }
      shapes.push({ body, snow });
    }
    if (tree.mass) {
      // Deep in the woods a tree is one dark shape with snow on its upper boughs: cheap to set out by the thousand.
      const snowed = shapes.slice(0, Math.max(1, tiers - (tree.tone || 0)));
      return {
        plain: true,
        body: `<path d="${shapes.slice().reverse().map((sh) => sh.body).join('')}" fill="${c.green}" stroke="${c.dark}" stroke-width="0.9" stroke-linejoin="round"/><path d="${snowed.map((sh) => sh.snow).join('')}" fill="${c.snow}"/>`,
      };
    }
    const tw = Math.max(1.3, w * 0.13);
    const trunkD = `M${P(x - tw / 2, y - trunk - 1)}H${r1(x + tw / 2)}V${r1(y)}H${r1(x - tw / 2)}Z`;
    const ink = `${trunkD}${shapes.map((sh) => sh.body).join('')}`;
    const edge = r1(clamp(w * 0.03, 0.4, 0.8));
    // Lower skirts first, so each one tucks under the one above it.
    const body = shapes.slice().reverse().map((sh) => `<path d="${sh.body}" fill="${c.green}" stroke="${c.dark}" stroke-width="${edge}"/><path d="${sh.snow}" fill="${c.snow}"/>`).join('');
    return { ink, body: `<path d="${trunkD}" fill="${c.bark}"/>${body}` };
  }

  /** A bare trunk with a round, snow-topped crown. */
  function pine(tree, env) {
    const { x, y, w, h, rand } = tree;
    const c = treeColors(rand, env, tree.tone);
    const R = w * 0.5;
    const cy = y - h + R * 0.95;
    const tw = Math.max(1.3, w * 0.14);
    const lean = (rand() - 0.5) * w * 0.2;
    const trunkD = `M${P(x - tw / 2, y)}L${P(x - tw * 0.35 + lean, cy)}H${r1(x + tw * 0.35 + lean)}L${P(x + tw / 2, y)}Z`;
    const puffs = [{ x: x + lean, y: cy, r: R * 0.72 }];
    const count = 3 + Math.floor(rand() * 3);
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2 + rand();
      puffs.push({ x: x + lean + Math.cos(a) * R * 0.48, y: cy + Math.sin(a) * R * 0.38, r: R * span(rand, 0.42, 0.62) });
    }
    const ring = (q, k = 1) => `M${P(q.x - q.r * k, q.y)}a${r1(q.r * k)} ${r1(q.r * k)} 0 1 0 ${r1(q.r * k * 2)} 0a${r1(q.r * k)} ${r1(q.r * k)} 0 1 0 ${r1(-q.r * k * 2)} 0Z`;
    const crown = puffs.map((q) => ring(q)).join('');
    const snow = puffs.filter((q) => q.y <= cy + R * 0.12).map((q) => `<ellipse cx="${r1(q.x - q.r * 0.12)}" cy="${r1(q.y - q.r * 0.42)}" rx="${r1(q.r * 0.82)}" ry="${r1(q.r * 0.5)}"/>`).join('');
    return {
      ink: `${trunkD}${crown}`,
      body: `<path d="${trunkD}" fill="${c.bark}"/><path d="${crown}" fill="${c.green}"/>
        <path d="${puffs.slice(1).map((q) => ring({ x: q.x + q.r * 0.2, y: q.y + q.r * 0.3, r: q.r }, 0.6)).join('')}" fill="${c.dark}" opacity="0.4"/>
        <g fill="${c.snow}">${snow}</g>`,
    };
  }

  /** A leafless hardwood, branches dusted white. */
  function bare(tree, env) {
    const { x, y, w, h, rand } = tree;
    const bark = pick(rand, ['#c9bfb2', '#a08a78', '#b8a694', '#ddd6cb']);
    const lean = (rand() - 0.5) * w * 0.5;
    const tip = { x: x + lean, y: y - h };
    const at = (t) => ({ x: lerp(x, tip.x, t) + Math.sin(t * 3) * w * 0.05, y: lerp(y, tip.y, t) });
    const limbs = [];
    const dots = [];
    const count = 4 + Math.floor(rand() * 3);
    for (let i = 0; i < count; i += 1) {
      const from = at(span(rand, 0.35, 0.86));
      const side = i % 2 ? 1 : -1;
      const reach = h * span(rand, 0.18, 0.36);
      const angle = -Math.PI / 2 + side * span(rand, 0.55, 1.05);
      const end = { x: from.x + Math.cos(angle) * reach, y: from.y + Math.sin(angle) * reach };
      const bend = { x: lerp(from.x, end.x, 0.5) + side * reach * 0.12, y: lerp(from.y, end.y, 0.5) + reach * 0.1 };
      limbs.push(`M${P(from.x, from.y)}Q${P(bend.x, bend.y)} ${P(end.x, end.y)}`);
      dots.push(end);
      if (rand() < 0.6) {
        const twig = { x: bend.x - side * reach * 0.1, y: bend.y - reach * 0.45 };
        limbs.push(`M${P(bend.x, bend.y)}L${P(twig.x, twig.y)}`);
        dots.push(twig);
      }
    }
    const trunkD = line([at(0), at(0.35), at(0.7), tip]);
    const tw = Math.max(0.9, w * 0.075);
    const all = `${trunkD}${limbs.join('')}`;
    return {
      inkStroke: { d: all, width: tw },
      ink: '',
      body: `<path d="${trunkD}" fill="none" stroke="${bark}" stroke-width="${r1(tw)}" stroke-linecap="round"/>
        <path d="${limbs.join('')}" fill="none" stroke="${bark}" stroke-width="${r1(tw * 0.6)}" stroke-linecap="round"/>
        <g fill="${env.capSnow}">${dots.map((q) => `<circle cx="${r1(q.x)}" cy="${r1(q.y)}" r="${r1(Math.max(0.7, tw * 0.7))}"/>`).join('')}</g>`,
    };
  }

  /** A young tree so loaded with snow that only its skirt shows green. */
  function buried(tree, env) {
    const { x, y, w, rand } = tree;
    const h = tree.h * 0.7;
    const c = treeColors(rand, env, tree.tone);
    const half = w * 0.5;
    const skirt = poly([
      { x: x - half, y: y - h * 0.04 },
      { x: x - half * 0.6, y: y - h * 0.2 },
      { x: x - half * 0.32, y },
      { x, y: y - h * 0.16 },
      { x: x + half * 0.36, y },
      { x: x + half * 0.62, y: y - h * 0.2 },
      { x: x + half, y: y - h * 0.04 },
      { x: x + half * 0.5, y: y - h * 0.6 },
      { x: x - half * 0.5, y: y - h * 0.6 },
    ]);
    const lean = (rand() - 0.5) * w * 0.25;
    const mound = blob([
      { x: x + lean, y: y - h },
      { x: x + half * 0.5 + lean * 0.5, y: y - h * 0.74 },
      { x: x + half * 0.74, y: y - h * 0.4 },
      { x: x + half * 0.25, y: y - h * 0.3 },
      { x: x - half * 0.2, y: y - h * 0.42 },
      { x: x - half * 0.78, y: y - h * 0.36 },
      { x: x - half * 0.5 + lean * 0.5, y: y - h * 0.72 },
    ]);
    return {
      ink: `${skirt}${mound}`,
      body: `<path d="${skirt}" fill="${c.green}"/><path d="${mound}" fill="${c.snow}"/>
        <path d="${line([{ x: x + half * 0.2, y: y - h * 0.75 }, { x: x + half * 0.6, y: y - h * 0.42 }, { x: x + half * 0.55, y: y - h * 0.24 }])}" fill="none" stroke="${c.snowShade}" stroke-width="${r1(Math.max(0.8, w * 0.1))}" stroke-linecap="round" opacity="0.8"/>`,
    };
  }

  function treeMarkup(tree, env) {
    const made = tree.species === 'pine' ? pine(tree, env)
      : tree.species === 'bare' ? bare(tree, env)
        : tree.species === 'buried' ? buried(tree, env)
          : conifer(tree, env);
    const o = env.s.outline;
    const weight = r1(clamp(tree.w * 0.09, 0.7, Math.max(0.7, o * 0.5)));
    let ink = '';
    if (o > 0 && !made.plain) {
      ink = made.inkStroke
        ? `<path d="${made.inkStroke.d}" fill="none" stroke="${env.s.ink}" stroke-width="${r1(made.inkStroke.width + Math.min(weight, 1) * 1.2)}" stroke-linecap="round"/>`
        : `<path d="${made.ink}" fill="${env.s.ink}" stroke="${env.s.ink}" stroke-width="${weight}" stroke-linejoin="round"/>`;
    }
    return `${ink}${made.body}`;
  }

  /** Blue shade pooled under the trees, so a stand of them reads as one wood. */
  function forestFloor(trees, env) {
    if (!trees.length || env.s.shadows <= 0) return '';
    return `<g fill="${mix(env.s.shade, env.s.cliff, 0.35)}" opacity="${r2(0.25 + env.s.shadows * 0.4)}" filter="url(#skArtEdge)">${trees.map((t) => `<ellipse cx="${r1(t.x)}" cy="${r1(t.y - t.h * 0.1)}" rx="${r1(t.w * 1.5)}" ry="${r1(t.w * 1.05)}"/>`).join('')}</g>`;
  }

  /** Things a fill-in tree must not grow on: trails, walls, buildings, lamps. */
  function blockers(drawing, env) {
    const { s } = env;
    const segs = [];
    const dots = [];
    const areas = [];
    drawing.features.forEach((f) => {
      if (f.type === 'stamp') {
        const size = env.STAMP_SIZE[f.kind];
        if (STAMP_SPECIES[f.kind] || !size) return;
        const [sw, sh] = size.map((v) => v * f.scale);
        dots.push({ x: f.x, y: f.y + sh * 0.15, r: Math.max(sw, sh) * 0.62 });
      } else if (f.type === 'path' && (f.style === 'parking' || f.style === 'mound')) {
        const xs = f.points.map((q) => q.x);
        const ys = f.points.map((q) => q.y);
        areas.push({ pts: f.points, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) });
      } else if (f.type === 'path' && f.style !== 'ground') {
        let r = (f.width * s.trailScale) / 2 + 5;
        if (f.style === 'wall') r = wallHalf(Math.max(4, f.width)) * 1.6 + wallHeight(Math.max(4, f.width), s) * 0.5;
        else if (f.style === 'tubing') r = f.width * 0.7 + 24;
        else if (f.style === 'slide') r = f.width / 2 + 9;
        else if (f.style === 'river') r = Math.max(10, f.width) * 0.62 + 12;
        else if (f.style === 'arch') r = f.width * 0.7 + 8;
        for (let i = 1; i < f.points.length; i += 1) segs.push({ a: f.points[i - 1], b: f.points[i], r });
      }
    });
    return { segs, dots, areas };
  }

  function blocked(block, x, y, pad, env) {
    for (const dot of block.dots) if (Math.hypot(x - dot.x, y - dot.y) < dot.r + pad) return true;
    for (const seg of block.segs) if (env.geo.distToSeg(x, y, seg.a, seg.b) < seg.r + pad) return true;
    for (const area of block.areas) {
      if (x < area.x0 - pad - 8 || x > area.x1 + pad + 8 || y < area.y0 - pad - 8 || y > area.y1 + pad + 8) continue;
      if (env.geo.pointInPoly(x, y, area.pts)) return true;
      for (let i = 0; i < area.pts.length; i += 1) {
        if (env.geo.distToSeg(x, y, area.pts[i], area.pts[(i + 1) % area.pts.length]) < pad + 8) return true;
      }
    }
    return false;
  }

  /**
   * Each fir stamp becomes one tree of its own, then seeds a few neighbours,
   * so a sprinkle of stamps grows into a wood.
   */
  function forest(drawing, ctx, env, block) {
    const { s } = env;
    const stamps = drawing.features.filter((f) => f.type === 'stamp' && STAMP_SPECIES[f.kind]);
    if (!stamps.length) return [];
    const trees = [];
    // Each tree carries its own dice, so it keeps its look when a neighbour comes or goes.
    const grow = (rand, x, y, w, h, species) => {
      const own = rng(Math.floor(rand() * 4294967296));
      const size = Math.exp((own() - 0.5) * (0.35 + s.variety * 0.75));
      const tall = species === 'spruce' || species === 'jagged' ? span(own, 1, 1.25) : 1;
      trees.push({ type: 'tree', x, y, w: w * size, h: h * size * tall, species, rand: own });
    };
    const speciesFor = (rand, home) => (rand() < s.variety * 0.5 ? anySpecies(rand) : home);

    const planted = stamps.map((f) => {
      const rand = rng(hashStr(f.id) ^ Math.imul(s.seed, 40503));
      const [sw, sh] = env.STAMP_SIZE[f.kind].map((v) => v * f.scale);
      const w = sw * s.treeSize;
      const h = sh * s.treeSize;
      const home = STAMP_SPECIES[f.kind];
      const base = f.y + sh * 0.45;
      grow(rand, f.x, base, w, h, speciesFor(rand, home));
      return { f, rand, w, h, home, base };
    });

    if (s.forestFill > 0) {
      const tooClose = (x, y, w) => trees.some((t) => Math.hypot(t.x - x, (t.y - y) * 1.5) < (t.w + w) * 0.34);
      planted.forEach(({ f, rand, w, h, home, base }) => {
        const count = Math.floor(s.forestFill * 4.2 + rand());
        for (let i = 0; i < count; i += 1) {
          const angle = rand() * Math.PI * 2;
          const reach = w * (0.75 + rand() * (1.3 + s.forestFill * 1.5));
          const x = f.x + Math.cos(angle) * reach;
          const y = base + Math.sin(angle) * reach * 0.8;
          const scale = span(rand, 0.5, 1.05);
          const species = rand() < s.variety * 0.7 ? anySpecies(rand) : home;
          if (!env.onSnow(ctx, x, y, 12)) continue;
          if (blocked(block, x, y - h * scale * 0.25, w * scale * 0.35, env)) continue;
          if (tooClose(x, y, w * scale)) continue;
          grow(rand, x, y, w * scale, h * scale, species);
        }
      });
    }
    return trees;
  }


  /* ------------------------------- buildings ------------------------------ */

  const WALLS = [
    { wall: '#8a5a3a', kind: 'log' },
    { wall: '#7a4b2e', kind: 'log' },
    { wall: '#a06f48', kind: 'log' },
    { wall: '#9e3b32', kind: 'plank' },
    { wall: '#3f6b52', kind: 'plank' },
    { wall: '#4d6485', kind: 'plank' },
    { wall: '#c2903d', kind: 'plank' },
    { wall: '#6d5a52', kind: 'plank' },
  ];
  const ROOFS = ['#3d6b55', '#8c3a33', '#5a4a42', '#39577a'];
  const DOORS = ['#5b3a26', '#a8443a', '#2f7a7a', '#e2b04a', '#3d4f6b'];
  const TENTS = ['#e8d9b8', '#d9c7a0', '#c9d6dd'];
  const AWNINGS = ['#c8283c', '#2f7a7a', '#d97b29', '#3d5fa8'];
  const BULBS = ['#ffd257', '#ff7a59', '#6fd3c0', '#ff8fc0', '#ffd257'];

  const pt = (x, y) => ({ x, y });
  const add = (a, b, k = 1) => ({ x: a.x + b.x * k, y: a.y + b.y * k });
  const between = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });

  /** Shared pieces every building is put together from. */
  function hutKit(b, env) {
    const { W, rand } = b;
    const thin = r1(clamp(W * 0.012, 0.5, 0.9));
    const lit = mix(env.s.lamp, '#fff6d8', 0.45);
    const kit = {
      thin,
      lines: mix(b.c.wall, '#1c120c', 0.45),
      window(cx, cy, ww, wh, skew = 0) {
        const quad = poly([pt(cx - ww / 2, cy - wh / 2), pt(cx + ww / 2, cy - wh / 2 + skew), pt(cx + ww / 2, cy + wh / 2 + skew), pt(cx - ww / 2, cy + wh / 2)]);
        b.glows.push({ x: cx, y: cy + skew / 2, r: Math.max(ww, wh) * 1.2 });
        return `<path d="${quad}" fill="${lit}" stroke="${b.c.trim}" stroke-width="${r1(thin * 1.5)}" stroke-linejoin="round"/>
          <path d="M${P(cx, cy - wh / 2 + skew / 2)}V${r1(cy + wh / 2 + skew / 2)}M${P(cx - ww / 2, cy)}L${P(cx + ww / 2, cy + skew)}" stroke="${b.c.trim}" stroke-width="${thin}" fill="none"/>`;
      },
      door(cx, dw, dh, arched) {
        const top = arched
          ? `Q${P(cx - dw / 2, -dh * 1.12)} ${P(cx, -dh * 1.12)}Q${P(cx + dw / 2, -dh * 1.12)} ${P(cx + dw / 2, -dh * 0.82)}`
          : `L${P(cx - dw / 2, -dh)}L${P(cx + dw / 2, -dh)}`;
        return `<path d="M${P(cx - dw / 2, 0)}L${P(cx - dw / 2, -dh * 0.82)}${top}L${P(cx + dw / 2, 0)}Z" fill="${b.c.door}" stroke="${mix(b.c.door, '#150d08', 0.55)}" stroke-width="${thin}"/>
          <circle cx="${r1(cx + dw * 0.26)}" cy="${r1(-dh * 0.45)}" r="${r1(Math.max(0.5, dw * 0.08))}" fill="${env.s.lamp}"/>`;
      },
      /** Boards or logs across a flat wall running from x0 to x1. */
      siding(x0, x1, yTop, yBot, kind, slope = 0) {
        const out = [];
        if (kind === 'log') {
          const rows = Math.max(2, Math.round((yBot - yTop) / clamp(W * 0.075, 2.2, 5)));
          for (let i = 1; i < rows; i += 1) {
            const y = lerp(yBot, yTop, i / rows);
            out.push(`M${P(x0, y)}L${P(x1, y + slope)}`);
          }
        } else {
          const cols = Math.max(2, Math.round(Math.abs(x1 - x0) / clamp(W * 0.085, 2.4, 6)));
          for (let i = 1; i < cols; i += 1) {
            const x = lerp(x0, x1, i / cols);
            const dy = slope * (i / cols);
            out.push(`M${P(x, yTop + dy)}L${P(x, yBot + dy)}`);
          }
        }
        return `<path d="${out.join('')}" stroke="${kit.lines}" stroke-width="${thin}" fill="none" opacity="0.55"/>`;
      },
      logEnds(x, yTop, yBot) {
        const rows = Math.max(2, Math.round((yBot - yTop) / clamp(W * 0.075, 2.2, 5)));
        const r = (yBot - yTop) / rows / 2;
        let out = '';
        for (let i = 0; i < rows; i += 1) {
          out += `<circle cx="${r1(x)}" cy="${r1(yBot - r - i * r * 2)}" r="${r1(r * 0.92)}" fill="${mix(b.c.wall, '#e8c9a0', 0.4)}" stroke="${kit.lines}" stroke-width="${thin}"/>`;
        }
        return out;
      },
      /** Icicles hanging from a line of snow. */
      icicles(from, to, size) {
        const len = Math.hypot(to.x - from.x, to.y - from.y);
        const count = Math.max(2, Math.round(len / (size * 1.5)));
        let d = '';
        for (let i = 0; i < count; i += 1) {
          if (rand() < 0.3) continue;
          const at = between(from, to, (i + 0.2 + rand() * 0.6) / count);
          const drop = size * (0.7 + rand() * 1.3);
          d += `M${P(at.x - size * 0.3, at.y - 0.4)}L${P(at.x, at.y + drop)}L${P(at.x + size * 0.3, at.y - 0.4)}Z`;
        }
        return d ? `<path d="${d}" fill="${mix(env.s.ice, '#ffffff', 0.6)}" stroke="${env.iceEdge}" stroke-width="${r1(thin * 0.6)}" stroke-linejoin="round"/>` : '';
      },
      chimney(at, cw, ch) {
        const side = cw * 0.4;
        const body = poly([pt(at.x - cw / 2, at.y), pt(at.x - cw / 2, at.y - ch), pt(at.x + cw / 2, at.y - ch), pt(at.x + cw / 2 + side, at.y - ch - side * 0.6), pt(at.x + cw / 2 + side, at.y - side * 0.6), pt(at.x + cw / 2, at.y)]);
        const cap = blob([pt(at.x - cw * 0.7, at.y - ch), pt(at.x - cw * 0.3, at.y - ch - cw * 0.5), pt(at.x + cw * 0.5, at.y - ch - cw * 0.75), pt(at.x + cw * 1.05, at.y - ch - cw * 0.5), pt(at.x + cw * 0.7, at.y - ch + cw * 0.05), pt(at.x, at.y - ch + cw * 0.2)]);
        b.ink.push(body, cap);
        b.smoke = { x: at.x + cw * 0.2, y: at.y - ch - cw * 0.8, r: cw * 0.55 };
        return `<path d="${body}" fill="${b.c.stone}"/>
          <path d="${poly([pt(at.x + cw / 2, at.y - ch), pt(at.x + cw / 2 + side, at.y - ch - side * 0.6), pt(at.x + cw / 2 + side, at.y - side * 0.6), pt(at.x + cw / 2, at.y)])}" fill="${mix(b.c.stone, '#17110f', 0.35)}"/>
          <path d="${cap}" fill="${env.capSnow}"/>`;
      },
      /** A lit serving hatch with a shelf to lean on. */
      hatch(cx, top, sill, half) {
        b.glows.push({ x: cx, y: (top + sill) / 2, r: half * 0.9 });
        const glass = lerp(top, sill, 0.35);
        return `<path d="${poly([pt(cx - half, top), pt(cx + half, top), pt(cx + half, sill), pt(cx - half, sill)])}" fill="${mix(env.s.lamp, '#3a2415', 0.25)}"/>
          <path d="${poly([pt(cx - half * 0.9, glass), pt(cx + half * 0.9, glass), pt(cx + half * 0.9, sill), pt(cx - half * 0.9, sill)])}" fill="${lit}"/>
          <path d="M${P(cx - half - W * 0.04, sill)}H${r1(cx + half + W * 0.04)}" stroke="${mix(b.c.wall, '#f0d9b0', 0.5)}" stroke-width="${r1(W * 0.05)}" stroke-linecap="round"/>`;
      },
      /** A striped awning hung between x0 and x1, reaching down by `drop` and out by `flare`. */
      awning(x0, x1, top, drop, flare, color) {
        const stripes = Math.max(4, Math.round((x1 - x0) / clamp(W * 0.075, 2.4, 6)));
        const a0 = pt(x0, top);
        const a1 = pt(x1, top);
        const b0 = pt(x0 - flare, top + drop);
        const b1 = pt(x1 + flare, top + drop);
        let out = '';
        for (let i = 0; i < stripes; i += 1) {
          out += `<path d="${poly([between(a0, a1, i / stripes), between(a0, a1, (i + 1) / stripes), between(b0, b1, (i + 1) / stripes), between(b0, b1, i / stripes)])}" fill="${i % 2 ? '#f7efe2' : color}"/>`;
        }
        return `${out}<path d="${poly([a0, a1, b1, b0])}" fill="none" stroke="${kit.lines}" stroke-width="${thin}" stroke-linejoin="round"/>`;
      },
      /** A string of coloured bulbs sagging from one point to another. */
      lights(from, to, sag) {
        const mid = pt((from.x + to.x) / 2, (from.y + to.y) / 2 + sag * 2);
        const len = Math.hypot(to.x - from.x, to.y - from.y);
        const count = Math.max(3, Math.round(len / clamp(W * 0.085, 2.6, 6)));
        const size = r1(clamp(W * 0.022, 0.7, 1.7));
        let bulbs = '';
        for (let i = 0; i <= count; i += 1) {
          const u = i / count;
          const v = 1 - u;
          bulbs += `<circle cx="${r1(v * v * from.x + 2 * v * u * mid.x + u * u * to.x)}" cy="${r1(v * v * from.y + 2 * v * u * mid.y + u * u * to.y + size * 0.6)}" r="${size}" fill="${BULBS[i % BULBS.length]}"/>`;
        }
        b.glows.push({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 + sag, r: len * 0.28 });
        return `<path d="M${P(from.x, from.y)}Q${P(mid.x, mid.y)} ${P(to.x, to.y)}" fill="none" stroke="${kit.lines}" stroke-width="${r1(thin * 0.8)}"/>${bulbs}`;
      },
      /** A round signboard with a picture of what is sold: a mug, a tankard or a doughnut. */
      sign(at, r, icon) {
        const { x, y } = at;
        const m = r * 0.56;
        const board = `M${P(x - r, y)}a${r1(r)} ${r1(r)} 0 1 0 ${r1(r * 2)} 0a${r1(r)} ${r1(r)} 0 1 0 ${r1(-r * 2)} 0Z`;
        b.ink.push(board);
        const out = [`<path d="${board}" fill="#f6ead2" stroke="${b.c.trim}" stroke-width="${r1(Math.max(thin * 1.6, r * 0.14))}"/>`];
        if (icon === 'doughnut') {
          out.push(`<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(m * 1.05)}" fill="#d99a4e" stroke="#8a5a2a" stroke-width="${thin}"/>
            <circle cx="${r1(x)}" cy="${r1(y - m * 0.08)}" r="${r1(m * 0.86)}" fill="#ff8fb3"/>
            <circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(m * 0.32)}" fill="#f6ead2" stroke="#8a5a2a" stroke-width="${r1(thin * 0.8)}"/>
            <path d="M${P(x - m * 0.6, y - m * 0.3)}l${r1(m * 0.2)} ${r1(-m * 0.12)}M${P(x + m * 0.45, y - m * 0.45)}l${r1(m * 0.1)} ${r1(m * 0.2)}M${P(x + m * 0.5, y + m * 0.3)}l${r1(-m * 0.2)} ${r1(m * 0.1)}M${P(x - m * 0.5, y + m * 0.4)}l${r1(m * 0.16)} ${r1(m * 0.14)}" stroke="#ffffff" stroke-width="${r1(Math.max(0.5, m * 0.14))}" stroke-linecap="round"/>`);
        } else {
          // A mug of cocoa, or a taller tankard with a head of foam.
          const beer = icon === 'tankard';
          const body = beer ? '#e2a23a' : '#c8283c';
          const tall = beer ? 1.15 : 0.9;
          const cup = `M${P(x - m * 0.8, y - m * tall * 0.6)}H${r1(x + m * 0.45)}V${r1(y + m * 0.4)}Q${P(x + m * 0.45, y + m * 0.85)} ${P(x - m * 0.17, y + m * 0.85)}Q${P(x - m * 0.8, y + m * 0.85)} ${P(x - m * 0.8, y + m * 0.4)}Z`;
          out.push(`<path d="M${P(x + m * 0.45, y - m * 0.25)}Q${P(x + m * 1.2, y - m * 0.25)} ${P(x + m * 1.12, y + m * 0.12)}Q${P(x + m * 1.05, y + m * 0.5)} ${P(x + m * 0.45, y + m * 0.42)}" fill="none" stroke="${mix(body, '#2a1408', 0.25)}" stroke-width="${r1(m * 0.3)}" stroke-linecap="round"/>
            <path d="${cup}" fill="${body}" stroke="${mix(body, '#2a1408', 0.5)}" stroke-width="${thin}" stroke-linejoin="round"/>`);
          if (beer) {
            out.push(`<path d="M${P(x - m * 0.95, y - m * 0.62)}Q${P(x - m * 0.9, y - m * 1.15)} ${P(x - m * 0.4, y - m * 0.98)}Q${P(x - m * 0.1, y - m * 1.3)} ${P(x + m * 0.25, y - m * 1)}Q${P(x + m * 0.7, y - m * 1.05)} ${P(x + m * 0.6, y - m * 0.6)}Q${P(x - m * 0.2, y - m * 0.4)} ${P(x - m * 0.95, y - m * 0.62)}Z" fill="#fffaf0" stroke="${mix(body, '#2a1408', 0.5)}" stroke-width="${r1(thin * 0.8)}" stroke-linejoin="round"/>`);
          } else {
            out.push(`<ellipse cx="${r1(x - m * 0.17)}" cy="${r1(y - m * 0.54)}" rx="${r1(m * 0.6)}" ry="${r1(m * 0.17)}" fill="#6b3a1e"/>
              <path d="M${P(x - m * 0.5, y - m * 0.85)}q${r1(m * 0.28)} ${r1(-m * 0.3)} 0 ${r1(-m * 0.6)}M${P(x + m * 0.1, y - m * 0.85)}q${r1(m * 0.28)} ${r1(-m * 0.3)} 0 ${r1(-m * 0.6)}" fill="none" stroke="#8e9bab" stroke-width="${r1(Math.max(0.5, m * 0.16))}" stroke-linecap="round"/>`);
          }
        }
        return out.join('');
      },
      /** A barrel standing on its end, with snow on its lid. */
      barrel(x, y, r) {
        const body = `M${P(x - r, y - r * 1.75)}Q${P(x - r * 1.28, y - r * 0.88)} ${P(x - r, y)}Q${P(x, y + r * 0.4)} ${P(x + r, y)}Q${P(x + r * 1.28, y - r * 0.88)} ${P(x + r, y - r * 1.75)}Z`;
        b.ink.push(body);
        return `<path d="${body}" fill="#9a6c42"/>
          <path d="M${P(x - r * 1.1, y - r * 1.25)}Q${P(x, y - r * 0.95)} ${P(x + r * 1.1, y - r * 1.25)}M${P(x - r * 1.1, y - r * 0.42)}Q${P(x, y - r * 0.08)} ${P(x + r * 1.1, y - r * 0.42)}" fill="none" stroke="#4a3626" stroke-width="${r1(Math.max(0.6, r * 0.2))}"/>
          <ellipse cx="${r1(x)}" cy="${r1(y - r * 1.75)}" rx="${r1(r)}" ry="${r1(r * 0.36)}" fill="${env.capSnow}" stroke="${kit.lines}" stroke-width="${r1(thin * 0.7)}"/>`;
      },
      /** A drift of snow banked against the foot of the walls. */
      drift(points) {
        const d = blob(points);
        return `<path d="${d}" fill="${env.bankSnow}"/>`;
      },
    };
    return kit;
  }

  /** A pillow of snow lying on a roof, bright on top and shaded where it turns away. */
  function snowRoof(b, env, outline, shadeFace, band) {
    const out = [`<path d="${outline}" fill="${env.capSnow}"/>`];
    if (shadeFace) out.push(`<path d="${shadeFace}" fill="${env.s.shade}" opacity="0.55"/>`);
    if (band) out.push(`<path d="${band}" fill="${mix(env.s.shade, env.s.cliff, 0.2)}" opacity="0.7"/>`);
    b.ink.push(outline);
    return out.join('');
  }

  /** Log cabin with its gable to the front. */
  function cabin(b, env) {
    const { W, rand, c } = b;
    const k = hutKit(b, env);
    const wallH = W * span(rand, 0.34, 0.42);
    const rise = W * span(rand, 0.36, 0.5);
    const ov = W * 0.09;
    const D = pt(W * span(rand, 0.28, 0.38), -W * span(rand, 0.16, 0.22));
    const t = W * span(rand, 0.1, 0.15);
    const FL = pt(-W / 2, 0);
    const FR = pt(W / 2, 0);
    const TL = pt(-W / 2, -wallH);
    const TR = pt(W / 2, -wallH);
    const A = pt(0, -wallH - rise);
    const drop = ov * (rise / (W / 2));
    const E = pt(-W / 2 - ov, -wallH + drop);
    const C = pt(W / 2 + ov, -wallH + drop);
    const B = add(A, D);
    const CD = add(C, D);
    const ED = add(E, D);
    const front = poly([FL, TL, A, TR, FR]);
    const side = poly([FR, add(FR, D), add(TR, D), TR]);
    b.ink.push(front, side);
    const up = (q, n = 1) => pt(q.x, q.y - t * n);
    const snow = blob([
      pt(E.x - t * 0.5, E.y + t * 0.55),
      pt(lerp(E.x, A.x, 0.5), lerp(E.y, A.y, 0.5) + t * (0.6 + rand() * 0.5)),
      pt(A.x, A.y + t * 0.5),
      pt(lerp(A.x, C.x, 0.5), lerp(A.y, C.y, 0.5) + t * (0.6 + rand() * 0.5)),
      pt(C.x + t * 0.3, C.y + t * 0.6),
      pt(lerp(C.x, CD.x, 0.5) + t * 0.6, lerp(C.y, CD.y, 0.5) + t * 0.2),
      pt(CD.x + t * 0.5, CD.y - t * 0.1),
      up(between(CD, B, 0.5), 0.9),
      up(B, 1.2),
      up(between(B, ED, 0.5), 1.1),
      pt(ED.x - t * 0.5, ED.y - t * 0.6),
      pt(E.x - t * 0.9, E.y - t * 0.2),
    ]);
    const facing = poly([up(A, 0.2), up(B, 0.9), pt(CD.x + t * 0.2, CD.y), pt(C.x, C.y + t * 0.3)]);
    const parts = [
      `<path d="${side}" fill="${c.wallDark}"/>`,
      k.siding(FR.x, FR.x + D.x, -wallH, 0, c.kind === 'log' ? 'log' : 'plank', D.y),
      `<path d="${front}" fill="${c.wall}"/>`,
      k.siding(-W / 2, W / 2, -wallH, 0, c.kind),
      c.kind === 'log' ? k.logEnds(-W / 2, -wallH, 0) + k.logEnds(W / 2, -wallH, 0) : '',
      `<path d="M${P(E.x, E.y + t * 0.5)}L${P(A.x, A.y + t * 0.6)}L${P(C.x, C.y + t * 0.5)}" fill="none" stroke="${c.roof}" stroke-width="${r1(W * 0.055)}" stroke-linejoin="round" stroke-linecap="round"/>`,
    ];
    const doorW = W * span(rand, 0.18, 0.24);
    const doorX = rand() < 0.5 ? 0 : W * span(rand, -0.2, 0.2);
    parts.push(k.door(doorX, doorW, wallH * span(rand, 0.68, 0.8), rand() < 0.4));
    const ww = W * span(rand, 0.13, 0.17);
    [-1, 1].forEach((sideSign) => {
      const wx = sideSign * W * 0.32;
      if (Math.abs(wx - doorX) > doorW / 2 + ww * 0.7) parts.push(k.window(wx, -wallH * 0.55, ww, ww));
    });
    if (rand() < 0.6) parts.push(k.window(0, -wallH - rise * 0.38, ww * 0.8, ww * 0.8));
    if (rand() < 0.75) parts.push(k.chimney(add(between(A, between(C, A, 0.55), 0.5), D, span(rand, 0.4, 0.7)), W * 0.11, W * 0.2));
    parts.push(snowRoof(b, env, snow, facing));
    parts.push(k.icicles(pt(E.x, E.y + t * 0.75), pt(lerp(E.x, A.x, 0.55), lerp(E.y, A.y, 0.55) + t * 0.9), W * 0.03));
    parts.push(k.icicles(pt(lerp(A.x, C.x, 0.4), lerp(A.y, C.y, 0.4) + t * 0.9), pt(C.x, C.y + t * 0.8), W * 0.03));
    parts.push(k.drift([pt(-W * 0.62, 0), pt(-W * 0.3, -W * 0.05), pt(W * 0.1, -W * 0.02), pt(W * 0.5, -W * 0.05), add(FR, D, 0.6), pt(FR.x + D.x + W * 0.1, D.y + W * 0.04), pt(W * 0.6, W * 0.07), pt(0, W * 0.09), pt(-W * 0.5, W * 0.07)]));
    return parts.join('');
  }

  /** Long lodge with its ridge running along the front. */
  function lodge(b, env) {
    const { W, rand, c } = b;
    const k = hutKit(b, env);
    const wallH = W * span(rand, 0.24, 0.3);
    const rise = W * span(rand, 0.22, 0.3);
    const ov = W * 0.06;
    const D = pt(W * span(rand, 0.18, 0.24), -W * span(rand, 0.1, 0.14));
    const t = W * span(rand, 0.06, 0.09);
    const FL = pt(-W / 2, 0);
    const FR = pt(W / 2, 0);
    const TL = pt(-W / 2, -wallH);
    const TR = pt(W / 2, -wallH);
    const G = pt(W / 2 + D.x / 2, -wallH + D.y / 2 - rise);
    const R1 = pt(-W / 2 + D.x / 2 - ov, G.y);
    const R2 = pt(G.x + ov * 0.6, G.y);
    const F1 = pt(-W / 2 - ov, -wallH + ov * 0.6);
    const F2 = pt(W / 2 + ov * 0.7, -wallH + ov * 0.6);
    const front = poly([FL, TL, TR, FR]);
    const end = poly([FR, add(FR, D), add(TR, D), G, TR]);
    const roof = poly([F1, R1, R2, F2]);
    b.ink.push(front, end, roof);
    // Snow has slid off the lower roof here and there, showing the metal underneath.
    const slip = rand() < 0.6;
    const lower = [];
    const steps = 7;
    for (let i = 0; i <= steps; i += 1) {
      const u = i / steps;
      const down = slip ? clamp(0.72 + (rand() - 0.35) * 0.5, 0.5, 1.04) : 1.03;
      lower.push(between(between(R2, R1, u), between(F2, F1, u), down));
    }
    const snow = blob([
      pt(R1.x - t * 0.6, R1.y - t * 0.4),
      pt(lerp(R1.x, R2.x, 0.3), R1.y - t * (1 + rand() * 0.5)),
      pt(lerp(R1.x, R2.x, 0.7), R1.y - t * (1 + rand() * 0.5)),
      pt(R2.x + t * 0.6, R2.y - t * 0.3),
      ...lower.map((q) => pt(q.x, q.y + t * 0.5)),
    ]);
    const band = `M${lower.map((q) => P(q.x, q.y - t * 0.1)).join('L')}L${lower.slice().reverse().map((q) => P(q.x, q.y + t * 0.5)).join('L')}Z`;
    const rake = `M${P(G.x, G.y)}L${P(TR.x + D.x + ov * 0.3, -wallH + D.y + ov * 0.3)}`;
    const parts = [
      `<path d="${end}" fill="${c.wallDark}"/>`,
      k.siding(FR.x, FR.x + D.x, -wallH, 0, 'plank', D.y),
      `<path d="${front}" fill="${c.wall}"/>`,
      k.siding(-W / 2, W / 2, -wallH, 0, c.kind),
      c.kind === 'log' ? k.logEnds(-W / 2, -wallH, 0) + k.logEnds(W / 2, -wallH, 0) : '',
      `<path d="${roof}" fill="${c.roof}"/>`,
      `<path d="M${P(F1.x, F1.y)}L${P(F2.x, F2.y)}" stroke="${mix(c.roof, '#120c0a', 0.4)}" stroke-width="${r1(W * 0.022)}" stroke-linecap="round"/>`,
      `<path d="${rake}" stroke="${env.capSnow}" stroke-width="${r1(t * 1.3)}" stroke-linecap="round"/>`,
    ];
    b.inkStrokes.push({ d: rake, width: t * 1.3 });
    const doorW = W * span(rand, 0.1, 0.13);
    const slots = 3 + Math.floor(rand() * 2);
    const doorSlot = Math.floor(rand() * slots);
    const ww = W * span(rand, 0.085, 0.11);
    for (let i = 0; i < slots; i += 1) {
      const x = lerp(-W / 2, W / 2, (i + 0.5) / slots);
      parts.push(i === doorSlot ? k.door(x, doorW, wallH * 0.78, rand() < 0.3) : k.window(x, -wallH * 0.56, ww, ww * span(rand, 1, 1.3)));
    }
    if (rand() < 0.7) parts.push(k.window(G.x - D.x * 0.02, G.y + rise * 0.62, ww * 0.7, ww * 0.7, D.y * 0.12));
    parts.push(k.chimney(pt(lerp(R1.x, R2.x, span(rand, 0.2, 0.75)), R1.y + rise * 0.2), W * 0.065, W * 0.13));
    parts.push(snowRoof(b, env, snow, null, band));
    parts.push(k.icicles(lower[steps], lower[Math.floor(steps / 2)], W * 0.018));
    parts.push(k.icicles(lower[Math.floor(steps / 2)], lower[0], W * 0.018));
    parts.push(k.drift([pt(-W * 0.56, 0), pt(-W * 0.2, -W * 0.03), pt(W * 0.2, -W * 0.015), pt(W * 0.5, -W * 0.03), add(FR, D, 0.6), pt(FR.x + D.x + W * 0.06, D.y + W * 0.03), pt(W * 0.56, W * 0.05), pt(0, W * 0.06), pt(-W * 0.5, W * 0.05)]));
    return parts.join('');
  }

  /** Small stand with a lean-to roof: a striped serving hatch, or a plain door. */
  function booth(b, env) {
    const { W, rand, c } = b;
    const k = hutKit(b, env);
    const hL = W * span(rand, 0.62, 0.74);
    const hR = hL - W * span(rand, 0.1, 0.18);
    const ov = W * 0.1;
    const D = pt(W * span(rand, 0.26, 0.34), -W * span(rand, 0.15, 0.2));
    const t = W * span(rand, 0.1, 0.14);
    const FL = pt(-W / 2, 0);
    const FR = pt(W / 2, 0);
    const TL = pt(-W / 2, -hL);
    const TR = pt(W / 2, -hR);
    const P1 = pt(-W / 2 - ov, -hL - ov * 0.1);
    const P2 = pt(W / 2 + ov, -hR + ov * 0.12);
    const front = poly([FL, TL, TR, FR]);
    const side = poly([FR, add(FR, D), add(TR, D), TR]);
    b.ink.push(front, side);
    const snow = blob([
      pt(P1.x - t * 0.3, P1.y + t * 0.6),
      pt(lerp(P1.x, P2.x, 0.35), lerp(P1.y, P2.y, 0.35) + t * (0.7 + rand() * 0.5)),
      pt(lerp(P1.x, P2.x, 0.7), lerp(P1.y, P2.y, 0.7) + t * (0.6 + rand() * 0.5)),
      pt(P2.x + t * 0.3, P2.y + t * 0.6),
      pt(P2.x + D.x * 0.6 + t * 0.5, P2.y + D.y * 0.6),
      pt(P2.x + D.x * 1.1, P2.y + D.y * 1.1 - t * 0.6),
      pt(lerp(P1.x, P2.x, 0.5) + D.x * 1.1, lerp(P1.y, P2.y, 0.5) + D.y * 1.1 - t * 1.2),
      pt(P1.x + D.x * 1.1, P1.y + D.y * 1.1 - t),
      pt(P1.x + D.x * 0.4 - t * 0.6, P1.y + D.y * 0.4 - t * 0.5),
    ]);
    const band = poly([pt(P1.x, P1.y + t * 0.05), pt(P2.x, P2.y + t * 0.05), pt(P2.x, P2.y + t * 0.7), pt(P1.x, P1.y + t * 0.7)]);
    const parts = [
      `<path d="${side}" fill="${c.wallDark}"/>`,
      `<path d="${front}" fill="${c.wall}"/>`,
      k.siding(-W / 2, W / 2, -hL, 0, 'plank'),
    ];
    if (b.style === 'stall') {
      const top = -hR * 0.84;
      const sill = -hR * 0.4;
      const half = W * 0.34;
      parts.push(`<path d="${poly([pt(-half, top), pt(half, top), pt(half, sill), pt(-half, sill)])}" fill="${mix(env.s.lamp, '#3a2415', 0.25)}"/>`);
      parts.push(`<path d="${poly([pt(-half * 0.9, top + (sill - top) * 0.35), pt(half * 0.9, top + (sill - top) * 0.35), pt(half * 0.9, sill), pt(-half * 0.9, sill)])}" fill="${mix(env.s.lamp, '#fff6d8', 0.5)}"/>`);
      b.glows.push({ x: 0, y: (top + sill) / 2, r: half * 0.9 });
      parts.push(`<path d="M${P(-half - W * 0.05, sill)}H${r1(half + W * 0.05)}" stroke="${mix(c.wall, '#f0d9b0', 0.5)}" stroke-width="${r1(W * 0.05)}" stroke-linecap="round"/>`);
      const stripes = 5 + Math.floor(rand() * 2);
      const a0 = pt(-half - W * 0.04, top - W * 0.02);
      const a1 = pt(half + W * 0.04, top - W * 0.02);
      const b0 = pt(-half - W * 0.1, top + W * 0.14);
      const b1 = pt(half + W * 0.1, top + W * 0.14);
      for (let i = 0; i < stripes; i += 1) {
        const u0 = i / stripes;
        const u1 = (i + 1) / stripes;
        parts.push(`<path d="${poly([between(a0, a1, u0), between(a0, a1, u1), between(b0, b1, u1), between(b0, b1, u0)])}" fill="${i % 2 ? '#f7efe2' : c.door}"/>`);
      }
      parts.push(`<path d="${poly([a0, a1, b1, b0])}" fill="none" stroke="${k.lines}" stroke-width="${k.thin}" stroke-linejoin="round"/>`);
    } else {
      parts.push(k.door(-W * 0.12, W * 0.26, hR * 0.72, false));
      parts.push(k.window(W * 0.26, -hR * 0.58, W * 0.17, W * 0.17));
    }
    parts.push(snowRoof(b, env, snow, null, band));
    parts.push(k.icicles(pt(P1.x, P1.y + t * 0.7), pt(P2.x, P2.y + t * 0.7), W * 0.035));
    parts.push(k.drift([pt(-W * 0.62, 0), pt(-W * 0.2, -W * 0.05), pt(W * 0.3, -W * 0.03), add(FR, D, 0.6), pt(FR.x + D.x + W * 0.1, D.y + W * 0.05), pt(W * 0.6, W * 0.08), pt(0, W * 0.1), pt(-W * 0.5, W * 0.08)]));
    return parts.join('');
  }

  /** Steep A-frame, all roof. */
  function aFrame(b, env) {
    const { W, rand, c } = b;
    const k = hutKit(b, env);
    const H = W * span(rand, 0.95, 1.18);
    const ov = W * 0.1;
    const D = pt(W * span(rand, 0.28, 0.36), -W * span(rand, 0.16, 0.2));
    const A = pt(0, -H);
    const FL = pt(-W / 2, 0);
    const FR = pt(W / 2, 0);
    const front = poly([FL, A, FR]);
    const AO = pt(0, -H - ov * 1.3);
    const LO = pt(-W / 2 - ov, W * 0.03);
    const RO = pt(W / 2 + ov, W * 0.03);
    const snow = `M${P(LO.x, LO.y)}Q${P(lerp(LO.x, AO.x, 0.5) - ov * 0.3, lerp(LO.y, AO.y, 0.5) - ov * 0.2)} ${P(AO.x, AO.y)}Q${P(AO.x + D.x * 0.5, AO.y + D.y * 0.5 - ov * 0.5)} ${P(AO.x + D.x, AO.y + D.y)}Q${P(RO.x + D.x * 1.02, lerp(AO.y, RO.y, 0.55) + D.y)} ${P(RO.x + D.x, RO.y + D.y)}L${P(RO.x, RO.y)}L${P(FR.x - ov * 0.25, FR.y)}L${P(0, -H + ov * 1.5)}L${P(FL.x + ov * 0.25, FL.y)}Z`;
    const facing = poly([AO, add(AO, D), add(RO, D), RO]);
    b.ink.push(front, snow);
    const parts = [
      `<path d="${front}" fill="${c.wall}"/>`,
      k.siding(-W * 0.4, W * 0.4, -H * 0.86, 0, 'plank'),
      `<path d="${snow}" fill="${env.capSnow}"/>`,
      `<path d="${facing}" fill="${env.s.shade}" opacity="0.55"/>`,
      `<path d="M${P(FL.x + ov * 0.25, 0)}L${P(0, -H + ov * 1.5)}L${P(FR.x - ov * 0.25, 0)}" fill="none" stroke="${c.roof}" stroke-width="${r1(W * 0.035)}" stroke-linejoin="round"/>`,
      k.door(0, W * 0.2, H * 0.3, rand() < 0.5),
    ];
    const ww = W * 0.15;
    parts.push(k.window(0, -H * 0.52, ww, ww * 1.1));
    if (rand() < 0.5) {
      parts.push(k.window(-W * 0.22, -H * 0.17, ww * 0.8, ww * 0.8));
      parts.push(k.window(W * 0.22, -H * 0.17, ww * 0.8, ww * 0.8));
    }
    parts.push(k.icicles(between(LO, AO, 0.1), between(LO, AO, 0.5), W * 0.03));
    parts.push(k.drift([pt(-W * 0.66, 0), pt(-W * 0.25, -W * 0.05), pt(W * 0.25, -W * 0.03), pt(W * 0.6, -W * 0.05), pt(RO.x + D.x, D.y + W * 0.05), pt(W * 0.62, W * 0.08), pt(0, W * 0.1), pt(-W * 0.5, W * 0.08)]));
    return parts.join('');
  }

  /** Round warming tent with a cone of snow on top and a stovepipe. */
  function yurt(b, env) {
    const { W, rand, c } = b;
    const k = hutKit(b, env);
    const wh = W * span(rand, 0.28, 0.34);
    const rx = W / 2;
    const ry = W * 0.1;
    const ov = W * 0.06;
    const peak = -wh - W * span(rand, 0.34, 0.46);
    const wall = `M${P(-rx, -wh)}L${P(-rx, 0)}Q${P(0, ry * 2)} ${P(rx, 0)}L${P(rx, -wh)}Z`;
    const ro = rx + ov;
    const cone = `M${P(-ro, -wh)}Q${P(-ro * 0.42, lerp(-wh, peak, 0.72))} ${P(0, peak)}Q${P(ro * 0.42, lerp(-wh, peak, 0.72))} ${P(ro, -wh)}Q${P(0, -wh + ry * 2.8)} ${P(-ro, -wh)}Z`;
    const shadeFace = `M${P(0, peak)}Q${P(ro * 0.42, lerp(-wh, peak, 0.72))} ${P(ro, -wh)}Q${P(ro * 0.6, -wh + ry * 1.2)} ${P(ro * 0.25, -wh + ry * 1.36)}Q${P(ro * 0.2, lerp(-wh, peak, 0.5))} ${P(0, peak)}Z`;
    b.ink.push(wall);
    const tent = pick(rand, TENTS);
    const parts = [
      `<path d="${wall}" fill="${tent}"/>`,
      `<path d="M${P(rx * 0.45, -wh)}L${P(rx * 0.45, ry * 0.8)}L${P(rx, 0)}L${P(rx, -wh)}Z" fill="${mix(tent, '#3b3a4a', 0.28)}"/>`,
      `<path d="M${P(-rx, -wh * 0.52)}Q${P(0, -wh * 0.52 + ry * 2)} ${P(rx, -wh * 0.52)}" fill="none" stroke="${c.door}" stroke-width="${r1(W * 0.05)}"/>`,
      `<path d="M${P(-rx * 0.55, -wh)}V${r1(ry * 0.75)}M${P(rx * 0.55, -wh)}V${r1(ry * 0.75)}" stroke="${mix(tent, '#3b3a4a', 0.4)}" stroke-width="${k.thin}" fill="none"/>`,
      k.door(0, W * 0.2, wh * 0.95, true),
    ];
    if (rand() < 0.6) parts.push(k.window(-rx * 0.56, -wh * 0.68, W * 0.11, W * 0.11));
    const pipe = pt(ro * 0.36, lerp(-wh, peak, 0.6));
    const pipeD = `M${P(pipe.x, pipe.y)}V${r1(pipe.y - W * 0.2)}`;
    parts.push(`<path d="${pipeD}" stroke="#4a4850" stroke-width="${r1(W * 0.05)}" stroke-linecap="round"/>`);
    b.inkStrokes.push({ d: pipeD, width: W * 0.05 });
    b.smoke = { x: pipe.x, y: pipe.y - W * 0.24, r: W * 0.05 };
    parts.push(snowRoof(b, env, cone, shadeFace));
    parts.push(`<ellipse cx="0" cy="${r1(peak + W * 0.02)}" rx="${r1(W * 0.06)}" ry="${r1(W * 0.03)}" fill="${c.door}" stroke="${k.lines}" stroke-width="${k.thin}"/>`);
    parts.push(k.icicles(pt(-ro * 0.9, -wh + ry * 0.9), pt(-ro * 0.1, -wh + ry * 1.5), W * 0.028));
    parts.push(k.icicles(pt(ro * 0.1, -wh + ry * 1.5), pt(ro * 0.9, -wh + ry * 0.9), W * 0.028));
    parts.push(k.drift([pt(-W * 0.62, 0), pt(-W * 0.3, W * 0.02), pt(0, W * 0.06), pt(W * 0.3, W * 0.02), pt(W * 0.62, 0), pt(W * 0.4, W * 0.14), pt(0, W * 0.17), pt(-W * 0.4, W * 0.14)]));
    return parts.join('');
  }

  /**
   * A cocoa cabin: gable to the front, a lit serving hatch under a striped
   * awning, a mug on the gable, bulbs strung under the eaves and a chimney
   * that is always smoking.
   */
  function cocoa(b, env) {
    const { W, rand, c } = b;
    const k = hutKit(b, env);
    const wallH = W * span(rand, 0.4, 0.46);
    const rise = W * span(rand, 0.4, 0.5);
    const ov = W * 0.09;
    const D = pt(W * span(rand, 0.28, 0.36), -W * span(rand, 0.16, 0.2));
    const t = W * span(rand, 0.1, 0.14);
    const FL = pt(-W / 2, 0);
    const FR = pt(W / 2, 0);
    const TL = pt(-W / 2, -wallH);
    const TR = pt(W / 2, -wallH);
    const A = pt(0, -wallH - rise);
    const drop = ov * (rise / (W / 2));
    const E = pt(-W / 2 - ov, -wallH + drop);
    const C = pt(W / 2 + ov, -wallH + drop);
    const B = add(A, D);
    const CD = add(C, D);
    const ED = add(E, D);
    const front = poly([FL, TL, A, TR, FR]);
    const side = poly([FR, add(FR, D), add(TR, D), TR]);
    b.ink.push(front, side);
    const up = (q, n = 1) => pt(q.x, q.y - t * n);
    const snow = blob([
      pt(E.x - t * 0.5, E.y + t * 0.55),
      pt(lerp(E.x, A.x, 0.5), lerp(E.y, A.y, 0.5) + t * (0.6 + rand() * 0.4)),
      pt(A.x, A.y + t * 0.5),
      pt(lerp(A.x, C.x, 0.5), lerp(A.y, C.y, 0.5) + t * (0.6 + rand() * 0.4)),
      pt(C.x + t * 0.3, C.y + t * 0.6),
      pt(lerp(C.x, CD.x, 0.5) + t * 0.6, lerp(C.y, CD.y, 0.5) + t * 0.2),
      pt(CD.x + t * 0.5, CD.y - t * 0.1),
      up(between(CD, B, 0.5), 0.9),
      up(B, 1.2),
      up(between(B, ED, 0.5), 1.1),
      pt(ED.x - t * 0.5, ED.y - t * 0.6),
      pt(E.x - t * 0.9, E.y - t * 0.2),
    ]);
    const facing = poly([up(A, 0.2), up(B, 0.9), pt(CD.x + t * 0.2, CD.y), pt(C.x, C.y + t * 0.3)]);
    const parts = [
      `<path d="${side}" fill="${c.wallDark}"/>`,
      k.siding(FR.x, FR.x + D.x, -wallH, 0, c.kind === 'log' ? 'log' : 'plank', D.y),
      `<path d="${front}" fill="${c.wall}"/>`,
      k.siding(-W / 2, W / 2, -wallH, 0, c.kind),
      c.kind === 'log' ? k.logEnds(-W / 2, -wallH, 0) + k.logEnds(W / 2, -wallH, 0) : '',
      `<path d="M${P(E.x, E.y + t * 0.5)}L${P(A.x, A.y + t * 0.6)}L${P(C.x, C.y + t * 0.5)}" fill="none" stroke="${c.roof}" stroke-width="${r1(W * 0.055)}" stroke-linejoin="round" stroke-linecap="round"/>`,
    ];
    // The hatch takes most of the front; the door squeezes in beside it.
    const half = W * 0.2;
    const hx = -W * 0.18;
    const top = -wallH * 0.84;
    const sill = -wallH * 0.4;
    parts.push(k.door(W * 0.3, W * 0.2, wallH * 0.74, true));
    parts.push(k.hatch(hx, top, sill, half));
    parts.push(k.sign(pt(0, -wallH - rise * 0.4), W * 0.13, 'mug'));
    parts.push(k.chimney(add(between(A, between(C, A, 0.55), 0.5), D, span(rand, 0.4, 0.7)), W * 0.11, W * 0.22));
    parts.push(snowRoof(b, env, snow, facing));
    parts.push(k.lights(pt(E.x + t * 0.2, E.y + t * 1.05), pt(A.x - W * 0.02, A.y + t * 1.25), t * 0.25));
    parts.push(k.lights(pt(A.x + W * 0.02, A.y + t * 1.25), pt(C.x - t * 0.2, C.y + t * 1.05), t * 0.25));
    parts.push(k.awning(hx - half - W * 0.03, hx + half + W * 0.03, top - W * 0.03, W * 0.15, W * 0.06, pick(rand, AWNINGS)));
    // A chalkboard out front with the day's drinks.
    const sx = -W * 0.6;
    const board = poly([pt(sx - W * 0.07, W * 0.06), pt(sx - W * 0.045, -W * 0.13), pt(sx + W * 0.045, -W * 0.13), pt(sx + W * 0.07, W * 0.06)]);
    b.ink.push(board);
    parts.push(k.drift([pt(-W * 0.62, 0), pt(-W * 0.3, -W * 0.05), pt(W * 0.1, -W * 0.02), pt(W * 0.5, -W * 0.05), add(FR, D, 0.6), pt(FR.x + D.x + W * 0.1, D.y + W * 0.04), pt(W * 0.6, W * 0.07), pt(0, W * 0.09), pt(-W * 0.5, W * 0.07)]));
    parts.push(`<path d="${board}" fill="#2f3a36" stroke="#8a5a3a" stroke-width="${r1(Math.max(0.8, W * 0.022))}" stroke-linejoin="round"/>
      <path d="M${P(sx - W * 0.03, -W * 0.08)}h${r1(W * 0.06)}M${P(sx - W * 0.035, -W * 0.035)}h${r1(W * 0.05)}M${P(sx - W * 0.04, W * 0.01)}h${r1(W * 0.07)}" stroke="#f6ead2" stroke-width="${r1(Math.max(0.5, W * 0.014))}" stroke-linecap="round" opacity="0.9"/>`);
    return parts.join('');
  }

  /**
   * A tavern: a long, tall lodge with a covered porch across its front,
   * lanterns hung from the porch, a tankard on a signpost and barrels outside.
   */
  function tavern(b, env) {
    const { W, rand, c } = b;
    const k = hutKit(b, env);
    const wallH = W * span(rand, 0.34, 0.38);
    const rise = W * span(rand, 0.22, 0.28);
    const ov = W * 0.06;
    const D = pt(W * span(rand, 0.18, 0.22), -W * span(rand, 0.1, 0.13));
    const t = W * span(rand, 0.06, 0.085);
    const FL = pt(-W / 2, 0);
    const FR = pt(W / 2, 0);
    const TL = pt(-W / 2, -wallH);
    const TR = pt(W / 2, -wallH);
    const G = pt(W / 2 + D.x / 2, -wallH + D.y / 2 - rise);
    const R1 = pt(-W / 2 + D.x / 2 - ov, G.y);
    const R2 = pt(G.x + ov * 0.6, G.y);
    const F1 = pt(-W / 2 - ov, -wallH + ov * 0.6);
    const F2 = pt(W / 2 + ov * 0.7, -wallH + ov * 0.6);
    const front = poly([FL, TL, TR, FR]);
    const end = poly([FR, add(FR, D), add(TR, D), G, TR]);
    const roof = poly([F1, R1, R2, F2]);
    // The porch: a deck, a low roof on four posts, and room to see the windows under it.
    const reach = W * 0.11;
    const px = W * 0.46;
    const eave = reach - wallH * 0.86;
    const porch = poly([pt(-px, -wallH * 0.98), pt(px, -wallH * 0.98), pt(px + W * 0.03, eave), pt(-px - W * 0.03, eave)]);
    const deck = poly([pt(-px, -W * 0.01), pt(px, -W * 0.01), pt(px + W * 0.025, reach), pt(-px - W * 0.025, reach)]);
    b.ink.push(front, end, roof, porch, deck);
    const snow = blob([
      pt(R1.x - t * 0.6, R1.y - t * 0.4),
      pt(lerp(R1.x, R2.x, 0.3), R1.y - t * (1 + rand() * 0.5)),
      pt(lerp(R1.x, R2.x, 0.7), R1.y - t * (1 + rand() * 0.5)),
      pt(R2.x + t * 0.6, R2.y - t * 0.3),
      pt(F2.x + t * 0.3, F2.y - t * 0.2),
      pt(lerp(F2.x, F1.x, 0.5), F1.y + t * 0.2),
      pt(F1.x - t * 0.3, F1.y - t * 0.2),
    ]);
    const rake = `M${P(G.x, G.y)}L${P(TR.x + D.x + ov * 0.3, -wallH + D.y + ov * 0.3)}`;
    const parts = [
      `<path d="${end}" fill="${c.wallDark}"/>`,
      k.siding(FR.x, FR.x + D.x, -wallH, 0, 'plank', D.y),
      `<path d="${front}" fill="${c.wall}"/>`,
      k.siding(-W / 2, W / 2, -wallH, 0, c.kind),
      c.kind === 'log' ? k.logEnds(-W / 2, -wallH, 0) + k.logEnds(W / 2, -wallH, 0) : '',
      `<path d="${roof}" fill="${c.roof}"/>`,
      `<path d="${rake}" stroke="${env.capSnow}" stroke-width="${r1(t * 1.3)}" stroke-linecap="round"/>`,
    ];
    b.inkStrokes.push({ d: rake, width: t * 1.3 });
    // Big warm windows either side of a double door, all under the porch roof.
    const ww = W * 0.15;
    const wy = eave + (0 - eave) * 0.5;
    parts.push(k.door(0, W * 0.15, -eave * 0.9, true));
    [-0.305, 0.305].forEach((at) => parts.push(k.window(W * at, wy, ww * 1.35, -eave * 0.56)));
    if (rand() < 0.7) parts.push(k.window(G.x - D.x * 0.02, G.y + rise * 0.62, ww * 0.6, ww * 0.6, D.y * 0.12));
    parts.push(k.chimney(pt(lerp(R1.x, R2.x, span(rand, 0.2, 0.75)), R1.y + rise * 0.2), W * 0.09, W * 0.17));
    parts.push(snowRoof(b, env, snow));
    parts.push(`<path d="${deck}" fill="#b98a58"/>
      <path d="M${P(-px - W * 0.025, reach)}H${r1(px + W * 0.025)}" stroke="#7a5a3a" stroke-width="${r1(Math.max(0.8, W * 0.02))}"/>`);
    parts.push(`<path d="${porch}" fill="${c.roof}"/>`);
    // Snow has slid off the front of the porch roof, so its colour shows under the big roof.
    const back = -wallH * 0.98;
    const slid = (u) => lerp(back, eave, 0.3 + u * 0.22);
    const lay = blob([
      pt(-px - W * 0.02, slid(rand())),
      pt(-px * 0.5, slid(rand())),
      pt(0, slid(rand())),
      pt(px * 0.5, slid(rand())),
      pt(px + W * 0.02, slid(rand())),
      pt(px + t * 0.1, back - t * 0.3),
      pt(0, back - t * 0.4),
      pt(-px - t * 0.1, back - t * 0.3),
    ]);
    parts.push(`<path d="${lay}" fill="${env.capSnow}"/>`);
    parts.push(`<path d="M${P(-px - W * 0.03, eave)}H${r1(px + W * 0.03)}" stroke="${mix(c.roof, '#120c0a', 0.45)}" stroke-width="${r1(Math.max(1, W * 0.028))}" stroke-linecap="round"/>`);
    parts.push(k.icicles(pt(-px, eave + W * 0.012), pt(px, eave + W * 0.012), W * 0.016));
    const post = mix(c.wall, '#2a1a10', 0.35);
    let posts = '';
    [-1, -1 / 3, 1 / 3, 1].forEach((at) => { posts += `M${P(px * at, reach)}V${r1(eave + W * 0.01)}`; });
    parts.push(`<path d="${posts}" stroke="${post}" stroke-width="${r1(Math.max(1, W * 0.032))}" stroke-linecap="round"/>`);
    b.inkStrokes.push({ d: posts, width: Math.max(1, W * 0.032) });
    // A lantern hangs in each bay of the porch.
    const lamp = clamp(W * 0.04, 1.3, 3.2);
    [-2 / 3, 0, 2 / 3].forEach((at) => {
      const lx = px * at;
      const ly = eave + lamp * 1.7;
      b.glows.push({ x: lx, y: ly, r: lamp * 3 });
      parts.push(`<path d="M${P(lx, eave)}V${r1(ly - lamp * 0.5)}" stroke="${k.lines}" stroke-width="${k.thin}"/>
        <rect x="${r1(lx - lamp * 0.5)}" y="${r1(ly - lamp * 0.6)}" width="${r1(lamp)}" height="${r1(lamp * 1.2)}" rx="${r1(lamp * 0.2)}" fill="${mix(env.s.lamp, '#fff6d8', 0.45)}" stroke="${k.lines}" stroke-width="${k.thin}"/>`);
    });
    // The signpost stands off one end, the barrels off the other.
    const sx = -W * 0.62;
    const pole = `M${P(sx, reach * 0.7)}V${r1(-wallH * 0.78)}`;
    parts.push(`<path d="${pole}" stroke="${post}" stroke-width="${r1(Math.max(1, W * 0.028))}" stroke-linecap="round"/>`);
    b.inkStrokes.push({ d: pole, width: Math.max(1, W * 0.028) });
    parts.push(k.sign(pt(sx, -wallH * 0.88), W * 0.11, 'tankard'));
    parts.push(k.drift([pt(-W * 0.6, reach * 0.6), pt(-W * 0.2, reach * 1.05), pt(W * 0.2, reach * 1.1), pt(W * 0.5, reach * 0.8), add(FR, D, 0.6), pt(FR.x + D.x + W * 0.06, D.y + W * 0.03), pt(W * 0.6, reach + W * 0.06), pt(0, reach + W * 0.07), pt(-W * 0.54, reach + W * 0.06)]));
    parts.push(k.barrel(W * 0.6, reach * 0.9, W * 0.05));
    parts.push(k.barrel(W * 0.69, reach * 1.25, W * 0.045));
    return parts.join('');
  }

  /**
   * A snack wagon: a painted wagon on spoked wheels with a bowed roof, a lit
   * hatch under an awning, a stovepipe and a doughnut for a sign.
   */
  function wagon(b, env) {
    const { W, rand, c } = b;
    const k = hutKit(b, env);
    const half = W * 0.43;
    const floor = -W * 0.17;
    const tall = W * span(rand, 0.34, 0.4);
    const top = floor - tall;
    const bow = W * span(rand, 0.11, 0.15);
    const ov = W * 0.05;
    const D = pt(W * 0.2, -W * 0.11);
    const body = poly([pt(-half, floor), pt(-half, top), pt(half, top), pt(half, floor)]);
    const end = poly([pt(half, floor), add(pt(half, floor), D), add(pt(half, top), D), pt(half, top)]);
    const arc = `M${P(-half - ov, top)}Q${P(0, top - bow * 2)} ${P(half + ov, top)}`;
    const roof = `${arc}L${P(half + ov + D.x, top + D.y)}Q${P(D.x, top - bow * 2 + D.y)} ${P(-half - ov + D.x, top + D.y)}Z`;
    const wheelR = W * 0.115;
    const hub = floor + W * 0.06;
    const wheels = [-half * 0.62, half * 0.62];
    const rim = (wx) => `M${P(wx - wheelR, hub)}a${r1(wheelR)} ${r1(wheelR)} 0 1 0 ${r1(wheelR * 2)} 0a${r1(wheelR)} ${r1(wheelR)} 0 1 0 ${r1(-wheelR * 2)} 0Z`;
    b.ink.push(body, end, roof, `${arc}Z`, ...wheels.map(rim));
    const paint = pick(rand, ['#a8443a', '#2f7a7a', '#3d5fa8', '#c2903d', '#6a4a8a']);
    const parts = [
      `<path d="M${P(-half * 0.8, floor)}H${r1(half * 0.8)}V${r1(hub)}H${r1(-half * 0.8)}Z" fill="#3a2a22"/>`,
      `<path d="${end}" fill="${mix(paint, '#1a1014', 0.4)}"/>`,
      `<path d="${body}" fill="${paint}"/>`,
      k.siding(-half, half, top, floor, 'plank'),
      `<path d="M${P(-half, floor - W * 0.02)}H${r1(half)}" stroke="#f6ead2" stroke-width="${r1(Math.max(1, W * 0.035))}"/>`,
      `<path d="${arc}Z" fill="${mix(paint, '#f6ead2', 0.35)}"/>`,
      `<path d="${roof}" fill="${c.roof}"/>`,
    ];
    // Wheels with spokes, half sunk in the snow.
    wheels.forEach((wx) => {
      let spokes = '';
      for (let i = 0; i < 4; i += 1) {
        const a = (i / 4) * Math.PI + 0.3;
        spokes += `M${P(wx - Math.cos(a) * wheelR * 0.82, hub - Math.sin(a) * wheelR * 0.82)}L${P(wx + Math.cos(a) * wheelR * 0.82, hub + Math.sin(a) * wheelR * 0.82)}`;
      }
      parts.push(`<path d="${rim(wx)}" fill="#f0dcb4" stroke="#4a3626" stroke-width="${r1(Math.max(1, wheelR * 0.26))}"/>
        <path d="${spokes}" stroke="#4a3626" stroke-width="${r1(Math.max(0.6, wheelR * 0.13))}"/>
        <circle cx="${r1(wx)}" cy="${r1(hub)}" r="${r1(wheelR * 0.22)}" fill="#4a3626"/>`);
    });
    const hx = -W * 0.09;
    const hw = W * 0.2;
    const hatchTop = top + tall * 0.2;
    const sill = floor - tall * 0.36;
    parts.push(k.hatch(hx, hatchTop, sill, hw));
    parts.push(k.window(W * 0.29, lerp(hatchTop, sill, 0.5), W * 0.1, tall * 0.34));
    // The stovepipe, the snow on the roof and the sign standing in it.
    const pipe = pt(W * 0.24 + D.x * 0.5, top - bow * 1.1 + D.y * 0.5);
    const pipeD = `M${P(pipe.x, pipe.y)}V${r1(pipe.y - W * 0.17)}`;
    parts.push(`<path d="${pipeD}" stroke="#4a4850" stroke-width="${r1(W * 0.05)}" stroke-linecap="round"/>`);
    b.inkStrokes.push({ d: pipeD, width: W * 0.05 });
    b.smoke = { x: pipe.x, y: pipe.y - W * 0.21, r: W * 0.05 };
    const lay = `M${P(-half - ov, top - W * 0.012)}Q${P(0, top - bow * 2 - W * 0.02)} ${P(half + ov, top - W * 0.012)}L${P(half + ov + D.x, top + D.y - W * 0.03)}Q${P(D.x, top - bow * 2 + D.y - W * 0.06)} ${P(-half - ov + D.x, top + D.y - W * 0.03)}Z`;
    parts.push(snowRoof(b, env, lay));
    parts.push(`<path d="${arc}" fill="none" stroke="${c.roof}" stroke-width="${r1(Math.max(1, W * 0.035))}" stroke-linecap="round"/>`);
    const stalk = `M${P(-W * 0.2, top - bow * 1.2)}V${r1(top - bow * 1.2 - W * 0.1)}`;
    parts.push(`<path d="${stalk}" stroke="#4a3626" stroke-width="${r1(Math.max(0.8, W * 0.022))}" stroke-linecap="round"/>`);
    b.inkStrokes.push({ d: stalk, width: Math.max(0.8, W * 0.022) });
    parts.push(k.sign(pt(-W * 0.2, top - bow * 1.2 - W * 0.19), W * 0.11, 'doughnut'));
    parts.push(k.lights(pt(-half, top + W * 0.035), pt(half, top + W * 0.035), W * 0.012));
    parts.push(k.awning(hx - hw - W * 0.03, hx + hw + W * 0.03, hatchTop - W * 0.02, W * 0.13, W * 0.06, pick(rand, AWNINGS)));
    // The drawbar it was towed in by, and the snow drifted round its wheels.
    const bar = `M${P(-half, floor + W * 0.02)}L${P(-half - W * 0.17, W * 0.01)}`;
    parts.push(`<path d="${bar}" stroke="#6a4a30" stroke-width="${r1(Math.max(1, W * 0.03))}" stroke-linecap="round"/>`);
    b.inkStrokes.push({ d: bar, width: Math.max(1, W * 0.03) });
    parts.push(k.drift([pt(-W * 0.6, -W * 0.01), pt(-W * 0.3, -W * 0.05), pt(0, -W * 0.02), pt(W * 0.3, -W * 0.05), pt(half + D.x * 0.8, -W * 0.03), pt(W * 0.58, W * 0.06), pt(0, W * 0.08), pt(-W * 0.52, W * 0.06)]));
    return parts.join('');
  }

  // Auto never picks the places to eat and drink: those are chosen for a hut in the Draw tab.
  const HUT_STYLES = { cabin, lodge, booth, stall: booth, aframe: aFrame, yurt, cocoa, tavern, wagon };

  /** Which kinds of building suit a hut stamp of this size. */
  function hutChoices(W) {
    if (W > 58) return ['lodge', 'cabin', 'lodge', 'aframe'];
    if (W > 40) return ['cabin', 'aframe', 'yurt', 'lodge', 'stall'];
    return ['stall', 'yurt', 'booth', 'cabin', 'aframe'];
  }

  const isLook = (look) => typeof look === 'string' && Object.prototype.hasOwnProperty.call(HUT_STYLES, look);

  /**
   * Settles which kind of building each hut stamp becomes and what colour its
   * walls are. A hut pinned to a look in the Draw tab keeps it. The rest
   * spread themselves across the looks used least, pinned ones included.
   */
  function hutPlans(drawing, s, STAMP_SIZE) {
    const mixSeed = Math.imul(s.seed, 40503);
    const huts = drawing.features
      .filter((f) => f.type === 'stamp' && f.kind === 'hut')
      .map((f) => ({ f, key: hashStr(f.id) ^ mixSeed }))
      .sort((a, b) => a.key - b.key);
    const used = {};
    const palettes = {};
    huts.forEach(({ f }) => {
      if (isLook(f.look)) used[f.look] = (used[f.look] || 0) + 1;
    });
    const leastUsed = (rand, list, tally, id) => {
      const low = Math.min(...list.map((item) => tally[id(item)] || 0));
      const open = list.filter((item) => (tally[id(item)] || 0) === low);
      const choice = pick(rand, rand() < s.variety ? open : list);
      tally[id(choice)] = (tally[id(choice)] || 0) + 1;
      return choice;
    };
    return huts.map(({ f, key }) => {
      const [sw, sh] = STAMP_SIZE.hut.map((v) => v * f.scale);
      const W = sw * 0.94;
      // Look and colour roll their own dice, so pinning a look changes nothing else about the hut.
      const lookDice = rng(hashStr(`look${f.id}`) ^ mixSeed);
      const wallDice = rng(hashStr(`wall${f.id}`) ^ mixSeed);
      let style = 'cabin';
      if (isLook(f.look)) style = f.look;
      else if (s.variety > 0) style = leastUsed(lookDice, hutChoices(W), used, (item) => item);
      const wall = s.variety > 0 ? leastUsed(wallDice, WALLS, palettes, (item) => item.wall) : WALLS[0];
      return { f, key, W, sh, style, wall };
    });
  }

  /** Which look each hut stamp gets, by stamp id. */
  function buildingLooks(drawing, s, STAMP_SIZE) {
    return Object.fromEntries(hutPlans(drawing, s, STAMP_SIZE).map((plan) => [plan.f.id, plan.style]));
  }

  function buildings(drawing, env) {
    const { s } = env;
    return hutPlans(drawing, s, env.STAMP_SIZE).map(({ f, key, W, sh, style, wall }) => {
      const rand = rng(key);
      const b = {
        type: 'hut',
        x: f.x,
        y: f.y + sh * 0.44,
        W,
        rand,
        style,
        flip: rand() < 0.5 * Math.min(1, s.variety * 2),
        c: {
          wall: wall.wall,
          kind: wall.kind,
          wallDark: mix(wall.wall, '#1a1014', 0.38),
          roof: pick(rand, ROOFS),
          door: pick(rand, DOORS),
          trim: mix(wall.wall, '#1c120c', 0.6),
          stone: pick(rand, ['#8a8580', '#7a6a62', '#9a5a4a']),
        },
        ink: [],
        inkStrokes: [],
        glows: [],
        smoke: null,
      };
      b.body = HUT_STYLES[style](b, env);
      return b;
    });
  }

  function hutMarkup(b, env) {
    const { s } = env;
    const weight = r1(clamp(b.W * 0.045, 1.2, Math.max(1.2, s.outline * 0.8)));
    const ink = s.outline > 0
      ? `<path d="${b.ink.join('')}" fill="${s.ink}" stroke="${s.ink}" stroke-width="${weight}" stroke-linejoin="round"/>${b.inkStrokes.map((k) => `<path d="${k.d}" fill="none" stroke="${s.ink}" stroke-width="${r1(k.width + weight)}" stroke-linecap="round"/>`).join('')}`
      : '';
    let smoke = '';
    if (b.smoke && !env.motion) {
      const { x, y, r } = b.smoke;
      smoke = `<g fill="#ffffff">${[0, 1, 2, 3].map((i) => `<circle cx="${r1(x + i * r * (0.9 + i * 0.25))}" cy="${r1(y - i * r * 1.9)}" r="${r1(r * (0.8 + i * 0.42))}" opacity="${r2(0.8 - i * 0.19)}"/>`).join('')}</g>`;
    }
    return `<g transform="translate(${P(b.x, b.y)})${b.flip ? ' scale(-1 1)' : ''}">${ink}${b.body}${smoke}</g>`;
  }

  /** Warm light spilling from every window, painted over the scene. */
  function windowGlow(huts, env) {
    const { s } = env;
    if (s.lampGlow <= 0) return '';
    const spots = [];
    huts.forEach((b) => {
      b.glows.forEach((g) => {
        spots.push(`<circle cx="${r1(b.x + (b.flip ? -g.x : g.x))}" cy="${r1(b.y + g.y)}" r="${r1(g.r)}"/>`);
      });
    });
    return spots.length
      ? `<g fill="${s.lamp}" style="mix-blend-mode:screen" filter="url(#skArtGlowSoft)" opacity="${r2(0.12 + s.lampGlow * 0.3)}">${spots.join('')}</g>`
      : '';
  }


  /* ---------------------------- trails and wood --------------------------- */

  /** A band along a path whose edges wander, so it never reads as a tube. */
  function ribbon(samples, half, id, wander, lane = 1, girth = null) {
    const nl = noise1(id + 3);
    const nr = noise1(id + 4);
    const left = [];
    const right = [];
    samples.forEach((at) => {
      const g = girth ? girth(at) : 1;
      const wl = half * lane * g * (1 + wander * ((nl(at.d / 46) - 0.5) * 0.6 + (nl(at.d / 13) - 0.5) * 0.28));
      const wr = half * lane * g * (1 + wander * ((nr(at.d / 46) - 0.5) * 0.6 + (nr(at.d / 13) - 0.5) * 0.28));
      left.push({ x: at.x + at.nx * wl, y: at.y + at.ny * wl });
      right.push({ x: at.x - at.nx * wr, y: at.y - at.ny * wr });
    });
    const first = samples[0];
    const last = samples[samples.length - 1];
    const endA = half * lane * 0.9 * (girth ? girth(last) : 1);
    const endB = half * lane * 0.9 * (girth ? girth(first) : 1);
    const capA = { x: last.x + last.tx * endA, y: last.y + last.ty * endA };
    const capB = { x: first.x - first.tx * endB, y: first.y - first.ty * endB };
    return { d: blob([...left, capA, ...right.slice().reverse(), capB]), left, right };
  }

  const lanternPost = (x, y, size, aurora) => ({ type: 'post', x, y, w: size * 0.5, h: size, size, aurora });

  function postMarkup(post, env) {
    const { x, y, size } = post;
    const { s } = env;
    const light = post.aurora ? mix(s.glow, '#ffffff', 0.35) : mix(s.lamp, '#fff3cf', 0.3);
    const w = size * 0.3;
    const head = y - size;
    const box = `M${P(x - w / 2, head + w * 1.25)}V${r1(head + w * 0.3)}Q${P(x, head - w * 0.25)} ${P(x + w / 2, head + w * 0.3)}V${r1(head + w * 1.25)}Z`;
    const ink = s.outline > 0 ? s.ink : mix(s.cliffDeep, s.ink, 0.5);
    return `<path d="M${P(x, y)}V${r1(head + w)}" stroke="${ink}" stroke-width="${r1(Math.max(1.3, size * 0.15))}" stroke-linecap="round"/>
      <path d="${box}" fill="${light}" stroke="${ink}" stroke-width="${r1(Math.max(0.7, size * 0.07))}" stroke-linejoin="round"/>
      <ellipse cx="${r1(x)}" cy="${r1(head + w * 0.12)}" rx="${r1(w * 0.72)}" ry="${r1(w * 0.34)}" fill="${env.capSnow}" stroke="${ink}" stroke-width="${r1(Math.max(0.5, size * 0.04))}"/>
      <ellipse cx="${r1(x)}" cy="${r1(y + 0.4)}" rx="${r1(w * 0.8)}" ry="${r1(w * 0.3)}" fill="${env.bankSnow}"/>`;
  }

  /** A packed-snow trail with wandering edges, scuffs, and snow drifting over its sides. */
  /**
   * A trail of packed snow. A plain one has a few people out walking it. A
   * sleigh trail has horse-drawn sleighs on it instead. A walkway is painted
   * pale and bright, over the castle, with more people walking it.
   */
  function trail(feature, env, out, { kind = 'trail', into = null } = {}) {
    const { s, geo } = env;
    const id = hashStr(feature.id);
    const rand = rng(id ^ Math.imul(s.seed, 40503));
    const points = geo.roundCorners(feature.points, 18 + s.smooth * 70);
    const w = Math.max(1, feature.width * s.trailScale);
    // A path narrower than 4 is a crawl-way: what is cut for it, a tunnel mouth above all, is
    // smaller in step, lower as well as narrower.
    const slim = clamp(feature.width / 4, 0.25, 1);
    const { samples, total } = resample(points, 6);
    if (total < 4 || samples.length < 2) return;
    const walkway = kind === 'walkway';
    // On the upper level where its points say so, and a walkway running along a castle wall is up on top of it.
    const lifts = walkwayLifts(samples, env, feature, walkway);
    const upAt = (i) => (lifts ? lifts[i].tall : 0);
    const onGround = (i) => upAt(i) < 0.5;
    // Where those on it pass under something, they are out of sight.
    let hide = hideZones(env, feature, samples.map((q, i) => ({ sx: q.x, sy: q.y + 1 - upAt(i), gx: q.x, gy: q.y })));
    // Stretches in a snow tunnel, from one tunnel point to the next: a mound of snow lies over the
    // path there, with a mouth at each end, and whoever is on the path is out of sight inside it.
    // Under a snow mound it is in a tunnel too, as high as the mound stands.
    const under = samples.map((q) => (env.moundAt ? env.moundAt(q.x, q.y) : 0));
    const covered = samples.map((q, i) => under[i] > 0 || inTunnel(feature, q.x, q.y));
    const tunnelRuns = [];
    for (let i = 0; i < samples.length; i += 1) {
      if (!covered[i]) continue;
      let j = i;
      while (j + 1 < samples.length && covered[j + 1]) j += 1;
      if (j - i >= 2) tunnelRuns.push([i, j]);
      i = j;
    }
    // The way a hidden path runs is shown on top of what hides it: a soft glow with a dotted line down it.
    const traceInk = mix(s.cliffDeep, s.ink, 0.25);
    const trace = (pts) => {
      const d = pts.map((q, n) => `${n ? 'L' : 'M'}${P(q.x, q.y)}`).join('');
      const gap = r1(clamp(w * 0.55, 5, 8));
      return `<path d="${d}" fill="none" stroke="${s.glow}" stroke-width="${r1(clamp(w * 0.95, 6, 14))}" stroke-linecap="round" stroke-linejoin="round" opacity="0.6" filter="url(#skArtSoft)"/>
        <path d="${d}" fill="none" stroke="#ffffff" stroke-width="${r1(clamp(w * 0.34, 3, 4.4))}" stroke-linecap="round" stroke-dasharray="0.1 ${gap}" opacity="0.95"/>
        <path d="${d}" fill="none" stroke="${traceInk}" stroke-width="${r1(clamp(w * 0.2, 1.8, 2.8))}" stroke-linecap="round" stroke-dasharray="0.1 ${gap}" opacity="0.8"/>`;
    };
    if (tunnelRuns.length) {
      const BAND = 14;
      const hw = w / 2 + 4 * slim;
      const H = clamp(w * 0.9, 9 * slim, 20);
      const ry = hw * 0.6 + H * 0.5;
      const snow = env.capSnow;
      const dusk = mix(snow, mix(s.shade, s.cliffDeep, 0.25), 0.5);
      const rim = mix(s.shade, s.cliffDeep, 0.4);
      const zones = [];
      tunnelRuns.forEach(([from, to]) => {
        let front = -Infinity;
        let back = Infinity;
        let rims = '';
        for (let i = from; i <= to; i += 1) {
          const q = samples[i];
          // Under a mound there is snow overhead already.
          if (under[i] > 0) {
            front = Math.max(front, q.y + BAND + 1);
            continue;
          }
          // A little bigger and smaller as it goes, the way shovelled snow lies.
          const k = 1 + 0.1 * Math.sin(i * 0.8 + (id % 7)) + (rand() - 0.5) * 0.08;
          const key = q.y + hw * 0.6;
          front = Math.max(front, key);
          back = Math.min(back, key);
          const cy = q.y - H * 0.5;
          rims += `<ellipse cx="${r1(q.x)}" cy="${r1(cy)}" rx="${r1(hw * k + 0.9)}" ry="${r1(ry * k + 0.9)}"/>`;
          // No line round each heap: only a shadow under its near side, so the heaps run together as one mound.
          out.posts.push({
            type: 'prop', x: q.x, y: key, w: hw * 2, h: H, lift: 0,
            body: `<ellipse cx="${r1(q.x)}" cy="${r1(cy)}" rx="${r1(hw * k)}" ry="${r1(ry * k)}" fill="${dusk}"/>
              <ellipse cx="${r1(q.x)}" cy="${r1(cy - ry * 0.16)}" rx="${r1(hw * k)}" ry="${r1(ry * k * 0.86)}" fill="${snow}"/>
              ${rand() < 0.4 ? `<ellipse cx="${r1(q.x - hw * 0.25)}" cy="${r1(cy - ry * 0.45)}" rx="${r1(hw * 0.42)}" ry="${r1(ry * 0.22)}" fill="#ffffff" opacity="0.6"/>` : ''}`,
          });
        }
        // One outline round the whole mound, laid down behind it.
        if (rims) out.posts.push({ type: 'prop', x: samples[from].x, y: back - 0.2, w: hw * 2, h: H, lift: 0, body: `<g fill="${rim}">${rims}</g>` });
        if (s.shadows > 0 && rims) {
          const d = samples.slice(from, to + 1).filter((q, n) => !under[from + n]).map((q, n) => `${n ? 'L' : 'M'}${P(q.x, q.y)}`).join('');
          out.shade.push(`<path d="${d}" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="${r1(hw * 2)}" opacity="${r2(0.22 + s.shadows * 0.25)}" transform="translate(${r1(2 + H * 0.3)} ${r1(3 + H * 0.2)})"/>`);
        }
        // A mouth at each end the path carries on from.
        const ghosts = [];
        [[from, -1], [to, 1]].forEach(([i, way]) => {
          if ((way < 0 && i === 0) || (way > 0 && i === samples.length - 1)) return;
          const q = samples[i];
          const ox = q.tx * way;
          const oy = q.ty * way;
          const heap = under[i] > 0;
          // A mouth shows only where it faces the viewer. One that faces away, round the back or in
          // the far side of a mound, is drawn as a dotted arch, seen through the snow.
          const faint = oy < (heap ? 0.05 : -0.35);
          const m = w / 2 + 1.5 * slim;
          let bx = q.nx * m;
          const by = q.ny * m * 0.55;
          if (Math.abs(bx) < m * 0.5) bx = m * 0.5 * (bx < 0 ? -1 : 1);
          const cx = q.x + ox * (heap ? 3 : hw * 0.55);
          const cy = q.y + oy * (heap ? 3 : hw * 0.35);
          const tall = heap ? Math.min(under[i] * 0.85, w * 1.5 + 5 * slim) : H * 0.82;
          const key = heap ? q.y + BAND + 3 : q.y + hw * 0.6 + 0.5 + Math.max(0, oy) * hw;
          const a = { x: cx - bx, y: cy - by };
          const b = { x: cx + bx, y: cy + by };
          const d = `M${P(a.x, a.y)}L${P(a.x, a.y - tall * 0.5)}Q${P(a.x, a.y - tall)} ${P(cx, cy - tall)}Q${P(b.x, b.y - tall)} ${P(b.x, b.y - tall * 0.5)}L${P(b.x, b.y)}${faint ? '' : 'Z'}`;
          if (faint) {
            // Dashes in violet, where the way through is round dots in blue: an opening, not a path.
            const arch = mix('#6a4fd0', s.ink, 0.2);
            ghosts.push(`<path d="${d}" fill="${arch}" fill-opacity="0.14" stroke="#ffffff" stroke-width="${r1(clamp(w * 0.34, 3 * slim, 4.2))}" stroke-linecap="butt" stroke-linejoin="round" stroke-dasharray="${r1(4 * slim)} ${r1(2.6 * slim)}" opacity="0.95"/>
              <path d="${d}" fill="none" stroke="${arch}" stroke-width="${r1(clamp(w * 0.2, 1.8 * slim, 2.6))}" stroke-linecap="butt" stroke-linejoin="round" stroke-dasharray="${r1(4 * slim)} ${r1(2.6 * slim)}" opacity="0.95"/>`);
            return;
          }
          out.posts.push({
            type: 'prop', x: cx, y: key, w: m * 2, h: tall, lift: 0,
            body: `<path d="${d}" fill="none" stroke="#ffffff" stroke-width="${r1(clamp(m * 0.3, 1.4 * slim, 3))}" stroke-linejoin="round" opacity="0.85"/>
              <path d="${d}" fill="url(#skMouth${env.light.index(q.x, q.y)})" stroke="${rim}" stroke-width="0.8" stroke-linejoin="round"/>`,
          });
          front = Math.max(front, key);
        });
        if (ghosts.length) out.posts.push({ type: 'prop', x: samples[from].x, y: front + 0.4, w, h: 1, lift: 0, body: ghosts.join('') });
        out.posts.push({ type: 'prop', x: samples[from].x, y: front + 0.3, w, h: 1, lift: 0, body: trace(samples.slice(from, to + 1).map((q, n) => ({ x: q.x, y: q.y - (under[from + n] > 0 ? Math.max(under[from + n] * 0.8, env.moundTop(q.x, q.y)) : H * 0.5 + ry * 0.55) }))) });
        // Inside, out of sight: a string of circles along the way through.
        const span = samples[to].d - samples[from].d;
        const r = Math.max(7, span / 16);
        for (let d0 = samples[from].d + r * 0.6; d0 <= samples[to].d - r * 0.6 + 0.01; d0 += r) {
          const k = samples.findIndex((q, n) => n >= from && q.d >= d0);
          if (k >= 0) zones.push([round1(samples[k].x), round1(samples[k].y + 1), round1(r)]);
        }
      });
      if (zones.length) hide = [...(hide || []), ...zones].slice(0, 24);
    }
    // Where it goes under a wall, a slide or a path up above, its way is traced across the top of that.
    coverers(env, feature).forEach((c) => {
      let at = 0;
      samples.forEach((q, i) => { if (Math.hypot(q.x - c.x, q.y - c.y) < Math.hypot(samples[at].x - c.x, samples[at].y - c.y)) at = i; });
      const q = samples[at];
      const reach = c.wide + 1;
      out.posts.push({
        type: 'prop', x: c.x, y: c.y + c.near * 1.5 + 4, w, h: 1, lift: 0,
        body: trace([-1, -0.5, 0, 0.5, 1].map((k) => ({ x: c.x + q.tx * reach * k, y: c.y + q.ty * reach * k - c.top }))),
      });
    });
    const hidden = hide ? { hide } : {};
    if (kind === 'sleigh' && total > 60) {
      // Horse-drawn sleighs out on the trail, there and back, each a little to its own side.
      const go = moving(id, 23);
      const count = clamp(Math.round(total / 450), 1, 4);
      const step = Math.max(14, total / 190);
      for (let j = 0; j < count; j += 1) {
        const off = (j % 2 ? 1 : -1) * Math.min(w * 0.18, 4) * (count > 1 ? 1 : 0);
        const pts = samples.map((q, i) => ({ x: q.x + q.nx * off, y: q.y + q.ny * off + 2 - upAt(i) }));
        out.motion.push({
          k: 'sleigh', pts: track(pts, step), at: round1((j / count + go() * 0.15) % 1), wait: round1(3 + go() * 4), u: Math.round((0.3 + go() * 0.04) * 1000) / 1000,
          c: pick(go, SLEIGH_PAINT), coat: pick(go, HORSE_COATS), rug: pick(go, SLEIGH_RUGS), hat: pick(go, COATS), face: pick(go, FACES), ...hidden,
          ...(feature.oneway ? { one: 1 } : {}),
        });
      }
    } else if (walkway ? total > 40 : total > 180) {
      // People out walking, there and back, or only the one way where it is one way. A walkway is
      // for walking, so it has more of them.
      const go = moving(id, 11);
      const count = walkway ? clamp(Math.round(total / 130), 2, 10) : clamp(Math.floor(total / 260), 1, 3);
      for (let j = 0; j < count; j += 1) {
        const off = (go() - 0.5) * w * 0.4;
        const span = Math.min(total, (walkway ? 180 : 160) + go() * (walkway ? 360 : 260));
        const start = go() * (total - span);
        const pts = samples.map((q, i) => [q, i]).filter(([q]) => q.d >= start && q.d <= start + span).map(([q, i]) => ({ x: q.x + q.nx * off, y: q.y + q.ny * off + 1 - upAt(i) }));
        if (pts.length < 3) continue;
        out.motion.push({ k: 'walk', pts: track(pts, 14), loop: feature.oneway ? 1 : 0, dur: round1(span / 9), at: round1(go()), ...person(go), ...hidden });
      }
    }
    const wander = 0.55 + s.wobble * 0.9;
    const outer = ribbon(samples, w / 2, id, wander);
    const inner = ribbon(samples, w / 2, id + 40, wander * 1.6, 0.5);
    const aurora = s.trailStyle === 'aurora';
    const trodden = s.trailStyle === 'trodden';
    // A walkway is packed snow a touch cooler than the snow around it, soft at the edges so it melts into it.
    const tone = walkway
      ? { edge: mix(s.snow, s.shade, 0.35), body: mix(s.snow, s.shade, 0.22), light: mix(s.snow, '#ffffff', 0.6), mark: mix(s.shade, s.cliffDeep, 0.45) }
      : aurora
      ? { edge: mix(s.glow, s.cliffDeep, 0.55), body: mix(s.glow, '#ffffff', 0.5), light: '#ffffff', mark: mix(s.glow, s.cliffDeep, 0.4) }
      : trodden
        ? { edge: mix(s.shade, s.cliffDeep, 0.22), body: mix(s.shade, s.snow, 0.3), light: mix(s.shade, s.snow, 0.7), mark: mix(s.shade, s.cliffDeep, 0.35) }
        : { edge: mix(s.trail, s.ink, 0.72), body: s.trail, light: mix(s.trail, '#ffffff', 0.55), mark: mix(s.trail, '#6b4a30', 0.55) };
    const o = s.outline;
    const flat = [];
    // The stretches on the ground are painted here, the stretches up on the upper level further down.
    const runs = [];
    if (!lifts) runs.push(samples);
    else {
      let run = [];
      samples.forEach((at, i) => {
        if (onGround(i)) run.push(at);
        else {
          if (run.length > 1) runs.push(run);
          run = [];
        }
      });
      if (run.length > 1) runs.push(run);
    }
    const bands = runs.map((part) => (part.length === samples.length
      ? [outer, inner]
      : [ribbon(part, w / 2, id, wander), ribbon(part, w / 2, id + 40, wander * 1.6, 0.5)]));
    bands.forEach(([o1]) => {
      if (aurora && !walkway) out.glow.push(`<path d="${o1.d}" stroke-width="${r1(w * 1.4)}"/>`);
      if (s.shadows > 0 && !walkway) out.shade.push(`<path d="${o1.d}" opacity="${r2(0.3 + s.shadows * 0.35)}" transform="translate(1.5 2.5)"/>`);
    });
    bands.forEach(([o1, o2]) => {
      if (walkway) {
        // No outline: a feathered band of packed snow, lighter down the middle where it is most trodden.
        flat.push(`<path d="${o1.d}" fill="${tone.edge}" stroke="${tone.edge}" stroke-width="${r1(Math.max(4, w * 0.4))}" stroke-linejoin="round" filter="url(#skArtSoft)" opacity="0.75"/>`);
        flat.push(`<path d="${o1.d}" fill="${tone.body}" filter="url(#skArtHush)"/>`);
        flat.push(`<path d="${o2.d}" fill="${tone.light}" filter="url(#skArtSoft)" opacity="0.8"/>`);
      } else {
        flat.push(`<path d="${o1.d}" fill="${tone.edge}" stroke="${tone.edge}" stroke-width="${r1(trodden ? 1.6 : Math.max(1.4, o * 0.75))}" stroke-linejoin="round" opacity="${trodden ? 0.6 : 1}"/>`);
        flat.push(`<path d="${o1.d}" fill="${tone.body}"/>`);
        flat.push(`<path d="${o2.d}" fill="${tone.light}" opacity="0.7"/>`);
      }
    });
    if (lifts) {
      // Up on the upper level, or on a wall's top, it is laid in short lengths, each standing with what
      // is around it, so it lies over what it crosses and nearer things still stand in front of it.
      // Off a wall it is a raised deck, casting a shadow on the snow under it.
      const line = (pts) => pts.map((q, n) => `${n ? 'L' : 'M'}${P(q.x, q.y)}`).join('');
      for (let i = 0; i < samples.length - 1; ) {
        if (onGround(i) && onGround(i + 1)) {
          i += 1;
          continue;
        }
        const from = i;
        const to = Math.min(samples.length - 1, i + 4);
        const L = [];
        const R = [];
        const mid = [];
        const foot = [];
        let front = -Infinity;
        let deck = false;
        for (let k = from; k <= to; k += 1) {
          const up = upAt(k);
          L.push({ x: outer.left[k].x, y: outer.left[k].y - up });
          R.push({ x: outer.right[k].x, y: outer.right[k].y - up });
          mid.push({ x: samples[k].x, y: samples[k].y - up });
          foot.push(outer.left[k], outer.right[k]);
          if (lifts[k].level) deck = true;
          front = Math.max(front, samples[k].y + lifts[k].half + 2);
        }
        const top = `${line(L)}${line(R.slice().reverse()).replace('M', 'L')}Z`;
        const body = `<path d="${top}" fill="${tone.body}"/>
          <path d="${line(L)}${line(R)}" fill="none" stroke="${tone.edge}" stroke-width="1.2" stroke-linecap="round" opacity="0.8"/>
          <path d="${line(mid)}" fill="none" stroke="${tone.light}" stroke-width="${r1(w * 0.42)}" stroke-linecap="round" opacity="0.85"/>`;
        out.posts.push({ type: 'prop', x: samples[from].x, y: front, w, h: 2, lift: 0, body });
        if (deck && s.shadows > 0) {
          const lo = [];
          const hi = [];
          for (let k = from; k <= to; k += 1) {
            lo.push(outer.left[k]);
            hi.push(outer.right[k]);
          }
          out.shade.push(`<path d="${line(lo)}${line(hi.slice().reverse()).replace('M', 'L')}Z" opacity="${r2(0.2 + s.shadows * 0.25)}" transform="translate(3 5)"/>`);
        }
        i = to;
      }
    }

    // Scuffs and boot prints worn into the snow.
    let marks = '';
    for (let i = 1; i < samples.length - 1; i += 1) {
      if (rand() > 0.55) continue;
      if (!onGround(i)) continue;
      const at = samples[i];
      const off = (rand() - 0.5) * w * 0.62;
      const len = 1.6 + rand() * 3.6;
      const x = at.x + at.nx * off;
      const y = at.y + at.ny * off;
      marks += `M${P(x - at.tx * len, y - at.ty * len)}L${P(x + at.tx * len, y + at.ty * len)}`;
    }
    if (marks) flat.push(`<path d="${marks}" fill="none" stroke="${tone.mark}" stroke-width="${r1(clamp(w * 0.07, 0.8, 1.6))}" stroke-linecap="round" opacity="0.32"/>`);
    if (walkway) {
      // A line of footprints down the middle says: walk here.
      let prints = '';
      let foot = 1;
      for (let d = 6; d < total - 4; d += 7) {
        const k = Math.min(samples.length - 1, Math.round((d / total) * (samples.length - 1)));
        const at = samples[k];
        if (!onGround(k)) continue;
        const x = at.x + at.nx * foot * 1.6;
        const y = at.y + at.ny * foot * 1.6;
        const turn = (Math.atan2(at.ty, at.tx) * 180) / Math.PI;
        prints += `<ellipse cx="${r1(x)}" cy="${r1(y)}" rx="1.5" ry="0.85" transform="rotate(${r1(turn)} ${P(x, y)})"/>`;
        foot = -foot;
      }
      flat.push(`<g fill="${tone.mark}" opacity="0.3">${prints}</g>`);
    }
    if (feature.oneway && total > 50) {
      // One way: soft arrows pressed into the snow every so often, pointing the way to go.
      let arrows = '';
      const size = clamp(w * 0.22, 2.2, 5);
      for (let d = Math.min(60, total / 2); d < total - 10; d += 140) {
        const k = Math.min(samples.length - 1, Math.round((d / total) * (samples.length - 1)));
        const at = samples[k];
        if (!onGround(k)) continue;
        arrows += `M${P(at.x - at.tx * size - at.nx * size * 1.2, at.y - at.ty * size - at.ny * size * 1.2)}L${P(at.x + at.tx * size, at.y + at.ty * size)}L${P(at.x - at.tx * size + at.nx * size * 1.2, at.y - at.ty * size + at.ny * size * 1.2)}`;
      }
      if (arrows) flat.push(`<path d="${arrows}" fill="none" stroke="${tone.mark}" stroke-width="${r1(clamp(w * 0.1, 1, 2.2))}" stroke-linecap="round" stroke-linejoin="round" opacity="0.42"/>`);
    }

    // Snow slumping over the edges breaks up the outline.
    let banks = '';
    let next = 20 + rand() * 60;
    let side = rand() < 0.5 ? 1 : -1;
    samples.forEach((at, i) => {
      if (at.d < next || !onGround(i)) return;
      next = at.d + 30 + rand() * 120;
      side = rand() < 0.7 ? -side : side;
      const edge = side > 0 ? outer.left[i] : outer.right[i];
      const rx = 3 + rand() * rand() * (7 + w * 0.5);
      const ry = rx * (0.34 + rand() * 0.22);
      const turn = (Math.atan2(at.ty, at.tx) * 180) / Math.PI;
      banks += `<ellipse cx="${r1(edge.x + at.nx * side * ry * 0.5)}" cy="${r1(edge.y + at.ny * side * ry * 0.5)}" rx="${r1(rx)}" ry="${r1(ry)}" transform="rotate(${r1(turn)} ${P(edge.x, edge.y)})"/>`;
    });
    if (banks) flat.push(`<g fill="${mix(s.snow, s.shade, 0.18)}">${banks}</g>`);
    (into || out.flat).push(`<g>${flat.join('')}</g>`);

    if (s.trailLights > 0 && !walkway) {
      const spacing = 300 - s.trailLights * 220;
      let turn = rand() < 0.5 ? 1 : -1;
      for (let d = spacing * (0.3 + rand() * 0.4); d < total; d += spacing * (0.8 + rand() * 0.4)) {
        const at = samples[Math.min(samples.length - 1, Math.round((d / total) * (samples.length - 1)))];
        const x = at.x + at.nx * turn * (w / 2 + 7);
        const y = at.y + at.ny * turn * (w / 2 + 7);
        turn = -turn;
        if (!env.onSnow(env.ctx, x, y, 6)) continue;
        out.pools.push({ x, y: y - 2, r: 26, aurora });
        out.posts.push(lanternPost(x, y, 11 + rand() * 3, aurora));
      }
    }
  }

  /**
   * A frozen river: a winding band of blue ice between banks of snow. It swells
   * and narrows as it goes and tapers away at each end, and it carries the
   * marks of a river frozen while it ran: long streaks down the current, cracks
   * across it, patches of frost, and drifts along its edges. It is painted in
   * layers, so that where two rivers meet they join without a seam.
   */
  function iceRiver(feature, env, out) {
    const { s, geo } = env;
    const id = hashStr(feature.id);
    const rand = rng(id ^ Math.imul(s.seed, 40503));
    const points = geo.roundCorners(feature.points, 50 + s.smooth * 90);
    const w = Math.max(10, feature.width);
    const { samples, total } = resample(points, 6);
    if (total < 10 || samples.length < 2) return null;
    const lip = clamp(w * 0.16, 3.5, 11);
    // Both ends narrow over about its own width, like a stream running out.
    const run = Math.min(total * 0.3, w * 1.1);
    const girth = (at) => {
      const t = clamp(Math.min(at.d, total - at.d) / run, 0, 1);
      return 0.3 + 0.7 * t * t * (3 - 2 * t);
    };
    const bank = ribbon(samples, w / 2 + lip, id + 11, 0.7, 1, girth);
    out.motion.push({ k: 'river', pts: track(samples, 14), w: round1(w) });
    const ice = ribbon(samples, w / 2, id, 0.85, 1, girth);
    const channel = ribbon(samples, w / 2, id + 23, 1.5, 0.52, girth);
    const body = mix(s.ice, RIVER.blue, 0.55);
    const deep = mix(body, RIVER.deep, 0.5);
    const tag = `skRiver${out.defs.length}`;
    out.defs.push(`<clipPath id="${tag}"><path d="${ice.d}"/></clipPath>`);
    const inside = [`<path d="${ice.d}" fill="none" stroke="${deep}" stroke-width="${r1(clamp(w * 0.22, 5, 14))}" opacity="0.28"/>
      <path d="${channel.d}" fill="${deep}" opacity="0.32"/>
      <path d="${ice.d}" fill="none" stroke="#ffffff" stroke-width="${r1(clamp(w * 0.07, 1.6, 4))}" opacity="0.5" transform="translate(${r1(-lip * 0.2)} ${r1(-lip * 0.34)})"/>`];

    // Patches of frost, drawn out along the current.
    let frost = '';
    for (let d = rand() * 60; d < total; d += 26 + rand() * 80) {
      const at = samples[Math.round((d / total) * (samples.length - 1))];
      const off = (rand() - 0.5) * w * 0.6 * girth(at);
      const rx = w * (0.25 + rand() * 0.5);
      const turn = (Math.atan2(at.ty, at.tx) * 180) / Math.PI;
      frost += `<ellipse cx="${r1(at.x + at.nx * off)}" cy="${r1(at.y + at.ny * off)}" rx="${r1(rx)}" ry="${r1(rx * (0.16 + rand() * 0.14))}" transform="rotate(${r1(turn)} ${P(at.x + at.nx * off, at.y + at.ny * off)})"/>`;
    }
    if (frost) inside.push(`<g fill="#ffffff" opacity="0.2">${frost}</g>`);

    // Streaks frozen along the current.
    let streaks = '';
    const lanes = clamp(Math.round(w / 9), 2, 8);
    for (let lane = 0; lane < lanes; lane += 1) {
      const off = ((lane + 0.5) / lanes - 0.5) * w * 0.8;
      let i = Math.floor(rand() * 6);
      while (i < samples.length - 2) {
        const len = 3 + Math.floor(rand() * 9);
        const end = Math.min(samples.length - 1, i + len);
        const drift = (rand() - 0.5) * w * 0.08;
        for (let j = i; j <= end; j += 1) {
          const at = samples[j];
          const side = (off + drift * ((j - i) / len)) * girth(at);
          streaks += `${j === i ? 'M' : 'L'}${P(at.x + at.nx * side, at.y + at.ny * side)}`;
        }
        i = end + 2 + Math.floor(rand() * 8);
      }
    }
    inside.push(`<path d="${streaks}" fill="none" stroke="#ffffff" stroke-width="${r1(clamp(w * 0.03, 0.8, 1.6))}" stroke-linecap="round" stroke-linejoin="round" opacity="0.55"/>`);

    // Cracks run across it, each with a branch or two.
    let cracks = '';
    for (let d = 30 + rand() * 50; d < total - 12; d += 40 + rand() * 90) {
      const at = samples[Math.round((d / total) * (samples.length - 1))];
      const from = (rand() - 0.5) * w * 0.7;
      const reach = w * (0.25 + rand() * 0.45) * (rand() < 0.5 ? -1 : 1);
      let x = at.x + at.nx * from;
      let y = at.y + at.ny * from;
      cracks += `M${P(x, y)}`;
      const kinks = 3 + Math.floor(rand() * 3);
      for (let k = 1; k <= kinks; k += 1) {
        const slip = (rand() - 0.5) * w * 0.3;
        x += (at.nx * reach) / kinks + at.tx * slip;
        y += (at.ny * reach) / kinks + at.ty * slip;
        cracks += `L${P(x, y)}`;
        if (rand() < 0.4) cracks += `l${r1(at.tx * w * 0.14 * (rand() < 0.5 ? -1 : 1))} ${r1(at.ty * w * 0.14 + (rand() - 0.5) * 3)}M${P(x, y)}`;
      }
    }
    if (cracks) {
      inside.push(`<path d="${cracks}" fill="none" stroke="${deep}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.4" transform="translate(0.7 0.9)"/>
        <path d="${cracks}" fill="none" stroke="#ffffff" stroke-width="0.9" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/>`);
    }

    // Drifts slumped over the edge, so the banks are never two clean lines.
    let drifts = '';
    let next = 12 + rand() * 40;
    let side = rand() < 0.5 ? 1 : -1;
    samples.forEach((at, i) => {
      if (at.d < next) return;
      next = at.d + 16 + rand() * 60;
      side = rand() < 0.7 ? -side : side;
      const edge = side > 0 ? ice.left[i] : ice.right[i];
      const rx = (4 + rand() * rand() * (6 + w * 0.3)) * girth(at);
      const ry = rx * (0.4 + rand() * 0.25);
      const turn = (Math.atan2(at.ty, at.tx) * 180) / Math.PI;
      drifts += `<ellipse cx="${r1(edge.x + at.nx * side * ry * 0.2)}" cy="${r1(edge.y + at.ny * side * ry * 0.2)}" rx="${r1(rx)}" ry="${r1(ry)}" transform="rotate(${r1(turn)} ${P(edge.x, edge.y)})"/>`;
    });
    return {
      // Snow heaped along both banks.
      bank: `<path d="${bank.d}" fill="${mix(s.shade, s.cliff, 0.35)}" transform="translate(1.5 2.5)"/><path d="${bank.d}" fill="${env.capSnow}"/>`,
      rim: `<path d="${ice.d}" fill="none" stroke="${deep}" stroke-width="2.2" stroke-linejoin="round"/>`,
      ice: `<path d="${ice.d}" fill="${body}"/>`,
      marks: `<g clip-path="url(#${tag})">${inside.join('')}</g>`,
      drifts: drifts ? `<g fill="${mix(s.shade, s.cliff, 0.3)}" transform="translate(0.8 1.4)">${drifts}</g><g fill="${env.capSnow}">${drifts}</g>` : '',
    };
  }

  const RIVER = { blue: '#3fa9e6', deep: '#12508f' };

  const PLANKS = ['#b98a58', '#a87a4b', '#c79a66', '#9a6c42', '#b48555'];

  /** A boardwalk or bridge laid one board at a time. */
  function boardwalk(feature, env, out) {
    const { s, geo } = env;
    const id = hashStr(feature.id);
    const rand = rng(id ^ Math.imul(s.seed, 40503));
    const points = geo.roundCorners(feature.points, 14 + s.smooth * 50);
    const d = geo.pathD(points);
    const w = Math.max(4, feature.width * s.trailScale);
    const board = clamp(w * 0.36, 2.8, 7);
    const { samples, total } = resample(points, board);
    if (total < 4 || samples.length < 2) return;
    const bridge = feature.style === 'bridge';
    const o = s.outline;
    const round = 'fill="none" stroke-linecap="round" stroke-linejoin="round"';
    const flat = [];
    if (s.shadows > 0) {
      out.shade.push(`<path d="${d}" fill="none" stroke-width="${r1(w + (bridge ? 12 : 4))}" opacity="${r2(s.shadows * (bridge ? 1 : 0.6))}" transform="translate(${bridge ? '4 8' : '2 3'})"/>`);
    }
    flat.push(`<path d="${d}" ${round} stroke="${o > 0 ? s.ink : '#3a2415'}" stroke-width="${r1(w * 0.92 + Math.max(1.6, o * 1.1))}"/>`);
    flat.push(`<path d="${d}" ${round} stroke="#5d3f28" stroke-width="${r1(w * 0.8)}"/>`);
    const byColor = PLANKS.map(() => '');
    let dust = '';
    samples.forEach((at) => {
      const tilt = (rand() - 0.5) * 0.16;
      const cos = Math.cos(tilt);
      const sin = Math.sin(tilt);
      const tx = at.tx * cos - at.ty * sin;
      const ty = at.tx * sin + at.ty * cos;
      const nx = -ty;
      const ny = tx;
      const reach = (w / 2) * (0.93 + rand() * 0.14);
      const slide = (rand() - 0.5) * w * 0.07;
      const half = board * 0.42;
      const cx = at.x + nx * slide;
      const cy = at.y + ny * slide;
      const quad = `M${P(cx - tx * half + nx * reach, cy - ty * half + ny * reach)}L${P(cx + tx * half + nx * reach, cy + ty * half + ny * reach)}L${P(cx + tx * half - nx * reach, cy + ty * half - ny * reach)}L${P(cx - tx * half - nx * reach, cy - ty * half - ny * reach)}Z`;
      byColor[Math.floor(rand() * PLANKS.length)] += quad;
      if (rand() < 0.16) {
        const end = rand() < 0.5 ? 1 : -1;
        dust += `<ellipse cx="${r1(cx + nx * end * reach * 0.8)}" cy="${r1(cy + ny * end * reach * 0.8)}" rx="${r1(board * (0.7 + rand() * 0.9))}" ry="${r1(board * (0.4 + rand() * 0.4))}"/>`;
      }
    });
    byColor.forEach((quads, i) => {
      if (quads) flat.push(`<path d="${quads}" fill="${PLANKS[i]}"/>`);
    });
    if (dust) flat.push(`<g fill="${mix(s.snow, s.shade, 0.12)}" opacity="0.95">${dust}</g>`);
    if (bridge) {
      const rail = (sign) => line(samples.filter((_, i) => i % 3 === 0).map((at) => ({ x: at.x + at.nx * sign * (w / 2 + 1), y: at.y + at.ny * sign * (w / 2 + 1) - 3 })));
      [-1, 1].forEach((sign) => {
        flat.push(`<path d="${rail(sign)}" ${round} stroke="${o > 0 ? s.ink : '#3a2415'}" stroke-width="3.4"/>`);
        flat.push(`<path d="${rail(sign)}" ${round} stroke="#8a623f" stroke-width="1.8"/>`);
      });
    }
    out.flat.push(`<g>${flat.join('')}</g>`);
  }

  /** Lamp stamps: a taller post, each a little different. */
  function lampPosts(drawing, env, out) {
    drawing.features.forEach((f) => {
      if (f.type !== 'stamp' || f.kind !== 'lamp') return;
      const rand = rng(hashStr(f.id) ^ Math.imul(env.s.seed, 40503));
      const sh = env.STAMP_SIZE.lamp[1] * f.scale;
      out.posts.push(lanternPost(f.x, f.y + sh * 0.42, sh * (0.78 + rand() * 0.3), false));
    });
  }

  /** Soft shadows and glows that lie under every trail and boardwalk. */
  function underTrails(out, env) {
    const { s } = env;
    const shade = out.shade.length
      ? `<g fill="${env.shadowInk}" stroke="${env.shadowInk}" stroke-linecap="round" stroke-linejoin="round" opacity="0.34" filter="url(#skArtSoft)">${out.shade.join('')}</g>`
      : '';
    const glow = out.glow.length
      ? `<g fill="${s.glow}" stroke="${s.glow}" stroke-linejoin="round" opacity="0.4" filter="url(#skArtGlowSoft)">${out.glow.join('')}</g>`
      : '';
    return `${shade}${glow}`;
  }

  function poolMarkup(pools) {
    if (!pools.length) return '';
    const dots = (list) => list.map((q) => `<circle cx="${r1(q.x)}" cy="${r1(q.y)}" r="${r1(q.r)}"/>`).join('');
    const warm = pools.filter((q) => !q.aurora);
    const cool = pools.filter((q) => q.aurora);
    return `${warm.length ? `<g fill="url(#skPool)">${dots(warm)}</g>` : ''}${cool.length ? `<g fill="url(#skPoolGlow)">${dots(cool)}</g>` : ''}`;
  }

  /* ------------------------------- open snow ------------------------------ */

  /** Hummocks, wind streaks, half-buried rocks and animal tracks on the open snow. */
  function snowDetail(drawing, ctx, env, block) {
    const { s } = env;
    if (s.drifts <= 0 || !ctx.islands.length) return '';
    const rand = rng(s.seed * 31 + 13);
    const { x0, y0, x1, y1 } = ctx.box;
    const spot = (pad, clear) => {
      for (let tries = 0; tries < 12; tries += 1) {
        const x = x0 + rand() * (x1 - x0);
        const y = y0 + rand() * (y1 - y0);
        if (env.onSnow(ctx, x, y, pad) && !blocked(block, x, y, clear, env)) return { x, y };
      }
      return null;
    };
    const shade = mix(s.shade, s.cliff, 0.3);
    const soft = [];
    const marks = [];
    const lights = [];

    const hummocks = Math.round((s.drifts * ctx.area) / 15000);
    for (let i = 0; i < hummocks; i += 1) {
      const at = spot(24, 10);
      if (!at) continue;
      const rx = 8 + rand() * rand() * 30;
      const ry = rx * span(rand, 0.28, 0.46);
      const tilt = (rand() - 0.5) * 0.5;
      const lop = span(rand, -0.35, 0.35);
      const sag = span(rand, 0.5, 1.25);
      const a = { x: at.x - rx, y: at.y - tilt * rx * 0.3 };
      const b = { x: at.x + rx, y: at.y + tilt * rx * 0.3 };
      const mid = at.x + lop * rx;
      marks.push(`<path d="M${P(a.x, a.y)}Q${P(mid, at.y + ry * sag)} ${P(b.x, b.y)}Q${P(mid, at.y + ry * sag * span(rand, 0.25, 0.5))} ${P(a.x, a.y)}Z"/>`);
      soft.push(`<ellipse cx="${r1(at.x + rx * 0.1)}" cy="${r1(at.y + ry * 0.6)}" rx="${r1(rx * 1.05)}" ry="${r1(ry * 0.8)}"/>`);
      lights.push(`<ellipse cx="${r1(at.x - rx * 0.1)}" cy="${r1(at.y - ry * 0.55)}" rx="${r1(rx * 0.8)}" ry="${r1(ry * 0.7)}"/>`);
      if (rand() < 0.4) {
        const r2x = rx * span(rand, 0.35, 0.6);
        const side = rand() < 0.5 ? -1 : 1;
        const cx = at.x + side * rx * span(rand, 0.9, 1.3);
        const cy = at.y - ry * span(rand, -0.3, 0.5);
        marks.push(`<path d="M${P(cx - r2x, cy)}Q${P(cx, cy + r2x * 0.5)} ${P(cx + r2x, cy)}Q${P(cx, cy + r2x * 0.18)} ${P(cx - r2x, cy)}Z"/>`);
      }
    }

    // Long streaks the wind has combed across the open snow.
    const streaks = Math.round((s.drifts * ctx.area) / 30000);
    const wind = span(rand, -0.22, 0.05);
    for (let i = 0; i < streaks; i += 1) {
      const at = spot(30, 14);
      if (!at) continue;
      const len = 22 + rand() * 70;
      const angle = wind + (rand() - 0.5) * 0.2;
      const dx = Math.cos(angle) * len * 0.5;
      const dy = Math.sin(angle) * len * 0.5;
      const bow = span(rand, -0.14, 0.14) * len;
      const fat = 0.8 + rand() * 1.8;
      const cx = at.x - Math.sin(angle) * bow;
      const cy = at.y + Math.cos(angle) * bow;
      marks.push(`<path d="M${P(at.x - dx, at.y - dy)}Q${P(cx, cy - fat)} ${P(at.x + dx, at.y + dy)}Q${P(cx, cy + fat)} ${P(at.x - dx, at.y - dy)}Z" opacity="0.7"/>`);
    }

    // A few rocks poking through, each wearing a cap of snow.
    const rocks = [];
    const rockCount = Math.round((s.drifts * ctx.area) / 150000);
    for (let i = 0; i < rockCount; i += 1) {
      const at = spot(22, 12);
      if (!at) continue;
      const group = 1 + Math.floor(rand() * 2.4);
      for (let g = 0; g < group; g += 1) {
        const r = (3.5 + rand() * 5.5) * (g ? 0.6 : 1);
        const cx = at.x + (g ? (rand() - 0.5) * 22 : 0);
        const cy = at.y + (g ? rand() * 6 : 0);
        const sides = 5 + Math.floor(rand() * 3);
        const ring = Array.from({ length: sides }, (_, k) => {
          const a = Math.PI + (k / (sides - 1)) * Math.PI;
          const rr = r * span(rand, 0.78, 1.15);
          return { x: cx + Math.cos(a) * rr * 1.25, y: cy + Math.sin(a) * rr * 0.95 };
        });
        const body = poly(ring);
        const stone = mix('#7d8aa0', s.cliffDeep, rand() * 0.4);
        const cap = blob([
          { x: ring[0].x + r * 0.15, y: ring[0].y - r * 0.5 },
          ...ring.slice(1, -1).map((q) => ({ x: q.x, y: q.y - r * 0.12 })),
          { x: ring[sides - 1].x - r * 0.15, y: ring[sides - 1].y - r * 0.55 },
          { x: cx + r * 0.2, y: cy - r * 0.5 },
          { x: cx - r * 0.3, y: cy - r * 0.38 },
        ]);
        rocks.push(`${s.outline > 0 ? `<path d="${body}${cap}" fill="${s.ink}" stroke="${s.ink}" stroke-width="${r1(clamp(r * 0.22, 0.8, Math.max(0.8, s.outline * 0.5)))}" stroke-linejoin="round"/>` : ''}
          <path d="${body}" fill="${stone}"/>
          <path d="${poly([ring[sides - 1], ring[sides - 2], { x: cx + r * 0.2, y: cy - r * 0.3 }, { x: cx + r * 0.4, y: cy }])}" fill="${mix(stone, '#101828', 0.35)}"/>
          <path d="${cap}" fill="${env.capSnow}"/>
          <ellipse cx="${r1(cx)}" cy="${r1(cy + 0.6)}" rx="${r1(r * 1.5)}" ry="${r1(r * 0.36)}" fill="${env.bankSnow}"/>`);
      }
    }

    // Something small has crossed the snow in the night.
    const tracks = [];
    const trackCount = Math.round((s.drifts * ctx.area) / 500000);
    for (let i = 0; i < trackCount; i += 1) {
      const start = spot(30, 16);
      if (!start) continue;
      let heading = rand() * Math.PI * 2;
      const path = [start];
      for (let step = 0; step < 9; step += 1) {
        heading += (rand() - 0.5) * 1.1;
        const last = path[path.length - 1];
        const next = { x: last.x + Math.cos(heading) * 34, y: last.y + Math.sin(heading) * 26 };
        if (!env.onSnow(ctx, next.x, next.y, 18) || blocked(block, next.x, next.y, 8, env)) break;
        path.push(next);
      }
      if (path.length < 4) continue;
      const d = line(path);
      tracks.push(`<path d="${d}" stroke-dasharray="0.1 6.5"/><path d="${d}" stroke-dasharray="0.1 6.5" stroke-dashoffset="3.2" transform="translate(1.8 1.6)"/>`);
    }

    return `<g fill="${s.shade}" opacity="0.45" filter="url(#skArtSoft)">${soft.join('')}</g>
      <g fill="${mix(s.snow, '#ffffff', 0.7)}" opacity="0.6" filter="url(#skArtSoft)">${lights.join('')}</g>
      <g fill="${shade}">${marks.join('')}</g>
      ${tracks.length ? `<g fill="none" stroke="${mix(s.shade, s.cliffDeep, 0.3)}" stroke-width="2" stroke-linecap="round" opacity="0.55">${tracks.join('')}</g>` : ''}
      ${rocks.join('')}`;
  }


  /* ----------------------------- light and shade -------------------------- */

  /** Shadow of something upright, thrown down and to the right of it. */
  function cast(env, x, y, w, h) {
    const reach = h * (0.3 + env.resort * 0.9);
    const tx = x + env.sun.x * reach;
    const ty = y + env.sun.y * reach;
    return `<path d="M${P(x - w * 0.34, y - w * 0.03)}Q${P(lerp(x, tx, 0.5) - w * 0.08, lerp(y, ty, 0.5) - w * 0.2)} ${P(tx, ty)}Q${P(lerp(x, tx, 0.45) + w * 0.28, lerp(y, ty, 0.45) + w * 0.22)} ${P(x + w * 0.32, y + w * 0.14)}Z"/>`;
  }

  /** Shadow of a building: its footprint slid along the light. */
  function castBox(env, x, y, w, h) {
    const reach = h * (0.3 + env.resort * 0.9);
    const dx = env.sun.x * reach;
    const dy = env.sun.y * reach;
    return `<path d="${poly([pt(x - w * 0.5, y - w * 0.06), pt(x + w * 0.62, y - w * 0.16), pt(x + w * 0.62 + dx, y - w * 0.16 + dy), pt(x - w * 0.3 + dx, y + dy), pt(x - w * 0.5, y + w * 0.06)])}"/>`;
  }

  /**
   * Resort trail maps model the snow: warm where the low sun reaches it, blue
   * where it falls away. Broad soft shapes, no edges.
   */
  function snowLight(ctx, env) {
    const { s, resort } = env;
    if (resort <= 0 || !ctx.islands.length) return '';
    const { x0, y0, x1, y1 } = ctx.box;
    const rand = rng(s.seed * 31 + 53);
    const count = Math.max(3, Math.round(ctx.area / 56000));
    const shade = [];
    const light = [];
    for (let i = 0; i < count; i += 1) {
      const cx = x0 + rand() * (x1 - x0);
      const cy = y0 + rand() * (y1 - y0);
      const rx = 70 + rand() * 180;
      const ry = rx * (0.2 + rand() * 0.16);
      const tilt = -26 + rand() * 18;
      shade.push(`<ellipse cx="${r1(cx)}" cy="${r1(cy)}" rx="${r1(rx)}" ry="${r1(ry)}" transform="rotate(${r1(tilt)} ${P(cx, cy)})" opacity="${r2(0.45 + rand() * 0.55)}"/>`);
      light.push(`<ellipse cx="${r1(cx - ry * 0.9)}" cy="${r1(cy - ry * 1.7)}" rx="${r1(rx * 0.8)}" ry="${r1(ry * 0.7)}" transform="rotate(${r1(tilt)} ${P(cx, cy)})"/>`);
    }
    return `<rect x="${r1(x0 - 40)}" y="${r1(y0 - 40)}" width="${r1(x1 - x0 + 80)}" height="${r1(y1 - y0 + 80)}" fill="url(#skSun)" opacity="${r2(resort)}"/>
      <g fill="${mix(s.shade, s.cliffDeep, 0.3)}" opacity="${r2(0.4 * resort)}" filter="url(#skArtRelief)">${shade.join('')}</g>
      <g fill="#fffdf4" opacity="${r2(0.55 * resort)}" filter="url(#skArtRelief)">${light.join('')}</g>`;
  }

  /** Distance pales toward the top of the picture, as it does on a painted panorama. */
  function hazeLayer(env) {
    if (env.resort <= 0) return '';
    const f = env.frame;
    return `<rect x="${f.x0}" y="${f.y0}" width="${f.x1 - f.x0}" height="${r1((f.y1 - f.y0) * 0.5)}" fill="url(#skHaze)" opacity="${r2(env.resort)}"/>`;
  }

  function lightDefs(ctx, env) {
    const { s } = env;
    const f = env.frame;
    const box = ctx.islands.length ? ctx.box : { x0: f.x0, y0: f.y0, x1: f.x1, y1: f.y1 };
    const haze = mix('#eef6fd', s.shade, 0.3);
    return `<linearGradient id="skSun" gradientUnits="userSpaceOnUse" x1="${r1(box.x0)}" y1="${r1(box.y0)}" x2="${r1(box.x1)}" y2="${r1(box.y1)}">
        <stop offset="0" stop-color="#ffefcf" stop-opacity="0.34"/>
        <stop offset="0.45" stop-color="#ffffff" stop-opacity="0"/>
        <stop offset="1" stop-color="${mix(s.cliff, '#5f7fe0', 0.5)}" stop-opacity="0.3"/>
      </linearGradient>
      <linearGradient id="skHaze" gradientUnits="userSpaceOnUse" x1="0" y1="${f.y0}" x2="0" y2="${r1(f.y0 + (f.y1 - f.y0) * 0.5)}">
        <stop offset="0" stop-color="${haze}" stop-opacity="0.6"/>
        <stop offset="1" stop-color="${haze}" stop-opacity="0"/>
      </linearGradient>`;
  }

  /* ------------------------------ surroundings ---------------------------- */

  const WOOD_KINDS = ['spruce', 'spruce', 'spruce', 'fir', 'fir', 'jagged', 'jagged', 'pine'];
  const WOOD_SHAPES = 26;
  const WOOD_TONES = 3;

  /**
   * The trees of the surrounding forest are drawn once each as a handful of
   * shapes, then set out thousands of times at their own size and facing.
   */
  function woodDefs(env) {
    const rand = rng(env.s.seed * 31 + 97);
    const out = [];
    for (let tone = 0; tone < WOOD_TONES; tone += 1) {
      for (let k = 0; k < WOOD_SHAPES; k += 1) {
        const own = rng(Math.floor(rand() * 4294967296));
        let species = env.s.variety > 0 ? pick(own, WOOD_KINDS) : 'spruce';
        if (tone && species === 'pine') species = 'fir';
        const h = species === 'fir' ? 25 : species === 'pine' ? 29 : 31 + own() * 7;
        out.push(`<g id="skWood${tone}_${k}">${treeMarkup({ x: 0, y: 0, w: 24, h, species, rand: own, tone, mass: tone > 0 }, env)}</g>`);
      }
    }
    return out.join('');
  }

  /** How far a point is from the edge of the snow, near enough. */
  function shoreDistance(ctx) {
    const ring = [];
    ctx.islands.forEach((island) => {
      island.pts.forEach((q, i) => {
        if (i % 2 === 0) ring.push(q);
      });
    });
    return (x, y) => {
      let best = Infinity;
      for (let i = 0; i < ring.length; i += 1) {
        const dx = ring[i].x - x;
        const dy = ring[i].y - y;
        const d = dx * dx + dy * dy;
        if (d < best) best = d;
      }
      return Math.sqrt(best);
    };
  }

  const onGround = (ctx, env, x, y) => ctx.islands.some((island) => (
    x >= island.box.x0 && x <= island.box.x1 && y >= island.box.y0 && y <= island.box.y1 && env.geo.pointInPoly(x, y, island.pts)
  ));

  /** Mountains and far shores only appear on resort-style maps with room for them. */
  const hasSkyline = (env) => env.resort > 0 && env.setting !== 'island' && -env.frame.y0 >= 60;

  /** Where the forest stops climbing the mountains behind it. */
  function treeLine(env) {
    const f = env.frame;
    const border = -f.y0;
    if (!hasSkyline(env)) return () => -Infinity;
    const wave = noise1(env.s.seed * 7 + 71);
    return (x) => f.y0 + border * (0.76 + wave(x / 90) * 0.14);
  }

  /** A deep forest on every side of the snow, creeping a little way onto it. */
  function woods(ctx, env, block) {
    const { s } = env;
    const f = env.frame;
    const size = 20 * s.treeSize;
    const dx = size * 0.74;
    const dy = size * 0.5;
    const rand = rng(s.seed * 31 + 101);
    const clump = noise2(s.seed * 7 + 31);
    const creep = s.treeline * 80;
    const shore = shoreDistance(ctx);
    const top = treeLine(env);
    const busy = block.segs.length + block.dots.length + block.areas.length > 0;
    const trees = [];
    let row = 0;
    for (let gy = f.y0 + dy * 0.4; gy < f.y1 + size * 0.6; gy += dy) {
      row += 1;
      for (let gx = f.x0 + (row % 2 ? dx * 0.5 : 0); gx < f.x1 + dx; gx += dx) {
        const x = gx + (rand() - 0.5) * dx * 0.85;
        const y = gy + (rand() - 0.5) * dy * 0.85;
        const roll = rand();
        const shape = Math.floor(rand() * WOOD_SHAPES);
        const wide = rand();
        const high = rand();
        const thin = rand();
        const turned = rand() < 0.5 ? -1 : 1;
        const limit = top(x);
        if (y < limit && roll > Math.max(0, 1 - (limit - y) / 26)) continue;
        const inside = onGround(ctx, env, x, y);
        const edge = ctx.islands.length ? shore(x, y) : 400;
        if (inside) {
          if (edge > creep || roll > Math.pow(1 - edge / Math.max(creep, 1), 0.8)) continue;
          if (blocked(block, x, y - size * 0.3, size * 0.5, env)) continue;
        } else if (busy && blocked(block, x, y - size * 0.3, size * 0.3, env)) {
          continue;
        }
        const far = inside ? 0 : edge;
        const deep = Math.min(0.6, far / 300);
        if (thin > 1 / Math.pow(1 + deep, 1.8)) continue;
        // Stands of big old trees, stretches of younger ones, and the odd glade keep the woods from reading as a pattern.
        const stand = clump(x / 190 + 40, y / 190 + 40);
        if (far > 50 && clump(x / 95 + 80, y / 95 + 80) > 0.74 && roll < 0.8) continue;
        const tone = clamp(Math.round(far / 62 + (roll - 0.5) * 0.7 + (stand - 0.5) * 0.8), 0, WOOD_TONES - 1);
        const grow = (0.72 + wide * 0.36 + stand * 0.62) * (1 + deep) * (size / 24);
        trees.push({
          type: 'wood',
          x,
          y,
          w: 24 * grow,
          h: 32 * grow,
          deep: tone > 0,
          lit: inside || edge < size * 0.7,
          use: `<use href="#skWood${tone}_${shape}" transform="translate(${P(x, y)}) scale(${r2(turned * grow * (0.9 + high * 0.2))} ${r2(grow)})"/>`,
        });
      }
    }
    return trees;
  }

  /** One line of peaks across the top of the picture. */
  function ridgeLine(env, seed, baseY, height, step) {
    const f = env.frame;
    const big = noise1(seed);
    const mid = noise1(seed + 3);
    const fine = noise1(seed + 5);
    const crest = noise1(seed + 9);
    const pts = [];
    for (let x = f.x0 - step; x <= f.x1 + step; x += step) {
      const rolling = big(x / 190) * 0.55 + mid(x / 64) * 0.32 + fine(x / 23) * 0.13;
      const sharp = 1 - Math.abs(2 * crest(x / 150) - 1);
      pts.push({ x, y: baseY - height * (0.22 + 0.78 * (rolling * 0.5 + sharp * 0.5)) });
    }
    const peaks = [];
    for (let i = 2; i < pts.length - 2; i += 1) {
      const q = pts[i];
      if (q.y < pts[i - 1].y && q.y <= pts[i + 1].y && q.y < pts[i - 2].y && q.y < pts[i + 2].y && baseY - q.y > height * 0.55) peaks.push(q);
    }
    return { pts, peaks };
  }

  /** The two ranges across the top of a forest picture, far and near. */
  function ranges(env) {
    if (env.ranges !== undefined) return env.ranges;
    env.ranges = null;
    if (hasSkyline(env) && env.setting === 'forest') {
      const f = env.frame;
      const border = -f.y0;
      const seed = env.s.seed * 7 + 211;
      const farBase = f.y0 + border * 0.62;
      const nearBase = f.y0 + border * 0.9;
      env.ranges = {
        farBase,
        nearBase,
        far: ridgeLine(env, seed, farBase, border * 0.58, 14),
        near: ridgeLine(env, seed + 40, nearBase, border * 0.76, 11),
      };
    }
    return env.ranges;
  }

  /** The low hills of the far bank across the top of a water picture. */
  function bank(env) {
    if (env.bank !== undefined) return env.bank;
    env.bank = null;
    if (hasSkyline(env) && env.setting === 'water') {
      const f = env.frame;
      const border = -f.y0;
      const base = f.y0 + border * 0.5;
      env.bank = { base, hills: ridgeLine(env, env.s.seed * 7 + 301, base, border * 0.4, 12) };
    }
    return env.bank;
  }

  /** The shape of everything from a ridge line down to `floor`. */
  const below = (env, ridge, floor) => `M${P(env.frame.x0 - 20, floor)}${ridge.pts.map((q) => `L${P(q.x, q.y)}`).join('')}L${P(env.frame.x1 + 20, floor)}Z`;

  /** Snowy peaks standing beyond the forest, pale with distance. */
  function mountains(env) {
    const { s } = env;
    const made = ranges(env);
    if (!made) return '';
    const { far, near, nearBase } = made;
    const rand = rng(s.seed * 7 + 211);
    const faces = near.peaks.map((peak) => {
      const drop = nearBase - peak.y;
      const reach = drop * (0.7 + rand() * 0.5);
      return `M${P(peak.x, peak.y)}L${P(peak.x + reach * 0.55, peak.y + drop * 0.62)}L${P(peak.x + reach * 0.7, nearBase + 8)}L${P(peak.x + reach * 0.1, nearBase + 8)}L${P(peak.x + reach * 0.16, peak.y + drop * 0.55)}L${P(peak.x - reach * 0.03, peak.y + drop * 0.3)}Z`;
    }).join('');
    const farFaces = far.peaks.map((peak) => {
      const drop = made.farBase - peak.y;
      return `M${P(peak.x, peak.y)}L${P(peak.x + drop * 0.6, peak.y + drop * 0.8)}L${P(peak.x + drop * 0.1, peak.y + drop * 0.9)}L${P(peak.x + drop * 0.05, peak.y + drop * 0.4)}Z`;
    }).join('');
    const spurs = near.peaks.map((peak) => {
      const drop = nearBase - peak.y;
      return `M${P(peak.x, peak.y)}L${P(peak.x - drop * 0.22, peak.y + drop * 0.34)}L${P(peak.x - drop * 0.3, peak.y + drop * 0.7)}`;
    }).join('');
    const ridge = (range) => `M${range.pts.map((q) => P(q.x, q.y)).join('L')}`;
    const line = mix(s.cliffDeep, s.cliff, 0.3);
    return `<path d="${below(env, far, nearBase)}" fill="${mix(s.shade, s.snow, 0.45)}"/>
      <path d="${farFaces}" fill="${mix(s.shade, s.cliff, 0.5)}" opacity="0.55"/>
      <path d="${ridge(far)}" fill="none" stroke="${line}" stroke-width="1.2" stroke-linejoin="round" opacity="0.45"/>
      <path d="${below(env, near, nearBase + 70)}" fill="url(#skPeak)"/>
      <path d="${faces}" fill="${mix(s.cliff, s.cliffDeep, 0.5)}" opacity="0.5"/>
      <path d="${spurs}" fill="none" stroke="${mix(s.shade, s.cliff, 0.5)}" stroke-width="1.4" stroke-linejoin="round" opacity="0.8"/>
      <path d="${ridge(near)}" fill="none" stroke="${line}" stroke-width="1.6" stroke-linejoin="round" opacity="0.8"/>`;
  }

  /** The dark floor of the forest, paler where it meets the clearing. */
  function forestGround(ctx, env) {
    const { s } = env;
    const f = env.frame;
    const rand = rng(s.seed * 31 + 103);
    const floor = env.floor;
    const patches = [];
    const count = Math.round(((f.x1 - f.x0) * (f.y1 - f.y0)) / 70000);
    for (let i = 0; i < count; i += 1) {
      const rx = 40 + rand() * 110;
      patches.push(`<ellipse cx="${r1(f.x0 + rand() * (f.x1 - f.x0))}" cy="${r1(f.y0 + rand() * (f.y1 - f.y0))}" rx="${r1(rx)}" ry="${r1(rx * (0.35 + rand() * 0.3))}" opacity="${r2(0.3 + rand() * 0.7)}"/>`);
    }
    const shore = ctx.islands.map((island) => `<use href="#${island.id}"/>`).join('');
    return `<rect x="${f.x0}" y="${f.y0}" width="${f.x1 - f.x0}" height="${f.y1 - f.y0}" fill="${floor}"/>
      <g fill="${mix(floor, s.shade, 0.3)}" opacity="0.55" filter="url(#skArtRelief)">${patches.join('')}</g>
      ${mountains(env)}
      <g fill="none" stroke="${mix(s.snow, s.shade, 0.55)}" stroke-width="86" stroke-linejoin="round" opacity="0.55" filter="url(#skArtGlow)">${shore}</g>`;
  }

  /** Low wooded hills on the far bank, for a park that sits in water. */
  function farShore(env) {
    const { s } = env;
    const made = bank(env);
    if (!made) return '';
    const f = env.frame;
    const { base, hills } = made;
    const top = `M${hills.pts.map((q) => P(q.x, q.y)).join('L')}`;
    const wooded = mix(mix(s.cliffDeep, '#1f4b4f', 0.5), s.shade, 0.35);
    return `<path d="${below(env, hills, base + 2)}" fill="${wooded}"/>
      <path d="${top}" fill="none" stroke="${mix(s.snow, s.shade, 0.25)}" stroke-width="4" stroke-linejoin="round" opacity="0.85"/>
      <path d="${top}" fill="none" stroke="${mix(wooded, s.ink, 0.3)}" stroke-width="1.2" stroke-linejoin="round" opacity="0.6" transform="translate(0 -2)"/>
      <path d="M${P(f.x0 - 20, base + 1)}H${f.x1 + 20}" stroke="${mix(s.snow, s.shade, 0.2)}" stroke-width="3" opacity="0.85"/>`;
  }

  /** Cold open water with broken ice drifting along the shore. */
  function waterGround(ctx, env) {
    const { s } = env;
    const f = env.frame;
    const rand = rng(s.seed * 31 + 107);
    const W = f.x1 - f.x0;
    const H = f.y1 - f.y0;
    const shore = ctx.islands.map((island) => `<use href="#${island.id}"/>`).join('');
    const deep = [];
    for (let i = 0; i < Math.round((W * H) / 90000); i += 1) {
      const rx = 60 + rand() * 150;
      deep.push(`<ellipse cx="${r1(f.x0 + rand() * W)}" cy="${r1(f.y0 + rand() * H)}" rx="${r1(rx)}" ry="${r1(rx * (0.25 + rand() * 0.25))}" opacity="${r2(0.3 + rand() * 0.7)}"/>`);
    }
    let waves = '';
    let glints = '';
    for (let i = 0; i < Math.round((W * H) / 2600); i += 1) {
      const x = f.x0 + rand() * W;
      const y = f.y0 + rand() * H;
      const len = 5 + rand() * 13;
      const lift = 1.2 + rand() * 2.2;
      const mark = `M${P(x - len, y)}q${r1(len * 0.5)} ${r1(-lift)} ${r1(len)} 0t${r1(len)} 0`;
      if (rand() < 0.62) waves += mark;
      else glints += mark;
    }
    // Floes gather where the ice shelf breaks off the shore and thin out toward open water.
    let rims = '';
    let tops = '';
    const floe = (x, y, r) => {
      const sides = 6 + Math.floor(rand() * 3);
      const turn = rand() * Math.PI * 2;
      const ring = Array.from({ length: sides }, (_, k) => {
        const a = turn + (k / sides) * Math.PI * 2;
        const rr = r * (0.7 + rand() * 0.45);
        return { x: x + Math.cos(a) * rr, y: y + Math.sin(a) * rr * 0.6 };
      });
      tops += blob(ring);
      rims += blob(ring.map((q) => ({ x: q.x + 0.6, y: q.y + 1.6 + r * 0.09 })));
    };
    if (s.floes > 0) {
      ctx.islands.forEach((island) => {
        island.pts.forEach((q, i) => {
          const roll = rand();
          const out = rand();
          const size = rand();
          if (roll > s.floes * 0.34) return;
          const n = island.norms[i];
          const off = 5 + out * out * (40 + s.floes * 110);
          floe(q.x + n.x * off + (rand() - 0.5) * 14, q.y + n.y * off + (rand() - 0.5) * 14, (4 + size * size * 20) * (1 - out * 0.5));
        });
      });
      for (let i = 0; i < Math.round(((W * H) / 60000) * s.floes); i += 1) floe(f.x0 + rand() * W, f.y0 + rand() * H, 3 + rand() * 9);
    }
    return `<rect x="${f.x0}" y="${f.y0}" width="${W}" height="${H}" fill="url(#skWater)"/>
      <g fill="${mix(env.water, '#081d38', 0.5)}" opacity="0.4" filter="url(#skArtRelief)">${deep.join('')}</g>
      ${farShore(env)}
      <g fill="none" stroke-linejoin="round" filter="url(#skArtGlow)">
        <g stroke="${mix(env.water, s.glow, 0.4)}" stroke-width="150" opacity="0.5">${shore}</g>
        <g stroke="${mix(s.cliff, s.glow, 0.45)}" stroke-width="54" opacity="0.6">${shore}</g>
      </g>
      <path d="${waves}" fill="none" stroke="${mix(env.water, '#ffffff', 0.5)}" stroke-width="1.2" stroke-linecap="round" opacity="0.5"/>
      <path d="${glints}" fill="none" stroke="${mix(env.water, '#061a33', 0.45)}" stroke-width="1.2" stroke-linecap="round" opacity="0.45"/>
      <path d="${rims}" fill="${mix(s.ice, env.water, 0.3)}" stroke="${mix(env.water, s.ink, 0.35)}" stroke-width="0.8" stroke-linejoin="round"/>
      <path d="${tops}" fill="${mix(s.snow, '#ffffff', 0.5)}"/>`;
  }

  /**
   * The picture fades out at its edges like mist. The edge of the frame is a
   * soft, uneven line, never a ruled rectangle.
   */
  function mistDefs(env) {
    const f = env.frame;
    const border = -f.x0;
    const m = border * (0.14 + env.s.edgeMist * 0.3);
    if (m < 2) return { defs: '', mask: '' };
    const whole = `x="${f.x0}" y="${f.y0}" width="${f.x1 - f.x0}" height="${f.y1 - f.y0}"`;
    // A skyline is the picture's top edge, so nothing fades there.
    const top = hasSkyline(env) ? f.y0 - m * 4 : f.y0 + m;
    return {
      mask: 'url(#skMist)',
      defs: `<filter id="skMistEdge" filterUnits="userSpaceOnUse" ${whole}>
          <feTurbulence type="fractalNoise" baseFrequency="0.007" numOctaves="2" seed="${env.s.seed}" result="n"/>
          <feDisplacementMap in="SourceGraphic" in2="n" scale="${r1(m * 0.6)}" xChannelSelector="R" yChannelSelector="G"/>
          <feGaussianBlur stdDeviation="${r1(m * 0.42)}"/>
        </filter>
        <mask id="skMist" maskUnits="userSpaceOnUse" ${whole}>
          <rect x="${r1(f.x0 + m)}" y="${r1(top)}" width="${r1(f.x1 - f.x0 - m * 2)}" height="${r1(f.y1 - m - top)}" rx="${r1(m)}" fill="#ffffff" filter="url(#skMistEdge)"/>
        </mask>`,
    };
  }

  /** Everything below the skyline. Above it the page's own sky shows through. */
  function landDefs(env) {
    const f = env.frame;
    const peaks = ranges(env);
    const hills = bank(env);
    let d = '';
    if (peaks) d = `${below(env, peaks.far, f.y1 + 20)}${below(env, peaks.near, f.y1 + 20)}`;
    else if (hills) d = below(env, hills.hills, f.y1 + 20);
    return d ? { clip: 'url(#skLand)', defs: `<clipPath id="skLand"><path d="${d}"/></clipPath>` } : { clip: '', defs: '' };
  }

  function settingDefs(env) {
    const { s } = env;
    const f = env.frame;
    if (env.setting === 'forest') {
      const border = -f.y0;
      return `${woodDefs(env)}<linearGradient id="skPeak" gradientUnits="userSpaceOnUse" x1="0" y1="${r1(f.y0 + border * 0.14)}" x2="0" y2="${r1(f.y0 + border * 1.05)}">
          <stop offset="0" stop-color="${mix(s.snow, '#ffffff', 0.5)}"/>
          <stop offset="0.45" stop-color="${mix(s.snow, s.shade, 0.6)}"/>
          <stop offset="0.8" stop-color="${mix(s.shade, env.floor, 0.5)}"/>
          <stop offset="1" stop-color="${env.floor}"/>
        </linearGradient>`;
    }
    if (env.setting === 'water') {
      return `<linearGradient id="skWater" gradientUnits="userSpaceOnUse" x1="0" y1="${f.y0}" x2="${r1((f.x1 - f.x0) * 0.2)}" y2="${f.y1}">
          <stop offset="0" stop-color="${mix(env.water, s.shade, 0.3)}"/>
          <stop offset="0.4" stop-color="${env.water}"/>
          <stop offset="1" stop-color="${mix(env.water, '#07182f', 0.45)}"/>
        </linearGradient>`;
    }
    return '';
  }

  /* ---------------------------- park attractions -------------------------- */

  const TUBES = ['#2f7fd8', '#e2483d', '#f2a73b', '#3aa66a', '#8a5ad6', '#22b3c4'];
  const COATS = ['#e2483d', '#f2a73b', '#3d7fd6', '#3aa66a', '#8a5ad6', '#e86aa6', '#22b3c4', '#f2c14e'];
  const FACES = ['#f4d7b5', '#e8b98f', '#c98d62', '#8a5a3c'];
  // The colours of the sleighs in the yard and on the trails, and the horses that pull them.
  const SLEIGH_PAINT = ['#b3342c', '#2f6f4f', '#2f5fae', '#8c2f5a', '#c9862b', '#5b4a9c', '#1f8a8a'];
  const SLEIGH_RUGS = ['#2f6f4f', '#b3342c', '#f2c14e', '#3d7fd6', '#e86aa6'];
  const HORSE_COATS = ['#7a4b2e', '#5a3a26', '#9c6b45', '#3f3a3a', '#c9b9a0'];

  /*
   * Motion. A picture published to guests can carry a list of the things in
   * it that move: flames, smoke, riders on the tubing hill, horses, flags,
   * skaters and the rest. The guest map draws those few things live on top of
   * the still picture, so a bake for guests leaves the still copies of them out.
   * Each item is plain numbers and colours. Motion takes its randomness from
   * seeds of its own, so the still picture is the same with or without it.
   */
  const moving = (id, salt) => rng((Math.imul(id >>> 0, 2654435761) ^ Math.imul(salt, 40503)) >>> 0);
  const round1 = (v) => Math.round(v * 10) / 10;
  /** A path for something to travel along: points about `step` apart, as [x, y] pairs. */
  function track(points, step = 16) {
    if (!points.length) return [];
    const kept = [points[0]];
    let last = points[0];
    for (let i = 1; i < points.length; i += 1) {
      const q = points[i];
      if (Math.hypot(q.x - last.x, q.y - last.y) >= step || i === points.length - 1) {
        kept.push(q);
        last = q;
      }
    }
    return kept.map((q) => [round1(q.x), round1(q.y)]);
  }
  /** Someone in a winter coat, as a moving thing carries them. */
  const person = (rand, size = 6.4 + rand() * 2) => ({ size: round1(size), coat: pick(rand, COATS), hat: pick(rand, COATS), face: pick(rand, FACES) });

  /** A little figure in a winter coat. A few of them give the park its scale and its life. */
  function folk(rand, x, y, more = {}) {
    const size = 6.4 + rand() * 2;
    return { type: 'folk', x, y, w: size * 0.5, h: size, size, lift: 0, coat: pick(rand, COATS), hat: pick(rand, COATS), face: pick(rand, FACES), ...more };
  }

  function folkMarkup(q, env) {
    const ink = env.s.outline > 0 ? env.s.ink : '#2c241f';
    const { x, size } = q;
    const y = (q.at !== undefined ? q.at : q.y) - q.lift;
    const w = size * 0.44;
    const neck = y - size * 0.62;
    const head = size * 0.2;
    const line = r1(clamp(size * 0.09, 0.5, 0.9));
    const carried = q.tube
      ? `<circle cx="${r1(x + w * 0.9)}" cy="${r1(y - size * 0.34)}" r="${r1(size * 0.36)}" fill="${q.tube}" stroke="${ink}" stroke-width="${line}"/><circle cx="${r1(x + w * 0.9)}" cy="${r1(y - size * 0.34)}" r="${r1(size * 0.14)}" fill="${mix(q.tube, '#0a1626', 0.6)}"/>`
      : '';
    const blades = q.skater
      ? `<ellipse cx="${r1(x)}" cy="${r1(y + size * 0.22)}" rx="${r1(w * 0.5)}" ry="${r1(size * 0.16)}" fill="${env.iceDeep}" opacity="0.3"/><path d="M${P(x - w * 0.55, y + 0.6)}h${r1(w * 0.5)}M${P(x + w * 0.1, y + 0.6 - q.skater * 0.8)}h${r1(w * 0.55)}" stroke="${ink}" stroke-width="0.8" stroke-linecap="round"/>`
      : '';
    return `${blades}${carried}<path d="M${P(x - w / 2, y)}L${P(x - w * 0.4, neck)}Q${P(x, neck - size * 0.12)} ${P(x + w * 0.4, neck)}L${P(x + w / 2, y)}Z" fill="${q.coat}" stroke="${ink}" stroke-width="${line}" stroke-linejoin="round"/>
      <circle cx="${r1(x)}" cy="${r1(neck - head * 0.8)}" r="${r1(head)}" fill="${q.face}" stroke="${ink}" stroke-width="${line}"/>
      <path d="M${P(x - head, neck - head * 0.9)}A${r1(head)} ${r1(head)} 0 0 1 ${P(x + head, neck - head * 0.9)}Z" fill="${q.hat}"/>`;
  }

  /**
   * A tubing hill, drawn as one line from the top of the slope to the bottom.
   * It starts narrow at a banner gate and opens out to a wide run-out. Lanes
   * are carved down it over a couple of rollers, between snow berms and a
   * fence hung with bunting. Beside it run the stairs back up, and at the
   * bottom a pen of tubes.
   */
  function tubingHill(feature, env, out) {
    const { s, geo } = env;
    const id = hashStr(feature.id);
    const rand = rng(id ^ Math.imul(s.seed, 40503));
    const w = Math.max(24, feature.width);
    const points = geo.roundCorners(feature.points, 30);
    const { samples, total } = resample(points, 7);
    if (total < 24 || samples.length < 3) return;
    const n = samples.length - 1;
    const lanes = clamp(Math.round(w / 15), 2, 10);
    const ink = s.outline > 0 ? s.ink : mix(s.cliffDeep, s.ink, 0.5);
    const groove = mix(s.shade, s.cliff, 0.5);
    const first = samples[0];
    const last = samples[n];
    // The hill is narrow at the start and opens out toward the run-out.
    const halfAt = (u) => (w / 2) * (0.78 + 0.34 * Math.pow(u, 1.6));
    // A point on the hill: i steps down it, v runs from its left edge (-1) to its right (1).
    const on = (i, v, extra = 0) => {
      const p = samples[i];
      const off = v * halfAt(i / n) + Math.sign(v) * extra;
      return { x: p.x + p.nx * off, y: p.y + p.ny * off };
    };
    const edge = (v, extra = 0) => samples.map((_, i) => on(i, v, extra));
    // The run-out is a rounded bowl past the last lane.
    const bowl = (grow) => {
      const r = halfAt(1) + grow;
      const pts = [];
      for (let k = 1; k < 9; k += 1) {
        const a = (k / 9) * Math.PI;
        const across = Math.cos(a) * r;
        const along = Math.sin(a) * r * 0.95;
        pts.push({ x: last.x + last.nx * across + last.tx * along, y: last.y + last.ny * across + last.ty * along });
      }
      return pts;
    };
    const outline = (grow) => blob([
      ...edge(-1, grow),
      ...bowl(grow).reverse(),
      ...edge(1, grow).reverse(),
      { x: first.x - first.tx * (4 + grow), y: first.y - first.ty * (4 + grow) },
    ]);
    const hill = outline(0);
    const flat = [];

    if (s.shadows > 0) out.shade.push(`<path d="${outline(7)}" opacity="${r2(0.4 + s.shadows * 0.4)}" transform="translate(3 5)"/>`);

    // Snow berms: the banked edges, lumpy where the groomer has pushed them up.
    flat.push(`<path d="${outline(7)}" fill="${mix(s.shade, s.cliff, 0.3)}"/>`);
    let lumps = '';
    [-1, 1].forEach((side) => {
      for (let i = 0; i <= n; i += 1) {
        if (rand() < 0.3) continue;
        const q = on(i, side, 3 + rand() * 5);
        const r = 3.5 + rand() * rand() * 7;
        lumps += `<ellipse cx="${r1(q.x)}" cy="${r1(q.y)}" rx="${r1(r)}" ry="${r1(r * (0.6 + rand() * 0.25))}"/>`;
      }
    });
    bowl(6).forEach((q) => {
      const r = 5 + rand() * 6;
      lumps += `<ellipse cx="${r1(q.x)}" cy="${r1(q.y)}" rx="${r1(r)}" ry="${r1(r * 0.7)}"/>`;
    });
    flat.push(`<g fill="${mix(s.shade, s.cliff, 0.3)}" transform="translate(1.2 2)">${lumps}</g><g fill="${env.capSnow}">${lumps}</g>`);

    // The slope itself, bright at the top and cooler where it flattens out.
    const hue = `skHill${out.defs.length}`;
    out.defs.push(`<linearGradient id="${hue}" gradientUnits="userSpaceOnUse" x1="${r1(first.x)}" y1="${r1(first.y)}" x2="${r1(last.x)}" y2="${r1(last.y)}">
        <stop offset="0" stop-color="#ffffff"/>
        <stop offset="0.55" stop-color="${mix(s.snow, s.shade, 0.3)}"/>
        <stop offset="1" stop-color="${mix(s.snow, s.shade, 0.75)}"/>
      </linearGradient>`);
    flat.push(`<path d="${hill}" fill="url(#${hue})"/>`);

    // Lanes fan out with the hill and sway a little on the way down.
    const phase = Array.from({ length: lanes + 1 }, () => rand() * Math.PI * 2);
    const sway = (i, k) => (Math.sin((i / n) * Math.PI * 1.6 + phase[k]) * 0.07 * (i / n)) / lanes * 2;
    const laneLine = (k, shift) => samples.map((_, i) => on(i, clamp((k / lanes) * 2 - 1 + shift + sway(i, Math.round(k)), -0.97, 0.97)));
    const laneWide = (halfAt(0.5) * 2) / lanes;
    for (let k = 0; k < lanes; k += 1) {
      flat.push(`<path d="${line(laneLine(k + 0.38, 0))}" fill="none" stroke="${groove}" stroke-width="${r1(laneWide * 0.46)}" stroke-linecap="round" opacity="0.26"/>`);
    }
    for (let k = 1; k < lanes; k += 1) {
      flat.push(`<path d="${line(laneLine(k, 0))}" fill="none" stroke="${groove}" stroke-width="${r1(clamp(laneWide * 0.15, 1.3, 2.8))}" stroke-linecap="round"/>
        <path d="${line(laneLine(k, -0.012))}" fill="none" stroke="#ffffff" stroke-width="1" stroke-linecap="round" opacity="0.9"/>`);
    }

    // Rollers: humps across every lane that send the tubes airborne.
    const rollers = [0.3 + rand() * 0.08, 0.52 + rand() * 0.08, 0.74 + rand() * 0.06].slice(0, total > 150 ? 3 : total > 80 ? 2 : 1);
    rollers.forEach((u) => {
      const i = clamp(Math.round(u * n), 1, n - 1);
      const p = samples[i];
      const a = on(i, -0.96);
      const b = on(i, 0.96);
      const bow = (dx) => `M${P(a.x + p.tx * dx, a.y + p.ty * dx)}Q${P((a.x + b.x) / 2 + p.tx * (dx + 5), (a.y + b.y) / 2 + p.ty * (dx + 5))} ${P(b.x + p.tx * dx, b.y + p.ty * dx)}`;
      flat.push(`<path d="${bow(4.5)}" fill="none" stroke="${mix(s.shade, s.cliff, 0.55)}" stroke-width="4.5" stroke-linecap="round" opacity="0.6"/>
        <path d="${bow(0)}" fill="none" stroke="#ffffff" stroke-width="5.5" stroke-linecap="round"/>`);
    });

    // The stairs back up, cut into the snow beside the hill.
    const stairSide = first.nx * -1 + first.ny * -0.3 < 0 ? -1 : 1;
    const stairs = edge(stairSide, 17);
    let treads = '';
    stairs.forEach((q, i) => {
      if (i % 2 || i === 0 || i === n) return;
      const p = samples[i];
      treads += `M${P(q.x - p.nx * 4, q.y - p.ny * 4)}L${P(q.x + p.nx * 4, q.y + p.ny * 4)}`;
    });
    flat.push(`<path d="${line(stairs)}" fill="none" stroke="${mix(s.shade, s.cliff, 0.6)}" stroke-width="11" stroke-linecap="round"/>
      <path d="${line(stairs)}" fill="none" stroke="${mix(s.snow, s.shade, 0.8)}" stroke-width="8.5" stroke-linecap="round"/>
      <path d="${treads}" fill="none" stroke="${mix(s.shade, s.cliffDeep, 0.45)}" stroke-width="1.4" stroke-linecap="round"/>`);

    // A fence down both sides, hung with bunting.
    [-1, 1].forEach((side) => {
      const rail = edge(side, 9);
      const raised = rail.map((q) => ({ x: q.x, y: q.y - 4.5 }));
      const posts = rail.filter((_, i) => i % 3 === 0).map((q) => `M${P(q.x, q.y)}v-6`).join('');
      let flags = '';
      rail.forEach((q, i) => {
        if (i % 3 !== 1 || i >= n) return;
        const next = rail[i + 1];
        flags += `<path d="M${P(q.x, q.y - 4.5)}L${P(next.x, next.y - 4.5)}L${P((q.x + next.x) / 2, (q.y + next.y) / 2 - 0.2)}Z" fill="${PENNANTS[(i + (side > 0 ? 2 : 0)) % PENNANTS.length]}"/>`;
      });
      flat.push(`<path d="${line(raised)}" fill="none" stroke="${ink}" stroke-width="2.4" stroke-linecap="round"/>
        <path d="${posts}" stroke="${ink}" stroke-width="1.6" stroke-linecap="round"/>
        <path d="${line(raised)}" fill="none" stroke="#f7efe2" stroke-width="1.2" stroke-linecap="round"/>
        ${flags}`);
    });

    // Hay bales ring the run-out.
    const turn = (Math.atan2(last.ty, last.tx) * 180) / Math.PI;
    let bales = '';
    bowl(2).forEach((q, i) => {
      if (i === 0 || i === 7) return;
      bales += `<rect x="${r1(q.x - 4.6)}" y="${r1(q.y - 3.2)}" width="9.2" height="6.4" rx="1.6" transform="rotate(${r1(turn + 90 + (i - 3.5) * 22 + (rand() - 0.5) * 16)} ${P(q.x, q.y)})"/>`;
    });
    flat.push(`<g fill="#e3b85a" stroke="${ink}" stroke-width="1">${bales}</g>`);

    // Riders on their way down.
    const tube = (x, y, r, rider) => {
      const color = pick(rand, TUBES);
      return `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}" fill="${color}" stroke="${ink}" stroke-width="${r1(Math.max(0.8, r * 0.22))}"/>
        <circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r * 0.42)}" fill="${rider ? pick(rand, COATS) : mix(color, '#0a1626', 0.6)}"/>`;
    };
    const r = clamp(laneWide * 0.3, 2.6, 5.5);
    let tubes = '';
    for (let k = 0; k < lanes; k += 1) {
      const riders = rand() < 0.75 ? 1 + Math.floor(rand() * 2) : 0;
      const path = laneLine(k + 0.5, 0);
      for (let j = 0; j < riders; j += 1) {
        const i = clamp(Math.floor((0.1 + rand() * 0.85) * n), 1, n);
        const p = samples[i];
        const q = path[i];
        tubes += `<path d="M${P(q.x - p.tx * r * 1.2, q.y - p.ty * r * 1.2)}L${P(q.x - p.tx * r * 4.5, q.y - p.ty * r * 4.5)}" stroke="${groove}" stroke-width="${r1(r * 0.9)}" stroke-linecap="round" opacity="0.5"/>${tube(q.x, q.y, r, true)}`;
        if (rand() < 0.3) tubes += tube(q.x - p.tx * r * 2.1, q.y - p.ty * r * 2.1, r, true);
      }
    }
    if (!env.motion) flat.push(tubes);
    {
      // Riders come down every lane, one after another, and coast out into the bowl.
      const go = moving(id, 3);
      const dur = clamp(total / 55, 3.5, 10);
      for (let k = 0; k < lanes; k += 1) {
        const path = laneLine(k + 0.5, 0);
        const end = path[n];
        const coast = halfAt(1) * (0.35 + go() * 0.3);
        path.push({ x: end.x + last.tx * coast, y: end.y + last.ty * coast });
        const pts = track(path, 18);
        const riders = 1 + Math.floor(go() * 2);
        for (let j = 0; j < riders; j += 1) {
          out.motion.push({ k: 'tube', pts, r: round1(r), c: pick(go, TUBES), coat: pick(go, COATS), dur: round1(dur * (0.85 + go() * 0.3)), wait: round1(go() * 2.5), at: round1((j / riders + go() * 0.3) % 1) });
        }
      }
    }

    // A pen of spare tubes by the foot of the stairs.
    const foot = stairs[n];
    const pen = { x: foot.x + last.tx * 16 + last.nx * stairSide * 8, y: foot.y + last.ty * 16 + last.ny * stairSide * 8 };
    let stack = '';
    for (let j = 0; j < 7 + Math.floor(rand() * 5); j += 1) {
      const px = pen.x + (rand() - 0.5) * 20;
      const py = pen.y + (rand() - 0.5) * 12;
      const high = 1 + Math.floor(rand() * 3);
      for (let t = 0; t < high; t += 1) stack += tube(px, py - t * 2.6, r + 0.6, false);
    }
    flat.push(`<ellipse cx="${r1(pen.x)}" cy="${r1(pen.y + 1)}" rx="17" ry="10.5" fill="${mix(s.snow, s.shade, 0.5)}"/>
      <ellipse cx="${r1(pen.x)}" cy="${r1(pen.y + 1)}" rx="17" ry="10.5" fill="none" stroke="${ink}" stroke-width="1.6" stroke-dasharray="1.6 5" stroke-linecap="round"/>
      ${stack}`);
    out.flat.push(`<g>${flat.join('')}</g>`);

    // The start gate, a queue at the top, climbers on the stairs, and lights for after dark.
    out.posts.push({ type: 'gate', x: first.x, y: first.y + Math.abs(first.nx) * w * 0.12, w, h: 20, at: first, span: halfAt(0) * 2, color: pick(rand, ['#e2483d', '#3d7fd6', '#f2a73b']) });
    for (let j = 0; j < 3 + Math.floor(rand() * 3); j += 1) {
      const back = 6 + rand() * 12;
      const across = (rand() - 0.5) * halfAt(0) * 1.6;
      out.posts.push(folk(rand, first.x - first.tx * back + first.nx * across, first.y - first.ty * back + first.ny * across, { tube: rand() < 0.7 ? pick(rand, TUBES) : null }));
    }
    const climbers = clamp(Math.round(total / 55), 1, 6);
    for (let j = 0; j < climbers; j += 1) {
      const q = stairs[clamp(Math.floor((0.12 + rand() * 0.8) * n), 1, n - 1)];
      const climber = folk(rand, q.x + (rand() - 0.5) * 3, q.y + 1.5, { tube: pick(rand, TUBES) });
      if (!env.motion) out.posts.push(climber);
    }
    {
      // People walk back up the stairs with their tubes, bottom to top, then join the queue.
      const go = moving(id, 5);
      const up = stairs.slice().reverse().map((q) => ({ x: q.x, y: q.y + 1.5 }));
      const pts = track(up, 14);
      const count = climbers + 1;
      for (let j = 0; j < count; j += 1) {
        out.motion.push({ k: 'walk', pts, loop: 1, tube: pick(go, TUBES), dur: round1(clamp(total / 13, 8, 40)), at: round1((j / count + go() * 0.1) % 1), ...person(go) });
      }
    }
    [[2, -stairSide, 20], [n - 2, stairSide, 20]].forEach(([i, side, off]) => {
      const q = on(clamp(i, 0, n), side, off);
      if (!env.onSnow(env.ctx, q.x, q.y, 4)) return;
      out.posts.push(lanternPost(q.x, q.y, 17, false));
      out.pools.push({ x: q.x, y: q.y - 2, r: 36, aurora: false });
    });
  }

  /** The start gate across the top of a tubing hill. */
  function gateMarkup(gate, env) {
    const { s } = env;
    const { at, span } = gate;
    const ink = s.outline > 0 ? s.ink : mix(s.cliffDeep, s.ink, 0.5);
    const a = { x: at.x + at.nx * (span / 2 + 3), y: at.y + at.ny * (span / 2 + 3) };
    const b = { x: at.x - at.nx * (span / 2 + 3), y: at.y - at.ny * (span / 2 + 3) };
    const rise = clamp(span * 0.24, 13, 26);
    const deck = poly([pt(a.x - at.tx * 14, a.y - at.ty * 14), pt(b.x - at.tx * 14, b.y - at.ty * 14), pt(b.x + at.tx * 3, b.y + at.ty * 3), pt(a.x + at.tx * 3, a.y + at.ty * 3)]);
    let boards = '';
    for (let k = 1; k < 6; k += 1) {
      const m = between(a, b, k / 6);
      boards += `M${P(m.x - at.tx * 14, m.y - at.ty * 14)}L${P(m.x + at.tx * 3, m.y + at.ty * 3)}`;
    }
    const banner = `M${P(a.x, a.y - rise)}Q${P((a.x + b.x) / 2, (a.y + b.y) / 2 - rise + 3.5)} ${P(b.x, b.y - rise)}L${P(b.x, b.y - rise + 5.5)}Q${P((a.x + b.x) / 2, (a.y + b.y) / 2 - rise + 9)} ${P(a.x, a.y - rise + 5.5)}Z`;
    const cap = (q) => `<ellipse cx="${r1(q.x)}" cy="${r1(q.y - rise - 3)}" rx="2.6" ry="1.7" fill="${env.capSnow}" stroke="${ink}" stroke-width="0.7"/>`;
    return `<path d="${deck}" fill="#b98a58" stroke="${ink}" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="${boards}" stroke="#7d5434" stroke-width="0.8" opacity="0.6"/>
      <path d="M${P(a.x, a.y)}V${r1(a.y - rise - 2)}M${P(b.x, b.y)}V${r1(b.y - rise - 2)}" stroke="${ink}" stroke-width="3.4" stroke-linecap="round"/>
      <path d="M${P(a.x, a.y)}V${r1(a.y - rise - 2)}M${P(b.x, b.y)}V${r1(b.y - rise - 2)}" stroke="#8a623f" stroke-width="1.8" stroke-linecap="round"/>
      <path d="${banner}" fill="${gate.color}" stroke="${ink}" stroke-width="1.1" stroke-linejoin="round"/>
      <path d="M${P(lerp(a.x, b.x, 0.2), lerp(a.y, b.y, 0.2) - rise + 4.4)}Q${P((a.x + b.x) / 2, (a.y + b.y) / 2 - rise + 6.6)} ${P(lerp(a.x, b.x, 0.8), lerp(a.y, b.y, 0.8) - rise + 4.4)}" fill="none" stroke="#ffffff" stroke-width="1.2" stroke-linecap="round" opacity="0.85"/>
      ${cap(a)}${cap(b)}`;
  }

  /** A horse and sleigh waiting at the station. Rotation past a quarter turn faces it left. */
  function sleighs(drawing, env, out) {
    drawing.features.forEach((f) => {
      if (f.type !== 'stamp' || f.kind !== 'sleigh') return;
      const rand = rng(hashStr(f.id) ^ Math.imul(env.s.seed, 40503));
      const [sw, sh] = env.STAMP_SIZE.sleigh.map((v) => v * f.scale);
      const turn = ((f.rotation % 360) + 360) % 360;
      out.posts.push({
        type: 'sleigh',
        x: f.x,
        y: f.y + sh * 0.42,
        w: sw,
        h: sh,
        u: sw / 120,
        left: turn > 90 && turn < 270,
        horse: true,
        coat: pick(rand, ['#7a4b2e', '#5a3a26', '#9c6b45', '#3f3a3a', '#c9b9a0']),
        paint: pick(rand, ['#b3342c', '#2f6f4f', '#2f5fae', '#8c2f5a']),
        rug: pick(rand, ['#2f6f4f', '#b3342c', '#f2c14e', '#3d7fd6']),
      });
    });
  }

  function sleighMarkup(item, env) {
    const { s } = env;
    const { u } = item;
    const horsed = item.horse !== false;
    const ink = s.outline > 0 ? s.ink : '#2c241f';
    const dark = mix(item.coat, '#150d08', 0.55);
    // A sleigh parked on its own sits centred on its spot.
    const shift = horsed ? 0 : 27;
    const q = (x, y) => P((x + shift) * u, y * u);
    const body = `M${q(-50, -7)}Q${q(-55, -27)} ${q(-41, -29)}L${q(-37, -17)}L${q(-14, -17)}Q${q(-7, -19)} ${q(-4, -31)}L${q(1, -29)}Q${q(-1, -12)} ${q(-9, -7)}Z`;
    const runner = `M${q(-54, -1)}L${q(-6, -1)}Q${q(6, -1)} ${q(5, -13)}`;
    const struts = `M${q(-40, -7)}L${q(-42, -1)}M${q(-16, -7)}L${q(-14, -1)}`;
    const horse = `M${q(13, -30)}Q${q(27, -35)} ${q(40, -30)}L${q(47, -44)}Q${q(52, -50)} ${q(57, -46)}L${q(61, -39)}Q${q(58, -35)} ${q(53, -38)}L${q(46, -24)}Q${q(45, -13)} ${q(40, -14)}Q${q(27, -10)} ${q(15, -14)}Q${q(10, -21)} ${q(13, -30)}Z`;
    const legs = `M${q(18, -15)}L${q(15, -1)}M${q(23, -14)}L${q(25, -1)}M${q(37, -14)}L${q(34, -1)}M${q(42, -15)}L${q(45, -1)}`;
    const shaft = `M${q(-4, -15)}L${q(15, -22)}`;
    const weight = r1(clamp(u * 2.2, 0.8, Math.max(1, s.outline * 0.6)));
    // In a bake for guests the horse is drawn live, so only the shafts stay in the picture.
    const live = horsed && env.motion;
    const silhouette = s.outline > 0
      ? `<path d="${body}${horsed && !live ? horse : ''}" fill="${ink}" stroke="${ink}" stroke-width="${weight}" stroke-linejoin="round"/>
        <path d="${horsed ? (live ? shaft : legs + shaft) : ''}${runner}${struts}" fill="none" stroke="${ink}" stroke-width="${r1(u * 2.6 + weight)}" stroke-linecap="round"/>`
      : '';
    const sleigh = `<path d="${struts}" stroke="#c9a04a" stroke-width="${r1(u * 1.6)}" stroke-linecap="round"/>
      <path d="${runner}" fill="none" stroke="#c9a04a" stroke-width="${r1(u * 2.2)}" stroke-linecap="round"/>
      <path d="${body}" fill="${item.paint}"/>
      <path d="M${q(-48, -12)}L${q(-10, -12)}" stroke="#f2d27a" stroke-width="${r1(u * 1.6)}" stroke-linecap="round"/>
      <path d="M${q(-36, -17)}Q${q(-25, -24)} ${q(-15, -17)}Z" fill="${item.rug}"/>`;
    const animal = live
      ? `<path d="${shaft}" stroke="${dark}" stroke-width="${r1(u * 1.5)}" stroke-linecap="round"/>`
      : horsed
      ? `<path d="${shaft}" stroke="${dark}" stroke-width="${r1(u * 1.5)}" stroke-linecap="round"/>
      <path d="${legs}" fill="none" stroke="${dark}" stroke-width="${r1(u * 2.6)}" stroke-linecap="round"/>
      <path d="${horse}" fill="${item.coat}"/>
      <path d="M${q(13, -29)}Q${q(5, -24)} ${q(7, -12)}" fill="none" stroke="${dark}" stroke-width="${r1(u * 2.4)}" stroke-linecap="round"/>
      <path d="M${q(41, -31)}L${q(48, -45)}" stroke="${dark}" stroke-width="${r1(u * 2.6)}" stroke-linecap="round"/>
      <path d="M${q(22, -32)}Q${q(27, -36)} ${q(34, -31)}L${q(35, -20)}Q${q(28, -16)} ${q(21, -20)}Z" fill="${item.rug}"/>
      <path d="M${q(41, -29)}L${q(45, -17)}" stroke="#b3342c" stroke-width="${r1(u * 2)}" stroke-linecap="round"/>
      <circle cx="${r1(56 * u)}" cy="${r1(-44 * u)}" r="${r1(Math.max(0.5, u * 1.1))}" fill="${ink}"/>`
      : '';
    const span = horsed ? (live ? 30 : 62) : 30;
    return `<g transform="translate(${P(item.x, item.y)})${item.left ? ' scale(-1 1)' : ''}">
      ${silhouette}${sleigh}${animal}
      <ellipse cx="0" cy="${r1(u)}" rx="${r1(span * u)}" ry="${r1(4 * u)}" fill="${env.bankSnow}"/>
    </g>`;
  }

  /** A fire pit ringed with stones, with log benches pulled up around it. */
  function firePits(drawing, env, out) {
    drawing.features.forEach((f) => {
      if (f.type !== 'stamp' || f.kind !== 'firepit') return;
      const rand = rng(hashStr(f.id) ^ Math.imul(env.s.seed, 40503));
      const [sw, sh] = env.STAMP_SIZE.firepit.map((v) => v * f.scale);
      const y = f.y + sh * 0.3;
      out.posts.push({ type: 'fire', x: f.x, y, w: sw, h: sh, r: sw * 0.3, rand });
      out.motion.push({ k: 'fire', x: round1(f.x), y: round1(y), r: round1(sw * 0.3) });
      out.pools.push({ x: f.x, y: y - sw * 0.05, r: sw * 1.5, aurora: false });
    });
  }

  function fireMarkup(item, env) {
    const { s } = env;
    const { x, y, r, rand } = item;
    const ink = s.outline > 0 ? s.ink : '#2c241f';
    const line = r1(clamp(r * 0.12, 0.7, 1.4));
    let benches = '';
    const seats = 2 + Math.floor(rand() * 2);
    const start = rand() * Math.PI * 2;
    for (let i = 0; i < seats; i += 1) {
      const a = start + (i / seats) * Math.PI * 2 + (rand() - 0.5) * 0.5;
      const bx = x + Math.cos(a) * r * 2.5;
      const by = y + Math.sin(a) * r * 1.5;
      const tx = -Math.sin(a) * r * 0.95;
      const ty = Math.cos(a) * r * 0.57;
      benches += `<path d="M${P(bx - tx, by - ty)}L${P(bx + tx, by + ty)}" stroke="${ink}" stroke-width="${r1(r * 0.5 + line * 2)}" stroke-linecap="round"/>
        <path d="M${P(bx - tx, by - ty)}L${P(bx + tx, by + ty)}" stroke="#8a623f" stroke-width="${r1(r * 0.5)}" stroke-linecap="round"/>
        <path d="M${P(bx - tx * 0.7, by - ty * 0.7 - r * 0.14)}L${P(bx + tx * 0.5, by + ty * 0.5 - r * 0.14)}" stroke="${env.capSnow}" stroke-width="${r1(r * 0.2)}" stroke-linecap="round"/>`;
    }
    let stones = '';
    const count = 8 + Math.floor(rand() * 3);
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2;
      stones += `<ellipse cx="${r1(x + Math.cos(a) * r)}" cy="${r1(y + Math.sin(a) * r * 0.55)}" rx="${r1(r * (0.24 + rand() * 0.1))}" ry="${r1(r * (0.18 + rand() * 0.06))}" fill="${mix('#8d95a6', '#5a6172', rand())}" stroke="${ink}" stroke-width="${line}"/>`;
    }
    const flame = (dx, tall, fill) => `<path d="M${P(x + dx - r * 0.3, y - r * 0.1)}Q${P(x + dx - r * 0.42, y - tall * 0.5)} ${P(x + dx + r * 0.06, y - tall)}Q${P(x + dx + r * 0.46, y - tall * 0.45)} ${P(x + dx + r * 0.3, y - r * 0.1)}Z" fill="${fill}"/>`;
    return `${benches}
      <ellipse cx="${r1(x)}" cy="${r1(y)}" rx="${r1(r * 0.86)}" ry="${r1(r * 0.48)}" fill="#3a2a22"/>
      <path d="M${P(x - r * 0.6, y + r * 0.1)}L${P(x + r * 0.5, y - r * 0.2)}M${P(x - r * 0.45, y - r * 0.2)}L${P(x + r * 0.6, y + r * 0.12)}" stroke="#6b4a34" stroke-width="${r1(r * 0.24)}" stroke-linecap="round"/>
      ${env.motion ? '' : `${flame(-r * 0.22, r * 1.25, '#f0732e')}${flame(r * 0.2, r * 1.6, '#f0732e')}${flame(0, r * 1.15, '#ffc94d')}${flame(r * 0.12, r * 0.7, '#fff3b0')}`}
      ${stones}`;
  }

  /**
   * An ice fountain: a tiered column of ice in a round basin, throwing water
   * up and out in arcs, and lit from below in the castle's colours. The ice
   * is the castle's own, so it takes the same rough outlines and icicles.
   */
  function fountains(drawing, env, out) {
    const { s } = env;
    drawing.features.forEach((f) => {
      if (f.type !== 'stamp' || f.kind !== 'fountain') return;
      const rand = rng(hashStr(f.id) ^ Math.imul(s.seed, 40503));
      const [sw, sh] = env.STAMP_SIZE.fountain.map((v) => v * f.scale);
      const R = sw * 0.46;
      const x = f.x;
      const y = f.y + sh * 0.2;
      const tint = env.light.index(x, y);
      const color = env.light.lit ? env.light.colors[tint] : s.glow;
      // The water is a strong blue of its own, so the fountain reads against pale ice.
      const water = mix(SHOW.water, s.cliffDeep, 0.12);
      const ink = showInk(env);
      const line = r1(clamp(R * 0.07, 1, 2.2));

      // The basin: a pool of bright water inside a rim of ice, on a patch of warm light.
      out.pools.push({ x, y, r: R * 2.3, aurora: false });
      if (s.shadows > 0) out.shade.push(`<ellipse cx="${r1(x + R * 0.12)}" cy="${r1(y + R * 0.16)}" rx="${r1(R * 1.12)}" ry="${r1(R * SQUASH * 1.12)}" opacity="0.8"/>`);
      let ripples = '';
      [0.36, 0.56, 0.76].forEach((k) => {
        ripples += `<ellipse cx="${r1(x)}" cy="${r1(y)}" rx="${r1(R * k)}" ry="${r1(R * k * SQUASH)}"/>`;
      });
      out.flat.push(`<g>
        <ellipse cx="${r1(x)}" cy="${r1(y)}" rx="${r1(R * 1.2)}" ry="${r1(R * SQUASH * 1.22)}" fill="${ink}"/>
        <ellipse cx="${r1(x)}" cy="${r1(y)}" rx="${r1(R * 0.98)}" ry="${r1(R * SQUASH * 0.98)}" fill="${mix(water, SHOW.deep, 0.55)}"/>
        <ellipse cx="${r1(x)}" cy="${r1(y)}" rx="${r1(R * 0.9)}" ry="${r1(R * SQUASH * 0.9)}" fill="${water}"/>
        <ellipse cx="${r1(x - R * 0.12)}" cy="${r1(y - R * 0.1)}" rx="${r1(R * 0.55)}" ry="${r1(R * SQUASH * 0.5)}" fill="#ffffff" opacity="0.28"/>
        <g fill="none" stroke="#ffffff" stroke-width="${r1(clamp(R * 0.04, 0.6, 1.4))}" opacity="0.7">${ripples}</g>
      </g>`);
      // The rim is a ring of small lumps, low enough to see the water over.
      const lumps = clamp(Math.round(R), 10, 24);
      const turn = rand() * Math.PI * 2;
      for (let i = 0; i < lumps; i += 1) {
        const a = turn + (i / lumps) * Math.PI * 2 + (rand() - 0.5) * 0.2;
        out.ice.push(drum(rand, x + Math.cos(a) * R, y + Math.sin(a) * R * SQUASH, R * (0.11 + rand() * 0.07), clamp(R * (0.09 + rand() * 0.08), 1.6, 6), env, { ink, inkWidth: r1(line * 0.7), deepen: 0.12 }));
      }

      // The column the water climbs: two tiers that widen at the top, so they drip.
      const tall = sh * 0.36 * Math.pow(s.castleHeight, 0.5);
      const column = turret(rand, x, y, R * 0.27, tall, env, { tiers: 2, flare: 0.3 + rand() * 0.15, feet: 0 });
      const crown = column.find((piece) => piece.top);
      crown.top = false;
      crown.ring = false;
      column.forEach((piece) => Object.assign(piece, { ink, inkWidth: line, deepen: 0.2 }));
      out.ice.push(...column);
      const peak = crown.peak;

      // Water thrown up and out. The arcs that fall behind the column are painted before it.
      const jets = 7 + Math.floor(rand() * 4);
      const arcs = [];
      for (let i = 0; i < jets; i += 1) {
        const a = turn + (i / jets) * Math.PI * 2 + (rand() - 0.5) * 0.3;
        const reach = R * (0.58 + rand() * 0.22);
        arcs.push({
          a,
          to: { x: x + Math.cos(a) * reach, y: y + Math.sin(a) * reach * SQUASH },
          rise: tall * (0.45 + rand() * 0.4),
          drops: [0.55 + rand() * 0.15, 0.75 + rand() * 0.15],
        });
      }
      const spray = { x, cy: y, peak, plume: tall * (1 + rand() * 0.35), R, water, ink, line, swell: tall * 0.62 };
      out.motion.push({ k: 'fountain', x: round1(x), y: round1(y), peak: round1(peak), R: round1(R), plume: round1(spray.plume), c: water, arcs: arcs.map((arc) => [round1(arc.to.x), round1(arc.to.y), round1(arc.rise)]) });
      out.posts.push({ type: 'fountain', y: y - 0.5, w: R * 2, h: tall * 2, ...spray, arcs: arcs.filter((arc) => Math.sin(arc.a) < 0), back: true });
      out.posts.push({ type: 'fountain', y: y + R * SQUASH * 1.3, w: R * 2, h: tall * 2, ...spray, arcs: arcs.filter((arc) => Math.sin(arc.a) >= 0), back: false });
      if (env.light.lit && s.castleGlow > 0) out.sparks.push({ x, y: y - tall * 0.4, r: R * 1.5, color });
    });
  }

  // Showpieces (the fountain and the throne) carry strong colour and an outline
  // of their own, so they can be picked out from the castle at a glance.
  const SHOW = { water: '#1aa7ec', deep: '#0b3f7a', gold: '#f4b62c', goldLight: '#ffe58a', goldDark: '#a86a12', red: '#cf2b40', redDark: '#8d1728' };
  const showInk = (env) => (env.s.outline > 0 ? env.s.ink : mix(env.s.cliffDeep, env.s.ink, 0.6));

  // How far out a jet of water travels before it turns over and falls.
  const ARC_OUT = 0.78;

  function fountainMarkup(item) {
    const { x, peak, R } = item;
    const thin = r1(clamp(R * 0.05, 0.7, 1.8));
    const mid = (arc, t) => {
      // A point along the arc: up and out from the crown, then down into the basin.
      const cx = lerp(x, arc.to.x, ARC_OUT);
      const cy = peak - arc.rise;
      const u = 1 - t;
      return { x: u * u * x + 2 * u * t * cx + t * t * arc.to.x, y: u * u * peak + 2 * u * t * cy + t * t * arc.to.y };
    };
    let streams = '';
    let drops = '';
    let rings = '';
    item.arcs.forEach((arc) => {
      streams += `M${P(x, peak)}Q${P(lerp(x, arc.to.x, ARC_OUT), peak - arc.rise)} ${P(arc.to.x, arc.to.y)}`;
      arc.drops.forEach((t) => {
        const q = mid(arc, t);
        drops += `<circle cx="${r1(q.x + thin)}" cy="${r1(q.y - thin)}" r="${r1(thin * 0.8)}"/>`;
      });
      rings += `<ellipse cx="${r1(arc.to.x)}" cy="${r1(arc.to.y)}" rx="${r1(R * 0.11)}" ry="${r1(R * 0.06)}"/>`;
    });
    const out = [];
    const dark = mix(item.water, SHOW.deep, 0.75);
    if (!item.back) {
      // A veil of falling water gives the fountain a body of colour, not just lines.
      const reach = R * 0.74;
      const over = item.peak - item.swell;
      out.push(`<path d="M${P(x, peak)}Q${P(x - reach * ARC_OUT, over)} ${P(x - reach, item.cy)}A${r1(reach)} ${r1(reach * SQUASH)} 0 0 0 ${P(x + reach, item.cy)}Q${P(x + reach * ARC_OUT, over)} ${P(x, peak)}Z" fill="${item.water}" opacity="0.34"/>`);
    }
    if (streams) {
      out.push(`<path d="${streams}" fill="none" stroke="${dark}" stroke-width="${r1(thin * 5)}" stroke-linecap="round"/>
        <path d="${streams}" fill="none" stroke="${item.water}" stroke-width="${r1(thin * 3.4)}" stroke-linecap="round"/>
        <path d="${streams}" fill="none" stroke="#ffffff" stroke-width="${r1(thin * 0.95)}" stroke-linecap="round" opacity="0.95"/>
        <g fill="#ffffff" stroke="${dark}" stroke-width="${r1(thin * 0.4)}">${drops}</g>
        <g fill="none" stroke="#ffffff" stroke-width="${r1(thin * 0.8)}" opacity="0.9">${rings}</g>`);
    }
    if (!item.back) {
      // The plume straight up from the crown, painted last so it stands in front of everything.
      const w = R * 0.13;
      const tip = peak - item.plume;
      const plume = `M${P(x - w, peak)}Q${P(x - w * 1.5, lerp(peak, tip, 0.6))} ${P(x, tip)}Q${P(x + w * 1.5, lerp(peak, tip, 0.6))} ${P(x + w, peak)}Z`;
      // A gold bowl at the head of the column, where the water comes up.
      const bowl = R * 0.36;
      const rim = r1(clamp(item.line * 0.5, 0.5, 1));
      out.push(`<path d="M${P(x - bowl, peak)}Q${P(x - bowl * 0.5, peak + bowl * 0.95)} ${P(x, peak + bowl * 0.95)}Q${P(x + bowl * 0.5, peak + bowl * 0.95)} ${P(x + bowl, peak)}Z" fill="${SHOW.gold}" stroke="${item.ink}" stroke-width="${rim}" stroke-linejoin="round"/>
        <path d="M${P(x - bowl * 0.7, peak + bowl * 0.5)}Q${P(x, peak + bowl * 0.95)} ${P(x + bowl * 0.7, peak + bowl * 0.5)}" fill="none" stroke="${SHOW.goldDark}" stroke-width="${r1(bowl * 0.16)}" stroke-linecap="round"/>
        <ellipse cx="${r1(x)}" cy="${r1(peak)}" rx="${r1(bowl)}" ry="${r1(bowl * 0.34)}" fill="${SHOW.goldLight}" stroke="${item.ink}" stroke-width="${rim}"/>
        <ellipse cx="${r1(x)}" cy="${r1(peak)}" rx="${r1(bowl * 0.68)}" ry="${r1(bowl * 0.2)}" fill="${item.water}"/>`);
      out.push(`<path d="${plume}" fill="${item.water}" stroke="${dark}" stroke-width="${r1(thin * 0.9)}" stroke-linejoin="round"/>
        <path d="M${P(x, peak)}L${P(x, tip + item.plume * 0.12)}" stroke="#ffffff" stroke-width="${r1(w * 0.9)}" stroke-linecap="round"/>
        <g fill="#ffffff"><circle cx="${r1(x - w * 1.6)}" cy="${r1(tip + item.plume * 0.2)}" r="${r1(thin * 0.8)}"/><circle cx="${r1(x + w * 1.9)}" cy="${r1(tip + item.plume * 0.34)}" r="${r1(thin * 0.7)}"/><circle cx="${r1(x + w * 0.4)}" cy="${r1(tip - thin * 1.6)}" r="${r1(thin * 0.7)}"/></g>`);
    }
    return out.join('');
  }

  /** The points over one rounded finial, from just inside its left foot to just inside its right. */
  function finial(rand, cx, foot, half, tall, env) {
    const pts = [];
    for (let k = 1; k < 6; k += 1) {
      const a = Math.PI - (k / 6) * Math.PI;
      const swell = 1 + (rand() - 0.5) * 0.22 * env.rough;
      pts.push({ x: cx + half * 0.94 * Math.cos(a), y: foot - tall * Math.pow(Math.sin(a), 0.75) * swell, sharp: rand() < 0.12 * env.rough });
    }
    return pts;
  }

  /**
   * An ice throne: the photo spot. A tall back that widens to a crown of three
   * rounded finials, a seat between two arms, all on a low platform with a
   * step. It is carved from the castle's ice, so it shares its lights, its
   * snow and its outline, and always faces the viewer.
   */
  function thrones(drawing, env, out) {
    const { s } = env;
    drawing.features.forEach((f) => {
      if (f.type !== 'stamp' || f.kind !== 'throne') return;
      const rand = rng(hashStr(f.id) ^ Math.imul(s.seed, 40503));
      const [u, sh] = env.STAMP_SIZE.throne.map((v) => v * f.scale);
      const x = f.x;
      const cy = f.y + sh * 0.2;
      const tint = env.light.index(x, cy);
      const color = env.light.lit ? env.light.colors[tint] : s.glow;

      const ink = showInk(env);
      const line = r1(clamp(u * 0.035, 1, 2.2));

      // The platform, and a step up to it at the front, on a patch of warm light.
      const R = u * 0.47;
      const rise = clamp(u * 0.11, 2, 10);
      out.pools.push({ x, y: cy, r: u * 1.15, aurora: false });
      const dais = drum(rand, x, cy, R, rise, env, { rough: 0.3, ink, inkWidth: line, deepen: 0.14 });
      out.ice.push(dais);
      const step = drum(rand, x + (rand() - 0.5) * R * 0.3, cy + R * SQUASH * 0.8, R * 0.5, rise * 0.5, env, { rough: 0.4, ink, inkWidth: line, deepen: 0.14 });
      out.ice.push(step);

      // The chair is measured across its front: seat, arms and back.
      const seat = u * 0.21;
      const arm = u * 0.1;
      const deep = u * 0.3 * SQUASH;
      const floor = cy - rise;
      const rear = floor - deep * 0.5;
      const front = floor + deep * 0.5;
      const thick = deep * 0.3;
      const seatTall = sh * 0.15;
      const armTall = sh * 0.26;
      const backTall = sh * (0.47 + rand() * 0.06);
      const foot = u * 0.29;
      const wide = foot * (1.1 + rand() * 0.12);
      const shoulder = rear + thick - backTall;
      const mid = sh * (0.16 + rand() * 0.05);
      const sides = [sh * (0.07 + rand() * 0.04), sh * (0.07 + rand() * 0.04)];
      const lean = (rand() - 0.5) * wide * 0.08;
      const crown = [
        { x: x - wide, y: shoulder, sharp: true },
        ...finial(rand, x - wide * 0.66, shoulder, wide * 0.34, sides[0], env),
        { x: x - wide * 0.32, y: shoulder - sides[0] * 0.2, sharp: true },
        ...finial(rand, x + lean, shoulder, wide * 0.32, mid, env),
        { x: x + wide * 0.32, y: shoulder - sides[1] * 0.2, sharp: true },
        ...finial(rand, x + wide * 0.66, shoulder, wide * 0.34, sides[1], env),
        { x: x + wide, y: shoulder, sharp: true },
      ];
      // The back, seen from the front. Raised by its own thickness it is the snow along its top.
      const back = (up) => {
        const pts = crown.map((q) => ({ x: q.x, y: q.y - up, sharp: q.sharp }));
        const base = rear + thick - up;
        const waist = shoulder - up + backTall * 0.3;
        return `M${P(x - foot, base)}Q${P(x - foot, waist)} ${P(pts[0].x, pts[0].y)}${trace(pts, false)}Q${P(x + foot, waist)} ${P(x + foot, base)}Z`;
      };
      const box = (x0, x1, y0, y1) => `M${P(x0, y0)}H${r1(x1)}V${r1(y1)}H${r1(x0)}Z`;
      const seatTop = { back: rear + thick - seatTall, front: front - seatTall };
      const armTop = { back: rear + thick - armTall, front: front - armTall };
      const peak = Math.min(...crown.map((q) => q.y)) - thick;
      // Icicles off the lip of the seat.
      let hang = '';
      const drips = clamp(Math.round(seat / 2.2), 3, 9);
      for (let i = 0; i < drips; i += 1) {
        if (rand() < 0.2) continue;
        const hx = x - seat * 0.9 + ((i + rand() * 0.7) / drips) * seat * 1.8;
        const len = seatTall * (0.2 + rand() * rand() * 0.6);
        const w = clamp(seat * 0.08, 0.5, 1.6) * (0.7 + rand() * 0.6);
        hang += `M${P(hx - w, seatTop.front)}L${P(hx + w * 0.2, seatTop.front + len)}L${P(hx + w, seatTop.front)}Z`;
      }
      const key = dais.y + 0.002;
      out.ice.push({
        type: 'throne',
        x,
        cy,
        y: key,
        w: (seat + arm) * 2,
        h: floor - peak,
        lift: rise,
        tint,
        d: `${back(thick)}${back(0)}${box(x - seat - arm, x + seat + arm, armTop.back, front)}`,
        snow: back(thick),
        face: back(0),
        crown: `M${P(crown[0].x, crown[0].y)}${trace(crown, false)}`,
        ink,
        line,
        seat,
        arm,
        wide,
        foot,
        front,
        shoulder,
        backTall,
        seatTop,
        armTop,
        hang,
        emblem: { x: x + lean * 0.5, y: lerp(shoulder, seatTop.back, 0.3), r: clamp(u * 0.075, 1.6, 9) },
        cushion: SHOW.red,
        runs: [0, 1, 2].map(() => ({ at: (rand() - 0.5) * 1.5, from: rand() * 0.25, len: 0.25 + rand() * 0.4 })),
      });
      // A rounded post ends each arm.
      [-1, 1].forEach((side, i) => {
        const post = arm * (0.82 + rand() * 0.16);
        out.ice.push(drum(rand, x + side * (seat + arm * 0.55), front - post * SQUASH * 0.45, post, armTall * (1.02 + rand() * 0.1), env, {
          lift: rise,
          key: key + 0.002 + i * 0.001,
          dome: 0.5 + rand() * 0.3,
          rough: 0.7,
          ink,
          inkWidth: line,
          deepen: 0.2,
        }));
      });

      // A red carpet runs from the seat, down over the platform and its step, on to the snow.
      const half = seat * 0.62;
      const lip = cy - rise + R * SQUASH * 0.9;
      const tread = cy + R * SQUASH * 1.2 - rise * 0.5;
      const end = cy + R * SQUASH * 1.3 + R * 0.3;
      const fold = (at) => `M${P(x - half, at)}H${r1(x + half)}`;
      const edge = clamp(half * 0.16, 0.5, 1.6);
      out.posts.push({
        type: 'prop',
        x,
        y: Math.max(step.y, dais.y) + 0.004,
        w: half * 2,
        h: 0,
        lift: 0,
        body: `<path d="M${P(x - half, front)}H${r1(x + half)}V${r1(end)}H${r1(x - half)}Z" fill="${SHOW.red}" stroke="${ink}" stroke-width="${r1(line * 0.7)}" stroke-linejoin="round"/>
          <path d="M${P(x - half + edge * 1.3, front)}V${r1(end)}M${P(x + half - edge * 1.3, front)}V${r1(end)}" stroke="${SHOW.gold}" stroke-width="${r1(edge)}"/>
          <path d="${fold(lip)}${fold(lip + rise * 0.5)}${fold(tread)}${fold(tread + rise * 0.5)}" stroke="${SHOW.redDark}" stroke-width="${r1(clamp(rise * 0.14, 0.5, 1.4))}" opacity="0.85"/>
          <path d="M${P(x - half, end)}H${r1(x + half)}" stroke="${SHOW.gold}" stroke-width="${r1(edge * 1.6)}" stroke-linecap="round"/>`,
      });

      if (s.shadows > 0) {
        out.shade.push(env.resort > 0
          ? cast(env, x, cy + R * 0.2, u * 0.8, (floor - peak) * 0.9)
          : `<ellipse cx="${r1(x + u * 0.14)}" cy="${r1(cy + R * 0.3)}" rx="${r1(u * 0.52)}" ry="${r1(Math.max(2, u * 0.18))}"/>`);
      }
      if (env.light.lit && s.castleGlow > 0) out.sparks.push({ x, y: lerp(shoulder, floor, 0.4), r: u * 0.75, color });
    });
  }

  function throneMarkup(p, env) {
    const { x, seat, arm, seatTop, armTop, front } = p;
    const ice = `url(#skIce${p.tint})`;
    const snow = `url(#skTop${p.tint})`;
    const fine = r1(clamp(p.w * 0.022, 0.5, 1.5));
    const out = [`<path d="${p.d}" fill="${p.ink}" stroke="${p.ink}" stroke-width="${p.line}" stroke-linejoin="round"/>
      <path d="${p.snow}" fill="${env.capSnow}"/><path d="${p.face}" fill="${ice}"/><path d="${p.face}" fill="${env.iceDeep}" opacity="0.26"/>`];
    // A panel carved into the back, with a star cut above the seat.
    const inset = p.foot * 0.62;
    const spring = lerp(p.shoulder, seatTop.back, 0.22);
    const panel = `M${P(x - inset, seatTop.back)}V${r1(spring)}Q${P(x - inset, p.shoulder - p.backTall * 0.12)} ${P(p.emblem.x, p.shoulder - p.backTall * 0.16)}Q${P(x + inset, p.shoulder - p.backTall * 0.12)} ${P(x + inset, spring)}V${r1(seatTop.back)}`;
    out.push(`<path d="${panel}Z" fill="${env.iceDeep}" opacity="0.16"/><path d="${panel}" fill="none" stroke="#ffffff" stroke-width="${fine}" stroke-linecap="round" stroke-linejoin="round" opacity="0.65"/>`);
    let runs = '';
    p.runs.forEach((run) => {
      const rx = x + run.at * p.foot;
      const from = lerp(p.shoulder, seatTop.back, run.from);
      runs += `M${P(rx, from)}V${r1(lerp(from, seatTop.back, run.len))}`;
    });
    out.push(`<path d="${runs}" fill="none" stroke="#ffffff" stroke-width="${fine}" stroke-linecap="round" opacity="0.4"/>`);
    // A band of gold follows the crown, and the star on the back is gold too.
    const band = r1(clamp(p.w * 0.07, 1.2, 4));
    out.push(`<path d="${p.crown}" fill="none" stroke="${p.ink}" stroke-width="${r1(band + p.line * 1.2)}" stroke-linejoin="round" stroke-linecap="round" transform="translate(0 ${r1(band * 0.55)})"/>
      <path d="${p.crown}" fill="none" stroke="${SHOW.gold}" stroke-width="${band}" stroke-linejoin="round" stroke-linecap="round" transform="translate(0 ${r1(band * 0.55)})"/>
      <path d="${p.crown}" fill="none" stroke="${SHOW.goldLight}" stroke-width="${r1(band * 0.3)}" stroke-linejoin="round" stroke-linecap="round" transform="translate(0 ${r1(band * 0.3)})"/>`);
    const e = p.emblem;
    const k = e.r * 0.3;
    out.push(`<path d="M${P(e.x, e.y - e.r)}L${P(e.x + k, e.y - k)}L${P(e.x + e.r, e.y)}L${P(e.x + k, e.y + k)}L${P(e.x, e.y + e.r)}L${P(e.x - k, e.y + k)}L${P(e.x - e.r, e.y)}L${P(e.x - k, e.y - k)}Z" fill="${SHOW.gold}" stroke="${p.ink}" stroke-width="${r1(p.line * 0.6)}" stroke-linejoin="round"/>`);
    // The arms, then the seat between them.
    [-1, 1].forEach((side) => {
      const x0 = x + side * seat;
      const x1 = x + side * (seat + arm);
      const [l, r] = x0 < x1 ? [x0, x1] : [x1, x0];
      out.push(`<path d="M${P(l, armTop.front)}H${r1(r)}V${r1(front)}H${r1(l)}Z" fill="${ice}"/><path d="M${P(l, armTop.front)}H${r1(r)}V${r1(front)}H${r1(l)}Z" fill="${env.iceDeep}" opacity="0.26"/>
        <path d="M${P(l, armTop.back)}H${r1(r)}V${r1(armTop.front)}H${r1(l)}Z" fill="${env.capSnow}"/>
        <path d="M${P(side < 0 ? r : l, armTop.back)}V${r1(seatTop.front)}" stroke="${env.iceDeep}" stroke-width="${fine}" opacity="0.4"/>`);
    });
    out.push(`<path d="M${P(x - seat, seatTop.front)}H${r1(x + seat)}V${r1(front)}H${r1(x - seat)}Z" fill="${ice}"/><path d="M${P(x - seat, seatTop.front)}H${r1(x + seat)}V${r1(front)}H${r1(x - seat)}Z" fill="${env.iceDeep}" opacity="0.26"/>
      <path d="M${P(x - seat, seatTop.front + 0.6)}H${r1(x + seat)}" stroke="${env.iceDeep}" stroke-width="${r1(clamp(seat * 0.12, 0.8, 2.6))}" opacity="0.3"/>`);
    if (p.hang) out.push(`<path d="${p.hang}" fill="${env.icicle}" stroke="${env.iceEdge}" stroke-width="0.45" stroke-linejoin="round"/>`);
    out.push(`<path d="M${P(x - seat, seatTop.back)}H${r1(x + seat)}V${r1(seatTop.front)}H${r1(x - seat)}Z" fill="${snow}"/>`);
    if (p.cushion) {
      const cyc = lerp(seatTop.back, seatTop.front, 0.5);
      const ry = Math.max(0.9, (seatTop.front - seatTop.back) * 0.42);
      out.push(`<ellipse cx="${r1(x)}" cy="${r1(cyc)}" rx="${r1(seat * 0.78)}" ry="${r1(ry)}" fill="${p.cushion}" stroke="${p.ink}" stroke-width="${r1(clamp(seat * 0.05, 0.35, 0.8))}"/>
        <ellipse cx="${r1(x - seat * 0.2)}" cy="${r1(cyc - ry * 0.3)}" rx="${r1(seat * 0.36)}" ry="${r1(ry * 0.34)}" fill="#ffffff" opacity="0.3"/>`);
    }
    return out.join('');
  }

  const BOTTLES = ['#ff5fa2', '#49c98b', '#f2b631', '#7a5cff', '#ff7a45', '#2fb6ea', '#e8425a'];
  const NEON = '#ff4f9a';

  /**
   * An ice bar: a back bar of ice with two shelves of bottles and a glass in
   * neon over it, a pillar at each end, and a lit counter of ice blocks in
   * front with stools. Someone serves behind it, and on a resort-style map a
   * few people sit at it. A showpiece, so it is outlined and coloured to
   * stand clear of the castle, and it always faces the viewer.
   */
  function iceBars(drawing, env, out) {
    const { s } = env;
    drawing.features.forEach((f) => {
      if (f.type !== 'stamp' || f.kind !== 'icebar') return;
      const rand = rng(hashStr(f.id) ^ Math.imul(s.seed, 40503));
      const [u, sh] = env.STAMP_SIZE.icebar.map((v) => v * f.scale);
      const x = f.x;
      const cy = f.y + sh * 0.14;
      const tint = env.light.index(x, cy);
      const color = env.light.lit ? env.light.colors[tint] : s.glow;
      const ink = showInk(env);
      const line = r1(clamp(u * 0.02, 1, 2.2));
      const fine = r1(clamp(u * 0.008, 0.5, 1.1));
      const ice = `url(#skIce${tint})`;
      const half = u * 0.4;
      const back = cy - u * 0.1;
      const front = cy + u * 0.13;
      const tall = sh * 0.5;
      const thick = u * 0.035;
      const box = (x0, x1, y0, y1) => `M${P(x0, y0)}H${r1(x1)}V${r1(y1)}H${r1(x0)}Z`;
      out.pools.push({ x, y: cy + u * 0.06, r: u * 0.9, aurora: false });

      // The back bar: a wall of ice that rises to a crest over the middle.
      const crest = tall * 1.34;
      const wing = half * 0.42;
      const wall = (up) => `M${P(x - half, back)}V${r1(back - tall - up)}H${r1(x - wing)}Q${P(x - wing, back - crest - up)} ${P(x, back - crest - up)}Q${P(x + wing, back - crest - up)} ${P(x + wing, back - tall - up)}H${r1(x + half)}V${r1(back)}Z`;
      const parts = [`<path d="${wall(thick)}${wall(0)}" fill="${ink}" stroke="${ink}" stroke-width="${line}" stroke-linejoin="round"/>
        <path d="${wall(thick)}" fill="${env.capSnow}"/><path d="${wall(0)}" fill="${ice}"/><path d="${wall(0)}" fill="${env.iceDeep}" opacity="0.22"/>`];
      // Two shelves cut into it, dark so the bottles show, each with a line of light along its foot.
      const inset = half * 0.88;
      [[0.2, 0.5], [0.57, 0.87]].forEach(([low, high]) => {
        const y0 = back - tall * low;
        const y1 = back - tall * high;
        parts.push(`<path d="${box(x - inset, x + inset, y1, y0)}" fill="${SHOW.deep}" opacity="0.82"/>
          <path d="M${P(x - inset, y0)}H${r1(x + inset)}" stroke="${color}" stroke-width="${r1(clamp(tall * 0.05, 0.8, 2.2))}" opacity="0.9"/>`);
        const count = clamp(Math.round((inset * 2) / (u * 0.052)), 5, 18);
        for (let i = 0; i < count; i += 1) {
          const bx = x - inset + ((i + 0.5 + (rand() - 0.5) * 0.3) / count) * inset * 2;
          const bw = u * 0.026 * (0.8 + rand() * 0.4);
          const bh = (y0 - y1) * (0.55 + rand() * 0.35);
          const foot = y0 - tall * 0.025;
          parts.push(`<path d="M${P(bx - bw / 2, foot)}V${r1(foot - bh * 0.6)}Q${P(bx - bw / 2, foot - bh * 0.76)} ${P(bx - bw * 0.2, foot - bh * 0.8)}V${r1(foot - bh)}H${r1(bx + bw * 0.2)}V${r1(foot - bh * 0.8)}Q${P(bx + bw / 2, foot - bh * 0.76)} ${P(bx + bw / 2, foot - bh * 0.6)}V${r1(foot)}Z" fill="${pick(rand, BOTTLES)}"/>`);
        }
      });
      // The joints between its blocks.
      let joints = `M${P(x - half, back - tall * 0.535)}H${r1(x + half)}`;
      [-0.94, 0.94].forEach((at) => { joints += `M${P(x + half * at, back - tall)}V${r1(back)}`; });
      parts.push(`<path d="${joints}" fill="none" stroke="#ffffff" stroke-width="${fine}" opacity="0.5"/>`);
      // A cocktail glass in neon on the crest.
      const g = tall * 0.15;
      const gy = back - tall * 1.14;
      const glass = `M${P(x - g, gy - g * 0.7)}H${r1(x + g)}L${P(x, gy + g * 0.3)}ZM${P(x, gy + g * 0.3)}V${r1(gy + g * 1.1)}M${P(x - g * 0.55, gy + g * 1.1)}H${r1(x + g * 0.55)}`;
      parts.push(`<path d="${glass}" fill="none" stroke="${mix(NEON, '#3a0a22', 0.5)}" stroke-width="${r1(g * 0.5)}" stroke-linejoin="round" stroke-linecap="round"/>
        <path d="${glass}" fill="${mix(NEON, '#ffffff', 0.25)}" fill-opacity="0.5" stroke="${NEON}" stroke-width="${r1(g * 0.3)}" stroke-linejoin="round" stroke-linecap="round"/>
        <path d="${glass}" fill="none" stroke="#ffffff" stroke-width="${r1(g * 0.09)}" stroke-linejoin="round" stroke-linecap="round" opacity="0.9"/>`);
      out.sparks.push({ x, y: gy, r: tall * 0.55, color: NEON });
      out.motion.push({ k: 'neon', x: round1(x), y: round1(gy), r: round1(tall * 0.55), c: NEON });
      out.posts.push({ type: 'prop', x, y: back, w: half * 2, h: crest, lift: 0, body: parts.join('') });

      // A pillar of castle ice at each end of the back bar.
      [-1, 1].forEach((side) => {
        const pillar = turret(rand, x + side * (half + u * 0.035), back - u * 0.01, u * 0.06, tall * (1.12 + rand() * 0.16), env, { tiers: 1, feet: 0 });
        pillar.forEach((piece) => Object.assign(piece, { ink, inkWidth: line, deepen: 0.2, top: false }));
        out.ice.push(...pillar);
      });

      // Whoever is serving stands between the two, so the counter hides their legs.
      const person = clamp(u * 0.165, 6, 17);
      out.posts.push(folk(rand, x + (rand() - 0.5) * half, back + u * 0.085, { size: person, w: person * 0.5, h: person, coat: '#2b2f3a', hat: pick(rand, ['#c8283c', '#f4b62c', '#f6ead2']) }));

      // The counter: blocks of ice lit from inside, under a slab that overhangs a little.
      const reach = half * 0.96;
      const high = sh * 0.21;
      const slab = u * 0.062;
      const lip = u * 0.016;
      const topBack = front - high - slab;
      const topFront = front - high;
      const bar = [`<path d="${box(x - reach - lip, x + reach + lip, topBack, topFront)}${box(x - reach, x + reach, topFront, front)}" fill="${ink}" stroke="${ink}" stroke-width="${line}" stroke-linejoin="round"/>
        <path d="${box(x - reach, x + reach, topFront, front)}" fill="${ice}"/>
        <path d="${box(x - reach, x + reach, topFront, front)}" fill="${env.iceDeep}" opacity="0.2"/>
        <path d="${box(x - reach * 0.94, x + reach * 0.94, lerp(topFront, front, 0.22), lerp(topFront, front, 0.82))}" fill="${color}" opacity="0.45"/>
        <path d="M${P(x - reach, front - high * 0.1)}H${r1(x + reach)}" stroke="${NEON}" stroke-width="${r1(clamp(high * 0.14, 0.9, 2.6))}" opacity="0.85"/>`];
      let seams = `M${P(x - reach, lerp(topFront, front, 0.52))}H${r1(x + reach)}`;
      const blocks = clamp(Math.round((reach * 2) / (u * 0.14)), 3, 9);
      for (let i = 1; i < blocks; i += 1) {
        const bx = x - reach + (i / blocks) * reach * 2;
        seams += `M${P(bx, topFront)}V${r1(lerp(topFront, front, 0.52))}M${P(bx + reach / blocks, lerp(topFront, front, 0.52))}V${r1(front)}`;
      }
      bar.push(`<path d="${seams}" fill="none" stroke="#ffffff" stroke-width="${fine}" opacity="0.6"/>
        <path d="${box(x - reach - lip, x + reach + lip, topBack, topFront)}" fill="${mix(s.ice, '#ffffff', 0.78)}"/>
        <path d="M${P(x - reach * 0.9, lerp(topBack, topFront, 0.35))}H${r1(x + reach * 0.5)}" stroke="#ffffff" stroke-width="${r1(slab * 0.22)}" stroke-linecap="round" opacity="0.9"/>
        <path d="M${P(x - reach, topFront + 0.5)}H${r1(x + reach)}" stroke="${env.iceDeep}" stroke-width="${r1(clamp(high * 0.1, 0.7, 2))}" opacity="0.35"/>`);
      // Drinks waiting on the bar.
      const drinks = clamp(Math.round(reach / (u * 0.11)), 2, 7);
      for (let i = 0; i < drinks; i += 1) {
        const dx = x - reach * 0.85 + ((i + rand() * 0.6) / drinks) * reach * 1.7;
        const dw = clamp(u * 0.02, 0.9, 2.6);
        const dh = slab * (0.7 + rand() * 0.5);
        const dy = lerp(topBack, topFront, 0.6);
        bar.push(`<path d="M${P(dx - dw / 2, dy)}V${r1(dy - dh)}H${r1(dx + dw / 2)}V${r1(dy)}Z" fill="${pick(rand, BOTTLES)}" stroke="#ffffff" stroke-width="${r1(fine * 0.7)}"/>`);
      }
      out.posts.push({ type: 'prop', x, y: front, w: reach * 2, h: high + slab, lift: 0, body: bar.join('') });

      // Stools: cubes of ice with a fur on top, and now and then someone sitting on one.
      const stools = clamp(Math.round((reach * 2) / (u * 0.19)), 2, 6);
      for (let i = 0; i < stools; i += 1) {
        const sx = x - reach * 0.82 + (stools > 1 ? i / (stools - 1) : 0.5) * reach * 1.64;
        const sy = front + u * (0.07 + rand() * 0.015);
        const w = u * 0.064;
        const h = u * 0.052;
        const d = u * 0.028;
        out.posts.push({
          type: 'prop',
          x: sx,
          y: sy,
          w,
          h,
          lift: 0,
          body: `<path d="${box(sx - w / 2, sx + w / 2, sy - h - d, sy)}" fill="${ink}" stroke="${ink}" stroke-width="${r1(line * 0.8)}" stroke-linejoin="round"/>
            <path d="${box(sx - w / 2, sx + w / 2, sy - h, sy)}" fill="${ice}"/><path d="${box(sx - w / 2, sx + w / 2, sy - h, sy)}" fill="${env.iceDeep}" opacity="0.25"/>
            <path d="${box(sx - w / 2, sx + w / 2, sy - h - d, sy - h)}" fill="${mix(s.ice, '#ffffff', 0.7)}"/>
            <ellipse cx="${r1(sx)}" cy="${r1(sy - h - d * 0.5)}" rx="${r1(w * 0.56)}" ry="${r1(d * 0.72)}" fill="#8a5a32" stroke="${ink}" stroke-width="${r1(fine)}"/>
            <ellipse cx="${r1(sx - w * 0.12)}" cy="${r1(sy - h - d * 0.62)}" rx="${r1(w * 0.26)}" ry="${r1(d * 0.3)}" fill="#c69a6a" opacity="0.8"/>`,
        });
        if (rand() < 0.25 + env.resort * 0.6) {
          out.posts.push(folk(rand, sx, sy + 0.4, { size: person, w: person * 0.5, h: person, lift: h * 0.75 + d * 0.5, at: sy }));
        }
      }
      if (s.shadows > 0) {
        out.shade.push(env.resort > 0
          ? cast(env, x, back, u * 0.86, tall * 1.1)
          : `<ellipse cx="${r1(x + u * 0.1)}" cy="${r1(cy + u * 0.02)}" rx="${r1(u * 0.52)}" ry="${r1(Math.max(2, u * 0.16))}"/>`);
        out.shade.push(`<ellipse cx="${r1(x + u * 0.04)}" cy="${r1(front + u * 0.02)}" rx="${r1(reach * 1.08)}" ry="${r1(Math.max(1.5, u * 0.06))}"/>`);
      }
      if (env.light.lit && s.castleGlow > 0) out.sparks.push({ x, y: front - high * 0.5, r: u * 0.5, color });
    });
  }

  /** A few snowmen built by visitors, on resort-style maps. */
  function snowmen(ctx, env, block, out) {
    const { s, resort } = env;
    if (resort <= 0 || !ctx.islands.length) return;
    const rand = rng(s.seed * 31 + 61);
    const { x0, y0, x1, y1 } = ctx.box;
    const want = Math.round((resort * ctx.area) / 260000);
    for (let i = 0, tries = 0; i < want && tries < want * 30; tries += 1) {
      const x = x0 + rand() * (x1 - x0);
      const y = y0 + rand() * (y1 - y0);
      const size = 11 + rand() * 6;
      if (!env.onSnow(ctx, x, y, 30) || blocked(block, x, y, 16, env)) continue;
      out.posts.push({ type: 'snowman', x, y, w: size * 0.7, h: size, size, scarf: pick(rand, PENNANTS), lean: (rand() - 0.5) * 2, hat: rand() < 0.6 });
      i += 1;
    }
  }

  function snowmanMarkup(item, env) {
    const { s } = env;
    const { x, y, size, lean } = item;
    const ink = s.outline > 0 ? s.ink : mix(s.cliffDeep, s.ink, 0.4);
    const line = r1(clamp(size * 0.07, 0.7, 1.2));
    const r0 = size * 0.3;
    const r1b = size * 0.22;
    const r2b = size * 0.16;
    const y1 = y - r0 * 1.45;
    const y2 = y1 - r1b * 1.35;
    const hx = x + lean * 0.6;
    const white = mix(s.snow, '#ffffff', 0.6);
    return `<path d="M${P(x - r1b, y1 - 0.5)}L${P(x - r1b * 2.2, y1 - r1b * 0.9)}M${P(x + r1b, y1 - 0.5)}L${P(x + r1b * 2.2, y1 - r1b * 1.1)}" stroke="${ink}" stroke-width="${line}" stroke-linecap="round"/>
      <circle cx="${r1(x)}" cy="${r1(y - r0 * 0.75)}" r="${r1(r0)}" fill="${white}" stroke="${ink}" stroke-width="${line}"/>
      <circle cx="${r1(x)}" cy="${r1(y1)}" r="${r1(r1b)}" fill="${white}" stroke="${ink}" stroke-width="${line}"/>
      <path d="M${P(x - r1b * 0.9, y1 - r1b * 0.75)}Q${P(x, y1 - r1b * 0.3)} ${P(x + r1b * 0.9, y1 - r1b * 0.75)}" fill="none" stroke="${item.scarf}" stroke-width="${r1(size * 0.1)}" stroke-linecap="round"/>
      <circle cx="${r1(hx)}" cy="${r1(y2)}" r="${r1(r2b)}" fill="${white}" stroke="${ink}" stroke-width="${line}"/>
      <path d="M${P(hx + r2b * 0.2, y2 + r2b * 0.1)}L${P(hx + r2b * 1.5, y2 + r2b * 0.35)}" stroke="#f08a2e" stroke-width="${r1(size * 0.07)}" stroke-linecap="round"/>
      ${item.hat ? `<path d="M${P(hx - r2b * 1.1, y2 - r2b * 0.75)}H${r1(hx + r2b * 1.1)}M${P(hx - r2b * 0.65, y2 - r2b * 0.8)}V${r1(y2 - r2b * 2)}H${r1(hx + r2b * 0.65)}V${r1(y2 - r2b * 0.8)}" fill="${ink}" stroke="${ink}" stroke-width="${line}" stroke-linejoin="round"/>` : ''}
      <ellipse cx="${r1(x)}" cy="${r1(y + 0.4)}" rx="${r1(r0 * 1.2)}" ry="${r1(r0 * 0.3)}" fill="${env.bankSnow}"/>`;
  }

  /* ------------------------------- ice slides ----------------------------- */

  const SLIDE_LOOKS = {
    single: { lanes: 1, covered: false },
    double: { lanes: 2, covered: false },
    'single-covered': { lanes: 1, covered: true },
    'double-covered': { lanes: 2, covered: true },
  };

  /**
   * An ice slide inside the castle, drawn from its top to its bottom. It leaves
   * from a round ice platform, rides down a bank of ice hung with icicles, and
   * runs out onto the snow. `look` picks one lane or two, open or roofed over
   * with ice. It is cut into short lengths so that castle walls in front of it
   * and behind it overlap it properly.
   */
  function iceSlide(feature, env, out) {
    const { s, geo } = env;
    const look = SLIDE_LOOKS[feature.look] || SLIDE_LOOKS.single;
    const id = hashStr(feature.id);
    const rand = rng(id ^ Math.imul(s.seed, 40503));
    const w = Math.max(feature.width, look.lanes * 7, 6);
    const points = geo.roundCorners(feature.points, 20);
    const { samples, total } = resample(points, 5);
    if (total < 16 || samples.length < 4) return;
    const n = samples.length - 1;
    const tint = env.light.index(samples[0].x, samples[0].y);
    const high = slideHigh(total, s);
    // The slide starts at the height of its platform and comes down to the snow.
    const lift = (i) => high * Math.pow(1 - i / n, 1.25);
    const rail = (i, side, up = 0) => {
      const p = samples[i];
      return { x: p.x + p.nx * side * (w / 2), y: p.y + p.ny * side * (w / 2) - lift(i) - up };
    };
    const ground = (i, side) => {
      const p = samples[i];
      return { x: p.x + p.nx * side * (w / 2), y: p.y + p.ny * side * (w / 2) };
    };
    const ice = mix(s.ice, '#ffffff', 0.25);
    const deep = mix(s.ice, s.cliffDeep, 0.4);
    const run = (from, to, make) => {
      const pts = [];
      for (let i = from; i <= to; i += 1) pts.push(make(i));
      return pts;
    };
    const path = (pts) => pts.map((q, i) => `${i ? 'L' : 'M'}${P(q.x, q.y)}`).join('');
    const band = (a, b) => `${path(a)}${path(b.slice().reverse()).replace('M', 'L')}Z`;
    // The roof stops short of both ends, so riders can be seen going in and coming out.
    const roofed = (i) => look.covered && i >= Math.round(n * 0.16) && i <= Math.round(n * 0.8);
    const arch = w * 0.8;

    // Where a path on the ground passes under the slide, a tunnel is cut through the bank it rides
    // on: an arched mouth in each face of the bank that can be seen.
    const mouths = [];
    (env.slideOvers || []).forEach((c) => {
      if (c.path !== feature) return;
      let at = 0;
      for (let i = 1; i <= n; i += 1) {
        if (Math.hypot(samples[i].x - c.x, samples[i].y - c.y) < Math.hypot(samples[at].x - c.x, samples[at].y - c.y)) at = i;
      }
      const p = samples[at];
      const thin = clamp(c.wall.width / 4, 0.25, 1);
      const half = clamp((Math.max(1, c.wall.width * s.trailScale) / 2) * 1.15, 2.6 * thin, 16);
      const tall = Math.min(lift(at) - 2, half * 2.3);
      if (tall < 3.2 * thin) return;
      const reach = Math.ceil(half / 5) + 1;
      // A face looks south, or the slide runs so nearly north to south that both of its faces show.
      [1, -1].filter((side) => p.ny * side > 0.12 || Math.abs(p.ny) <= 0.35).forEach((side) => {
        const foot = ground(at, side);
        const a = { x: foot.x - p.tx * half, y: foot.y - p.ty * half };
        const b = { x: foot.x + p.tx * half, y: foot.y + p.ty * half };
        const d = `M${P(a.x, a.y)}L${P(a.x, a.y - tall * 0.5)}Q${P(a.x, a.y - tall)} ${P(foot.x, foot.y - tall)}Q${P(b.x, b.y - tall)} ${P(b.x, b.y - tall * 0.5)}L${P(b.x, b.y)}Z`;
        mouths.push({ from: at - reach, to: at + reach, body: `<path d="${d}" fill="none" stroke="#ffffff" stroke-width="${r1(clamp(half * 0.3, 1.4 * thin, 3))}" stroke-linejoin="round" opacity="0.8"/>
          <path d="${d}" fill="url(#skMouth${tint})" stroke="${env.iceEdge}" stroke-width="0.8" stroke-linejoin="round"/>` });
      });
    });

    const step = 3;
    for (let from = 0; from < n; from += step) {
      const to = Math.min(n, from + step);
      const L = run(from, to, (i) => rail(i, 1));
      const R = run(from, to, (i) => rail(i, -1));
      const parts = [];
      const ink = [];
      // The bank of ice the slide rides on, seen wherever it faces south.
      [1, -1].forEach((side) => {
        const face = band(run(from, to, (i) => rail(i, side)), run(from, to, (i) => ground(i, side)));
        ink.push(face);
        parts.push(`<path d="${face}" fill="url(#skIce${tint})" stroke="${deep}" stroke-width="0.5" stroke-linejoin="round"/>`);
      });
      // Each length the mouth reaches draws it whole, so whichever is laid down last leaves it whole.
      mouths.forEach((m) => { if (m.to >= from && m.from <= to) parts.push(m.body); });
      const bed = band(L, R);
      ink.push(bed);
      // Icicles under the lip, where the bank stands tall enough to hang them.
      let hang = '';
      for (let i = from; i < to; i += 1) {
        const drop = lift(i);
        if (drop < 5) continue;
        const p = samples[i];
        const side = p.ny >= 0 ? 1 : -1;
        const q = rail(i, side);
        const len = Math.min(drop * 0.75, 2.5 + rand() * rand() * 9);
        hang += `M${P(q.x - 0.9, q.y)}L${P(q.x + 0.2, q.y + len)}L${P(q.x + 1.1, q.y)}Z`;
        if (rand() < 0.5) {
          const q2 = rail(i, side);
          hang += `M${P(q2.x + 1.6, q2.y)}L${P(q2.x + 2.4, q2.y + len * 0.5)}L${P(q2.x + 3.2, q2.y)}Z`;
        }
      }
      if (hang) parts.push(`<path d="${hang}" fill="${env.icicle}" stroke="${env.iceEdge}" stroke-width="0.4" stroke-linejoin="round"/>`);
      // The polished trough, with a raised lip of ice down each side.
      parts.push(`<path d="${bed}" fill="${ice}" stroke="${ice}" stroke-width="0.6" stroke-linejoin="round"/>`);
      const lane = (off, width, color, opacity) => `<path d="${path(run(from, to, (i) => {
        const p = samples[i];
        return { x: p.x + p.nx * off, y: p.y + p.ny * off - lift(i) };
      }))}" fill="none" stroke="${color}" stroke-width="${r1(width)}" stroke-linecap="round" opacity="${opacity}"/>`;
      for (let k = 0; k < look.lanes; k += 1) {
        const centre = ((k + 0.5) / look.lanes - 0.5) * w;
        const wide = w / look.lanes;
        parts.push(lane(centre, wide * 0.62, mix(s.ice, s.cliffDeep, 0.22), 0.55));
        parts.push(lane(centre - wide * 0.12, wide * 0.16, '#ffffff', 0.85));
      }
      if (look.lanes === 2) parts.push(lane(0, clamp(w * 0.1, 1.2, 2.4), '#ffffff', 1));
      parts.push(`<path d="${path(L)}" fill="none" stroke="#ffffff" stroke-width="${r1(clamp(w * 0.14, 1.4, 3))}" stroke-linecap="round"/>
        <path d="${path(R)}" fill="none" stroke="#ffffff" stroke-width="${r1(clamp(w * 0.14, 1.4, 3))}" stroke-linecap="round"/>`);
      if (roofed(from) && roofed(to)) {
        // A vault of clear ice over the trough, ribbed where each block was frozen on.
        const A = run(from, to, (i) => {
          const p = samples[i];
          return { x: p.x, y: p.y - lift(i) - arch };
        });
        const far = band(L.map((q) => ({ x: q.x, y: q.y })), A);
        const near = band(R, A);
        ink.push(far, near);
        parts.push(`<path d="${far}" fill="${mix(s.ice, '#ffffff', 0.55)}" fill-opacity="0.78" stroke="${mix(s.ice, '#ffffff', 0.55)}" stroke-width="0.5"/>
          <path d="${near}" fill="${mix(s.ice, s.cliffDeep, 0.12)}" fill-opacity="0.7" stroke="${mix(s.ice, s.cliffDeep, 0.12)}" stroke-width="0.5"/>
          <path d="${path(A)}" fill="none" stroke="#ffffff" stroke-width="${r1(clamp(w * 0.12, 1.2, 2.4))}" stroke-linecap="round"/>`);
        let ribs = '';
        for (let i = from; i <= to; i += 1) {
          if (i % 2) continue;
          const a = rail(i, 1);
          const b = rail(i, -1);
          const top = { x: samples[i].x, y: samples[i].y - lift(i) - arch };
          ribs += `M${P(a.x, a.y)}Q${P(lerp(a.x, top.x, 0.2), top.y)} ${P(top.x, top.y)}Q${P(lerp(b.x, top.x, 0.2), top.y)} ${P(b.x, b.y)}`;
        }
        if (ribs) parts.push(`<path d="${ribs}" fill="none" stroke="#ffffff" stroke-width="0.9" opacity="0.75"/>`);
      }
      let front = -Infinity;
      for (let i = from; i <= to; i += 1) front = Math.max(front, samples[i].y + Math.abs(samples[i].ny) * (w / 2));
      // Where it crosses a castle wall, it is laid down before the wall if it goes under (through a tunnel),
      // after it if it goes over.
      (env.crossings || []).forEach((c) => {
        if (c.path !== feature) return;
        const half = c.wall.style === 'walkway' ? Math.max(1, c.wall.width * s.trailScale) / 2 + 2 : wallHalf(Math.max(4, c.wall.width));
        let near = false;
        for (let i = from; i <= to; i += 1) if (Math.hypot(samples[i].x - c.x, samples[i].y - c.y) < w / 2 + half * 1.6 + 4) near = true;
        if (!near) return;
        if (c.mode === 'level') return;
        front = c.mode === 'under' ? Math.min(front, c.y - half * 1.2 - 2) : Math.max(front, c.y + half * 1.2 + 3);
      });
      const mid = samples[Math.floor((from + to) / 2)];
      out.inks.push({ d: ink.join(''), w });
      out.posts.push({ type: 'slide', x: mid.x, y: front, w, h: lift(from), body: parts.join('') });
    }

    // The platform riders leave from: a round turret as tall as the slide's start.
    const start = samples[0];
    const R = Math.max(w * 0.85, 7);
    const centre = { x: start.x - start.tx * R * 0.7, y: start.y - start.ty * R * 0.7 };
    const tower = turret(rand, centre.x, centre.y, R, high, env, { flare: 0.14 + rand() * 0.14, feet: 4 });
    tower.forEach((piece) => { if (piece.top) piece.ring = true; });
    out.ice.push(...tower);
    const deck = centre.y + R * 1.5 * SQUASH + 0.02;
    for (let j = 0; j < 1 + Math.floor(rand() * 2); j += 1) {
      out.posts.push(folk(rand, centre.x + (rand() - 0.5) * R, centre.y + (rand() - 0.5) * R * 0.5, { lift: high, y: deck + j * 0.001, at: centre.y + (rand() - 0.5) * R * 0.5 }));
    }
    // Someone on the way down, where the slide is open to the sky.
    if (!look.covered || rand() < 0.5) {
      const i = look.covered ? Math.round(n * 0.9) : clamp(Math.round((0.35 + rand() * 0.4) * n), 1, n - 1);
      const p = samples[i];
      const off = look.lanes === 2 ? (rand() < 0.5 ? -1 : 1) * w * 0.25 : 0;
      const gy = p.y + p.ny * off;
      const from = Math.floor(i / step) * step;
      let front = -Infinity;
      for (let j = from; j <= Math.min(n, from + step); j += 1) front = Math.max(front, samples[j].y + Math.abs(samples[j].ny) * (w / 2));
      const rider = folk(rand, p.x + p.nx * off, gy, { lift: lift(i), y: front + 0.01, at: gy + 2.4, tube: pick(rand, TUBES) });
      if (!env.motion) out.posts.push(rider);
    }
    {
      // Riders come down the slide one after another, seen wherever it is open to the sky.
      const go = moving(id, 7);
      const side = look.lanes === 2 ? w * 0.25 : 0;
      const from = look.covered ? Math.round(n * 0.86) : 0;
      // Where the slide goes under something, its riders are out of sight.
      const hide = hideZones(env, feature, samples.slice(from).map((p, k) => ({ sx: p.x, sy: p.y + 1.5 - lift(from + k), gx: p.x, gy: p.y })));
      [-1, 1].slice(0, look.lanes === 2 ? 2 : 1).forEach((lane, j) => {
        const pts = [];
        for (let i = from; i <= n; i += 1) {
          const p = samples[i];
          pts.push({ x: p.x + p.nx * side * lane, y: p.y + p.ny * side * lane + 1.5 - lift(i) });
        }
        out.motion.push({ k: 'slide', ...(hide ? { hide } : {}), pts: track(pts, 12), r: round1(clamp(w * 0.22, 2.4, 4.6)), c: pick(go, TUBES), coat: pick(go, COATS), dur: round1(clamp(total / 70, 2.2, 6)), wait: round1(2 + go() * 3), at: round1(go() + j * 0.5) });
      });
    }
    // The run-out: a fan of polished ice and the snow the riders plough into.
    const end = samples[n];
    const turn = (Math.atan2(end.ty, end.tx) * 180) / Math.PI;
    const fan = { x: end.x + end.tx * w * 0.5, y: end.y + end.ty * w * 0.5 };
    const heap = { x: end.x + end.tx * w * 1.25, y: end.y + end.ty * w * 1.25 };
    out.flat.push(`<g>
      <ellipse cx="${r1(fan.x)}" cy="${r1(fan.y)}" rx="${r1(w * 0.85)}" ry="${r1(w * 0.62)}" transform="rotate(${r1(turn)} ${P(fan.x, fan.y)})" fill="${ice}" stroke="${deep}" stroke-width="0.8"/>
      <ellipse cx="${r1(fan.x - w * 0.12)}" cy="${r1(fan.y - w * 0.08)}" rx="${r1(w * 0.4)}" ry="${r1(w * 0.2)}" transform="rotate(${r1(turn)} ${P(fan.x, fan.y)})" fill="#ffffff" opacity="0.7"/>
      <ellipse cx="${r1(heap.x + 1)}" cy="${r1(heap.y + 1.6)}" rx="${r1(w * 0.72)}" ry="${r1(w * 0.42)}" fill="${mix(s.shade, s.cliff, 0.3)}"/>
      <ellipse cx="${r1(heap.x)}" cy="${r1(heap.y)}" rx="${r1(w * 0.72)}" ry="${r1(w * 0.42)}" fill="${env.capSnow}"/>
    </g>`);
  }

  /** One dark outline under every slide, so it shows round the whole run and never between its lengths. */
  function slideInk(out, env) {
    const { s } = env;
    if (s.outline <= 0 || !out.inks.length) return '';
    return `<g fill="${env.iceInk}" stroke="${env.iceInk}" stroke-linejoin="round">${out.inks.map((k) => `<path d="${k.d}" stroke-width="${r1(clamp(k.w * 0.1, 0.9, Math.max(1, s.outline * 0.45)))}"/>`).join('')}</g>`;
  }

  /* ------------------------------ parking lots ---------------------------- */

  /** The outline of an area, its corners eased, with the questions painters ask of it. */
  function areaShape(feature, env) {
    let pts = feature.points.map((q) => ({ x: q.x, y: q.y }));
    for (let round = 0; round < 2; round += 1) {
      const next = [];
      pts.forEach((q, i) => {
        const r = pts[(i + 1) % pts.length];
        next.push({ x: lerp(q.x, r.x, 0.25), y: lerp(q.y, r.y, 0.25) }, { x: lerp(q.x, r.x, 0.75), y: lerp(q.y, r.y, 0.75) });
      });
      pts = next;
    }
    const xs = pts.map((q) => q.x);
    const ys = pts.map((q) => q.y);
    const box = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
    let twice = 0;
    let cx = 0;
    let cy = 0;
    pts.forEach((q, i) => {
      const r = pts[(i + 1) % pts.length];
      const cross = q.x * r.y - r.x * q.y;
      twice += cross;
      cx += (q.x + r.x) * cross;
      cy += (q.y + r.y) * cross;
    });
    const inside = (x, y) => x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1 && env.geo.pointInPoly(x, y, pts);
    const fromEdge = (x, y) => {
      let best = Infinity;
      pts.forEach((q, i) => { best = Math.min(best, env.geo.distToSeg(x, y, q, pts[(i + 1) % pts.length])); });
      return best;
    };
    let centre = Math.abs(twice) > 1 ? { x: cx / (3 * twice), y: cy / (3 * twice) } : { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 };
    if (!inside(centre.x, centre.y)) centre = null;
    let around = 0;
    pts.forEach((q, i) => { around += Math.hypot(pts[(i + 1) % pts.length].x - q.x, pts[(i + 1) % pts.length].y - q.y); });
    // The way in is the middle of the side between the first two points drawn.
    // Rounding the corners leaves that spot on the outline, half-way along its first stretch.
    const [a, b] = feature.points;
    const entry = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, along: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) / 2, side: Math.hypot(b.x - a.x, b.y - a.y) };
    return { pts, d: blob(pts), box, area: Math.abs(twice) / 2, around, inside, fromEdge, centre, entry };
  }

  /** Spots inside an area, clear of its edge and of each other. */
  function spotsIn(shape, rand, count, pad, apart) {
    const out = [];
    const { x0, y0, x1, y1 } = shape.box;
    for (let tries = 0; out.length < count && tries < count * 30; tries += 1) {
      const x = x0 + rand() * (x1 - x0);
      const y = y0 + rand() * (y1 - y0);
      if (!shape.inside(x, y) || shape.fromEdge(x, y) < pad) continue;
      if (out.some((q) => Math.hypot(q.x - x, (q.y - y) * 1.3) < apart)) continue;
      out.push({ x, y });
    }
    return out;
  }

  /** Points set evenly round an area's edge. One of them lands `from` along it. */
  function alongEdge(shape, gap, from = 0) {
    const count = Math.max(4, Math.round(shape.around / gap));
    const out = [];
    const step = shape.around / count;
    let want = from % step;
    let walked = 0;
    shape.pts.forEach((q, i) => {
      const r = shape.pts[(i + 1) % shape.pts.length];
      const len = Math.hypot(r.x - q.x, r.y - q.y);
      while (want <= walked + len && out.length < count) {
        const t = len ? (want - walked) / len : 0;
        out.push({ x: lerp(q.x, r.x, t), y: lerp(q.y, r.y, t), i: out.length });
        want += step;
      }
      walked += len;
    });
    return out;
  }

  /**
   * The line down a yard that sleighs drive in and out by: the one that runs
   * furthest up from the yard's bottom edge without leaving it, nearest the
   * middle. Its foot is where the fence opens onto the way out.
   */
  function centreLane(shape) {
    const { x0, x1, y0, y1 } = shape.box;
    const middle = (x0 + x1) / 2;
    let best = null;
    for (let x = x0 + 24; x <= x1 - 24; x += 6) {
      let bottom = null;
      for (let y = y1; y >= y0; y -= 3) {
        if (shape.inside(x, y) && shape.fromEdge(x, y) > 4) { bottom = y; break; }
      }
      if (bottom === null) continue;
      let top = bottom;
      while (top - 3 >= y0 && shape.inside(x, top - 3)) top -= 3;
      const score = bottom - top - Math.abs(x - middle) * 0.4;
      if (!best || score > best.score) best = { x, top, bottom, score };
    }
    return best;
  }

  /** A short wooden hitching post with a cap of snow, at the head of a stall. */
  function hitchingPost(x, y, env) {
    const ink = env.s.outline > 0 ? env.s.ink : '#2c241f';
    return {
      type: 'prop', x, y, w: 3, h: 7, lift: 0,
      body: `<path d="M${P(x, y)}v-6.5" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/><path d="M${P(x, y)}v-6.5" stroke="#a9794c" stroke-width="1.3" stroke-linecap="round"/><ellipse cx="${r1(x)}" cy="${r1(y - 7)}" rx="1.9" ry="0.9" fill="${env.capSnow}"/>`,
    };
  }

  /**
   * A yard of parked sleighs: the car park, as a fairy tale would have it.
   *
   * A lane runs down the middle to a way out at the bottom. The stalls stand
   * in double rows, two sleighs deep, back to back, with a clear lane to
   * drive along between one double row and the next. One stall to a horse
   * and sleigh, a hitching post at its head. Sleighs face away from the lane, the way they
   * drove in. Most stand unhitched; some still have their horse; a few stalls
   * are left free for the sleighs that keep coming in, parking a while as
   * their people walk to the gate, then backing out and leaving by the bottom.
   */
  function sleighYard(shape, env, out, rand, tag, feature) {
    const { s } = env;
    const ink = s.outline > 0 ? s.ink : mix(s.cliffDeep, s.ink, 0.5);
    const yard = mix(s.trail, s.snow, 0.5);
    const rutInk = mix(s.trail, '#6b4a30', 0.3);
    const flat = [];
    if (s.shadows > 0) out.shade.push(`<path d="${shape.d}" opacity="${r2(0.3 + s.shadows * 0.3)}" transform="translate(2 3)"/>`);
    flat.push(`<path d="${shape.d}" fill="${yard}" stroke="${mix(s.trail, '#6b4a30', 0.35)}" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="${shape.d}" fill="none" stroke="${mix(s.snow, '#ffffff', 0.5)}" stroke-width="5" stroke-linejoin="round" opacity="0.55" clip-path="url(#${tag})"/>`);

    const U = 0.31;
    const PITCH = 40;
    const LANE = 9;
    // From a row to the middle of its aisle, and between two rows standing back to back.
    const AISLE = 18;
    const DEEP = 17;
    const lane = centreLane(shape);
    const stalls = [];
    let ruts = '';
    let outside = '';
    let exit = null;
    let lanes = '';
    if (lane) {
      // A row just above each aisle and a row just below it. The row below an aisle stands back to
      // back with the row above the next one, so the rows go two deep between lanes.
      for (let y = lane.top + 18; y + AISLE * 2 <= lane.bottom - 14; y += AISLE * 2 + DEEP) {
        const aisle = y + AISLE;
        [[y, -1], [y + AISLE * 2, 1]].forEach(([rowY, below]) => {
          [1, -1].forEach((side) => {
            for (let k = 0; k < 40; k += 1) {
              const x = lane.x + side * (LANE + PITCH / 2 + 3 + k * PITCH);
              const fits = [-20, 0, 20].every((dx) => shape.inside(x + dx, rowY) && shape.inside(x + dx, aisle) && shape.fromEdge(x + dx, rowY) > 7)
                && shape.inside(x, rowY - 15);
              if (!fits) break;
              stalls.push({ x, y: rowY, aisle, side, below });
            }
          });
        });
        const reach = stalls.filter((q) => q.aisle === aisle);
        if (reach.length) {
          const xs = reach.map((q) => q.x);
          const a = Math.min(lane.x, ...xs) - 14;
          const b = Math.max(lane.x, ...xs) + 14;
          ruts += `M${P(a, aisle - 1.5)}H${r1(b)}M${P(a, aisle + 1.5)}H${r1(b)}`;
          lanes += `M${P(a, aisle + 2)}H${r1(b)}`;
        }
      }
      // The lane, down to the way out. A yard at the foot of the map runs on out of the picture.
      const offPicture = env.frame && env.frame.y1 - lane.bottom < 110;
      exit = { x: lane.x, y: lane.bottom, end: offPicture ? env.frame.y1 - 14 : lane.bottom + 26 };
      ruts += `M${P(lane.x - 3, lane.top + 14)}V${r1(lane.bottom)}M${P(lane.x + 3, lane.top + 14)}V${r1(lane.bottom)}`;
      if (offPicture) outside = `M${P(lane.x - 3, lane.bottom)}V${r1(exit.end)}M${P(lane.x + 3, lane.bottom)}V${r1(exit.end)}`;
    }
    // The driving lanes are packed down by the runners, a shade darker than the rows.
    if (lane) lanes += `M${P(lane.x, lane.top + 14)}V${r1(lane.bottom)}`;
    flat.push(`<path d="${lanes}" fill="none" stroke="${mix(yard, s.trail, 0.55)}" stroke-width="${AISLE + 4}" stroke-linecap="round" opacity="0.65" clip-path="url(#${tag})"/>`);
    flat.push(`<path d="${ruts}" fill="none" stroke="${rutInk}" stroke-width="1.1" opacity="0.45" clip-path="url(#${tag})"/>`);
    if (outside) {
      flat.push(`<path d="M${P(exit.x, exit.y)}V${r1(exit.end)}" fill="none" stroke="${yard}" stroke-width="16" stroke-linecap="round" opacity="0.9"/>
        <path d="${outside}" fill="none" stroke="${rutInk}" stroke-width="1.1" opacity="0.45"/>`);
    }

    // The fence round the yard is left open where people walk in, the side between the first two
    // points drawn, and where the sleighs come and go at the foot of the lane.
    const posts = alongEdge(shape, 15, shape.entry.along);
    const gate = posts.reduce((best, q) => (Math.hypot(q.x - shape.entry.x, q.y - shape.entry.y) < Math.hypot(best.x - shape.entry.x, best.y - shape.entry.y) ? q : best), posts[0]).i;
    const gap = shape.entry.side < 70 ? 1 : 2;
    const open = (q) => {
      const d = Math.abs(q.i - gate);
      return Math.min(d, posts.length - d) < gap || Boolean(exit && Math.hypot(q.x - exit.x, q.y - exit.y) < 17);
    };
    let rails = '';
    let uprights = '';
    posts.forEach((q, i) => {
      const next = posts[(i + 1) % posts.length];
      if (!open(q)) uprights += `M${P(q.x, q.y + 1)}v-7.5`;
      if (!open(q) && !open(next)) rails += `M${P(q.x, q.y - 2.4)}L${P(next.x, next.y - 2.4)}M${P(q.x, q.y - 5.2)}L${P(next.x, next.y - 5.2)}`;
    });
    flat.push(`<path d="${rails}${uprights}" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/>
      <path d="${rails}${uprights}" fill="none" stroke="#a9794c" stroke-width="1.3" stroke-linecap="round"/>`);
    out.flat.push(`<g>${flat.join('')}</g>`);

    // Lanterns either side of the gate.
    const gatePost = posts[gate];
    [-gap, gap].forEach((off) => {
      const q = posts[(gate + off + posts.length) % posts.length];
      out.posts.push(lanternPost(q.x, q.y + 1, 15, false));
      out.pools.push({ x: q.x, y: q.y - 1, r: 30, aurora: false });
    });

    // A few stalls are kept free for the sleighs that come and go, spread through the yard.
    const go = moving(hashStr(feature?.id || tag), 31);
    const comings = new Set();
    if (exit && stalls.length >= 6) {
      const want = clamp(Math.round(stalls.length / 14), 1, 10);
      const order = stalls.map((q, i) => [go(), i]).sort((a, b) => a[0] - b[0]).map((q) => q[1]);
      for (const i of order) {
        if (comings.size >= want) break;
        const q = stalls[i];
        if ([...comings].some((j) => stalls[j].aisle === q.aisle && Math.abs(stalls[j].x - q.x) < PITCH * 2.5)) continue;
        comings.add(i);
      }
    }

    // Which stalls stand empty in the picture: the free ones, and those kept for the comings and goings.
    const empty = new Set(comings);
    stalls.forEach((q, i) => {
      const left = q.side < 0;
      out.posts.push(hitchingPost(q.x + q.side * (PITCH / 2 - 3), q.y - 1, env));
      const paint = pick(rand, SLEIGH_PAINT);
      const rug = pick(rand, SLEIGH_RUGS);
      const coat = pick(rand, HORSE_COATS);
      const u = U + rand() * 0.03;
      const roll = rand();
      if (comings.has(i)) {
        const at = (comings.size > 1 ? [...comings].indexOf(i) / comings.size : 0) + go() * 0.1;
        // In up the lane on its left, along the aisle, swinging into the stall to stop level in it;
        // out backwards the way it came, then away down the lane on the other side.
        const inLane = lane.x - q.side * 3;
        const outLane = lane.x + q.side * 3;
        const mouth = q.x - q.side * 28;
        const pre = q.x - q.side * 10;
        const pts = [
          [inLane, exit.end], [inLane, exit.y], [inLane, q.aisle + 2], [mouth, q.aisle], [pre, q.y], [q.x, q.y],
          [pre, q.y], [mouth, q.aisle], [outLane, q.aisle + 4], [outLane, exit.y], [outLane, exit.end],
        ].map(([x, y]) => [round1(x), round1(y)]);
        out.motion.push({
          k: 'parker', pts, stop: 5, back: 7, u: Math.round(u * 1000) / 1000,
          wait: round1(45 + go() * 50), gap: round1(6 + go() * 24), at: round1(at % 1),
          c: paint, rug, coat, hat: pick(go, COATS), face: pick(go, FACES),
          gx: round1(gatePost.x), gy: round1(gatePost.y - 4),
        });
        // A picture that does not move shows it parked, with its horse.
        if (!env.motion) out.posts.push({ type: 'sleigh', x: q.x, y: q.y, w: 34, h: 13, u, left, horse: true, visitor: true, coat, paint, rug });
        return;
      }
      if (roll < 0.1) {
        empty.add(i);
        return;
      }
      if (roll < 0.15) {
        out.posts.push({ type: 'bales', x: q.x - q.side * 6, y: q.y - 1, w: 12, h: 8, turn: rand() });
        return;
      }
      const horse = roll > 0.8;
      // An unhitched sleigh stands at the back of its stall, where it would be with its horse.
      out.posts.push({ type: 'sleigh', x: horse ? q.x : q.x - q.side * 7, y: q.y, w: horse ? 34 : 16, h: 13, u, left, horse, coat, paint, rug });
    });

    spotsIn(shape, rand, clamp(Math.round(shape.area / 9000), 1, 8), 9, 12).forEach((q) => out.posts.push(folk(rand, q.x, q.y)));

    // The yard's plan, for the valet game on the guest map: its outline, the centre lane, the gate,
    // and every stall (where it is, which side of the lane, its aisle, and whether it stands empty).
    if (exit && stalls.length >= 4) {
      out.motion.push({
        k: 'yard', pts: track(shape.pts.map((q) => ({ x: q.x, y: q.y })), 12), u: U,
        lx: round1(lane.x), lt: round1(lane.top), lb: round1(exit.y), le: round1(exit.end),
        gx: round1(gatePost.x), gy: round1(gatePost.y - 4),
        stalls: stalls.slice(0, 400).map((q, i) => [round1(q.x), round1(q.y), q.side, round1(q.aisle), empty.has(i) ? 1 : 0]),
      });
    }
  }

  function balesMarkup(item, env) {
    const ink = env.s.outline > 0 ? env.s.ink : '#2c241f';
    const bale = (dx, dy, turn) => `<rect x="${r1(item.x + dx - 4.6)}" y="${r1(item.y + dy - 6.2)}" width="9.2" height="6.2" rx="1.5" transform="rotate(${r1(turn)} ${P(item.x + dx, item.y + dy - 3)})"/>`;
    return `<g fill="#e3b85a" stroke="${ink}" stroke-width="1">${bale(-3.4, 0, -6 + item.turn * 8)}${bale(4.2, 0.4, 4)}${bale(0.4, -5.6, -3 + item.turn * 6)}</g>
      <ellipse cx="${r1(item.x + 0.4)}" cy="${r1(item.y - 11.6)}" rx="4.4" ry="1.5" fill="${env.capSnow}"/>`;
  }

  /** A frozen pond, swept clear for skating. */
  function frozenPond(shape, env, out, rand, tag) {
    const { s } = env;
    const deep = mix(s.ice, s.cliffDeep, 0.45);
    const hue = `skPond${out.defs.length}`;
    out.defs.push(`<linearGradient id="${hue}" gradientUnits="userSpaceOnUse" x1="${r1(shape.box.x0)}" y1="${r1(shape.box.y0)}" x2="${r1(shape.box.x1)}" y2="${r1(shape.box.y1)}">
        <stop offset="0" stop-color="${mix(s.ice, '#ffffff', 0.62)}"/>
        <stop offset="0.5" stop-color="${mix(s.ice, '#ffffff', 0.22)}"/>
        <stop offset="1" stop-color="${mix(s.ice, s.cliffDeep, 0.3)}"/>
      </linearGradient>`);
    const flat = [];
    // The snow banked up round the edge where it was cleared.
    flat.push(`<path d="${shape.d}" fill="${mix(s.shade, s.cliff, 0.35)}" stroke="${mix(s.shade, s.cliff, 0.35)}" stroke-width="13" stroke-linejoin="round" transform="translate(1.5 2.5)"/>
      <path d="${shape.d}" fill="${env.capSnow}" stroke="${env.capSnow}" stroke-width="11" stroke-linejoin="round"/>
      <path d="${shape.d}" fill="url(#${hue})" stroke="${deep}" stroke-width="1"/>`);
    const W = shape.box.x1 - shape.box.x0;
    const H = shape.box.y1 - shape.box.y0;
    // Light glancing off the ice, and the curls the skates have cut.
    let glints = '';
    for (let i = 0; i < clamp(Math.round(shape.area / 5000), 2, 9); i += 1) {
      const x = shape.box.x0 + rand() * W;
      const y = shape.box.y0 + rand() * H;
      const len = 22 + rand() * 46;
      const wide = 2.5 + rand() * 6;
      glints += `M${P(x, y)}l${r1(len * 0.55)} ${r1(-len)}l${r1(wide)} 0l${r1(-len * 0.55)} ${r1(len)}Z`;
    }
    let curls = '';
    for (let i = 0; i < clamp(Math.round(shape.area / 1300), 4, 40); i += 1) {
      const x = shape.box.x0 + rand() * W;
      const y = shape.box.y0 + rand() * H;
      const r = 5 + rand() * 13;
      const a = rand() * Math.PI * 2;
      const b = a + 1.4 + rand() * 2.6;
      curls += `M${P(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.7)}A${r1(r)} ${r1(r * 0.7)} 0 ${b - a > Math.PI ? 1 : 0} 1 ${P(x + Math.cos(b) * r, y + Math.sin(b) * r * 0.7)}`;
    }
    flat.push(`<g clip-path="url(#${tag})">
        <path d="${shape.d}" fill="none" stroke="${deep}" stroke-width="9" opacity="0.22"/>
        <path d="${glints}" fill="#ffffff" opacity="0.4"/>
        <path d="${curls}" fill="none" stroke="#ffffff" stroke-width="0.9" stroke-linecap="round" opacity="0.8"/>
      </g>`);
    // Lumps in the snowbank.
    let lumps = '';
    alongEdge(shape, 11).forEach((q) => {
      if (rand() < 0.35) return;
      const r = 3 + rand() * rand() * 6;
      lumps += `<ellipse cx="${r1(q.x + (rand() - 0.5) * 4)}" cy="${r1(q.y + (rand() - 0.5) * 4)}" rx="${r1(r)}" ry="${r1(r * 0.66)}"/>`;
    });
    flat.push(`<g fill="${mix(s.shade, s.cliff, 0.3)}" transform="translate(1 1.6)">${lumps}</g><g fill="${env.capSnow}">${lumps}</g>`);
    out.flat.push(`<g>${flat.join('')}</g>`);
    const glide = moving(hashStr(tag), env.s.seed);
    spotsIn(shape, rand, clamp(Math.round(shape.area / 2200), 3, 30), 8, 11).forEach((q) => {
      const skater = folk(rand, q.x, q.y, { skater: rand() < 0.5 ? -1 : 1 });
      if (!env.motion) out.posts.push(skater);
      // Each skater glides round a loop of their own, kept clear of the bank.
      const rx = clamp(shape.fromEdge(q.x, q.y) - 6, 4, 26);
      out.motion.push({ k: 'skate', x: round1(q.x), y: round1(q.y), rx: round1(rx), ry: round1(rx * 0.55), dir: skater.skater, dur: round1(5 + glide() * 6), at: round1(glide()), ...person(glide, skater.size) });
    });
  }

  /** A garden of glowing crystals round a ring of rune stones. */
  function crystalGarden(shape, env, out, rand) {
    const { s } = env;
    const flat = [];
    const glowing = env.light.lit ? env.light.colors : [s.glow];
    // Colour pooled on the snow, as if the ground itself were lit from below.
    let pools = '';
    spotsIn(shape, rand, clamp(Math.round(shape.area / 3500), 2, 14), 22, 30).forEach((q) => {
      pools += `<circle cx="${r1(q.x)}" cy="${r1(q.y)}" r="${r1(clamp(shape.fromEdge(q.x, q.y) * 0.8, 10, 38))}" fill="${pick(rand, glowing)}"/>`;
    });
    flat.push(`<path d="${shape.d}" fill="${mix(s.shade, s.glow, 0.3)}" opacity="0.5" filter="url(#skArtEdge)"/>
      <g filter="url(#skArtGlow)" opacity="0.7">${pools}</g>`);
    // The rune ring.
    if (shape.centre) {
      const c = shape.centre;
      const R = clamp(Math.min(shape.fromEdge(c.x, c.y) * 0.72, 46), 12, 46);
      const color = pick(rand, glowing);
      let runes = '';
      const count = 6 + Math.floor(rand() * 4);
      for (let i = 0; i < count; i += 1) {
        const a = (i / count) * Math.PI * 2 + 0.3;
        const x = c.x + Math.cos(a) * R * 0.6;
        const y = c.y + Math.sin(a) * R * 0.6 * SQUASH;
        runes += `M${P(x - 2, y)}l2 -2.4l2 2.4l-2 2.4Z`;
        out.posts.push({ type: 'stone', x: c.x + Math.cos(a) * R, y: c.y + Math.sin(a) * R * SQUASH, w: 6, h: 11 + rand() * 7, lean: (rand() - 0.5) * 3, color, tone: rand() });
      }
      flat.push(`<g fill="none" stroke="${color}" stroke-linecap="round">
          <ellipse cx="${r1(c.x)}" cy="${r1(c.y)}" rx="${r1(R * 0.82)}" ry="${r1(R * 0.82 * SQUASH)}" stroke-width="3.2"/>
          <ellipse cx="${r1(c.x)}" cy="${r1(c.y)}" rx="${r1(R * 0.4)}" ry="${r1(R * 0.4 * SQUASH)}" stroke-width="1.8"/>
          <path d="${runes}" stroke-width="1.3"/>
        </g>
        <ellipse cx="${r1(c.x)}" cy="${r1(c.y)}" rx="${r1(R * 0.82)}" ry="${r1(R * 0.82 * SQUASH)}" fill="none" stroke="#ffffff" stroke-width="0.8" opacity="0.9"/>`);
      out.sparks.push({ x: c.x, y: c.y, r: R * 0.9, color });
    }
    out.flat.push(`<g>${flat.join('')}</g>`);
    // Crystals in clusters, tallest in the middle of each.
    spotsIn(shape, rand, clamp(Math.round(shape.area / 1500), 3, 46), 7, 17).forEach((q) => {
      if (shape.centre && Math.hypot(q.x - shape.centre.x, q.y - shape.centre.y) < 20) return;
      const h = 12 + rand() * rand() * 26;
      out.ice.push(shardPiece(rand, q.x, q.y, h, env));
      for (let i = 0; i < 1 + Math.floor(rand() * 3); i += 1) {
        const side = i % 2 ? 1 : -1;
        out.ice.push(shardPiece(rand, q.x + side * h * (0.2 + rand() * 0.18), q.y + rand() * 2.5, h * (0.35 + rand() * 0.3), env));
      }
    });
  }

  /** A standing stone with a rune that glows. */
  function stoneMarkup(item, env) {
    const { s } = env;
    const { x, y, h } = item;
    const ink = s.outline > 0 ? s.ink : mix(s.cliffDeep, s.ink, 0.5);
    const w = item.w;
    const tip = { x: x + item.lean, y: y - h };
    const stone = mix('#8d95a6', '#5a6172', item.tone);
    const body = `M${P(x - w / 2, y)}L${P(tip.x - w * 0.42, tip.y + h * 0.16)}Q${P(tip.x, tip.y - 1.4)} ${P(tip.x + w * 0.42, tip.y + h * 0.2)}L${P(x + w / 2, y)}Z`;
    return `<path d="${body}" fill="${stone}" stroke="${ink}" stroke-width="1" stroke-linejoin="round"/>
      <path d="M${P(x + w * 0.1, y)}L${P(tip.x + w * 0.12, tip.y + h * 0.1)}L${P(tip.x + w * 0.42, tip.y + h * 0.2)}L${P(x + w / 2, y)}Z" fill="${mix(stone, '#101828', 0.3)}"/>
      <path d="M${P(x - 0.2 + item.lean * 0.5, y - h * 0.3)}v${r1(-h * 0.34)}m-1.5 ${r1(h * 0.1)}l1.5 ${r1(-h * 0.1)}l1.5 ${r1(h * 0.1)}" fill="none" stroke="${item.color}" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M${P(tip.x - w * 0.42, tip.y + h * 0.16)}Q${P(tip.x, tip.y - 2.6)} ${P(tip.x + w * 0.42, tip.y + h * 0.2)}Q${P(tip.x, tip.y + h * 0.08)} ${P(tip.x - w * 0.42, tip.y + h * 0.16)}Z" fill="${env.capSnow}"/>
      <ellipse cx="${r1(x)}" cy="${r1(y + 0.5)}" rx="${r1(w * 0.8)}" ry="${r1(w * 0.26)}" fill="${env.bankSnow}"/>`;
  }

  const LOT_LOOKS = { sleighs: sleighYard, pond: frozenPond, crystals: crystalGarden };

  /**
   * A parking lot is never painted as one. `look` chooses what stands there
   * instead: a yard of parked sleighs, a frozen pond with skaters, or a garden
   * of glowing crystals.
   */
  /**
   * A snow mound: a great heap of packed snow with a flat, drifted top, as tall
   * as a tunnel needs. It is laid down in bands from the back to the front, so
   * what stands in front of it stays in front. Paths drawn across it run
   * through it as tunnels: trail() cuts their mouths and traces their way over the top.
   */
  function snowMound(feature, env, out) {
    const mound = (env.mounds || []).find((m) => m.feature === feature);
    if (!mound) return;
    const { s } = env;
    const { shape, tall } = mound;
    const rand = rng(hashStr(feature.id) ^ Math.imul(s.seed, 40503));
    const tag = `skMound${out.defs.length}`;
    out.defs.push(`<path id="${tag}" d="${shape.d}"/>`);
    const snow = env.capSnow;
    const deep = mix(s.shade, s.cliffDeep, 0.3);
    const rim = mix(s.shade, s.cliffDeep, 0.5);
    const BAND = 14;
    // A heap of snow has no corner where its side meets its top: it rounds over. So it is built
    // in layers that step in as they rise, a little at first and more and more toward the top,
    // each a shade lighter than the one below.
    let turn = 0;
    shape.pts.forEach((q, i) => {
      const r = shape.pts[(i + 1) % shape.pts.length];
      turn += q.x * r.y - r.x * q.y;
    });
    const inward = turn > 0 ? 1 : -1;
    const drawnIn = (by) => shape.pts.map((q, i) => {
      const a = shape.pts[(i - 1 + shape.pts.length) % shape.pts.length];
      const c = shape.pts[(i + 1) % shape.pts.length];
      const len = Math.hypot(c.x - a.x, c.y - a.y) || 1;
      return { x: q.x - ((c.y - a.y) / len) * by * inward, y: q.y + ((c.x - a.x) / len) * by * inward };
    });
    const { round } = mound;
    const lifts = [0, 0.18, 0.36, 0.52, 0.66, 0.78, 0.87, 0.94, 0.985, 1];
    const layers = lifts.map((k, n) => {
      const id = `${tag}l${n}`;
      out.defs.push(`<path id="${id}" d="${blob(drawnIn(round * (1 - Math.sqrt(1 - k * k))))}"/>`);
      return { id, k, fill: mix(deep, snow, 0.3 + 0.7 * Math.pow(k, 0.8)) };
    });
    const crown = layers[layers.length - 1].id;
    for (let y0 = shape.box.y0 - 1, n = 0; y0 < shape.box.y1 + 1; y0 += BAND, n += 1) {
      const y1 = Math.min(shape.box.y1 + 1, y0 + BAND);
      out.defs.push(`<clipPath id="${tag}b${n}"><rect x="${r1(shape.box.x0 - 6)}" y="${r1(y0)}" width="${r1(shape.box.x1 - shape.box.x0 + 12)}" height="${r1(y1 - y0 + 0.8)}"/></clipPath>`);
      const body = layers.map((layer) => {
        const edge = layer.k === 0 ? ` stroke="${rim}" stroke-width="1.2" stroke-opacity="0.7"` : '';
        return `<g transform="translate(0 ${r1(-tall * layer.k)})"><use href="#${layer.id}" clip-path="url(#${tag}b${n})" fill="${layer.fill}"${edge} stroke-linejoin="round"/></g>`;
      }).join('');
      out.posts.push({ type: 'prop', x: (shape.box.x0 + shape.box.x1) / 2, y: y1, w: shape.box.x1 - shape.box.x0, h: tall, lift: 0, body });
    }
    if (s.shadows > 0) out.shade.push(`<path d="${shape.d}" opacity="${r2(0.25 + s.shadows * 0.25)}" transform="translate(${r1(3 + tall * 0.35)} ${r1(4 + tall * 0.2)})"/>`);
    // Soft light over the whole top: shaded where it falls away, brightest toward the light.
    out.defs.push(`<clipPath id="${tag}t"><use href="#${layers[4].id}" transform="translate(0 ${r1(-tall * layers[4].k)})"/></clipPath>`);
    out.posts.push({
      type: 'prop', x: (shape.box.x0 + shape.box.x1) / 2, y: shape.box.y1 + 1.05, w: 1, h: 1, lift: 0,
      body: `<g clip-path="url(#${tag}t)"><use href="#${crown}" transform="translate(0 ${r1(-tall)})" fill="none" stroke="${mix(s.shade, s.cliffDeep, 0.2)}" stroke-width="${r1(clamp(Math.sqrt(shape.area) * 0.2, 16, 50))}" stroke-linejoin="round" opacity="0.3" filter="url(#skArtGlowSoft)"/>
        <use href="#${crown}" transform="translate(${r1(-tall * 0.3)} ${r1(-tall - tall * 0.35)})" fill="none" stroke="#ffffff" stroke-width="${r1(clamp(round * 0.8, 6, 16))}" stroke-linejoin="round" opacity="0.6" filter="url(#skArtSoft)"/></g>`,
    });
    // Drifts and hollows across the top, so it reads as heaped snow and not a slab.
    const count = clamp(Math.round(shape.area / 1400), 3, 60);
    for (let i = 0, tries = 0; i < count && tries < count * 8; tries += 1) {
      const x = lerp(shape.box.x0, shape.box.x1, rand());
      const y = lerp(shape.box.y0, shape.box.y1, rand());
      if (!shape.inside(x, y) || shape.fromEdge(x, y) < round + 8) continue;
      i += 1;
      const wide = 7 + rand() * 13;
      const sag = 1.5 + rand() * 2.5;
      const ty = y - tall;
      const d = `M${P(x - wide, ty)}Q${P(x, ty - sag * 2)} ${P(x + wide, ty)}`;
      out.posts.push({
        type: 'prop', x, y: Math.ceil((y - shape.box.y0 + 1) / BAND) * BAND + shape.box.y0 - 1 + 0.1, w: wide * 2, h: 1, lift: 0,
        body: `<path d="${d}" fill="none" stroke="${mix(s.shade, s.cliffDeep, 0.2)}" stroke-width="1.3" stroke-linecap="round" opacity="0.45" transform="translate(0 1.4)"/>
          <path d="${d}" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" opacity="0.9"/>`,
      });
    }
  }

  function parkingLot(feature, env, out) {
    if (!feature.points || feature.points.length < 3) return;
    const shape = areaShape(feature, env);
    if (shape.area < 400) return;
    const rand = rng(hashStr(feature.id) ^ Math.imul(env.s.seed, 40503));
    const tag = `skLot${out.defs.length}`;
    out.defs.push(`<clipPath id="${tag}"><path d="${shape.d}"/></clipPath>`);
    (LOT_LOOKS[feature.look] || sleighYard)(shape, env, out, rand, tag, feature);
  }

  /* ------------------------------ grand arches ---------------------------- */

  /**
   * A grand arch: a tall pillar of castle ice at every point of the path, and
   * a great arch of ice sprung between each pair, so three points make two
   * arches. The arch is a ring of ice lifted off the ground: its top carries
   * snow, the side that faces the viewer shows the opening, and icicles hang
   * from its underside. One that runs across the page shows its whole opening.
   * One that runs up the page is seen end on, as two pillars and the snow
   * along its back.
   */
  function grandArch(feature, env, out) {
    const { s } = env;
    const rand = rng(hashStr(feature.id) ^ Math.imul(s.seed, 40503));
    const posts = feature.points.filter((p, i, all) => !i || Math.hypot(p.x - all[i - 1].x, p.y - all[i - 1].y) > 2);
    const wide = clamp(feature.width, 6, 120);
    const R = wide / 2;
    const tall = (wide * 1.5 + 16) * Math.pow(s.castleHeight, 0.8);
    const girth = R * 0.6;
    const fine = r1(clamp(wide * 0.035, 0.6, 1.4));

    posts.forEach((p) => {
      out.ice.push(...turret(rand, p.x, p.y, R * (0.94 + rand() * 0.12), tall * (0.97 + rand() * 0.06), env, { tiers: 2, flare: 0.08 + rand() * 0.08 }));
      if (s.shadows > 0) {
        out.shade.push(env.resort > 0
          ? cast(env, p.x, p.y, R * 2.3, tall * 1.5)
          : `<ellipse cx="${r1(p.x + R * 0.3)}" cy="${r1(p.y + R * 0.2)}" rx="${r1(R * 1.3)}" ry="${r1(Math.max(2, R * 0.5))}"/>`);
      }
    });

    for (let n = 1; n < posts.length; n += 1) {
      const a = posts[n - 1];
      const b = posts[n];
      const span = Math.hypot(b.x - a.x, b.y - a.y);
      // Pillars that all but touch have no room for an arch between them.
      if (span < R * 2.6) continue;
      // Across the arch, toward the viewer.
      let nx = -(b.y - a.y) / span;
      let ny = (b.x - a.x) / span;
      if (ny < 0) {
        nx = -nx;
        ny = -ny;
      }
      const foot = tall * 0.96;
      const crown = tall + clamp(span * 0.16, 4, tall * 0.45);
      const ring = clamp(wide * 0.5, 6, 24);
      const spring = tall * 0.36;
      // How much of the arch's face the viewer sees: all of it across the page, none of it end on.
      const facing = ny;
      const inset = (R * 0.5) / span;
      const steps = clamp(Math.round(span / 4), 12, 72);
      const near = [];
      const far = [];
      const under = [];
      const ground = [];
      for (let i = 0; i <= steps; i += 1) {
        const t = lerp(inset, 1 - inset, i / steps);
        const round = Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2));
        const gx = lerp(a.x, b.x, t);
        const gy = lerp(a.y, b.y, t);
        // The top climbs fast and runs level, like the head of a gate; the opening under it is a round arch.
        const outer = lerp(foot, crown, Math.pow(round, 0.4));
        const inner = lerp(spring, crown - ring, round);
        const sx = gx + nx * girth;
        const sy = gy + ny * girth * SQUASH;
        near.push({ x: sx, y: sy - outer });
        under.push({ x: sx, y: sy - inner });
        far.push({ x: gx - nx * girth, y: gy - ny * girth * SQUASH - outer });
        ground.push(sy);
      }
      const run = (list) => list.map((q, i) => `${i ? 'L' : 'M'}${P(q.x, q.y)}`).join('');
      const back = (list) => list.slice().reverse().map((q) => `L${P(q.x, q.y)}`).join('');
      const tint = env.light.index((a.x + b.x) / 2, (a.y + b.y) / 2);
      // One shading for the whole arch, so it reads as a single piece of ice however it is cut up below.
      const xs = [...near, ...under].map((q) => q.x);
      const shade = `skArch${out.defs.length}`;
      out.defs.push(`<linearGradient id="${shade}" gradientUnits="userSpaceOnUse" x1="${r1(Math.min(...xs) - girth)}" y1="0" x2="${r1(Math.max(...xs) + girth)}" y2="0">${iceStops(env, tint)}</linearGradient>`);
      out.inks.push({ d: `${run(near)}${back(under)}Z${run(far)}${back(near)}Z`, w: wide });
      if (s.shadows > 0) {
        const reach = tall * (0.3 + env.resort * 0.9) * 0.5;
        out.shade.push(`<path d="M${P(a.x, a.y)}L${P(b.x, b.y)}" fill="none" stroke-width="${r1(girth * 1.6)}" stroke-linecap="round" transform="translate(${r1(env.sun.x * reach)} ${r1(env.sun.y * reach)})"/>`);
      }
      if (env.light.lit && s.castleGlow > 0) {
        out.sparks.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - spring, r: clamp(span * 0.3, 10, 60), color: env.light.colors[tint] });
      }

      // The arch is painted in stretches, each sorted by where it stands, so
      // whatever is behind one end and in front of the other falls in the right place.
      const cuts = clamp(Math.round(span / 40), 2, 8);
      for (let c = 0; c < cuts; c += 1) {
        const i0 = Math.round((c / cuts) * steps);
        const i1 = Math.round(((c + 1) / cuts) * steps);
        const cut = (list) => list.slice(i0, i1 + 1);
        const body = [`<path d="${run(cut(far))}${back(cut(near))}Z" fill="${env.capSnow}"/>
          <path d="${run(cut(near))}${back(cut(under))}Z" fill="url(#${shade})"/>`];
        // The joints between its blocks, the bright line along its top edge and the shade under it.
        let joints = '';
        for (let i = i0 + 1; i < i1 && facing > 0.3; i += 1) {
          if (i % 3 === 0) joints += `M${P(near[i].x, near[i].y)}L${P(lerp(near[i].x, under[i].x, 0.5), lerp(near[i].y, under[i].y, 0.5))}`;
        }
        if (joints) body.push(`<path d="${joints}" fill="none" stroke="#ffffff" stroke-width="${fine}" stroke-linecap="round" opacity="0.5"/>`);
        body.push(`<path d="${run(cut(under))}" fill="none" stroke="${env.iceDeep}" stroke-width="${r1(clamp(ring * 0.22, 1, 3.4))}" stroke-linejoin="round" opacity="0.42" transform="translate(0 ${r1(-clamp(ring * 0.1, 0.5, 1.6))})"/>
          <path d="${run(cut(near))}" fill="none" stroke="${env.capSnow}" stroke-width="${r1(clamp(ring * 0.28, 1.4, 4.4))}" stroke-linejoin="round" stroke-linecap="round" transform="translate(0 ${r1(clamp(ring * 0.1, 0.5, 1.8))})"/>`);
        // Icicles from the underside, longest where the arch is thickest.
        let hang = '';
        for (let i = i0; i < i1; i += 1) {
          if (rand() < 0.3 || facing < 0.3) continue;
          const q = under[i];
          const next = under[i + 1];
          const thick = q.y - near[i].y;
          const len = clamp(thick * (0.12 + rand() * rand() * 0.5), 1.5, spring * 0.5);
          const w = Math.hypot(next.x - q.x, next.y - q.y) * (0.22 + rand() * 0.2);
          const hx = lerp(q.x, next.x, rand());
          const hy = lerp(q.y, next.y, 0.5);
          hang += `M${P(hx - w, hy - 0.4)}L${P(hx + w * 0.2, hy + len)}L${P(hx + w, hy - 0.4)}Z`;
        }
        if (hang) body.push(`<path d="${hang}" fill="${env.icicle}" stroke="${env.iceEdge}" stroke-width="0.45" stroke-linejoin="round"/>`);
        out.posts.push({ type: 'prop', x: (near[i0].x + near[i1].x) / 2, y: Math.max(...ground.slice(i0, i1 + 1)) - 0.02, w: wide, h: crown, lift: 0, body: body.join('') });
      }

      // A keystone at the crown with a gold star, so the way in is marked. An arch seen end on shows none.
      if (facing < 0.4) continue;
      const mid = Math.round(steps / 2);
      const top = near[mid];
      const low = under[mid];
      const kw = clamp(ring * 0.6, 3, 12);
      const stone = `M${P(top.x - kw, top.y - kw * 0.5)}L${P(top.x + kw, top.y - kw * 0.5)}L${P(low.x + kw * 0.62, low.y + kw * 0.16)}L${P(low.x - kw * 0.62, low.y + kw * 0.16)}Z`;
      const e = { x: (top.x + low.x) / 2, y: (top.y + low.y) / 2 - kw * 0.1, r: kw * 0.6 };
      const k = e.r * 0.3;
      out.inks.push({ d: stone, w: wide });
      out.posts.push({
        type: 'prop',
        x: top.x,
        y: ground[mid] + 0.02,
        w: kw * 2,
        h: crown,
        lift: 0,
        body: `<path d="${stone}" fill="url(#${shade})"/><path d="${stone}" fill="#ffffff" opacity="0.3"/>
          <path d="M${P(top.x - kw * 1.1, top.y - kw * 0.5)}Q${P(top.x, top.y - kw * 1.25)} ${P(top.x + kw * 1.1, top.y - kw * 0.5)}Z" fill="${env.capSnow}"/>
          <path d="M${P(e.x, e.y - e.r)}L${P(e.x + k, e.y - k)}L${P(e.x + e.r, e.y)}L${P(e.x + k, e.y + k)}L${P(e.x, e.y + e.r)}L${P(e.x - k, e.y + k)}L${P(e.x - e.r, e.y)}L${P(e.x - k, e.y - k)}Z" fill="${SHOW.gold}" stroke="${showInk(env)}" stroke-width="${r1(clamp(kw * 0.08, 0.4, 0.9))}" stroke-linejoin="round"/>`,
      });
    }
  }

  /* -------------------------------- fences -------------------------------- */

  const FENCE_WOOD = ['#8a5a32', '#7a4d2b', '#9a6a3e', '#6f4526'];

  /**
   * A fence along a line. `look` chooses the kind: rope strung between posts,
   * a palisade of sharpened logs, or split rails. Its width sets how big it
   * stands. Every post and stake joins the scene, so nearer things overlap it.
   */
  function fence(feature, env, out) {
    const { s } = env;
    const look = ['rope', 'palisade', 'rail'].includes(feature.look) ? feature.look : 'rope';
    const rand = rng(hashStr(feature.id) ^ Math.imul(s.seed, 40503));
    const ink = s.outline > 0 ? s.ink : mix(s.cliffDeep, s.ink, 0.5);
    const size = clamp(feature.width, 4, 60);
    const tall = look === 'palisade' ? 5 + size * 1.25 : 3.5 + size * 0.75;
    const stake = clamp(tall * 0.3, 2.4, 9);
    const step = look === 'palisade' ? stake * 0.92 : tall * (look === 'rope' ? 2.3 : 2.5);
    const { samples, total } = resample(feature.points, 2);
    if (total < step * 0.9 || samples.length < 2) return;
    const count = Math.max(1, Math.round(total / step));
    const posts = [];
    for (let i = 0; i <= count; i += 1) {
      const q = samples[Math.round((i / count) * (samples.length - 1))];
      posts.push({ x: q.x, y: q.y, tall: tall * (0.92 + rand() * 0.16) });
    }
    const line = r1(clamp(tall * 0.07, 0.6, 1.3));
    if (s.shadows > 0) {
      const reach = tall * (0.3 + env.resort * 0.9) * 0.5;
      out.shade.push(`<path d="${posts.map((q, i) => `${i ? 'L' : 'M'}${P(q.x, q.y)}`).join('')}" fill="none" stroke-width="${r1(clamp(tall * (look === 'palisade' ? 0.7 : 0.25), 1.2, 12))}" stroke-linecap="round" stroke-linejoin="round" transform="translate(${r1(env.sun.x * reach + 0.6)} ${r1(env.sun.y * reach + 0.8)})"/>`);
    }

    if (look === 'palisade') {
      posts.forEach((q, i) => {
        const wood = FENCE_WOOD[(i + Math.floor(rand() * 2)) % FENCE_WOOD.length];
        const w = stake * (0.92 + rand() * 0.2);
        const top = q.y - q.tall;
        const point = w * (0.75 + rand() * 0.3);
        const body = `M${P(q.x - w / 2, q.y)}V${r1(top + point)}L${P(q.x, top)}L${P(q.x + w / 2, top + point)}V${r1(q.y)}Z`;
        // Every few stakes a band of rope shows, lashing them together.
        const band = top + q.tall * 0.42;
        out.posts.push({
          type: 'fence',
          x: q.x,
          y: q.y,
          w,
          h: q.tall,
          lift: 0,
          body: `<path d="${body}" fill="${wood}" stroke="${ink}" stroke-width="${line}" stroke-linejoin="round"/>
            <path d="M${P(q.x - w * 0.18, q.y - 1)}V${r1(top + point * 1.1)}" stroke="${mix(wood, '#ffffff', 0.28)}" stroke-width="${r1(w * 0.2)}" stroke-linecap="round" opacity="0.7"/>
            <path d="M${P(q.x - w / 2, band)}H${r1(q.x + w / 2)}" stroke="${mix(wood, '#1a0f08', 0.5)}" stroke-width="${r1(clamp(q.tall * 0.08, 0.8, 2))}"/>
            <path d="M${P(q.x - w * 0.34, top + point * 0.7)}L${P(q.x, top - 0.4)}L${P(q.x + w * 0.34, top + point * 0.7)}Q${P(q.x, top + point * 0.42)} ${P(q.x - w * 0.34, top + point * 0.7)}Z" fill="${env.capSnow}"/>`,
        });
      });
      return;
    }

    const wood = pick(rand, FENCE_WOOD);
    const pw = clamp(tall * 0.24, 1.6, 6);
    posts.forEach((q, i) => {
      const next = posts[i + 1];
      const top = q.y - q.tall;
      let span = '';
      if (next && look === 'rope') {
        // Rope hangs from just under one post top to the next, sagging in between.
        const from = { x: q.x, y: top + q.tall * 0.2 };
        const to = { x: next.x, y: next.y - next.tall * 0.8 };
        const sag = Math.hypot(to.x - from.x, to.y - from.y) * (0.16 + rand() * 0.08);
        const d = `M${P(from.x, from.y)}Q${P((from.x + to.x) / 2, (from.y + to.y) / 2 + sag)} ${P(to.x, to.y)}`;
        span = `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${r1(clamp(tall * 0.2, 1.6, 3.4))}" stroke-linecap="round"/>
          <path d="${d}" fill="none" stroke="#d9b877" stroke-width="${r1(clamp(tall * 0.11, 0.9, 2))}" stroke-linecap="round"/>`;
      } else if (next) {
        // Two rails, the lower one a little crooked, with snow lying along the upper.
        const rails = [0.82, 0.42].map((k, n) => {
          const dip = n ? (rand() - 0.5) * tall * 0.12 : 0;
          return `M${P(q.x, q.y - q.tall * k)}L${P(next.x, next.y - next.tall * k + dip)}`;
        });
        span = `<path d="${rails.join('')}" fill="none" stroke="${ink}" stroke-width="${r1(clamp(tall * 0.3, 2, 4.6))}" stroke-linecap="round"/>
          <path d="${rails.join('')}" fill="none" stroke="${mix(wood, '#ffffff', 0.16)}" stroke-width="${r1(clamp(tall * 0.17, 1.1, 2.8))}" stroke-linecap="round"/>
          <path d="${rails[0]}" fill="none" stroke="${env.capSnow}" stroke-width="${r1(clamp(tall * 0.09, 0.6, 1.5))}" stroke-linecap="round" transform="translate(0 ${r1(-clamp(tall * 0.08, 0.6, 1.4))})" opacity="0.9"/>`;
      }
      const post = `<path d="M${P(q.x - pw / 2, q.y)}V${r1(top + pw * 0.4)}Q${P(q.x, top - pw * 0.3)} ${P(q.x + pw / 2, top + pw * 0.4)}V${r1(q.y)}Z" fill="${wood}" stroke="${ink}" stroke-width="${line}" stroke-linejoin="round"/>
        <ellipse cx="${r1(q.x)}" cy="${r1(top + pw * 0.12)}" rx="${r1(pw * 0.62)}" ry="${r1(pw * 0.36)}" fill="${env.capSnow}"/>
        <ellipse cx="${r1(q.x)}" cy="${r1(q.y + 0.3)}" rx="${r1(pw * 0.95)}" ry="${r1(pw * 0.36)}" fill="${env.bankSnow}"/>`;
      // The stretch to the next post is painted with whichever of the two stands nearer.
      out.posts.push({ type: 'fence', x: q.x, y: q.y, w: pw, h: q.tall, lift: 0, body: post });
      if (span) out.posts.push({ type: 'fence', x: (q.x + next.x) / 2, y: Math.max(q.y, next.y) - 0.01, w: pw, h: q.tall, lift: 0, body: span });
    });
  }

  /* --------------------------------- paint -------------------------------- */

  function environment(s, ctx, kit) {
    const light = lightField(s);
    const resort = clamp(Number(s.resort) || 0, 0, 1);
    const shadowInk = mix(s.cliffDeep, '#0a1a33', 0.45);
    return {
      s,
      ctx,
      light,
      resort,
      // The picture can run past the drawing on every side; the frame is its full extent.
      frame: ctx.frame || { x0: 0, y0: 0, x1: ctx.W, y1: ctx.H },
      setting: ctx.setting || 'island',
      // Light comes from the upper left, so shadows fall down and to the right.
      sun: { x: 0.84, y: 0.54 },
      geo: kit.geo,
      STAMP_SIZE: kit.STAMP_SIZE,
      // A bake for guests: the things that move are left out, and drawn live over the picture.
      motion: Boolean(kit.motion),
      onSnow: kit.onSnow,
      iceEdge: mix(s.cliffDeep, s.ice, 0.4),
      iceDeep: mix(s.ice, s.cliffDeep, 0.55),
      // How far the ice strays from round: rounded juts and broken corners.
      rough: 0.35 + (Number(s.castleRagged) || 0) * 1.1,
      icicle: mix(s.ice, '#ffffff', 0.66),
      iceInk: mix(s.ink, s.cliffDeep, 0.6),
      topShade: mix(s.shade, s.ice, 0.4),
      capSnow: mix(s.snow, '#ffffff', 0.6),
      bankSnow: mix(s.snow, s.shade, 0.3),
      shadowInk,
      // Resort maps shade their snow blue, not grey.
      castInk: mix(shadowInk, mix(s.shade, s.cliffDeep, 0.72), resort * 0.6),
      floor: mix('#143038', s.cliffDeep, 0.2),
      water: mix(s.cliffDeep, '#12507e', 0.55),
    };
  }

  /**
   * Returns the painted layers for a drawing. `ctx` is the Skin tab's scene
   * plan (islands, crystals, the frame and setting) and `kit` lends it the
   * Draw tab's geometry.
   *
   *   defs    gradients, blurs and tree shapes the layers use
   *   mask    the misty edge of a forest or water picture, or ''
   *   clip    the land below a skyline of mountains or a far shore, or ''
   *   under   what the park sits in: forest floor and mountains, or water
   *   light   sun and shade modelled on the snow
   *   ground  marks on the open snow
   *   floor   coloured light the castle throws on the snow
   *   flat    trails, boardwalks, bridges and tubing hills, in drawing order
   *   shadows cast by everything that stands up
   *   scene   the castle, trees, buildings and the rest, painted back to front
   *   haze    distance paling toward the top of the picture
   */
  function paint(drawing, s, ctx, kit) {
    const env = environment(s, ctx, kit);
    env.crossings = crossings(drawing);
    env.slideOvers = slideOvers(drawing, s);
    // Snow mounds: how high each stands, and whether a spot is under one.
    env.mounds = drawing.features
      .filter((f) => f.type === 'path' && f.style === 'mound' && Array.isArray(f.points) && f.points.length >= 3)
      .map((f) => {
        const shape = areaShape(f, env);
        const tall = clamp(Math.sqrt(shape.area) * 0.11, 16, 28);
        // How far its shoulder rounds in: as far as it is tall, but never so far a small one closes up.
        return { feature: f, shape, tall, round: Math.min(tall * 1.1, Math.sqrt(shape.area) * 0.2) };
      })
      .filter((m) => m.shape.area >= 400);
    /** How high the snow of a mound lies over a spot: lower over its rounded shoulder than over its middle. */
    env.moundTop = (x, y) => {
      let top = 0;
      env.mounds.forEach((m) => {
        if (!m.shape.inside(x, y)) return;
        const d = clamp(m.shape.fromEdge(x, y) / m.round, 0, 1);
        top = Math.max(top, m.tall * Math.sqrt(1 - (1 - d) * (1 - d)));
      });
      return top;
    };
    env.moundAt = (x, y) => {
      let tall = 0;
      env.mounds.forEach((m) => { if (m.tall > tall && m.shape.inside(x, y)) tall = m.tall; });
      return tall;
    };
    env.wallTops = [];
    drawing.features.forEach((f) => {
      if (f.type !== 'path' || f.style !== 'wall' || !f.points || f.points.length < 2) return;
      const thick = Math.max(4, f.width);
      for (let i = 1; i < f.points.length; i += 1) {
        const a = f.points[i - 1];
        const b = f.points[i];
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        env.wallTops.push({ a, b, dx: (b.x - a.x) / len, dy: (b.y - a.y) / len, half: wallHalf(thick), tall: wallHeight(thick, s) });
      }
    });
    const block = blockers(drawing, env);
    const out = { flat: [], posts: [], pools: [], shade: [], glow: [], defs: [], ice: [], sparks: [], inks: [], motion: [] };
    // Rivers lie under every trail and bridge, whichever was drawn first. All their
    // banks go down, then all their ice, so two that meet run into each other.
    const rivers = drawing.features.filter((f) => f.type === 'path' && f.style === 'river').map((f) => iceRiver(f, env, out)).filter(Boolean);
    if (rivers.length) out.flat.push(`<g>${['bank', 'rim', 'ice', 'marks', 'drifts'].map((layer) => rivers.map((river) => river[layer]).join('')).join('')}</g>`);
    drawing.features.forEach((f) => {
      if (f.type !== 'path' || f.style === 'ground' || f.style === 'wall' || f.style === 'river') return;
      if (f.style === 'tubing') tubingHill(f, env, out);
      else if (f.style === 'slide') iceSlide(f, env, out);
      else if (f.style === 'parking') parkingLot(f, env, out);
      else if (f.style === 'mound') snowMound(f, env, out);
      else if (f.style === 'fence') fence(f, env, out);
      else if (f.style === 'arch') grandArch(f, env, out);
      else if (f.style === 'boardwalk' || f.style === 'bridge') boardwalk(f, env, out);
      else if (f.style === 'sleighway') trail(f, env, out, { kind: 'sleigh' });
      // A walkway is painted over the castle, further down.
      else if (f.style !== 'walkway') trail(f, env, out);
    });
    // Fountains, thrones and slides bring their own ice, which joins the castle's.
    fountains(drawing, env, out);
    thrones(drawing, env, out);
    iceBars(drawing, env, out);
    const raised = raisedWalls(drawing, env);
    out.ice.push(...raised.pieces);
    const built = castle(drawing, ctx, env, out.ice);
    built.shade.push(...raised.shade);
    // A path going over a wall opens it there. A walkway goes over wherever it crosses, unless it is marked
    // to go under; where it runs along a wall it is up on top of it.
    env.crossings.forEach((c) => {
      if (c.wall.style === 'wall' && c.mode === 'through' && c.path.style !== 'walkway') cutAt(built, c, env);
    });
    const walks = [];
    drawing.features.forEach((f) => {
      if (f.type !== 'path' || f.style !== 'walkway' || !f.points || f.points.length < 2) return;
      cutThrough(built, f, env);
      trail(f, env, out, { kind: 'walkway', into: walks });
    });
    // Whatever is on the upper level is drawn raised, over whatever it crosses on the ground (see trail()).
    const trees = forest(drawing, ctx, env, block);
    const huts = buildings(drawing, env);
    lampPosts(drawing, env, out);
    sleighs(drawing, env, out);
    firePits(drawing, env, out);
    snowmen(ctx, env, block, out);
    const wood = env.setting === 'forest' ? woods(ctx, env, block) : [];

    // On a resort-style map every shadow is long and falls the same way.
    const long = env.resort > 0;
    const foot = (x, y, w) => `<ellipse cx="${r1(x + w * 0.22)}" cy="${r1(y + 0.5)}" rx="${r1(w * 0.5)}" ry="${r1(Math.max(1.2, w * 0.17))}"/>`;
    const shade = [...built.shade];
    trees.forEach((t) => shade.push(long ? cast(env, t.x, t.y, t.w, t.h) : foot(t.x, t.y, t.w)));
    wood.forEach((t) => {
      if (t.lit) shade.push(long ? cast(env, t.x, t.y, t.w * 0.9, t.h * 0.9) : foot(t.x, t.y, t.w));
    });
    huts.forEach((b) => {
      shade.push(long
        ? castBox(env, b.x, b.y, b.W * 1.1, b.W * 0.8)
        : `<ellipse cx="${r1(b.x + b.W * (b.flip ? -0.2 : 0.2))}" cy="${r1(b.y - b.W * 0.02)}" rx="${r1(b.W * 0.78)}" ry="${r1(b.W * 0.2)}"/>`);
    });
    out.posts.forEach((q) => {
      if (q.type === 'post') {
        shade.push(long
          ? cast(env, q.x, q.y, q.size * 0.4, q.size)
          : `<ellipse cx="${r1(q.x + q.size * 0.22)}" cy="${r1(q.y + 0.4)}" rx="${r1(q.size * 0.36)}" ry="${r1(Math.max(1, q.size * 0.1))}"/>`);
      } else if (q.type === 'snowman' || (q.type === 'folk' && !q.lift)) {
        shade.push(long ? cast(env, q.x, q.y, q.w, q.h) : foot(q.x, q.y, q.w));
      } else if (q.type === 'sleigh') {
        shade.push(long ? castBox(env, q.x, q.y, q.w, q.h * 0.55) : foot(q.x, q.y, q.w));
      }
    });
    const shadows = s.shadows > 0 && shade.length
      ? `<g fill="${env.castInk}" stroke="${env.castInk}" opacity="${r2(s.shadows * (0.36 + env.resort * 0.34))}" filter="url(#skArtSoft)">${shade.join('')}</g>`
      : '';

    // Everything that stands up is painted back to front, so nearer pieces overlap farther ones.
    // The deep woods are a soft backdrop of their own; only the trees along the clearing join the scene.
    const backdrop = wood.filter((t) => t.deep).map((t) => t.use).join('');
    const standing = [...built.pieces, ...trees, ...huts, ...out.posts, ...wood.filter((t) => !t.deep)].sort((a, b) => a.y - b.y);
    const scene = standing.map((item) => {
      switch (item.type) {
        case 'wood': return item.use;
        case 'tree': return treeMarkup(item, env);
        case 'hut': return hutMarkup(item, env);
        case 'post': return postMarkup(item, env);
        case 'gate': return gateMarkup(item, env);
        case 'folk': return folkMarkup(item, env);
        case 'slide': return item.body;
        case 'fence': return item.body;
        case 'prop': return item.body;
        case 'bales': return balesMarkup(item, env);
        case 'stone': return stoneMarkup(item, env);
        case 'sleigh': return sleighMarkup(item, env);
        case 'fire': return fireMarkup(item, env);
        case 'fountain': return fountainMarkup(item);
        case 'snowman': return snowmanMarkup(item, env);
        default: return pieceMarkup(item, env);
      }
    }).join('');
    const lamps = out.posts.filter((q) => q.type === 'post');
    const fires = out.posts.filter((q) => q.type === 'fire');
    const sparks = out.sparks.length
      ? `<g style="mix-blend-mode:screen" filter="url(#skArtGlow)" opacity="0.6">${out.sparks.map((q) => `<circle cx="${r1(q.x)}" cy="${r1(q.y)}" r="${r1(q.r)}" fill="${q.color}"/>`).join('')}</g>`
      : '';
    const lanterns = (lamps.length || fires.length) && s.lampGlow > 0
      ? `<g style="mix-blend-mode:screen" filter="url(#skArtGlowSoft)" opacity="${r2(0.3 + s.lampGlow * 0.5)}">${lamps.map((q) => `<circle cx="${r1(q.x)}" cy="${r1(q.y - q.size * 0.8)}" r="${r1(q.size * 0.5)}" fill="${q.aurora ? s.glow : s.lamp}"/>`).join('')}${fires.map((q) => `<circle cx="${r1(q.x)}" cy="${r1(q.y - q.r * 0.6)}" r="${r1(q.r * 1.7)}" fill="#ffab4d"/>`).join('')}</g>`
      : '';
    const motion = motionList(drawing, env, out, built, huts);
    const surround = env.setting !== 'island';
    const mist = surround ? mistDefs(env) : { defs: '', mask: '' };
    const land = landDefs(env);
    let under = '';
    if (env.setting === 'forest') under = `${forestGround(ctx, env)}<g filter="url(#skArtHush)">${backdrop}</g>`;
    else if (env.setting === 'water') under = waterGround(ctx, env);
    return {
      defs: `${blurDefs(env)}${iceDefs(env)}${lightDefs(ctx, env)}${settingDefs(env)}${mist.defs}${land.defs}${out.defs.join('')}`,
      mask: mist.mask,
      clip: land.clip,
      under,
      light: snowLight(ctx, env),
      ground: `${forestFloor(trees, env)}${snowDetail(drawing, ctx, env, block)}`,
      floor: castleFloor(built, env),
      flat: `${underTrails(out, env)}${poolMarkup(out.pools)}${out.flat.join('')}`,
      shadows,
      scene: `${walks.join('')}${castleInk(built, env)}${slideInk(out, env)}${scene}${castleLights(built, env)}${windowGlow(huts, env)}${lanterns}${sparks}`,
      haze: hazeLayer(env),
      motion,
    };
  }

  /** Everything in the picture that moves, for the guest map to draw live. */
  function motionList(drawing, env, out, built, huts) {
    const { s } = env;
    const items = [...out.motion];
    // Smoke from every chimney.
    huts.forEach((b) => {
      if (!b.smoke) return;
      items.push({ k: 'smoke', x: round1(b.x + (b.flip ? -b.smoke.x : b.smoke.x)), y: round1(b.y + b.smoke.y), r: round1(b.smoke.r) });
    });
    // Horses at every sleigh that has one.
    out.posts.forEach((q) => {
      // A visitor's horse is drawn with it, as it comes and goes.
      if (q.type !== 'sleigh' || q.horse === false || q.visitor) return;
      items.push({ k: 'horse', x: round1(q.x), y: round1(q.y), u: Math.round(q.u * 1000) / 1000, left: q.left ? 1 : 0, coat: q.coat, rug: q.rug });
    });
    // Pennants on the castle's turrets.
    built.pieces.forEach((p) => {
      if (!p.flag) return;
      const pole = 7 + p.flag.size * 4;
      items.push({ k: 'flag', x: round1(p.x), y: round1(p.peak - pole), fly: round1((5 + p.flag.size * 4) * p.flag.side), c: p.flag.color });
    });
    // Lamps and lanterns breathe a little.
    if (s.lampGlow > 0) {
      out.posts.filter((q) => q.type === 'post').slice(0, 80).forEach((q) => {
        items.push({ k: 'glow', x: round1(q.x), y: round1(q.y - q.size * 0.8), r: round1(q.size * 0.55), c: q.aurora ? s.glow : s.lamp });
      });
    }
    // The castle's sparkles, and the glints on the throne, the arches and the ice bar.
    const twinkle = moving(hashStr('twinkle'), s.seed);
    out.sparks.slice(0, 60).forEach((q) => {
      items.push({ k: 'twinkle', x: round1(q.x + (twinkle() - 0.5) * q.r * 0.6), y: round1(q.y + (twinkle() - 0.5) * q.r * 0.4), r: round1(clamp(q.r * 0.16, 2.5, 9)), c: q.color });
    });
    // Glints on open water round an island.
    if (env.setting === 'water') {
      const f = env.frame;
      const sea = moving(hashStr('sea'), s.seed);
      let made = 0;
      for (let tries = 0; tries < 400 && made < 40; tries += 1) {
        const x = f.x0 + sea() * (f.x1 - f.x0);
        const y = f.y0 + sea() * (f.y1 - f.y0);
        if (env.onSnow(env.ctx, x, y, 26)) continue;
        items.push({ k: 'glint', x: round1(x), y: round1(y), r: round1(2.5 + sea() * 3) });
        made += 1;
      }
    }
    return { v: 1, ink: s.outline > 0 ? s.ink : '#2c241f', outline: s.outline > 0 ? 1 : 0, items };
  }

  return { paint, buildingLooks, cutThrough, crossings };
})();

if (typeof window !== 'undefined') window.ParkSkinArt = ParkSkinArt;
if (typeof module !== 'undefined') module.exports = ParkSkinArt;
