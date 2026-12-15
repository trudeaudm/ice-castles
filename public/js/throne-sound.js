/* global window, document */
/**
 * The sound of the Throne unlock, made in the browser (no audio file) and
 * timed to throne-unlock.svg, about 5.5 s from when its picture loads.
 * Clockwork, bells, harp and a small fanfare, in a stone-hall echo:
 *   0–1.0 s  a compass ticking like a clock, latch clacks as the dial turns,
 *            and a heavy bolt as the lock opens
 *   1.1–2.4  wind chimes and a celesta climbing, a choir swelling, as the
 *            pieces pull apart and turn
 *   2.3–3.1  the chimes run back down as the pieces fly home
 *   3.2–3.6  a glockenspiel note for each Guardian gem
 *   3.3–4.1  stone-and-ice clacks as the throne builds
 *   4.2      the crown lands: a deep cathedral bell and a drum
 *   4.3–5.6  a harp run, a short brass fanfare and the choir resolving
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

  const NOTE = (n) => 440 * 2 ** ((n - 69) / 12); // MIDI note to Hz

  function noiseBuffer(c, seconds) {
    const len = Math.floor(c.sampleRate * seconds);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  /** A stone hall: decaying noise as an impulse response. */
  function hall(c, seconds = 2.6) {
    const len = Math.floor(c.sampleRate * seconds);
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch += 1) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i += 1) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.6;
    }
    const conv = c.createConvolver();
    conv.buffer = buf;
    return conv;
  }

  /** A plucked string (Karplus-Strong), rendered into a buffer. */
  function pluck(c, freq, seconds = 1.8, bright = 0.5) {
    const sr = c.sampleRate;
    const len = Math.floor(sr * seconds);
    const buf = c.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    const period = Math.max(2, Math.round(sr / freq));
    const ring = new Float32Array(period);
    for (let i = 0; i < period; i += 1) ring[i] = Math.random() * 2 - 1;
    let idx = 0;
    let prev = 0;
    const decay = 0.996;
    for (let i = 0; i < len; i += 1) {
      const cur = ring[idx];
      const next = ring[(idx + 1) % period];
      const v = decay * (bright * cur + (1 - bright) * 0.5 * (cur + next));
      ring[idx] = v;
      d[i] = cur * 0.7 + prev * 0.3;
      prev = cur;
      idx = (idx + 1) % period;
    }
    return buf;
  }

  function schedule(c, out, t0) {
    const noise = noiseBuffer(c, 3);
    const dry = c.createGain(); dry.gain.value = 1;
    const wetSend = c.createGain(); wetSend.gain.value = 0.38;
    const reverb = hall(c);
    dry.connect(out);
    wetSend.connect(reverb).connect(out);
    const bus = c.createGain();
    bus.connect(dry); bus.connect(wetSend);

    const env = (g, at, peak, attack, decay) => {
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), at + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    };
    const osc = (at, freq, type, level, attack, decay, dest = bus) => {
      const o = c.createOscillator(); o.type = type; o.frequency.value = freq;
      const g = c.createGain(); env(g, at, level, attack, decay);
      o.connect(g).connect(dest); o.start(at); o.stop(at + attack + decay + 0.05);
      return o;
    };
    const hit = (at, freq, q, level, len, dest = bus) => {
      const src = c.createBufferSource(); src.buffer = noise;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = q;
      const g = c.createGain(); env(g, at, level, 0.001, len);
      src.connect(bp).connect(g).connect(dest);
      src.start(at, Math.random() * 2.5, len + 0.05);
    };
    /** Metal with inharmonic partials: bells, chimes, glockenspiel. */
    const metal = (at, freq, level, decay, partials = [[1, 1], [2.76, 0.4], [5.4, 0.18], [8.93, 0.08]]) => {
      partials.forEach(([ratio, amp], i) => osc(at, freq * ratio, 'sine', level * amp, 0.002, decay / (1 + i * 0.7)));
    };
    const glock = (at, freq, level = 0.3) => metal(at, freq, level, 1.4, [[1, 1], [3.0, 0.32], [6.1, 0.12]]);

    // 0–1.0 s: the compass ticks like a clock while the dial turns.
    for (let i = 0; i < 9; i += 1) {
      const at = t0 + 0.02 + i * 0.11;
      const tock = i % 2 === 1;
      hit(at, tock ? 1700 : 2700, 9, 0.9, 0.025);
      osc(at, tock ? 1350 : 2150, 'sine', 0.12, 0.001, 0.05);
      osc(at, tock ? 330 : 420, 'triangle', 0.18, 0.001, 0.04);
    }
    // Latch clacks on each turn of the lock.
    [0.26, 0.55, 0.89].forEach((s) => {
      hit(t0 + s, 1400, 4, 1, 0.05);
      osc(t0 + s, 180, 'triangle', 0.35, 0.002, 0.09);
    });
    // The bolt slides and the lock opens.
    {
      const at = t0 + 0.97;
      const src = c.createBufferSource(); src.buffer = noise;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3;
      bp.frequency.setValueAtTime(900, at - 0.12); bp.frequency.linearRampToValueAtTime(500, at);
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, at - 0.12);
      g.gain.linearRampToValueAtTime(0.35, at - 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.04);
      src.connect(bp).connect(g).connect(bus); src.start(at - 0.12, 0.5, 0.2);
      hit(at, 700, 2, 1.1, 0.12);
      osc(at, 70, 'sine', 0.9, 0.003, 0.35);
      metal(at + 0.01, 392, 0.22, 1.2, [[1, 1], [2.4, 0.5], [4.1, 0.25]]);
    }

    // 1.1–2.4 s: wind chimes and a celesta climbing as the pieces pull apart.
    const dorian = [62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84, 86]; // D dorian
    for (let i = 0; i < 14; i += 1) {
      const at = t0 + 1.1 + i * 0.085 + Math.random() * 0.02;
      glock(at, NOTE(dorian[i] + 12), 0.13 + i * 0.006);
    }
    for (let i = 0; i < 12; i += 1) {
      metal(t0 + 1.4 + Math.random() * 1.0, 2400 + Math.random() * 2400, 0.06, 1.2);
    }
    // A choir swelling underneath (stacked voices through vowel filters).
    const choir = (at, notes, peak, attack, hold, release) => {
      const voice = c.createGain();
      voice.gain.setValueAtTime(0.0001, at);
      voice.gain.exponentialRampToValueAtTime(peak, at + attack);
      voice.gain.setValueAtTime(peak, at + attack + hold);
      voice.gain.exponentialRampToValueAtTime(0.0001, at + attack + hold + release);
      const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 750; f1.Q.value = 3;
      const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1150; f2.Q.value = 4;
      f1.connect(voice); f2.connect(voice); voice.connect(bus);
      notes.forEach((n) => [-9, 0, 8].forEach((det) => {
        const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = NOTE(n); o.detune.value = det;
        const vib = c.createOscillator(); vib.frequency.value = 5 + Math.random();
        const vibAmt = c.createGain(); vibAmt.gain.value = 6;
        vib.connect(vibAmt).connect(o.detune);
        o.connect(f1); o.connect(f2);
        const end = at + attack + hold + release + 0.1;
        o.start(at); o.stop(end); vib.start(at); vib.stop(end);
      }));
    };
    choir(t0 + 1.15, [50, 57, 62, 65], 0.5, 0.9, 0.3, 0.8); // D minor, rising tension
    // An airy whoosh as the set turns.
    {
      const src = c.createBufferSource(); src.buffer = noise;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
      bp.frequency.setValueAtTime(500, t0 + 1.6); bp.frequency.exponentialRampToValueAtTime(2200, t0 + 2.1);
      bp.frequency.exponentialRampToValueAtTime(600, t0 + 2.6);
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t0 + 1.6);
      g.gain.exponentialRampToValueAtTime(0.35, t0 + 2.05); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.7);
      src.connect(bp).connect(g).connect(bus); src.start(t0 + 1.6, 0, 1.2);
    }

    // 2.3–3.1 s: the chimes run back down as the pieces fly home.
    for (let i = 0; i < 10; i += 1) {
      glock(t0 + 2.3 + i * 0.07, NOTE(dorian[13 - i] + 12), 0.12);
    }
    metal(t0 + 2.85, NOTE(62), 0.3, 2.0); // the rim settles
    [2.95, 3.01, 3.07, 3.13].forEach((s, i) => glock(t0 + s, NOTE(86 + [0, 3, 5, 7][i]), 0.14));

    // 3.2–3.6 s: a glockenspiel note for each Guardian gem, rising.
    [74, 76, 77, 79, 81].forEach((n, i) => glock(t0 + 3.2 + i * 0.1, NOTE(n + 12), 0.34));

    // 3.3–4.1 s: stone-and-ice clacks as the throne builds.
    [3.33, 3.4, 3.5, 3.63, 3.7, 3.83, 3.95, 4.08].forEach((s, i) => {
      hit(t0 + s, 900 + i * 90, 3, 0.8, 0.06);
      osc(t0 + s, 140 + i * 8, 'triangle', 0.3, 0.002, 0.08);
      glock(t0 + s + 0.005, 2600 + i * 180, 0.05);
    });

    // 4.2 s: the crown lands, a cathedral bell and a drum.
    {
      const at = t0 + 4.2;
      const base = NOTE(50); // D3
      metal(at, base, 0.55, 3.2, [[0.5, 0.5], [1, 1], [1.19, 0.45], [1.5, 0.35], [2, 0.5], [2.5, 0.2], [3, 0.15], [4.2, 0.08]]);
      const o = c.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(110, at); o.frequency.exponentialRampToValueAtTime(48, at + 0.4);
      const g = c.createGain(); env(g, at, 1.0, 0.004, 0.6);
      o.connect(g).connect(bus); o.start(at); o.stop(at + 0.7);
      hit(at, 200, 1, 0.8, 0.25);
    }

    // 4.3–5.6 s: a harp run, a small brass fanfare, and the choir resolves.
    [62, 66, 69, 74, 78, 81, 86, 90, 93].forEach((n, i) => {
      const src = c.createBufferSource(); src.buffer = pluck(c, NOTE(n), 1.8, 0.55);
      const g = c.createGain(); g.gain.value = 0.5;
      src.connect(g).connect(bus); src.start(t0 + 4.28 + i * 0.055);
    });
    const brass = (at, n, len, level) => {
      [0, 7].forEach((det) => {
        const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = NOTE(n); o.detune.value = det;
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2;
        lp.frequency.setValueAtTime(400, at); lp.frequency.exponentialRampToValueAtTime(2600, at + 0.08);
        lp.frequency.exponentialRampToValueAtTime(1300, at + len);
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(level, at + 0.04);
        g.gain.setValueAtTime(level * 0.8, at + len - 0.05); g.gain.exponentialRampToValueAtTime(0.0001, at + len + 0.25);
        o.connect(lp).connect(g).connect(bus); o.start(at); o.stop(at + len + 0.3);
      });
    };
    brass(t0 + 4.45, 62, 0.16, 0.16); // da
    brass(t0 + 4.63, 62, 0.12, 0.16); // da
    brass(t0 + 4.78, 69, 0.75, 0.2); // daaa
    brass(t0 + 4.78, 66, 0.75, 0.12);
    choir(t0 + 4.4, [50, 57, 62, 66, 69], 0.55, 0.35, 0.5, 1.0); // D major, resolved
    for (let i = 0; i < 8; i += 1) {
      glock(t0 + 4.9 + i * 0.09 + Math.random() * 0.04, NOTE([86, 90, 93, 98][i % 4]), 0.07);
    }
  }

  /** Play now. Returns false when sound is not available or not allowed yet. */
  function play() {
    const c = context();
    if (!c) return false;
    if (c.state === 'suspended') c.resume().catch(() => {});
    if (c.state !== 'running') return false;
    const out = c.createGain(); out.gain.value = 0.55;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 4;
    const limit = c.createDynamicsCompressor();
    limit.threshold.value = -3; limit.ratio.value = 20; limit.attack.value = 0.002; limit.release.value = 0.1;
    out.connect(comp).connect(limit).connect(c.destination);
    schedule(c, out, c.currentTime + 0.03);
    return true;
  }

  return { play, schedule };
})();

window.ThroneSound = ThroneSound;
