/* global window, document, localStorage, L */
/**
 * Valet Rush: a game hidden in the sleigh yard on the guest map.
 *
 * Tap the yard and it offers a game. Sleighs pull in from the bottom of the
 * yard and queue up its centre lane. Tap one, then tap an empty stall, and it
 * drives there and parks; a while later it backs out and leaves, and the
 * stall is free again. Sleighs come faster and faster. If the queue backs up
 * all the way down the lane, traffic jams and the game is over.
 *
 * It plays in the drawing's own pixels, on a layer of its own laid over the
 * map, using the yard's plan that came with the map's motion.
 */
const Valet = (() => {
  const BEST_KEY = 'ic.valet.best';
  const NS = 'http://www.w3.org/2000/svg';
  const DRIVE = 80;
  const BACK = 30;
  const SPOT = 30;

  let map = null;
  let host = null;
  let yards = [];
  let opts = {};
  let ui = null;
  let game = null;

  const t = (s, vars) => (window.Lang ? window.Lang.t(s, vars) : String(s).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? vars[k] : m)));
  const rand = (a, b) => a + Math.random() * (b - a);
  const el = (tag, attrs = {}) => {
    const node = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, String(v)));
    return node;
  };
  const best = () => {
    try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; }
  };
  const keepBest = (n) => {
    try { localStorage.setItem(BEST_KEY, String(n)); } catch { /* a phone that keeps nothing still plays */ }
  };

  function inside(x, y, pts) {
    let hit = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[j];
      if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / ((by - ay) || 1e-9) + ax) hit = !hit;
    }
    return hit;
  }

  /**
   * Called by the guest map once its motion is in. `frame` is the picture's
   * extent in drawing pixels and `picture` its bounds on the map.
   */
  function setup(options) {
    opts = options || {};
    map = opts.map;
    host = opts.container;
    const items = Array.isArray(opts.motion?.items) ? opts.motion.items : [];
    yards = items.filter((q) => q && q.k === 'yard' && Array.isArray(q.pts) && q.pts.length > 2 && Array.isArray(q.stalls) && q.stalls.length >= 4);
    return yards.length > 0;
  }

  /** A tap on the map, in drawing pixels. True when the game took it. */
  function tap(x, y) {
    if (game) {
      game.tap(x, y);
      return true;
    }
    const yard = yards.find((q) => inside(x, y, q.pts));
    if (!yard) {
      closeCards();
      return false;
    }
    offer(yard);
    return true;
  }

  /* --------------------------------- cards --------------------------------- */

  function cards() {
    if (ui) return ui;
    ui = document.createElement('div');
    ui.className = 'valet';
    host.appendChild(ui);
    // Taps on the cards are the cards' own, not the map's.
    ['click', 'pointerdown', 'touchstart', 'dblclick', 'wheel'].forEach((type) => ui.addEventListener(type, (e) => e.stopPropagation()));
    return ui;
  }

  function closeCards() {
    if (ui) ui.querySelectorAll('.valet__card').forEach((card) => card.remove());
  }

  function card(html) {
    closeCards();
    const box = document.createElement('div');
    box.className = 'valet__card';
    box.setAttribute('role', 'dialog');
    box.innerHTML = html;
    cards().appendChild(box);
    return box;
  }

  function offer(yard) {
    const box = card(`
      <p class="valet__eyebrow">${t('Sleigh yard')}</p>
      <h3 class="valet__title">${t('Valet Rush')}</h3>
      <p class="valet__text">${t('Sleighs are pulling in! Tap one, then tap an empty stall to park it. Keep the lane clear or traffic jams.')}</p>
      ${best() ? `<p class="valet__best">${t('Best: {best}', { best: best() })}</p>` : ''}
      <div class="valet__buttons">
        <button type="button" class="valet__go" data-valet="play">${t('Play')}</button>
        <button type="button" class="valet__skip" data-valet="close">${t('Not now')}</button>
      </div>`);
    box.querySelector('[data-valet="play"]').addEventListener('click', () => start(yard));
    box.querySelector('[data-valet="close"]').addEventListener('click', closeCards);
  }

  function over(score) {
    const was = best();
    const record = score > was;
    if (record) keepBest(score);
    const box = card(`
      <p class="valet__eyebrow">${t('Valet Rush')}</p>
      <h3 class="valet__title">${t('Traffic jam!')}</h3>
      <p class="valet__text">${score === 1 ? t('You parked 1 sleigh.') : t('You parked {count} sleighs.', { count: score })}</p>
      <p class="valet__best">${record && score ? t('New best!') : t('Best: {best}', { best: Math.max(was, score) })}</p>
      <div class="valet__buttons">
        <button type="button" class="valet__go" data-valet="again">${t('Play again')}</button>
        <button type="button" class="valet__skip" data-valet="done">${t('Done')}</button>
      </div>`);
    box.querySelector('[data-valet="again"]').addEventListener('click', () => start(game?.yard || yards[0]));
    box.querySelector('[data-valet="done"]').addEventListener('click', () => {
      closeCards();
      finish();
    });
  }

  /* ------------------------------ the game ------------------------------ */

  function start(yard) {
    if (game) finish(true);
    closeCards();
    game = makeGame(yard);
  }

  /** Ends the game and puts the map back as it was. */
  function finish(quiet = false) {
    if (!game) return;
    game.stop();
    game = null;
    if (!quiet) closeCards();
  }

  function makeGame(yard) {
    const frame = opts.frame;
    const svg = el('svg', {
      xmlns: NS,
      viewBox: `${frame.x0} ${frame.y0} ${frame.width} ${frame.height}`,
      preserveAspectRatio: 'none',
      style: 'fill:#000;stroke:none;overflow:visible',
      'aria-hidden': 'true',
    });
    const marks = el('g');
    const cars = el('g');
    const pops = el('g');
    svg.append(marks, cars, pops);
    const layer = L.svgOverlay(svg, opts.picture, { interactive: false, className: 'valetLayer' }).addTo(map);
    host.classList.add('valet-on');
    // The yard's own comings and goings stand aside while the game runs.
    const ambient = opts.motionSvg?.querySelector?.('g[data-kind="parker"]');
    if (ambient) ambient.style.display = 'none';
    // Frame the lane and the stalls either side of it, big enough to tap. The rest is a drag away.
    const xs = yard.pts.map((q) => q[0]);
    const wide = Math.min(200, (Math.max(...xs) - Math.min(...xs)) / 2);
    const view = map.getSize();
    const fit = Math.min((view.x - 16) / (wide * 2), (view.y - 154) / (yard.lb - yard.lt + 40));
    const zoom = Math.max(map.getMinZoom(), Math.min(1.5, map.getMaxZoom(), Math.log2(Math.max(0.05, fit))));
    // Centred a little low, so the head of the lane clears the score at the top.
    map.setView(opts.toLatLng(yard.lx, (yard.lt + yard.lb) / 2 - 20 / Math.pow(2, zoom)), zoom, { animate: true });

    const hud = document.createElement('div');
    hud.className = 'valet__hud';
    hud.innerHTML = `<span class="valet__score">${t('Parked')} <b>0</b></span><span class="valet__queue" aria-hidden="true"></span><button type="button" class="valet__quit" aria-label="${t('Quit')}">×</button>`;
    cards().appendChild(hud);

    const u = Math.max(0.2, Math.min(0.6, Number(yard.u) || 0.31));
    const inLane = yard.lx - 5;
    const outLane = yard.lx + 5;
    const spots = Math.max(3, Math.min(8, Math.floor((yard.lb - yard.lt - 16) / SPOT) + 1));
    const stalls = yard.stalls.map(([x, y, side, aisle, open]) => ({ x, y, side, aisle, open: open === 1, car: null }));
    const state = { t: 0, score: 0, next: 0.6, sleighs: [], picked: null, raf: 0, last: performance.now(), over: false };
    const queueDots = hud.querySelector('.valet__queue');
    queueDots.innerHTML = Array.from({ length: spots }, () => '<i></i>').join('');
    hud.querySelector('.valet__quit').addEventListener('click', () => finish());

    const ink = opts.motion?.ink || '#2c241f';
    const outline = opts.motion?.outline === 1;
    const PAINT = ['#b3342c', '#2f6f4f', '#2f5fae', '#8c2f5a', '#c9862b', '#5b4a9c', '#1f8a8a'];
    const COATS = ['#7a4b2e', '#5a3a26', '#9c6b45', '#3f3a3a', '#c9b9a0'];
    const PEOPLE = ['#e2483d', '#3d7fd6', '#3aa66a', '#f2c14e', '#8a5ad6', '#e86aa6', '#22b3c4'];
    const pick = (list) => list[Math.floor(Math.random() * list.length)];

    /* A sleigh follows legs of a route: points, a pace, and whether it is backing up. */
    function drive(s, legs, then) {
      s.legs = legs.filter((leg) => leg.pts.length > 1).map((leg) => {
        const D = [0];
        for (let i = 1; i < leg.pts.length; i += 1) D.push(D[i - 1] + Math.hypot(leg.pts[i][0] - leg.pts[i - 1][0], leg.pts[i][1] - leg.pts[i - 1][1]));
        return { ...leg, D };
      });
      s.leg = 0;
      s.along = 0;
      s.then = then;
      s.moving = s.legs.length > 0;
      gait(s, s.moving);
      if (!s.moving && then) then();
    }

    function gait(s, moving) {
      s.parts.walking.setAttribute('opacity', moving ? '1' : '0');
      s.parts.standing.setAttribute('opacity', moving ? '0' : '1');
    }

    function step(s, dt) {
      if (!s.moving) return;
      let leg = s.legs[s.leg];
      s.along += leg.v * dt;
      while (s.along >= leg.D[leg.D.length - 1]) {
        s.along -= leg.D[leg.D.length - 1];
        s.leg += 1;
        if (s.leg >= s.legs.length) {
          const end = leg.pts[leg.pts.length - 1];
          s.x = end[0];
          s.y = end[1];
          s.moving = false;
          gait(s, false);
          const then = s.then;
          s.then = null;
          if (then) then();
          return;
        }
        leg = s.legs[s.leg];
      }
      let i = 1;
      while (i < leg.D.length - 1 && leg.D[i] < s.along) i += 1;
      const [ax, ay] = leg.pts[i - 1];
      const [bx, by] = leg.pts[i];
      const f = (s.along - leg.D[i - 1]) / ((leg.D[i] - leg.D[i - 1]) || 1);
      s.x = ax + (bx - ax) * f;
      s.y = ay + (by - ay) * f;
      // It points along the way it goes, or back along it as it reverses, and swings round smoothly.
      let want = Math.atan2(by - ay, bx - ax) + (leg.back ? Math.PI : 0);
      let d = want - s.heading;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      s.heading += d * Math.min(1, dt * 12);
    }

    function place(s) {
      const c = Math.cos(s.heading);
      // Turned over when it heads left, so it stays upright. Near straight up or down it keeps its side.
      if (Math.abs(c) > 0.2) s.flip = c < 0;
      s.g.setAttribute('transform', `translate(${s.x.toFixed(1)} ${s.y.toFixed(1)}) rotate(${((s.heading * 180) / Math.PI).toFixed(1)}) scale(1 ${s.flip ? -1 : 1})`);
      if (s.ring) s.ring.setAttribute('transform', `translate(${s.x.toFixed(1)} ${s.y.toFixed(1)})`);
    }

    const waiting = () => state.sleighs.filter((s) => s.mode === 'queue');

    /** Moves everyone waiting up to the spot that is theirs now. */
    function shuffle() {
      waiting().sort((a, b) => a.spot - b.spot).forEach((s, k) => {
        if (s.spot === k && !s.moving) return;
        s.spot = k;
        drive(s, [{ pts: [[s.x, s.y], [inLane, spotY(k)]], v: DRIVE }]);
      });
      paintQueue();
    }
    const spotY = (k) => yard.lt + 16 + k * SPOT;

    function paintQueue() {
      const n = waiting().length;
      queueDots.querySelectorAll('i').forEach((dot, k) => dot.classList.toggle('is-on', k < n));
      queueDots.classList.toggle('is-tight', n >= spots - 1);
    }

    function arrive() {
      const queued = waiting().length;
      if (queued >= spots) {
        jam();
        return;
      }
      const parts = window.MapMotion.sprite({
        u, c: pick(PAINT), coat: pick(COATS), rug: pick(PEOPLE), hat: pick(PEOPLE), face: pick(['#f4d7b5', '#e8b98f', '#c98d62', '#8a5a3c']),
      }, { ink, outline });
      const g = el('g');
      g.appendChild(parts.node);
      cars.appendChild(g);
      const s = { g, parts, x: inLane, y: yard.le, heading: -Math.PI / 2, flip: false, mode: 'queue', spot: queued };
      state.sleighs.push(s);
      place(s);
      drive(s, [{ pts: [[inLane, yard.le], [inLane, spotY(queued)]], v: DRIVE }]);
      paintQueue();
    }

    function pickSleigh(s) {
      unpick();
      state.picked = s;
      s.ring = el('ellipse', { rx: 13, ry: 13, fill: 'none', stroke: '#ffd35a', 'stroke-width': 2.4 });
      s.ring.appendChild(el('animate', { attributeName: 'opacity', values: '1;0.35;1', dur: '0.9s', repeatCount: 'indefinite' }));
      marks.appendChild(s.ring);
      place(s);
      // Light up every stall it could go to.
      stalls.forEach((st) => {
        if (!st.open || st.car) return;
        const box = el('rect', { x: st.x - 18, y: st.y - 15, width: 36, height: 17, rx: 3, fill: 'rgba(255, 211, 90, 0.22)', stroke: '#ffd35a', 'stroke-width': 1.4, class: 'valetStall' });
        box.appendChild(el('animate', { attributeName: 'opacity', values: '0.55;1;0.55', dur: '1.1s', repeatCount: 'indefinite' }));
        marks.appendChild(box);
      });
    }

    function unpick() {
      if (state.picked?.ring) state.picked.ring.remove();
      if (state.picked) state.picked.ring = null;
      state.picked = null;
      marks.querySelectorAll('.valetStall').forEach((node) => node.remove());
    }

    function park(s, st) {
      unpick();
      s.mode = 'parking';
      st.car = s;
      s.stall = st;
      const mouth = st.x - st.side * 28;
      const pre = st.x - st.side * 10;
      const route = window.MapMotion.rounded([[s.x, s.y], [inLane, s.y], [inLane, st.aisle + 2], [mouth, st.aisle], [pre, st.y], [st.x, st.y]], new Set([5])).pts;
      drive(s, [{ pts: route, v: DRIVE }], () => {
        s.mode = 'parked';
        s.parts.riders.setAttribute('opacity', '0');
        s.leaveAt = state.t + rand(16, 30);
        state.score += 1;
        hud.querySelector('.valet__score b').textContent = String(state.score);
        pop(st.x, st.y - 18, '+1');
      });
      shuffle();
    }

    function leave(s) {
      const st = s.stall;
      s.mode = 'leaving';
      s.parts.riders.setAttribute('opacity', '1');
      const mouth = st.x - st.side * 28;
      const pre = st.x - st.side * 10;
      const away = window.MapMotion.rounded([[mouth, st.aisle], [outLane, st.aisle + 4], [outLane, yard.lb], [outLane, yard.le + 30]]).pts;
      drive(s, [{ pts: [[st.x, st.y], [pre, st.y], [mouth, st.aisle]], v: BACK, back: true }], () => {
        st.car = null;
        drive(s, [{ pts: away, v: DRIVE }], () => {
          s.g.remove();
          state.sleighs = state.sleighs.filter((q) => q !== s);
        });
      });
    }

    function pop(x, y, text) {
      const label = el('text', { x, y, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 800, fill: '#ffd35a', stroke: '#2c241f', 'stroke-width': 0.8, 'paint-order': 'stroke' });
      label.textContent = text;
      label.appendChild(el('animate', { attributeName: 'y', from: y, to: y - 16, dur: '0.9s', fill: 'freeze' }));
      label.appendChild(el('animate', { attributeName: 'opacity', from: 1, to: 0, dur: '0.9s', fill: 'freeze' }));
      pops.appendChild(label);
      setTimeout(() => label.remove(), 950);
    }

    function jam() {
      if (state.over) return;
      state.over = true;
      unpick();
      cancelAnimationFrame(state.raf);
      // Everyone in the lane leans on the horn: they all shake.
      waiting().forEach((s) => s.g.appendChild(el('animateTransform', { attributeName: 'transform', type: 'translate', values: '0 0;1.5 0;-1.5 0;0 0', dur: '0.25s', repeatCount: 'indefinite', additive: 'sum' })));
      if (navigator.vibrate) navigator.vibrate([60, 40, 60, 40, 160]);
      over(state.score);
    }

    function tapAt(x, y) {
      if (state.over) return;
      const scale = map.getZoomScale(map.getZoom(), 0);
      const reach = 26 / scale;
      const near = (px, py) => Math.hypot(px - x, py - y);
      // A waiting sleigh?
      const sleigh = waiting().map((s) => [s, near(s.x, s.y - 6)]).filter((q) => q[1] < reach).sort((a, b) => a[1] - b[1])[0];
      if (sleigh) {
        if (state.picked === sleigh[0]) unpick();
        else pickSleigh(sleigh[0]);
        return;
      }
      if (!state.picked) return;
      // A stall?
      const stall = stalls.map((st) => [st, near(st.x, st.y - 6)]).filter((q) => q[1] < Math.max(reach, 16)).sort((a, b) => a[1] - b[1])[0];
      if (!stall) {
        unpick();
        return;
      }
      const st = stall[0];
      if (!st.open || st.car) {
        pop(st.x, st.y - 18, t('Taken'));
        return;
      }
      park(state.picked, st);
    }

    function tick(now) {
      const dt = Math.min(0.05, (now - state.last) / 1000);
      state.last = now;
      if (document.hidden) {
        state.raf = requestAnimationFrame(tick);
        return;
      }
      state.t += dt;
      state.next -= dt;
      if (state.next <= 0) {
        arrive();
        // Faster and faster: one every six and a half seconds at first, one every two after a couple of minutes.
        state.next = Math.max(2, 6.5 - state.t * 0.035) * rand(0.8, 1.2);
      }
      state.sleighs.forEach((s) => {
        step(s, dt);
        place(s);
        if (s.mode === 'parked' && state.t >= s.leaveAt) leave(s);
      });
      if (!state.over) state.raf = requestAnimationFrame(tick);
    }
    state.raf = requestAnimationFrame(tick);

    return {
      yard,
      tap: tapAt,
      stop() {
        state.over = true;
        cancelAnimationFrame(state.raf);
        map.removeLayer(layer);
        hud.remove();
        host.classList.remove('valet-on');
        if (ambient) ambient.style.display = '';
      },
      get score() { return state.score; },
    };
  }

  return { setup, tap, finish, get playing() { return Boolean(game); } };
})();

if (typeof window !== 'undefined') window.Valet = Valet;
