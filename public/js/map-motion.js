/* global window, document */
/**
 * Motion for the park map.
 *
 * A skinned map is baked into one still picture. When it is published for
 * guests, the bake also lists the things in it that should move: flames,
 * chimney smoke, riders on the tubing hill and the people walking back up,
 * horses at the sleighs, flags on the turrets, skaters, the fountain, the
 * river and the sparkle on the ice. The still picture leaves those pieces
 * out, and this draws them over it and sets them going.
 *
 * Everything is drawn in the drawing's own pixels, the same space as the pins,
 * as one SVG laid exactly over the picture. It uses SVG's own animation, which
 * every phone browser plays and which can be paused in one call while the map
 * is being dragged. The list is only numbers and colours. Anything else in it
 * is ignored.
 *
 * Used by the guest map and by the Skin tab's preview.
 */
const MapMotion = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const HEX = /^#[0-9a-fA-F]{6}$/;
  const MAX_ITEMS = 600;

  const num = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
  const color = (v, fallback) => (HEX.test(String(v)) ? String(v) : fallback);
  const f1 = (v) => Math.round(v * 10) / 10;
  const P = (x, y) => `${f1(x)} ${f1(y)}`;

  /** A small seeded random, so the same map always moves the same way. */
  function rng(seed) {
    let a = (seed >>> 0) || 1;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function mix(a, b, t) {
    const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
    const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
    return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
  }

  function el(tag, attrs = {}, kids = []) {
    const node = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([key, value]) => {
      if (value !== undefined && value !== null) node.setAttribute(key, String(value));
    });
    kids.forEach((kid) => kid && node.appendChild(kid));
    return node;
  }

  const forever = { repeatCount: 'indefinite' };
  const secs = (v) => `${Math.round(v * 100) / 100}s`;
  const frac = (v) => (Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000).toString();
  /** An attribute that cycles through values. `at` starts it part way through, so neighbours are out of step. */
  const anim = (name, values, dur, at = 0, more = {}) => el('animate', { attributeName: name, values, dur: secs(dur), begin: secs(-at * dur), ...forever, ...more });
  const turn = (type, values, dur, at = 0, more = {}) => el('animateTransform', { attributeName: 'transform', type, values, dur: secs(dur), begin: secs(-at * dur), additive: 'sum', ...forever, ...more });

  const pathOf = (pts) => pts.map((q, i) => `${i ? 'L' : 'M'}${P(q[0], q[1])}`).join('');
  function points(raw, max = 120) {
    if (!Array.isArray(raw)) return [];
    return raw.slice(0, max).map((q) => [num(q?.[0], NaN), num(q?.[1], NaN)]).filter((q) => Number.isFinite(q[0]) && Number.isFinite(q[1]));
  }
  function lengthOf(pts) {
    let total = 0;
    for (let i = 1; i < pts.length; i += 1) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return total;
  }

  /** Glow colours are radial gradients, one per colour. */
  function glowFill(ctx, c) {
    const key = c.toLowerCase();
    if (!ctx.glows.has(key)) {
      const id = `${ctx.prefix}g${ctx.glows.size}`;
      ctx.defs.appendChild(el('radialGradient', { id }, [
        el('stop', { offset: '0', 'stop-color': c, 'stop-opacity': '0.9' }),
        el('stop', { offset: '0.45', 'stop-color': c, 'stop-opacity': '0.35' }),
        el('stop', { offset: '1', 'stop-color': c, 'stop-opacity': '0' }),
      ]));
      ctx.glows.set(key, id);
    }
    return `url(#${ctx.glows.get(key)})`;
  }

  /** A little person standing at 0,0, drawn like the ones in the picture. */
  function figure(q, ink, { tube = null } = {}) {
    const size = Math.max(3, Math.min(14, num(q.size, 7)));
    const w = size * 0.44;
    const neck = -size * 0.62;
    const head = size * 0.2;
    const line = Math.max(0.5, Math.min(0.9, size * 0.09));
    const coat = color(q.coat, '#3d7fd6');
    const kids = [];
    if (tube) {
      kids.push(el('circle', { cx: f1(w * 0.9), cy: f1(-size * 0.34), r: f1(size * 0.36), fill: tube, stroke: ink, 'stroke-width': f1(line) }));
      kids.push(el('circle', { cx: f1(w * 0.9), cy: f1(-size * 0.34), r: f1(size * 0.14), fill: mix(tube, '#0a1626', 0.6) }));
    }
    kids.push(el('path', { d: `M${P(-w / 2, 0)}L${P(-w * 0.4, neck)}Q${P(0, neck - size * 0.12)} ${P(w * 0.4, neck)}L${P(w / 2, 0)}Z`, fill: coat, stroke: ink, 'stroke-width': f1(line), 'stroke-linejoin': 'round' }));
    kids.push(el('circle', { cx: 0, cy: f1(neck - head * 0.8), r: f1(head), fill: color(q.face, '#f4d7b5'), stroke: ink, 'stroke-width': f1(line) }));
    kids.push(el('path', { d: `M${P(-head, neck - head * 0.9)}A${f1(head)} ${f1(head)} 0 0 1 ${P(head, neck - head * 0.9)}Z`, fill: color(q.hat, coat) }));
    return el('g', {}, kids);
  }

  /* --------------------------------- kinds --------------------------------- */

  /** Flames that lick and flicker, sparks going up, and a thread of smoke. */
  function fire(q, ctx, rand) {
    const x = num(q.x);
    const y = num(q.y);
    const r = Math.max(2, Math.min(60, num(q.r, 6)));
    const flame = (dx, tall, fill, dur, at) => el('g', { transform: `translate(${P(x + dx, y - r * 0.1)})` }, [
      el('path', { d: `M${P(-r * 0.3, 0)}Q${P(-r * 0.42, -tall * 0.5)} ${P(r * 0.06, -tall)}Q${P(r * 0.46, -tall * 0.45)} ${P(r * 0.3, 0)}Z`, fill }),
      turn('scale', '1 1;0.88 1.14;1.07 0.9;0.94 1.1;1 1', dur, at, { calcMode: 'spline', keyTimes: '0;0.25;0.5;0.75;1', keySplines: '0.4 0 0.6 1;0.4 0 0.6 1;0.4 0 0.6 1;0.4 0 0.6 1' }),
      turn('skewX', '0;-7;5;-3;0', dur * 1.7, at),
    ]);
    const kids = [
      el('ellipse', { cx: f1(x), cy: f1(y - r * 0.4), rx: f1(r * 2.1), ry: f1(r * 1.5), fill: glowFill(ctx, '#ffab4d') }, [anim('opacity', '0.55;0.85;0.6;0.95;0.55', 1.9, rand())]),
      flame(-r * 0.22, r * 1.25, '#f0732e', 0.72, rand()),
      flame(r * 0.2, r * 1.6, '#f0732e', 0.9, rand()),
      flame(0, r * 1.15, '#ffc94d', 0.6, rand()),
      flame(r * 0.12, r * 0.7, '#fff3b0', 0.5, rand()),
    ];
    for (let i = 0; i < 4; i += 1) {
      const drift = (rand() - 0.5) * r * 1.4;
      const dur = 1.4 + rand() * 0.9;
      kids.push(el('circle', { cx: f1(x), cy: f1(y - r * 0.6), r: f1(Math.max(0.5, r * 0.08)), fill: '#ffd36b' }, [
        anim('cy', `${f1(y - r * 0.6)};${f1(y - r * 3.4)}`, dur, i / 4),
        anim('cx', `${f1(x)};${f1(x + drift)}`, dur, i / 4),
        anim('opacity', '0;1;0.8;0', dur, i / 4),
      ]));
    }
    kids.push(smoke({ x, y: y - r * 1.6, r: r * 0.35 }, ctx, rand, 0.45));
    return el('g', {}, kids);
  }

  /** Puffs of smoke that rise, drift with the wind, swell and fade. */
  function smoke(q, ctx, rand, strength = 0.75) {
    const x = num(q.x);
    const y = num(q.y);
    const r = Math.max(0.6, Math.min(20, num(q.r, 2)));
    const dur = 3.4 + rand() * 1.2;
    const kids = [];
    for (let i = 0; i < 4; i += 1) {
      const at = (i / 4 + rand() * 0.05) % 1;
      // Pale grey-blue, edged a shade darker, so it shows against white snow as well as dark trees.
      kids.push(el('circle', { cx: f1(x), cy: f1(y), r: f1(r), fill: '#eef3f8', stroke: '#b9c6d4', 'stroke-width': f1(Math.max(0.3, r * 0.14)) }, [
        anim('cy', `${f1(y)};${f1(y - r * 9)}`, dur, at, { calcMode: 'spline', keyTimes: '0;1', keySplines: '0.2 0.5 0.5 1' }),
        anim('cx', `${f1(x)};${f1(x + r * 1.5)};${f1(x + r * 4.5)}`, dur, at),
        anim('r', `${f1(r * 0.7)};${f1(r * 2.4)}`, dur, at),
        anim('opacity', `0;${strength};${f1(strength * 0.6 * 100) / 100};0`, dur, at),
      ]));
    }
    return el('g', {}, kids);
  }

  /**
   * Something that travels along a path again and again. One way, it fades in
   * at the start, fades out at the end and waits a moment before coming round
   * again. There and back, it turns round at each end and never fades.
   */
  function traveller(body, pts, dur, wait, at, { ease = 'steady', there = false, face = false } = {}) {
    const path = pathOf(pts);
    if (there) {
      const total = dur * 2;
      return el('g', {}, [body, el('animateMotion', { path, dur: secs(total), begin: secs(-at * total), ...forever, keyPoints: '0;1;0', keyTimes: '0;0.5;1', calcMode: 'linear' })]);
    }
    const total = dur + Math.max(0.4, wait);
    const end = dur / total;
    const gather = ease === 'gather';
    const motion = el('animateMotion', {
      path,
      dur: secs(total),
      begin: secs(-at * total),
      ...forever,
      // A rider sets off slowly and gathers speed. Walkers keep to one pace.
      keyPoints: gather ? '0;0.14;1;1' : '0;1;1',
      keyTimes: gather ? `0;${frac(end * 0.4)};${frac(end)};1` : `0;${frac(end)};1`,
      calcMode: 'linear',
      // Something that leaves a trail turns to face along its path.
      rotate: face ? 'auto' : undefined,
    });
    const fade = anim('opacity', '0;1;1;0;0', total, at, { keyTimes: `0;${frac(Math.min(0.05, end * 0.08))};${frac(end * 0.92)};${frac(end)};1` });
    return el('g', {}, [body, motion, fade]);
  }

  /** A rider on a tube, spinning a little on the way down. */
  function tubeRider(q, ctx, rand, { slide = false } = {}) {
    const pts = points(q.pts);
    if (pts.length < 2) return null;
    const r = Math.max(1.5, Math.min(8, num(q.r, 3.5)));
    const ring = color(q.c, '#2f7fd8');
    // Snow thrown up behind, so it is plain which way they are going.
    const spray = el('g', {}, [
      el('path', { d: `M${P(-r * 0.6, -r * 0.75)}Q${P(-r * 3.4, 0)} ${P(-r * 0.6, r * 0.75)}Z`, fill: '#ffffff', opacity: '0.85' }),
      el('circle', { cx: f1(-r * 2.6), cy: f1(-r * 0.6), r: f1(r * 0.28), fill: '#ffffff', opacity: '0.8' }),
      el('circle', { cx: f1(-r * 3.1), cy: f1(r * 0.45), r: f1(r * 0.22), fill: '#ffffff', opacity: '0.7' }),
      turn('scale', '0.8 0.9;1.15 1.1;0.8 0.9', 0.5 + rand() * 0.2, rand()),
    ]);
    const body = el('g', {}, [
      spray,
      el('ellipse', { cx: f1(r * 0.25), cy: f1(r * 0.35), rx: f1(r * 1.05), ry: f1(r * 0.7), fill: '#0a1626', opacity: '0.18' }),
      el('g', {}, [
        el('circle', { r: f1(r), fill: ring, stroke: ctx.ink, 'stroke-width': f1(Math.max(0.8, r * 0.22)) }),
        el('path', { d: `M${P(-r * 0.62, -r * 0.4)}A${f1(r * 0.75)} ${f1(r * 0.75)} 0 0 1 ${P(r * 0.2, -r * 0.72)}`, fill: 'none', stroke: '#ffffff', 'stroke-width': f1(r * 0.24), 'stroke-linecap': 'round', opacity: '0.75' }),
        el('circle', { r: f1(r * 0.44), fill: color(q.coat, '#e2483d') }),
        el('circle', { cx: f1(r * 0.1), cy: f1(-r * 0.16), r: f1(r * 0.2), fill: '#f4d7b5' }),
        turn('rotate', rand() < 0.5 ? '0;360' : '360;0', 2.4 + rand() * 2, rand()),
      ]),
    ]);
    const dur = Math.max(1.5, Math.min(30, num(q.dur, 5)));
    const wait = Math.max(0, Math.min(20, num(q.wait, 1)));
    return traveller(body, pts, dur, wait, num(q.at, 0) % 1, { ease: 'gather', face: true });
  }

  /** Someone walking: up the tubing stairs, or along a trail and back. */
  function walker(q, ctx, rand) {
    const pts = points(q.pts);
    if (pts.length < 2) return null;
    const step = 0.42 + rand() * 0.12;
    const tube = HEX.test(String(q.tube)) ? q.tube : null;
    const body = el('g', {}, [
      el('ellipse', { cx: 0.6, cy: 0.4, rx: f1(num(q.size, 7) * 0.32), ry: f1(num(q.size, 7) * 0.1), fill: '#0a1626', opacity: '0.2' }),
      el('g', {}, [figure(q, ctx.ink, { tube }), turn('translate', '0 0;0 -0.7;0 0', step, rand()), turn('rotate', '-3;3;-3', step * 2, rand())]),
    ]);
    const dur = Math.max(2, Math.min(120, num(q.dur, 20)));
    const loop = num(q.loop, 0) === 1;
    return traveller(body, pts, dur, 0.6, num(q.at, 0) % 1, { there: !loop });
  }

  /** A skater gliding round a loop. */
  function skater(q, ctx, rand) {
    const x = num(q.x);
    const y = num(q.y);
    const rx = Math.max(2, Math.min(40, num(q.rx, 10)));
    const ry = Math.max(1, Math.min(30, num(q.ry, 6)));
    const dir = num(q.dir, 1) < 0 ? 0 : 1;
    const path = `M${P(x - rx, y)}A${f1(rx)} ${f1(ry)} 0 1 ${dir} ${P(x + rx, y)}A${f1(rx)} ${f1(ry)} 0 1 ${dir} ${P(x - rx, y)}Z`;
    const size = num(q.size, 7);
    const body = el('g', {}, [
      el('ellipse', { cx: 0, cy: f1(size * 0.2), rx: f1(size * 0.3), ry: f1(size * 0.14), fill: ctx.ink, opacity: '0.2' }),
      el('g', {}, [figure(q, ctx.ink), turn('rotate', '-8;8;-8', 1.6 + rand(), rand())]),
    ]);
    const dur = Math.max(2, Math.min(30, num(q.dur, 7)));
    return el('g', {}, [body, el('animateMotion', { path, dur: secs(dur), begin: secs(-(num(q.at, 0) % 1) * dur), ...forever })]);
  }

  /** A horse standing in harness: it nods, swishes its tail and shifts a hoof. */
  function horse(q, ctx, rand) {
    const u = Math.max(0.1, Math.min(3, num(q.u, 0.5)));
    const coat = color(q.coat, '#7a4b2e');
    const rug = color(q.rug, '#2f6f4f');
    const dark = mix(coat, '#150d08', 0.55);
    const ink = ctx.ink;
    const line = f1(Math.max(0.5, u * 1.1));
    const Q = (x, y) => P(x * u, y * u);
    const at = rand();
    const outline = ctx.outline ? { stroke: ink, 'stroke-width': line, 'stroke-linejoin': 'round' } : {};
    // The body, from the chest round to the rump, with the neck and head on a pivot of their own.
    const body = `M${Q(13, -30)}Q${Q(27, -35)} ${Q(42, -30)}Q${Q(46, -22)} ${Q(44, -15)}Q${Q(27, -10)} ${Q(15, -14)}Q${Q(10, -21)} ${Q(13, -30)}Z`;
    const head = `M${Q(38, -31)}L${Q(47, -44)}Q${Q(52, -50)} ${Q(57, -46)}L${Q(61, -39)}Q${Q(58, -35)} ${Q(53, -38)}L${Q(46, -24)}Z`;
    const pivot = Q(41, -27);
    const leg = (x0, y0, x1, y1, lift) => {
      const kids = [
        el('path', { d: `M${Q(x0, y0)}L${Q(x1, y1)}`, stroke: ctx.outline ? ink : dark, 'stroke-width': f1(u * 2.6 + (ctx.outline ? Number(line) : 0)), 'stroke-linecap': 'round' }),
        el('path', { d: `M${Q(x0, y0)}L${Q(x1, y1)}`, stroke: dark, 'stroke-width': f1(u * 2.6), 'stroke-linecap': 'round' }),
      ];
      if (lift) kids.push(turn('rotate', `0 ${Q(x0, y0)};0 ${Q(x0, y0)};-16 ${Q(x0, y0)};0 ${Q(x0, y0)};0 ${Q(x0, y0)}`, 4.6 + rand() * 2, rand(), { keyTimes: '0;0.62;0.7;0.78;1' }));
      return el('g', {}, kids);
    };
    const tail = el('g', {}, [
      el('path', { d: `M${Q(13, -29)}Q${Q(5, -24)} ${Q(7, -12)}`, fill: 'none', stroke: dark, 'stroke-width': f1(u * 2.4), 'stroke-linecap': 'round' }),
      turn('rotate', `0 ${Q(13, -29)};14 ${Q(13, -29)};-5 ${Q(13, -29)};8 ${Q(13, -29)};0 ${Q(13, -29)}`, 2.6 + rand() * 1.4, rand(), { keyTimes: '0;0.2;0.45;0.6;1' }),
    ]);
    const neck = el('g', {}, [
      el('path', { d: head, fill: coat, ...outline }),
      el('path', { d: `M${Q(41, -31)}L${Q(48, -45)}`, stroke: dark, 'stroke-width': f1(u * 2.6), 'stroke-linecap': 'round' }),
      el('path', { d: `M${Q(41, -29)}L${Q(45, -17)}`, stroke: '#b3342c', 'stroke-width': f1(u * 2), 'stroke-linecap': 'round' }),
      el('circle', { cx: f1(56 * u), cy: f1(-44 * u), r: f1(Math.max(0.5, u * 1.1)), fill: ink }),
      // A nod now and then, and a toss of the head.
      turn('rotate', `0 ${pivot};0 ${pivot};9 ${pivot};2 ${pivot};8 ${pivot};0 ${pivot};-4 ${pivot};0 ${pivot}`, 5 + rand() * 3, at, { keyTimes: '0;0.3;0.4;0.47;0.55;0.68;0.82;1' }),
    ]);
    // A puff of breath in the cold.
    const breath = el('circle', { cx: f1(62 * u), cy: f1(-39 * u), r: f1(u * 2), fill: '#ffffff' }, [
      anim('opacity', '0;0;0.7;0', 3.4, rand(), { keyTimes: '0;0.6;0.7;1' }),
      anim('r', `${f1(u * 1.5)};${f1(u * 1.5)};${f1(u * 2)};${f1(u * 5)}`, 3.4, 0, { keyTimes: '0;0.6;0.7;1' }),
      anim('cx', `${f1(62 * u)};${f1(62 * u)};${f1(64 * u)};${f1(70 * u)}`, 3.4, 0, { keyTimes: '0;0.6;0.7;1' }),
    ]);
    const kids = [
      leg(18, -15, 15, -1, false),
      leg(37, -14, 34, -1, false),
      tail,
      el('path', { d: body, fill: coat, ...outline }),
      el('path', { d: `M${Q(22, -32)}Q${Q(27, -36)} ${Q(34, -31)}L${Q(35, -20)}Q${Q(28, -16)} ${Q(21, -20)}Z`, fill: rug }),
      leg(23, -14, 25, -1, false),
      leg(42, -15, 45, -1, true),
      neck,
      breath,
      el('ellipse', { cx: f1(30 * u), cy: f1(u), rx: f1(20 * u), ry: f1(3.5 * u), fill: '#ffffff', opacity: '0.55' }),
    ];
    // A gentle rise and fall as it breathes.
    const breathe = turn('translate', `0 0;0 ${f1(-u * 0.6)};0 0`, 3.4, at);
    return el('g', { transform: `translate(${P(num(q.x), num(q.y))})${num(q.left) ? ' scale(-1 1)' : ''}` }, [el('g', {}, [...kids, breathe])]);
  }

  /** A pennant flying from its pole. */
  function flag(q, ctx, rand) {
    const x = num(q.x);
    const y = num(q.y);
    const fly = Math.max(-20, Math.min(20, num(q.fly, 7)));
    const shape = (a, b) => `M${P(x, y)}Q${P(x + fly * 0.5, y - 1.4 + a)} ${P(x + fly, y + 2.2 + b)}Q${P(x + fly * 0.5, y + 3 + a)} ${P(x, y + 4.6)}Z`;
    const values = [shape(0, 0), shape(1.2, -0.8), shape(-0.6, 1), shape(0.8, -0.4), shape(0, 0)].join(';');
    return el('path', { d: shape(0, 0), fill: color(q.c, '#e2483d'), stroke: ctx.ink, 'stroke-width': 0.7, 'stroke-linejoin': 'round' }, [anim('d', values, 1 + rand() * 0.5, rand())]);
  }

  /** A soft light that breathes, for lamps, lanterns and neon. */
  function glow(q, ctx, rand, { neon = false } = {}) {
    const r = Math.max(1, Math.min(120, num(q.r, 6)));
    const c = color(q.c, '#ffd27a');
    const values = neon ? '0.9;0.9;0.25;0.95;0.9;0.9;0.35;0.9' : '0.55;0.85;0.65;0.95;0.55';
    const more = neon ? { keyTimes: '0;0.55;0.57;0.6;0.75;0.88;0.9;1' } : {};
    return el('circle', { cx: f1(num(q.x)), cy: f1(num(q.y)), r: f1(r * (neon ? 1.6 : 1.8)), fill: glowFill(ctx, c) }, [anim('opacity', values, neon ? 5 + rand() * 3 : 2.6 + rand() * 1.6, rand(), more)]);
  }

  /** A four-pointed glint that swells and fades. */
  function twinkle(q, ctx, rand, { water = false } = {}) {
    const x = num(q.x);
    const y = num(q.y);
    const r = Math.max(1, Math.min(14, num(q.r, 4)));
    const star = `M${P(0, -r)}Q${P(r * 0.12, -r * 0.12)} ${P(r, 0)}Q${P(r * 0.12, r * 0.12)} ${P(0, r)}Q${P(-r * 0.12, r * 0.12)} ${P(-r, 0)}Q${P(-r * 0.12, -r * 0.12)} ${P(0, -r)}Z`;
    const dur = water ? 2.2 + rand() * 2.5 : 3 + rand() * 4;
    const at = rand();
    const tint = water ? '#ffffff' : mix(color(q.c, '#ffffff'), '#ffffff', 0.55);
    return el('g', { transform: `translate(${P(x, y)})` }, [
      el('g', { opacity: '0' }, [
        el('circle', { r: f1(r * 0.9), fill: glowFill(ctx, tint) }),
        el('path', { d: star, fill: '#ffffff' }),
        turn('scale', '0.1;0.1;1;0.1;0.1', dur, at, { keyTimes: '0;0.62;0.76;0.9;1' }),
        anim('opacity', '0;0;1;0;0', dur, at, { keyTimes: '0;0.62;0.76;0.9;1' }),
      ]),
    ]);
  }

  /** Drops thrown up and out of the fountain, and rings where they land. */
  function fountain(q, ctx, rand) {
    const x = num(q.x);
    const peak = num(q.peak);
    const R = Math.max(2, Math.min(200, num(q.R, 20)));
    const water = color(q.c, '#1aa7ec');
    // (The drops are plain white; the basin and jets in the picture carry the colour.)
    const thin = Math.max(0.7, Math.min(1.8, R * 0.05));
    const arcs = Array.isArray(q.arcs) ? q.arcs.slice(0, 16) : [];
    const kids = [];
    arcs.forEach((arc, i) => {
      const tx = num(arc?.[0], x);
      const ty = num(arc?.[1], peak);
      const rise = num(arc?.[2], R);
      const path = `M${P(x, peak)}Q${P(x + (tx - x) * 0.78, peak - rise)} ${P(tx, ty)}`;
      const dur = 1 + rand() * 0.3;
      for (let j = 0; j < 2; j += 1) {
        const at = (j / 2 + i * 0.13) % 1;
        kids.push(el('circle', { r: f1(thin * 1.1), fill: '#ffffff', opacity: '0.85' }, [
          el('animateMotion', { path, dur: secs(dur), begin: secs(-at * dur), ...forever, keyPoints: '0;1', keyTimes: '0;1', calcMode: 'spline', keySplines: '0.3 0 0.7 1' }),
        ]));
      }
      kids.push(el('ellipse', { cx: f1(tx), cy: f1(ty), rx: f1(R * 0.06), ry: f1(R * 0.035), fill: 'none', stroke: '#ffffff', 'stroke-width': f1(thin * 0.8) }, [
        anim('rx', `${f1(R * 0.04)};${f1(R * 0.2)}`, dur, i * 0.13),
        anim('ry', `${f1(R * 0.025)};${f1(R * 0.11)}`, dur, i * 0.13),
        anim('opacity', '0.95;0', dur, i * 0.13),
      ]));
    });
    // Rings spreading across the basin.
    const cy = num(q.y);
    for (let i = 0; i < 2; i += 1) {
      kids.push(el('ellipse', { cx: f1(x), cy: f1(cy), rx: f1(R * 0.3), ry: f1(R * 0.24), fill: 'none', stroke: '#ffffff', 'stroke-width': f1(thin * 0.7) }, [
        anim('rx', `${f1(R * 0.3)};${f1(R * 0.9)}`, 3, i / 2),
        anim('ry', `${f1(R * 0.24)};${f1(R * 0.72)}`, 3, i / 2),
        anim('opacity', '0.8;0', 3, i / 2),
      ]));
    }
    // The plume rises and falls.
    const plume = Math.max(1, Math.min(400, num(q.plume, R)));
    const w = R * 0.13;
    const tip = peak - plume;
    kids.push(el('g', {}, [
      el('path', { d: `M${P(x - w * 0.8, peak)}Q${P(x - w * 1.3, peak - plume * 0.6)} ${P(x, tip)}Q${P(x + w * 1.3, peak - plume * 0.6)} ${P(x + w * 0.8, peak)}Z`, fill: '#ffffff', opacity: '0.45' }),
      turn('translate', `0 0;0 ${f1(plume * 0.08)};0 0`, 1.3, rand()),
    ]));
    return el('g', {}, kids);
  }

  /** Light running down a frozen river, the way the current would. */
  function river(q, ctx, rand) {
    const pts = points(q.pts, 200);
    if (pts.length < 2) return null;
    const w = Math.max(4, Math.min(200, num(q.w, 30)));
    const total = lengthOf(pts);
    const kids = [];
    // Three strands across the river, each its own pace.
    [-0.22, 0.05, 0.26].forEach((across, i) => {
      const moved = pts.map((p, k) => {
        const a = pts[Math.max(0, k - 1)];
        const b = pts[Math.min(pts.length - 1, k + 1)];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [p[0] - ((b[1] - a[1]) / len) * across * w, p[1] + ((b[0] - a[0]) / len) * across * w];
      });
      const dash = w * (0.5 + rand() * 0.4);
      const gap = w * (2.4 + rand() * 1.6);
      const dur = (dash + gap) / (8 + rand() * 6);
      kids.push(el('path', { d: pathOf(moved), fill: 'none', stroke: '#ffffff', 'stroke-width': f1(Math.max(0.8, w * (i === 1 ? 0.07 : 0.045))), 'stroke-linecap': 'round', 'stroke-dasharray': `${f1(dash)} ${f1(gap)}`, opacity: i === 1 ? '0.6' : '0.4' }, [
        anim('stroke-dashoffset', `0;${f1(-(dash + gap))}`, dur, rand()),
      ]));
    });
    return total > 10 ? el('g', {}, kids) : null;
  }

  const KINDS = {
    fire,
    smoke: (q, ctx, rand) => smoke(q, ctx, rand),
    tube: (q, ctx, rand) => tubeRider(q, ctx, rand),
    slide: (q, ctx, rand) => tubeRider(q, ctx, rand, { slide: true }),
    walk: walker,
    skate: skater,
    horse,
    flag,
    glow: (q, ctx, rand) => glow(q, ctx, rand),
    neon: (q, ctx, rand) => glow(q, ctx, rand, { neon: true }),
    twinkle: (q, ctx, rand) => twinkle(q, ctx, rand),
    glint: (q, ctx, rand) => twinkle(q, ctx, rand, { water: true }),
    fountain,
    river,
  };
  // Painted in this order: what lies on the ground first, then what stands up, then light.
  const ORDER = ['river', 'skate', 'tube', 'slide', 'walk', 'horse', 'fountain', 'fire', 'smoke', 'flag', 'glow', 'neon', 'twinkle', 'glint'];

  /**
   * Draws a map's motion. `frame` is the picture's extent in the drawing's
   * pixels: { x0, y0, width, height }. Returns an <svg> to lay over the
   * picture, or null when there is nothing that moves.
   */
  function build(motion, frame, { prefix = 'mm' } = {}) {
    const items = Array.isArray(motion?.items) ? motion.items.slice(0, MAX_ITEMS) : [];
    if (!items.length || !frame) return null;
    const defs = el('defs');
    const svg = el('svg', {
      xmlns: NS,
      viewBox: `${f1(num(frame.x0))} ${f1(num(frame.y0))} ${f1(num(frame.width, 1))} ${f1(num(frame.height, 1))}`,
      preserveAspectRatio: 'none',
      class: 'mapMotion',
      // Pages style their own icons with a blanket rule for every <svg>. None of that may reach the map.
      style: 'fill:#000;stroke:none;stroke-width:1;stroke-linecap:butt;stroke-linejoin:miter;overflow:visible',
      'aria-hidden': 'true',
      focusable: 'false',
    }, [defs]);
    const ctx = { defs, glows: new Map(), prefix, ink: color(motion.ink, '#2c241f'), outline: num(motion.outline, 0) === 1 };
    const rand = rng(items.length * 7919 + 17);
    ORDER.forEach((kind) => {
      const layer = el('g', { 'data-kind': kind });
      items.forEach((q) => {
        if (!q || q.k !== kind) return;
        try {
          const node = KINDS[kind](q, ctx, rand);
          if (node) layer.appendChild(node);
        } catch {
          /* One odd item never stops the rest. */
        }
      });
      if (layer.childNodes.length) svg.appendChild(layer);
    });
    return svg;
  }

  /** Stops everything where it is, or sets it going again. */
  function hold(svg, still) {
    if (!svg || typeof svg.pauseAnimations !== 'function') return;
    if (still) svg.pauseAnimations();
    else svg.unpauseAnimations();
  }

  return { build, hold, KINDS: Object.keys(KINDS) };
})();

if (typeof window !== 'undefined') window.MapMotion = MapMotion;
