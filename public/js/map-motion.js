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
  /**
   * Out of sight while it passes through any of `zones` ([x, y, r]): under a
   * bridge, say, or through a tunnel. `marks` say how far along `pts` it is
   * when: [seconds, fraction of the way]. An opacity that follows it round, or null.
   */
  function hiding(zones, pts, marks, T, at) {
    const list = Array.isArray(zones) ? zones.filter((z) => Array.isArray(z) && z.length >= 3 && z.every(Number.isFinite)).slice(0, 24) : [];
    if (!list.length || pts.length < 2 || marks.length < 2 || !(T > 0)) return null;
    const lens = [0];
    for (let i = 1; i < pts.length; i += 1) lens.push(lens[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = lens[lens.length - 1] || 1;
    const spot = (f) => {
      const d = Math.max(0, Math.min(1, f)) * total;
      let i = 1;
      while (i < lens.length - 1 && lens[i] < d) i += 1;
      const t = (d - lens[i - 1]) / ((lens[i] - lens[i - 1]) || 1);
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
    };
    const along = (t) => {
      let k = 1;
      while (k < marks.length - 1 && marks[k][0] < t) k += 1;
      const [t0, f0] = marks[k - 1];
      const [t1, f1_] = marks[k];
      return f0 + (f1_ - f0) * Math.max(0, Math.min(1, (t - t0) / ((t1 - t0) || 1)));
    };
    const N = Math.max(60, Math.min(900, Math.round(T * 10)));
    const out = (t) => {
      const [x, y] = spot(along(t));
      return list.some(([zx, zy, r]) => Math.hypot(x - zx, y - zy) <= r);
    };
    const RAMP = 0.15;
    const pairs = [[0, out(0) ? '0' : '1']];
    let was = out(0);
    for (let n = 1; n <= N; n += 1) {
      const t = (n / N) * T;
      const now = out(t);
      if (now === was) continue;
      const mid = t - T / N / 2;
      pairs.push([Math.max(pairs[pairs.length - 1][0], mid - RAMP), was ? '0' : '1'], [Math.min(T, mid + RAMP), now ? '0' : '1']);
      was = now;
    }
    if (pairs.length === 1) return pairs[0][1] === '1' ? null : steps('opacity', [[0, '0'], [T, '0']], T, at, false);
    pairs.push([T, was ? '0' : '1']);
    return steps('opacity', pairs, T, at, false);
  }

  function traveller(body, pts, dur, wait, at, { ease = 'steady', there = false, face = false, hide = null } = {}) {
    const path = pathOf(pts);
    if (there) {
      const total = dur * 2;
      const unseen = hiding(hide, pts, [[0, 0], [dur, 1], [total, 0]], total, at);
      return el('g', {}, [unseen ? el('g', {}, [body, unseen]) : body, el('animateMotion', { path, dur: secs(total), begin: secs(-at * total), ...forever, keyPoints: '0;1;0', keyTimes: '0;0.5;1', calcMode: 'linear' })]);
    }
    const total = dur + Math.max(0.4, wait);
    const end = dur / total;
    const gather = ease === 'gather';
    const unseen = hiding(hide, pts, gather ? [[0, 0], [dur * 0.4, 0.14], [dur, 1], [total, 1]] : [[0, 0], [dur, 1], [total, 1]], total, at);
    if (unseen) body = el('g', {}, [body, unseen]);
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
    return traveller(body, pts, dur, wait, num(q.at, 0) % 1, { ease: 'gather', face: true, hide: q.hide });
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
    return traveller(body, pts, dur, 0.6, num(q.at, 0) % 1, { there: !loop, hide: q.hide });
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
    const kids = horseParts(u, color(q.coat, '#7a4b2e'), color(q.rug, '#2f6f4f'), ctx, rand, false);
    return el('g', { transform: `translate(${P(num(q.x), num(q.y))})${num(q.left) ? ' scale(-1 1)' : ''}` }, kids);
  }

  /**
   * A horse in harness, facing right with its hooves on 0. Standing, it nods,
   * swishes its tail and shifts a hoof. Walking, its legs swing in step and its
   * head bobs with them.
   */
  function horseParts(u, coat, rug, ctx, rand, walking) {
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
    // A walk is four beats: each diagonal pair of legs swings together, half a stride apart.
    const stride = 0.82 + rand() * 0.12;
    const gait = rand();
    const leg = (x0, y0, x1, y1, lift, beat = 0) => {
      const kids = [
        el('path', { d: `M${Q(x0, y0)}L${Q(x1, y1)}`, stroke: ctx.outline ? ink : dark, 'stroke-width': f1(u * 2.6 + (ctx.outline ? Number(line) : 0)), 'stroke-linecap': 'round' }),
        el('path', { d: `M${Q(x0, y0)}L${Q(x1, y1)}`, stroke: dark, 'stroke-width': f1(u * 2.6), 'stroke-linecap': 'round' }),
      ];
      if (walking) kids.push(turn('rotate', `-20 ${Q(x0, y0)};20 ${Q(x0, y0)};-20 ${Q(x0, y0)}`, stride, (gait + beat) % 1, { calcMode: 'spline', keyTimes: '0;0.5;1', keySplines: '0.45 0 0.55 1;0.45 0 0.55 1' }));
      else if (lift) kids.push(turn('rotate', `0 ${Q(x0, y0)};0 ${Q(x0, y0)};-16 ${Q(x0, y0)};0 ${Q(x0, y0)};0 ${Q(x0, y0)}`, 4.6 + rand() * 2, rand(), { keyTimes: '0;0.62;0.7;0.78;1' }));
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
      walking
        // The head bobs once a step.
        ? turn('rotate', `-3 ${pivot};5 ${pivot};-3 ${pivot}`, stride / 2, gait)
        // A nod now and then, and a toss of the head.
        : turn('rotate', `0 ${pivot};0 ${pivot};9 ${pivot};2 ${pivot};8 ${pivot};0 ${pivot};-4 ${pivot};0 ${pivot}`, 5 + rand() * 3, at, { keyTimes: '0;0.3;0.4;0.47;0.55;0.68;0.82;1' }),
    ]);
    // A puff of breath in the cold.
    const breath = el('circle', { cx: f1(62 * u), cy: f1(-39 * u), r: f1(u * 2), fill: '#ffffff' }, [
      anim('opacity', '0;0;0.7;0', 3.4, rand(), { keyTimes: '0;0.6;0.7;1' }),
      anim('r', `${f1(u * 1.5)};${f1(u * 1.5)};${f1(u * 2)};${f1(u * 5)}`, 3.4, 0, { keyTimes: '0;0.6;0.7;1' }),
      anim('cx', `${f1(62 * u)};${f1(62 * u)};${f1(64 * u)};${f1(70 * u)}`, 3.4, 0, { keyTimes: '0;0.6;0.7;1' }),
    ]);
    const kids = [
      leg(18, -15, 15, -1, false, 0.5),
      leg(37, -14, 34, -1, false, 0),
      tail,
      el('path', { d: body, fill: coat, ...outline }),
      el('path', { d: `M${Q(22, -32)}Q${Q(27, -36)} ${Q(34, -31)}L${Q(35, -20)}Q${Q(28, -16)} ${Q(21, -20)}Z`, fill: rug }),
      leg(23, -14, 25, -1, false, 0),
      leg(42, -15, 45, -1, true, 0.5),
      neck,
      breath,
    ];
    // A gentle rise and fall as it breathes, or a bounce in its step as it walks.
    const lift = walking
      ? turn('translate', `0 0;0 ${f1(-u * 1.4)};0 0`, stride / 2, gait)
      : turn('translate', `0 0;0 ${f1(-u * 0.6)};0 0`, 3.4, at);
    return [
      el('ellipse', { cx: f1(30 * u), cy: f1(u), rx: f1(20 * u), ry: f1(3.5 * u), fill: '#ffffff', opacity: '0.55' }),
      el('g', {}, [...kids, lift]),
    ];
  }

  /* ---------------------------- trips with stops ---------------------------- */

  /**
   * When something on a trip is where, which way it faces and what it is
   * doing. It starts at the route's first point. Each leg either goes on to a
   * point, { to, v } at v pixels a second (reversing, still facing the same
   * way, when `back` is set), or stays put, { hold, show } for that many
   * seconds, parked ('stand') or out of sight ('gone').
   */
  function plan(pts, legs) {
    const D = [0];
    for (let i = 1; i < pts.length; i += 1) D.push(D[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const L = D[D.length - 1] || 1;
    const marks = [[0, 0]];
    const faces = [];
    const states = [];
    let t = 0;
    let i = 0;
    let right = null;
    let back = false;
    legs.forEach((leg) => {
      if (leg.hold !== undefined) {
        states.push([t, leg.show || 'stand']);
        // Waiting just short of the point, so it keeps the heading it came in on.
        const at = i > 0 ? Math.max(0, D[i] - 0.4) / L : 0;
        marks[marks.length - 1][1] = at;
        t += Math.max(0.1, leg.hold);
        marks.push([t, at]);
        return;
      }
      states.push([t, 'go']);
      const to = Math.min(pts.length - 1, Math.max(i, Math.round(leg.to)));
      for (; i < to; i += 1) {
        const dx = pts[i + 1][0] - pts[i][0];
        const len = D[i + 1] - D[i];
        // Which way it points is the way it travels, or the other way as it backs up.
        // Straight up or down the page keeps the side it last showed.
        let r = right;
        if (Math.abs(dx) > len * 0.3 || right === null) r = (dx > 0) !== Boolean(leg.back);
        if (r !== right || Boolean(leg.back) !== back) faces.push([t, r, Boolean(leg.back)]);
        right = r;
        back = Boolean(leg.back);
        t += Math.max(0.05, len / Math.max(1, leg.v));
        marks.push([t, D[i + 1] / L]);
      }
    });
    if (!faces.length) faces.push([0, true, false]);
    faces[0][0] = 0;
    return { T: Math.max(0.5, t), marks, faces, states };
  }

  /**
   * Times as fractions of a whole, starting on 0 and never going backwards.
   * Values that glide from one to the next must also end on 1. Values that
   * switch hold each until the next switch, so they need not.
   */
  function fractions(list, T, { switching = false } = {}) {
    let last = 0;
    return list.map((v, i) => {
      let f = Math.max(last, Math.min(1, Math.round((v / T) * 10000) / 10000));
      if (i === 0) f = 0;
      else if (i === list.length - 1 && !switching) f = 1;
      last = f;
      return f.toString();
    }).join(';');
  }

  /** An attribute stepping through values at given times on a trip. */
  function steps(name, pairs, T, at, discrete = true) {
    const keyTimes = fractions(pairs.map((q) => q[0]), T, { switching: discrete });
    return el('animate', { attributeName: name, values: pairs.map((q) => q[1]).join(';'), keyTimes, dur: secs(T), begin: secs(-at * T), ...forever, calcMode: discrete ? 'discrete' : 'linear' });
  }

  /** Shown only while a trip is doing one of `shown`. */
  function whileDoing(trip, shown, at) {
    const pairs = [];
    trip.states.forEach(([t, s]) => {
      const v = shown.includes(s) ? '1' : '0';
      if (!pairs.length || pairs[pairs.length - 1][1] !== v) pairs.push([t, v]);
    });
    if (!pairs.length) return null;
    pairs[0][0] = 0;
    return steps('opacity', pairs, trip.T, at);
  }

  /** A horse and sleigh with its driver, facing right, its runners on 0. */
  function sleighParts(q, ctx, rand) {
    const u = Math.max(0.1, Math.min(3, num(q.u, 0.32)));
    const ink = ctx.ink;
    const Q = (x, y) => P(x * u, y * u);
    const paint = color(q.c, '#b3342c');
    const rug = color(q.rug, '#2f6f4f');
    const coat = color(q.coat, '#7a4b2e');
    const body = `M${Q(-50, -7)}Q${Q(-55, -27)} ${Q(-41, -29)}L${Q(-37, -17)}L${Q(-14, -17)}Q${Q(-7, -19)} ${Q(-4, -31)}L${Q(1, -29)}Q${Q(-1, -12)} ${Q(-9, -7)}Z`;
    const runner = `M${Q(-54, -1)}L${Q(-6, -1)}Q${Q(6, -1)} ${Q(5, -13)}`;
    const struts = `M${Q(-40, -7)}L${Q(-42, -1)}M${Q(-16, -7)}L${Q(-14, -1)}`;
    const shaft = `M${Q(-4, -15)}L${Q(15, -22)}`;
    const line = f1(Math.max(0.6, u * 2.2));
    const sleigh = [
      el('ellipse', { cx: f1(4 * u), cy: f1(u), rx: f1(60 * u), ry: f1(4 * u), fill: '#ffffff', opacity: '0.55' }),
      ctx.outline ? el('path', { d: body, fill: ink, stroke: ink, 'stroke-width': line, 'stroke-linejoin': 'round' }) : null,
      ctx.outline ? el('path', { d: `${runner}${struts}${shaft}`, fill: 'none', stroke: ink, 'stroke-width': f1(u * 2.6 + Number(line)), 'stroke-linecap': 'round' }) : null,
      el('path', { d: struts, stroke: '#c9a04a', 'stroke-width': f1(u * 1.6), 'stroke-linecap': 'round' }),
      el('path', { d: runner, fill: 'none', stroke: '#c9a04a', 'stroke-width': f1(u * 2.2), 'stroke-linecap': 'round' }),
      el('path', { d: body, fill: paint }),
      el('path', { d: `M${Q(-48, -12)}L${Q(-10, -12)}`, stroke: '#f2d27a', 'stroke-width': f1(u * 1.6), 'stroke-linecap': 'round' }),
      el('path', { d: shaft, stroke: mix(coat, '#150d08', 0.55), 'stroke-width': f1(u * 1.5), 'stroke-linecap': 'round' }),
    ];
    // The driver up front and a passenger behind, wrapped in the rug.
    const sitter = (x, coatColor, hatColor, face, size) => el('g', { transform: `translate(${Q(x, -16)})` }, [
      el('path', { d: `M${Q(-6 * size, 0)}L${Q(-5 * size, -12 * size)}Q${Q(0, -15 * size)} ${Q(5 * size, -12 * size)}L${Q(6 * size, 0)}Z`, fill: coatColor, stroke: ink, 'stroke-width': f1(Math.max(0.4, u * 1.2)), 'stroke-linejoin': 'round' }),
      el('circle', { cx: 0, cy: f1(-17 * size * u), r: f1(4.6 * size * u), fill: face, stroke: ink, 'stroke-width': f1(Math.max(0.4, u * 1.2)) }),
      el('path', { d: `M${Q(-4.6 * size, -18 * size)}A${f1(4.6 * size * u)} ${f1(4.6 * size * u)} 0 0 1 ${Q(4.6 * size, -18 * size)}Z`, fill: hatColor }),
      turn('translate', `0 0;0 ${f1(-u * 0.8)};0 0`, 0.9 + rand() * 0.3, rand()),
    ]);
    const face = color(q.face, '#f4d7b5');
    const riders = [sitter(-21, color(q.hat, '#3d7fd6'), paint, face, 1)];
    if (rand() < 0.7) riders.push(sitter(-38, pickColor(rand), pickColor(rand), rand() < 0.5 ? '#f4d7b5' : '#c98d62', 0.9));
    riders.push(el('path', { d: `M${Q(-44, -17)}Q${Q(-29, -25)} ${Q(-13, -17)}Z`, fill: rug }));
    return { sleigh, riders, walking: horseParts(u, coat, rug, ctx, rand, true), standing: horseParts(u, coat, rug, ctx, rand, false), u };
  }

  const COATS = ['#e2483d', '#3d7fd6', '#3aa66a', '#f2c14e', '#8a5ad6', '#e86aa6', '#22b3c4'];
  const pickColor = (rand) => COATS[Math.floor(rand() * COATS.length)];

  /** A horse and sleigh on a trip: it drives, stops, walks on or backs out, and comes round again. */
  function sleighTrip(q, pts, legs, ctx, rand, { fade = false, walkTo = null } = {}) {
    const trip = plan(pts, legs);
    const at = num(q.at, 0) % 1;
    const parts = sleighParts(q, ctx, rand);
    const look = el('g', {}, [
      ...parts.sleigh,
      el('g', {}, [...parts.walking, whileDoing(trip, ['go'], at)]),
      el('g', { opacity: '0' }, [...parts.standing, whileDoing(trip, ['stand'], at)]),
      el('g', {}, [...parts.riders, whileDoing(trip, ['go'], at)]),
    ]);
    // It turns to point along its route as it goes. Heading left would leave it upside down, so it
    // is turned over to stay upright. Backing up, it points the other way along the route.
    const facing = el('animateTransform', {
      attributeName: 'transform', type: 'scale', additive: 'sum',
      values: trip.faces.map(([, right, back]) => {
        const up = right ? 1 : -1;
        return back ? `-1 ${-up}` : `1 ${up}`;
      }).join(';'),
      keyTimes: fractions(trip.faces.map((f) => f[0]), trip.T, { switching: true }),
      calcMode: 'discrete', dur: secs(trip.T), begin: secs(-at * trip.T), ...forever,
    });
    const unseen = hiding(q.hide, pts, trip.marks, trip.T, at);
    const body = el('g', {}, [el('g', {}, [look, facing]), unseen]);
    const kids = [body, el('animateMotion', {
      path: pathOf(pts),
      keyPoints: trip.marks.map((m) => (Math.round(m[1] * 10000) / 10000).toString()).join(';'),
      keyTimes: fractions(trip.marks.map((m) => m[0]), trip.T),
      calcMode: 'linear', dur: secs(trip.T), begin: secs(-at * trip.T), ...forever,
      rotate: 'auto',
    })];
    const trip_ = el('g', {}, kids);
    const out = [trip_];
    if (fade) {
      // Into view at the start of the route, and out of it before it comes round again.
      const gone = trip.states.find((s) => s[1] === 'gone');
      const end = gone ? gone[0] : trip.T;
      const r = Math.min(1.2, end * 0.08);
      trip_.appendChild(steps('opacity', [[0, 0], [r, 1], [Math.max(r, end - r), 1], [end, 0], [trip.T, 0]], trip.T, at, false));
    }
    // The driver and passenger get down and walk to the gate, and come back before it leaves.
    if (walkTo && pts.length) {
      const stop = trip.states.findIndex((s) => s[1] === 'stand');
      if (stop >= 0) {
        const parkAt = trip.states[stop][0];
        const leaveAt = trip.states[stop + 1] ? trip.states[stop + 1][0] : trip.T;
        const from = (q.stopAt && pts[q.stopAt]) || pts[0];
        const dist = Math.hypot(walkTo[0] - from[0], walkTo[1] - from[1]);
        const walk = Math.min(dist / 7, (leaveAt - parkAt) * 0.4);
        if (walk > 1) {
          const a = parkAt + 0.8;
          const b = a + walk;
          const d = leaveAt - 0.6;
          const c = d - walk;
          const folk = el('g', {}, [
            el('g', { transform: `translate(${f1(-3)} 0)` }, [figure({ size: 7.5 * parts.u / 0.32, coat: q.hat, hat: q.c, face: q.face }, ctx.ink)]),
            el('g', { transform: `translate(${f1(3)} ${f1(1)})` }, [figure({ size: 6.6 * parts.u / 0.32, coat: pickColor(rand), hat: pickColor(rand), face: '#e8b98f' }, ctx.ink)]),
            turn('translate', '0 0;0 -0.7;0 0', 0.45, rand()),
          ]);
          out.push(el('g', { opacity: '0' }, [
            folk,
            el('animateMotion', {
              path: `M${P(from[0], from[1])}L${P(walkTo[0], walkTo[1])}`,
              keyPoints: '0;0;1;1;0;0', keyTimes: fractions([0, a, b, c, d, trip.T], trip.T),
              calcMode: 'linear', dur: secs(trip.T), begin: secs(-at * trip.T), ...forever,
            }),
            steps('opacity', [[0, '0'], [a, '1'], [b, '0'], [c, '1'], [d, '0']], trip.T, at),
          ]));
        }
      }
    }
    return el('g', {}, out);
  }

  /**
   * Rounds the corners of a route, so whatever follows it swings round a bend
   * instead of snapping to its new heading. Points in `keep`, and any point
   * where the route doubles back on itself, stay exactly where they are.
   * Returns the new points, and where each old point is among them.
   */
  function rounded(pts, keep = new Set()) {
    const out = [pts[0]];
    const map = [0];
    for (let i = 1; i < pts.length - 1; i += 1) {
      const [ax, ay] = pts[i - 1];
      const [bx, by] = pts[i];
      const [cx, cy] = pts[i + 1];
      const l1 = Math.hypot(bx - ax, by - ay);
      const l2 = Math.hypot(cx - bx, cy - by);
      const turn = l1 && l2 ? Math.acos(Math.max(-1, Math.min(1, ((bx - ax) * (cx - bx) + (by - ay) * (cy - by)) / (l1 * l2)))) : 0;
      const r = Math.min(10, l1 * 0.45, l2 * 0.45);
      if (keep.has(i) || turn < 0.2 || turn > 2.6 || r < 1.5) {
        map.push(out.length);
        out.push(pts[i]);
        continue;
      }
      const s = [bx - ((bx - ax) / l1) * r, by - ((by - ay) / l1) * r];
      const e = [bx + ((cx - bx) / l2) * r, by + ((cy - by) / l2) * r];
      const steps = Math.max(3, Math.round(turn * 5));
      for (let k = 0; k <= steps; k += 1) {
        const f = k / steps;
        if (k === Math.round(steps / 2)) map.push(out.length);
        out.push([
          (1 - f) * (1 - f) * s[0] + 2 * (1 - f) * f * bx + f * f * e[0],
          (1 - f) * (1 - f) * s[1] + 2 * (1 - f) * f * by + f * f * e[1],
        ]);
      }
    }
    map.push(out.length);
    out.push(pts[pts.length - 1]);
    return { pts: out, map };
  }

  /** The same line, moved sideways by `off` (to its right, going along it). */
  function beside(pts, off) {
    return pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [p[0] - ((b[1] - a[1]) / len) * off, p[1] + ((b[0] - a[0]) / len) * off];
    });
  }

  /** Half a circle from one point round to another, bulging away from `from`. */
  function uTurn(a, b, from) {
    const mx = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2;
    const r = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 || 1;
    // Out past the end of the trail, away from the way it came.
    const len = Math.hypot(a[0] - from[0], a[1] - from[1]) || 1;
    const ox = (a[0] - from[0]) / len;
    const oy = (a[1] - from[1]) / len;
    const start = Math.atan2(a[1] - my, a[0] - mx);
    const turnDir = Math.sign(Math.cos(start + Math.PI / 2) * ox + Math.sin(start + Math.PI / 2) * oy) || 1;
    const out = [];
    for (let k = 1; k < 8; k += 1) {
      const ang = start + turnDir * (k / 8) * Math.PI;
      out.push([mx + Math.cos(ang) * r, my + Math.sin(ang) * r]);
    }
    return out;
  }

  /**
   * A horse-drawn sleigh out on a sleigh trail. On a loop it goes round and
   * round. On a trail with two ends it keeps to its side going out, rests,
   * swings round in a U-turn and comes back on the other side, and turns
   * again at the start.
   */
  function sleighRide(q, ctx, rand) {
    const pts = points(q.pts, 200);
    if (pts.length < 2) return null;
    const u = Math.max(0.1, Math.min(3, num(q.u, 0.32)));
    const v = 80 * u;
    const n = pts.length - 1;
    const closed = Math.hypot(pts[0][0] - pts[n][0], pts[0][1] - pts[n][1]) < 12;
    if (closed) {
      const loop = rounded(pts);
      return sleighTrip(q, loop.pts, [{ to: loop.pts.length - 1, v }], ctx, rand);
    }
    const rest = Math.max(0, Math.min(30, num(q.wait, 4)));
    if (num(q.one, 0) === 1) {
      // One way: along the trail to its end, gone a while, then the next one comes along.
      const way = rounded(pts);
      return sleighTrip(q, way.pts, [{ to: way.pts.length - 1, v }, { hold: rest + 2, show: 'gone' }], ctx, rand, { fade: true });
    }
    const side = 4;
    const out = beside(pts, side);
    const home = beside(pts, -side).reverse();
    const far = uTurn(out[n], home[0], out[Math.max(0, n - 1)]);
    const near = uTurn(home[n], out[0], home[Math.max(0, n - 1)]);
    const route = [...out, ...far, ...home, ...near, out[0]];
    const smooth = rounded(route, new Set([n]));
    const turnAt = smooth.map[n];
    return sleighTrip(q, smooth.pts, [{ to: turnAt, v }, { hold: rest, show: 'stand' }, { to: smooth.pts.length - 1, v }], ctx, rand);
  }

  /**
   * A sleigh coming into the yard: in along its lane to a free stall, parked
   * a while as its people walk to the gate and back, then backing out and
   * driving away. Its route is in, to the stall at `stop`, back out to `back`,
   * and away to the end.
   */
  function parker(q, ctx, rand) {
    const raw = points(q.pts, 200);
    const stop0 = Math.round(num(q.stop, 0));
    const back0 = Math.round(num(q.back, 0));
    if (raw.length < 4 || stop0 < 1 || back0 <= stop0 || back0 >= raw.length - 1) return null;
    // Round its turns, but not where it parks or where it stops backing up and drives off.
    const smooth = rounded(raw, new Set([stop0, back0]));
    const pts = smooth.pts;
    const n = pts.length - 1;
    const stop = smooth.map[stop0];
    const back = smooth.map[back0];
    const u = Math.max(0.1, Math.min(3, num(q.u, 0.32)));
    const v = 80 * u;
    const legs = [
      { to: stop, v },
      { hold: Math.max(4, Math.min(240, num(q.wait, 40))), show: 'stand' },
      { to: back, v: v * 0.4, back: true },
      { to: n, v },
      { hold: Math.max(0.5, Math.min(240, num(q.gap, 10))), show: 'gone' },
    ];
    const gate = Number.isFinite(Number(q.gx)) && Number.isFinite(Number(q.gy)) ? [num(q.gx), num(q.gy)] : null;
    return sleighTrip({ ...q, stopAt: stop }, pts, legs, ctx, rand, { fade: true, walkTo: gate });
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
    sleigh: sleighRide,
    parker,
    flag,
    glow: (q, ctx, rand) => glow(q, ctx, rand),
    neon: (q, ctx, rand) => glow(q, ctx, rand, { neon: true }),
    twinkle: (q, ctx, rand) => twinkle(q, ctx, rand),
    glint: (q, ctx, rand) => twinkle(q, ctx, rand, { water: true }),
    fountain,
    river,
  };
  // Painted in this order: what lies on the ground first, then what stands up, then light.
  const ORDER = ['river', 'skate', 'tube', 'slide', 'walk', 'horse', 'parker', 'sleigh', 'fountain', 'fire', 'smoke', 'flag', 'glow', 'neon', 'twinkle', 'glint'];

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
    const placed = [];
    PLACED.set(svg, placed);
    ORDER.forEach((kind) => {
      const layer = el('g', { 'data-kind': kind });
      items.forEach((q) => {
        if (!q || q.k !== kind) return;
        try {
          const node = KINDS[kind](q, ctx, rand);
          if (node) {
            layer.appendChild(node);
            const box = reach(q);
            if (box) placed.push({ node, box, shown: true });
          }
        } catch {
          /* One odd item never stops the rest. */
        }
      });
      if (layer.childNodes.length) svg.appendChild(layer);
    });
    return svg;
  }

  // Where each thing built is, so what is off screen can be put away.
  const PLACED = typeof WeakMap === 'function' ? new WeakMap() : { set() {}, get() { return null; } };

  /** The box an item moves within, with room for its own size: [x0, y0, x1, y1], or null if it has no place. */
  function reach(q) {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    const take = (x, y) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    };
    take(Number(q.x), Number(q.y));
    ['pts', 'stalls', 'arcs'].forEach((key) => {
      if (Array.isArray(q[key])) q[key].forEach((p) => Array.isArray(p) && take(Number(p[0]), Number(p[1])));
    });
    if (x0 === Infinity) return null;
    const room = 90 + Math.max(0, Number(q.r) || 0, Number(q.w) || 0, Number(q.h) || 0);
    return [x0 - room, y0 - room, x1 + room, y1 + room];
  }

  /**
   * Puts away whatever lies wholly outside `view` ([x0, y0, x1, y1] in the picture's own
   * measure) and brings back what lies within it. What is put away costs nothing to move.
   */
  function cull(svg, view) {
    const placed = PLACED.get(svg);
    if (!placed || !Array.isArray(view)) return;
    placed.forEach((item) => {
      const [x0, y0, x1, y1] = item.box;
      const show = x1 >= view[0] && x0 <= view[2] && y1 >= view[1] && y0 <= view[3];
      if (show === item.shown) return;
      item.shown = show;
      item.node.style.display = show ? '' : 'none';
    });
  }

  /** Stops everything where it is, or sets it going again. */
  function hold(svg, still) {
    if (!svg || typeof svg.pauseAnimations !== 'function') return;
    if (still) svg.pauseAnimations();
    else svg.unpauseAnimations();
  }

  /**
   * A horse and sleigh to move about by hand, as the valet game does: drawn
   * facing right, its runners on 0. Show `walking` while it moves and
   * `standing` while it waits; `riders` get down when it parks.
   */
  function sprite(q, { ink = '#2c241f', outline = true } = {}) {
    const rand = rng(Math.floor(Math.random() * 1e9));
    const parts = sleighParts(q, { ink, outline }, rand);
    const walking = el('g', {}, parts.walking);
    const standing = el('g', { opacity: '0' }, parts.standing);
    const riders = el('g', {}, parts.riders);
    return { node: el('g', {}, [...parts.sleigh, walking, standing, riders]), walking, standing, riders };
  }

  return { build, hold, cull, sprite, rounded, KINDS: Object.keys(KINDS) };
})();

if (typeof window !== 'undefined') window.MapMotion = MapMotion;
