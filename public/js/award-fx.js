/* global window, document */
/**
 * The win screen's show: when a Guardian's element is awakened, that element
 * takes over the screen and brings its Guardian with it.
 *
 *   water   a wave rolls up and crashes; the penguin surfs in on its crest
 *   earth   the ground quakes and cracks; a pillar of rock heaves the moose up
 *   fire    the dragon swoops in and breathes fire that lights the medallion
 *   air     a whirlwind spins the yeti in, then bursts outward in a gust
 *   spirit  the aurora sweeps across the sky; light gathers into the bear
 *
 * The Guardian and the medallion are page elements, moved by CSS. This draws
 * everything else, on one canvas behind them: a scripted burst for the first
 * couple of seconds, then a gentle loop of the element until the screen
 * closes. Positions come from where the page lays the Guardian and the
 * medallion out, so it fits any screen.
 */
const AwardFx = (() => {
  let canvas = null;
  let ctx = null;
  let raf = 0;
  let realm = '';
  let started = 0;
  let last = 0;
  let W = 0;
  let H = 0;
  let parts = [];
  let marks = {};
  let state = {};

  const rand = (a, b) => a + Math.random() * (b - a);
  const TAU = Math.PI * 2;
  const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

  /** Centre of an element, in the canvas's own pixels. */
  function centreOf(el, fallback) {
    if (!el) return fallback;
    const r = el.getBoundingClientRect();
    const c = canvas.getBoundingClientRect();
    return { x: r.left - c.left + r.width / 2, y: r.top - c.top + r.height / 2, w: r.width, h: r.height };
  }

  function size() {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = r.width;
    H = r.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function add(p) {
    if (parts.length < 900) parts.push({ age: 0, rot: 0, vr: 0, g: 0, drag: 0, fade: 1, ...p });
  }

  /* ------------------------------- drawing -------------------------------- */

  function drawPart(p) {
    const life = p.age / p.life;
    const alpha = Math.max(0, (p.alpha ?? 1) * (p.fade ? 1 - Math.pow(life, 2) : 1) * Math.min(1, p.age / 0.08));
    if (alpha <= 0.01) return;
    ctx.globalAlpha = alpha;
    const s = p.size * (p.grow ? 1 + life * p.grow : 1);
    switch (p.kind) {
      case 'glow': {
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, s);
        g.addColorStop(0, p.color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, TAU);
        ctx.fill();
        break;
      }
      case 'dot':
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, TAU);
        ctx.fill();
        break;
      case 'bubble':
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, s * 0.18);
        ctx.beginPath();
        ctx.arc(p.x, p.y, s, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.beginPath();
        ctx.arc(p.x - s * 0.35, p.y - s * 0.35, s * 0.22, 0, TAU);
        ctx.fill();
        break;
      case 'drop': {
        const a = Math.atan2(p.vy, p.vx);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(a);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(s * 1.8, 0);
        ctx.quadraticCurveTo(0, s, -s, 0);
        ctx.quadraticCurveTo(0, -s, s * 1.8, 0);
        ctx.fill();
        ctx.restore();
        break;
      }
      case 'rock':
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.strokeStyle = 'rgba(30,20,10,0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        (p.shape || [1, 0.8, 1.1, 0.7, 0.95, 0.85]).forEach((m, i, all) => {
          const a = (i / all.length) * TAU;
          const fn = i ? 'lineTo' : 'moveTo';
          ctx[fn](Math.cos(a) * s * m, Math.sin(a) * s * m);
        });
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath();
        ctx.arc(-s * 0.3, -s * 0.3, s * 0.3, 0, TAU);
        ctx.fill();
        ctx.restore();
        break;
      case 'leaf':
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, Math.cos(p.age * 5 + p.seed) * 0.6 + 0.4);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(-s, 0);
        ctx.quadraticCurveTo(0, -s * 0.7, s, 0);
        ctx.quadraticCurveTo(0, s * 0.7, -s, 0);
        ctx.fill();
        ctx.strokeStyle = 'rgba(20,60,20,0.5)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(-s, 0);
        ctx.lineTo(s, 0);
        ctx.stroke();
        ctx.restore();
        break;
      case 'flake':
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, s * 0.2);
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i < 3; i += 1) {
          const a = (i / 3) * Math.PI;
          ctx.moveTo(Math.cos(a) * s, Math.sin(a) * s);
          ctx.lineTo(-Math.cos(a) * s, -Math.sin(a) * s);
        }
        ctx.stroke();
        ctx.restore();
        break;
      case 'streak': {
        const len = Math.hypot(p.vx, p.vy) * (p.tail || 0.06);
        const a = Math.atan2(p.vy, p.vx);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = s;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - Math.cos(a) * len, p.y - Math.sin(a) * len);
        ctx.stroke();
        break;
      }
      case 'star': {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        const tw = 0.6 + 0.4 * Math.sin(p.age * 6 + p.seed);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        for (let i = 0; i < 8; i += 1) {
          const r = i % 2 ? s * 0.22 : s * tw;
          const a = (i / 8) * TAU;
          ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        break;
      }
      case 'ring':
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, (p.width || 3) * (1 - life));
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, s, s * (p.flat || 1), 0, 0, TAU);
        ctx.stroke();
        break;
      default:
        break;
    }
  }

  function stepParts(dt) {
    parts.forEach((p) => {
      p.age += dt;
      if (p.orbit) {
        // Circling a point, drawing in or spreading out as it goes.
        p.orbit.a += p.orbit.w * dt;
        p.orbit.r = Math.max(0, p.orbit.r + p.orbit.dr * dt);
        p.x = p.orbit.cx + Math.cos(p.orbit.a) * p.orbit.r;
        p.y = p.orbit.cy + Math.sin(p.orbit.a) * p.orbit.r * (p.orbit.flat || 1);
      } else if (p.seek) {
        // Drawn to a point, faster as it nears.
        const k = Math.min(1, p.age / p.life);
        const e = k * k * (3 - 2 * k);
        p.x = p.sx + (p.seek.x - p.sx) * e + Math.sin(k * Math.PI) * p.curl;
        p.y = p.sy + (p.seek.y - p.sy) * e;
      } else {
        p.vy += p.g * dt;
        if (p.drag) {
          p.vx *= 1 - p.drag * dt;
          p.vy *= 1 - p.drag * dt;
        }
        if (p.sway) p.vx += Math.sin(p.age * p.sway + (p.seed || 0)) * 30 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      p.rot += p.vr * dt;
    });
    parts = parts.filter((p) => p.age < p.life && p.y < H + 80 && p.y > -120 && p.x > -120 && p.x < W + 120);
  }

  /* ------------------------------- the shows ------------------------------ */

  function waterShow(t, dt) {
    const { hero, medal } = marks;
    // The wave: a swell of water that rolls up to the Guardian, crashes, and drains away.
    const rise = t < 0.9 ? ease(t / 0.9) : t < 1.5 ? 1 : 1 - ease((t - 1.5) / 0.9);
    if (rise > 0.01) {
      const top = H - rise * (H - hero.y + hero.h * 0.25);
      const g = ctx.createLinearGradient(0, top - 40, 0, H);
      g.addColorStop(0, 'rgba(160,230,255,0.95)');
      g.addColorStop(0.18, 'rgba(40,150,220,0.9)');
      g.addColorStop(1, 'rgba(6,40,90,0.95)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 12) {
        const curl = Math.sin(x * 0.012 - t * 5) * 14 + Math.sin(x * 0.031 + t * 3) * 6;
        ctx.lineTo(x, top + curl);
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();
      // Foam on the crest.
      if (Math.random() < 0.9) add({ kind: 'dot', x: rand(0, W), y: top + rand(-10, 8), vx: rand(-20, 20), vy: rand(-40, -10), g: 60, life: rand(0.4, 0.9), size: rand(2, 5), color: '#ffffff' });
    }
    // The crash: water thrown up and out where the medallion lands.
    if (t >= 0.95 && !state.splash) {
      state.splash = true;
      for (let i = 0; i < 90; i += 1) {
        const a = rand(-Math.PI * 0.95, -Math.PI * 0.05);
        const v = rand(160, 560);
        add({ kind: 'drop', x: medal.x + rand(-20, 20), y: medal.y + 10, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 720, life: rand(0.9, 1.6), size: rand(3, 7), color: Math.random() < 0.3 ? '#ffffff' : '#7fd4ff' });
      }
      for (let i = 0; i < 3; i += 1) add({ kind: 'ring', x: medal.x, y: medal.y + 30, size: 20, grow: 6 + i * 2, life: 1 + i * 0.3, color: '#bfeaff', width: 4, flat: 0.35 });
    }
    // Then bubbles drift up, and ripples spread under the medallion now and then.
    if (t > 1.2 && Math.random() < dt * 9) add({ kind: 'bubble', x: rand(0, W), y: H + 10, vx: 0, vy: rand(-90, -40), sway: rand(2, 4), seed: rand(0, 9), life: rand(4, 8), size: rand(3, 9), color: 'rgba(190,240,255,0.8)', fade: 0 });
    if (t > 2 && (t % 2.2) < dt) add({ kind: 'ring', x: medal.x, y: medal.y + medal.h * 0.45, size: 18, grow: 5, life: 2, color: 'rgba(160,225,255,0.8)', width: 3, flat: 0.3 });
  }

  function earthShow(t, dt) {
    const { hero, medal } = marks;
    const ground = hero.y + hero.h * 0.5;
    // Cracks race out across the ground from under the Guardian.
    if (!state.cracks) {
      state.cracks = Array.from({ length: 7 }, (_, i) => {
        const pts = [{ x: hero.x, y: ground }];
        let a = Math.PI + (i / 6) * Math.PI + rand(-0.2, 0.2);
        let { x, y } = pts[0];
        for (let k = 0; k < 9; k += 1) {
          a += rand(-0.5, 0.5);
          x += Math.cos(a) * rand(22, 48);
          y += Math.abs(Math.sin(a)) * rand(10, 26) * (i % 2 ? 1 : 0.6) + rand(-6, 6);
          pts.push({ x, y });
        }
        return pts;
      });
    }
    const grown = ease(t / 0.7);
    ctx.globalAlpha = t < 3 ? 1 : Math.max(0.25, 1 - (t - 3) / 3);
    ctx.lineCap = 'round';
    state.cracks.forEach((pts) => {
      const n = Math.max(1, Math.floor(grown * (pts.length - 1)));
      ['rgba(25,12,4,0.95)', 'rgba(255,170,60,0.7)'].forEach((stroke, j) => {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = j ? 1.2 : 4;
        ctx.beginPath();
        pts.slice(0, n + 1).forEach((q, i) => ctx[i ? 'lineTo' : 'moveTo'](q.x, q.y));
        ctx.stroke();
      });
    });
    // A ledge of rock heaves up under the Guardian's feet, grass on top, its roots fading into the dark.
    const heave = t < 0.3 ? 0 : ease((t - 0.3) / 0.8);
    if (heave > 0) {
      if (!state.ledge) state.ledge = Array.from({ length: 9 }, () => rand(-7, 5));
      const w = hero.w * 0.95;
      const top = ground + (1 - heave) * 120 - 6;
      const depth = 74;
      ctx.globalAlpha = 1;
      const g = ctx.createLinearGradient(0, top, 0, top + depth);
      g.addColorStop(0, '#8b6d49');
      g.addColorStop(0.45, '#5b4630');
      g.addColorStop(1, 'rgba(40,28,14,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(hero.x - w / 2, top + 8);
      state.ledge.forEach((bump, i) => ctx.lineTo(hero.x - w / 2 + ((i + 1) / 10) * w, top + bump));
      ctx.lineTo(hero.x + w / 2, top + 8);
      ctx.lineTo(hero.x + w * 0.36, top + depth);
      ctx.lineTo(hero.x - w * 0.36, top + depth);
      ctx.closePath();
      ctx.fill();
      // Strata in the rock, and a cap of grass.
      ctx.strokeStyle = 'rgba(40,26,12,0.45)';
      ctx.lineWidth = 1.5;
      [18, 34].forEach((dy) => {
        ctx.beginPath();
        ctx.moveTo(hero.x - w * 0.44, top + dy);
        ctx.quadraticCurveTo(hero.x, top + dy + 5, hero.x + w * 0.44, top + dy - 2);
        ctx.stroke();
      });
      ctx.fillStyle = '#5c8f3a';
      ctx.beginPath();
      ctx.ellipse(hero.x, top + 2, w * 0.5, 7, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#7ab84e';
      ctx.beginPath();
      ctx.ellipse(hero.x - 4, top, w * 0.42, 4, 0, 0, TAU);
      ctx.fill();
    }
    // Boulders thrown up as it breaks through, and dust.
    if (t >= 0.4 && !state.burst) {
      state.burst = true;
      for (let i = 0; i < 26; i += 1) {
        const a = rand(-Math.PI * 0.92, -Math.PI * 0.08);
        const v = rand(220, 620);
        add({ kind: 'rock', x: hero.x + rand(-30, 30), y: ground, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 1100, vr: rand(-8, 8), life: 2.2, size: rand(4, 13), color: ['#8b6d49', '#6e5539', '#a3845e', '#7a7a72'][i % 4], shape: Array.from({ length: 6 }, () => rand(0.7, 1.15)), fade: 0 });
      }
      for (let i = 0; i < 24; i += 1) add({ kind: 'glow', x: hero.x + rand(-hero.w * 0.6, hero.w * 0.6), y: ground + rand(-10, 20), vx: rand(-60, 60), vy: rand(-50, -10), drag: 1.2, life: rand(1, 2), size: rand(30, 60), grow: 1, color: 'rgba(190,160,120,0.55)' });
    }
    // Then leaves on the wind, and green sparks rising from the medallion.
    if (t > 1.2 && Math.random() < dt * 5) add({ kind: 'leaf', x: -20, y: rand(H * 0.1, H * 0.7), vx: rand(50, 120), vy: rand(-10, 30), sway: 3, seed: rand(0, 9), vr: rand(-2, 2), life: 9, size: rand(6, 10), color: ['#6fbf4a', '#a3d65c', '#e0b33a', '#c97b2e'][Math.floor(rand(0, 4))], fade: 0 });
    if (t > 1.1 && Math.random() < dt * 8) add({ kind: 'glow', x: medal.x + rand(-30, 30), y: medal.y + rand(-10, 20), vx: rand(-10, 10), vy: rand(-50, -25), life: rand(1.2, 2.4), size: rand(4, 8), color: 'rgba(150,240,120,0.9)' });
  }

  function fireShow(t, dt) {
    const { hero, medal } = marks;
    // Heat rising off the bottom of the screen the whole time.
    if (Math.random() < dt * 30) add({ kind: 'glow', x: rand(0, W), y: H + 20, vx: rand(-10, 10), vy: rand(-140, -60), sway: 2, seed: rand(0, 9), life: rand(1.5, 3), size: rand(3, 6), color: ['rgba(255,200,80,1)', 'rgba(255,120,40,1)', 'rgba(255,240,170,1)'][Math.floor(rand(0, 3))] });
    // Fire breath: the dragon's mouth to the medallion.
    if (t > 0.55 && t < 1.05) {
      const mouth = { x: hero.x + hero.w * 0.08, y: hero.y - hero.h * 0.2 };
      for (let i = 0; i < 9; i += 1) {
        const dx = medal.x - mouth.x;
        const dy = medal.y - mouth.y;
        const len = Math.hypot(dx, dy) || 1;
        const v = rand(700, 950);
        const spread = rand(-0.18, 0.18);
        const a = Math.atan2(dy, dx) + spread;
        add({ kind: 'glow', x: mouth.x, y: mouth.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 0.6, life: Math.min(0.9, len / v + rand(0.05, 0.25)), size: rand(10, 22), grow: 1.6, color: ['rgba(255,240,160,1)', 'rgba(255,170,50,1)', 'rgba(255,90,30,1)'][Math.floor(rand(0, 3))] });
      }
    }
    // The medallion catches: a burst of flame and a ring of heat.
    if (t >= 0.95 && !state.lit) {
      state.lit = true;
      for (let i = 0; i < 70; i += 1) {
        const a = rand(0, TAU);
        const v = rand(150, 480);
        add({ kind: 'glow', x: medal.x, y: medal.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, g: -120, drag: 1.4, life: rand(0.6, 1.4), size: rand(6, 16), color: ['rgba(255,240,160,1)', 'rgba(255,160,50,1)', 'rgba(255,90,30,1)'][i % 3] });
      }
      add({ kind: 'ring', x: medal.x, y: medal.y, size: 30, grow: 9, life: 0.9, color: 'rgba(255,190,90,0.9)', width: 10 });
      add({ kind: 'ring', x: medal.x, y: medal.y, size: 30, grow: 6, life: 1.2, color: 'rgba(255,120,40,0.7)', width: 6 });
    }
    // Then embers stream up from it.
    if (t > 1.1 && Math.random() < dt * 22) add({ kind: 'dot', x: medal.x + rand(-26, 26), y: medal.y + rand(-10, 20), vx: rand(-20, 20), vy: rand(-160, -70), sway: 4, seed: rand(0, 9), life: rand(1, 2.2), size: rand(1.2, 2.6), color: '#ffc861' });
  }

  function airShow(t, dt) {
    const { hero, medal } = marks;
    // The whirlwind: snow and streaks of wind spiralling in to where the Guardian lands.
    if (t < 1.15 && Math.random() < dt * 140) {
      const r = rand(Math.max(W, H) * 0.35, Math.max(W, H) * 0.75);
      add({ kind: Math.random() < 0.5 ? 'flake' : 'dot', orbit: { cx: hero.x, cy: hero.y, a: rand(0, TAU), w: rand(5, 9), r, dr: -r / 1.1, flat: 0.55 }, x: 0, y: 0, life: 1.1, size: rand(2.5, 6), vr: 6, color: '#ffffff' });
    }
    if (t < 1.15 && Math.random() < dt * 40) {
      const r = rand(80, 220);
      add({ kind: 'dot', orbit: { cx: hero.x, cy: hero.y + hero.h * 0.2, a: rand(0, TAU), w: rand(7, 11), r, dr: -r * 0.5, flat: 0.3 }, x: 0, y: 0, life: 1, size: 1.6, color: 'rgba(210,235,255,0.9)' });
    }
    // Then a gust bursts outward from it.
    if (t >= 1.15 && !state.gust) {
      state.gust = true;
      for (let i = 0; i < 120; i += 1) {
        const a = rand(0, TAU);
        const v = rand(300, 900);
        add({ kind: i % 3 ? 'streak' : 'flake', x: medal.x, y: medal.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7, drag: 1.6, vr: rand(-10, 10), life: rand(0.7, 1.4), size: i % 3 ? 2 : rand(3, 6), tail: 0.08, color: '#ffffff' });
      }
      add({ kind: 'ring', x: medal.x, y: medal.y, size: 24, grow: 12, life: 0.8, color: 'rgba(220,240,255,0.9)', width: 8, flat: 0.75 });
    }
    // And snow keeps swirling on the breeze, with long wind lines across the sky.
    if (t > 1.2 && Math.random() < dt * 14) add({ kind: 'flake', x: -10, y: rand(0, H), vx: rand(80, 200), vy: rand(10, 50), sway: 3, seed: rand(0, 9), vr: rand(-3, 3), life: 8, size: rand(2.5, 6), color: 'rgba(255,255,255,0.95)', fade: 0 });
    if (t > 1.2 && Math.random() < dt * 2.5) add({ kind: 'streak', x: -40, y: rand(H * 0.05, H * 0.9), vx: rand(500, 800), vy: rand(-20, 20), life: 2, size: 1.5, tail: 0.25, color: 'rgba(230,245,255,0.55)', fade: 0 });
  }

  function spiritShow(t, dt) {
    const { hero, medal } = marks;
    // Aurora ribbons sweep across the sky: soft bands of light, swaying.
    const sweep = ease(t / 1.4);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    [[[90, 255, 190], 0.16, 0], [[140, 120, 255], 0.26, 1.7], [[255, 120, 220], 0.36, 3.1]].forEach(([c, at, ph], i) => {
      const y0 = H * at;
      const line = [];
      for (let x = -20; x <= W * sweep + 20; x += 10) line.push([x, y0 + Math.sin(x * 0.01 + t * 0.9 + ph) * 26 + Math.sin(x * 0.023 - t * 1.3 + ph) * 12]);
      if (line.length < 2) return;
      [[70, 0.05], [44, 0.07], [24, 0.1], [9, 0.16]].forEach(([width, alpha]) => {
        ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
        ctx.lineWidth = width;
        ctx.beginPath();
        line.forEach(([x, y], k) => ctx[k ? 'lineTo' : 'moveTo'](x, y));
        ctx.stroke();
      });
    });
    ctx.restore();
    // Motes of light gather into the Guardian.
    if (t < 1.05 && Math.random() < dt * 110) {
      const a = rand(0, TAU);
      const r = rand(Math.max(W, H) * 0.4, Math.max(W, H) * 0.7);
      const sx = hero.x + Math.cos(a) * r;
      const sy = hero.y + Math.sin(a) * r;
      add({ kind: 'glow', sx, sy, x: sx, y: sy, seek: { x: hero.x + rand(-hero.w * 0.3, hero.w * 0.3), y: hero.y + rand(-hero.h * 0.35, hero.h * 0.35) }, curl: rand(-80, 80), life: rand(0.6, 1.05 - t + 0.4), size: rand(6, 12), color: ['rgba(170,255,220,1)', 'rgba(200,180,255,1)', 'rgba(255,200,240,1)'][Math.floor(rand(0, 3))], fade: 0 });
    }
    // A starburst as it takes shape.
    if (t >= 1.05 && !state.burst) {
      state.burst = true;
      for (let i = 0; i < 40; i += 1) {
        const a = (i / 40) * TAU;
        const v = rand(200, 520);
        add({ kind: 'star', x: medal.x, y: medal.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 1.8, vr: rand(-3, 3), seed: rand(0, 9), life: rand(1.2, 2), size: rand(4, 9), color: ['#bfffe6', '#d9ccff', '#ffd6f3'][i % 3] });
      }
      add({ kind: 'ring', x: medal.x, y: medal.y, size: 26, grow: 10, life: 1.1, color: 'rgba(200,190,255,0.9)', width: 6 });
    }
    // Then spirit lights circle the Guardian, and stars wink in the sky.
    if (t > 1.1 && Math.random() < dt * 6) add({ kind: 'glow', orbit: { cx: hero.x, cy: hero.y + hero.h * 0.1, a: rand(0, TAU), w: rand(0.8, 1.6) * (Math.random() < 0.5 ? -1 : 1), r: hero.w * rand(0.55, 0.8), dr: 0, flat: 0.45 }, x: 0, y: 0, life: rand(3, 5), size: rand(5, 9), color: ['rgba(170,255,220,1)', 'rgba(210,190,255,1)'][Math.floor(rand(0, 2))] });
    if (Math.random() < dt * 5) add({ kind: 'star', x: rand(0, W), y: rand(0, H * 0.55), vx: 0, vy: 0, seed: rand(0, 9), life: rand(1.5, 3), size: rand(2, 4), color: '#ffffff' });
  }

  const SHOWS = { water: waterShow, earth: earthShow, fire: fireShow, air: airShow, spirit: spiritShow };

  function frame(now) {
    if (!canvas) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0) * (window.__awardFxRate || 1);
    last = now;
    // (A test can slow the show down to look at it frame by frame.)
    const t = ((now - started) / 1000) * (window.__awardFxRate || 1);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, W, H);
    const show = SHOWS[realm];
    // Fire and spirit light up whatever they cross. The rest are solid things in the air.
    const lit = realm === 'fire' || realm === 'spirit';
    if (show) show(t, dt);
    stepParts(dt);
    ctx.globalCompositeOperation = lit ? 'lighter' : 'source-over';
    parts.forEach(drawPart);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    raf = requestAnimationFrame(frame);
  }

  /** Starts the show for an element on a canvas, around the Guardian and medallion given. */
  function play(canvasEl, realmName, { hero, medal } = {}) {
    stop();
    canvas = canvasEl;
    ctx = canvas?.getContext?.('2d');
    if (!ctx) return;
    realm = realmName;
    size();
    const mid = { x: W / 2, y: H * 0.38, w: 200, h: 220 };
    marks = { hero: centreOf(hero, mid), medal: centreOf(medal, { ...mid, y: mid.y + 110, w: 80, h: 80 }) };
    parts = [];
    state = {};
    started = performance.now();
    last = started;
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    parts = [];
    if (ctx && canvas) ctx.clearRect(0, 0, canvas.width, canvas.height);
    canvas = null;
    ctx = null;
  }

  return { play, stop, REALMS: Object.keys(SHOWS) };
})();

if (typeof window !== 'undefined') window.AwardFx = AwardFx;
