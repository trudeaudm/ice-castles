/* global window, document */
/**
 * The sound of the Throne unlock: synthesised in the browser, no audio file,
 * and timed to throne-unlock.svg (about 5.5 s from when the picture loads).
 *   0–1.0 s  ratchet clicks as the combination lock turns, then a clunk
 *   1.1–2.4  a shimmering rise as the pieces pull apart, and a whoosh as they turn
 *   2.9–3.6  steps and throne parts click into place like ice
 *   3.2–3.6  one crystal chime per Guardian gem, rising
 *   3.95     a bright swell with the flash; 4.2 the crown lands with a thump
 *   4.3–5.6  a harp run up and a warm chord to finish, with sparkles
 * Browsers only allow sound after a tap, so the context is woken on the
 * guest's first tap anywhere. If sound is not allowed, nothing plays.
 */
const ThroneSound = (() => {
  let ctx = null;

  function context() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch { ctx = null; }
    return ctx;
  }

  function wake() {
    const c = context();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
  }
  ['pointerdown', 'touchend', 'keydown'].forEach((type) => {
    document.addEventListener(type, wake, { capture: true, passive: true });
  });

  function noiseBuffer(c, seconds) {
    const len = Math.floor(c.sampleRate * seconds);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  /** Everything is scheduled against t0 on context c, into out. */
  function schedule(c, out, t0) {
    const noise = noiseBuffer(c, 2.5);

    const env = (g, at, peak, attack, decay) => {
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(peak, at + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    };

    const click = (at, freq = 3200, level = 0.35, len = 0.03) => {
      const src = c.createBufferSource(); src.buffer = noise;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = 6;
      const g = c.createGain(); env(g, at, level, 0.002, len);
      src.connect(bp).connect(g).connect(out);
      src.start(at, Math.random() * 2, len + 0.05);
    };

    const tone = (at, freq, { type = 'sine', level = 0.2, attack = 0.005, decay = 0.6, detune = 0 } = {}) => {
      const o = c.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = detune;
      const g = c.createGain(); env(g, at, level, attack, decay);
      o.connect(g).connect(out);
      o.start(at); o.stop(at + attack + decay + 0.05);
    };

    const bell = (at, freq, level = 0.22) => {
      tone(at, freq, { level, decay: 1.1 });
      tone(at, freq * 2.76, { level: level * 0.35, decay: 0.45 });
      tone(at, freq * 5.4, { level: level * 0.12, decay: 0.2 });
    };

    // Combination lock: three turns of ratchet clicks, then a clunk.
    [[0.07, 0.26, 5], [0.33, 0.55, 6], [0.62, 0.89, 6]].forEach(([a, b, n]) => {
      for (let i = 0; i < n; i += 1) click(t0 + a + ((b - a) * i) / (n - 1), 2600 + Math.random() * 1400, 0.7, 0.025);
    });
    click(t0 + 0.97, 900, 0.9, 0.07);
    tone(t0 + 0.97, 160, { type: 'triangle', level: 0.25, decay: 0.18 });

    // Pulling apart: a shimmering rise, then a whoosh as the set turns.
    {
      const o = c.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(110, t0 + 1.1); o.frequency.exponentialRampToValueAtTime(440, t0 + 2.3);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 8;
      lp.frequency.setValueAtTime(300, t0 + 1.1); lp.frequency.exponentialRampToValueAtTime(3200, t0 + 2.3);
      const trem = c.createOscillator(); trem.frequency.value = 9;
      const tremGain = c.createGain(); tremGain.gain.value = 0.04;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t0 + 1.1);
      g.gain.exponentialRampToValueAtTime(0.16, t0 + 2.0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.55);
      trem.connect(tremGain).connect(g.gain);
      o.connect(lp).connect(g).connect(out);
      o.start(t0 + 1.1); o.stop(t0 + 2.6); trem.start(t0 + 1.1); trem.stop(t0 + 2.6);
    }
    {
      const src = c.createBufferSource(); src.buffer = noise;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4;
      bp.frequency.setValueAtTime(400, t0 + 1.55); bp.frequency.exponentialRampToValueAtTime(2600, t0 + 2.1);
      bp.frequency.exponentialRampToValueAtTime(700, t0 + 2.6);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t0 + 1.55);
      g.gain.exponentialRampToValueAtTime(0.4, t0 + 2.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.7);
      src.connect(bp).connect(g).connect(out);
      src.start(t0 + 1.55, 0, 1.2);
    }

    // Coming back together: a reverse whoosh as the pieces fly in,
    // a soft chime as the rim settles, a tink for each compass diamond.
    {
      const src = c.createBufferSource(); src.buffer = noise;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2;
      bp.frequency.setValueAtTime(3200, t0 + 2.25); bp.frequency.exponentialRampToValueAtTime(600, t0 + 2.95);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t0 + 2.25);
      g.gain.exponentialRampToValueAtTime(0.3, t0 + 2.75);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.05);
      src.connect(bp).connect(g).connect(out);
      src.start(t0 + 2.25, 1, 0.9);
    }
    bell(t0 + 2.85, 523.3, 0.16);
    bell(t0 + 2.87, 784, 0.1);
    [2.95, 3.01, 3.07, 3.13].forEach((s, i) => bell(t0 + s, 2349 + i * 220, 0.07));

    // Steps and throne parts landing: ice clinks.
    [3.33, 3.4, 3.5, 3.63, 3.7, 3.83, 3.95, 4.08].forEach((s, i) => {
      click(t0 + s, 5000 + i * 300, 0.18, 0.02);
      tone(t0 + s, 2100 + i * 170, { type: 'triangle', level: 0.07, decay: 0.12 });
    });

    // One crystal chime per Guardian gem, rising.
    [1046.5, 1174.7, 1318.5, 1568, 1760].forEach((f, i) => bell(t0 + 3.2 + i * 0.1, f, 0.2));

    // The flash: a bright swell.
    {
      const src = c.createBufferSource(); src.buffer = noise;
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 5000;
      const g = c.createGain(); env(g, t0 + 3.95, 0.12, 0.08, 0.7);
      src.connect(hp).connect(g).connect(out);
      src.start(t0 + 3.95, 0.3, 0.9);
    }

    // The crown lands.
    {
      const o = c.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(120, t0 + 4.2); o.frequency.exponentialRampToValueAtTime(42, t0 + 4.55);
      const g = c.createGain(); env(g, t0 + 4.2, 0.6, 0.004, 0.45);
      o.connect(g).connect(out); o.start(t0 + 4.2); o.stop(t0 + 4.7);
      click(t0 + 4.2, 700, 0.4, 0.08);
      bell(t0 + 4.22, 2093, 0.12);
    }

    // Harp run up, then a warm chord, with sparkles.
    [523.3, 659.3, 784, 1046.5, 1318.5, 1568, 2093, 2637].forEach((f, i) => {
      tone(t0 + 4.3 + i * 0.07, f, { type: 'triangle', level: 0.14, decay: 0.9 });
    });
    [261.6, 329.6, 392, 493.9, 523.3].forEach((f, i) => {
      [-6, 6].forEach((d) => tone(t0 + 4.55, f, { type: 'sine', level: 0.05 - i * 0.004, attack: 0.35, decay: 1.6, detune: d }));
    });
    for (let i = 0; i < 9; i += 1) {
      tone(t0 + 4.7 + i * 0.12 + Math.random() * 0.05, 2600 + Math.random() * 2200, { level: 0.05, decay: 0.25 });
    }
  }

  /** Play now. Returns false when sound is not available or not allowed yet. */
  function play() {
    const c = context();
    if (!c) return false;
    if (c.state === 'suspended') c.resume().catch(() => {});
    if (c.state !== 'running') return false;
    const out = c.createGain(); out.gain.value = 0.8;
    const comp = c.createDynamicsCompressor();
    out.connect(comp).connect(c.destination);
    schedule(c, out, c.currentTime + 0.02);
    return true;
  }

  return { play, schedule };
})();

window.ThroneSound = ThroneSound;
