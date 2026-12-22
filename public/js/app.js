/* global window, document, Store, ParkMap, Scanner */

(function applyGuestMotionFlag() {
  const on = Boolean(window.__CQ_FLAGS__?.reducedMotion);
  document.documentElement.classList.toggle('cq-motion-flag', on);
  // The animated welcome logo follows the same rule as the rest of the site:
  // it stands still only when the park honours reduced motion and the guest's
  // device asks for it.
  if (on && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    const still = () => document.querySelectorAll('img[src*="logo-mark-animated.svg"]').forEach((img) => {
      img.src = img.getAttribute('src').replace('logo-mark-animated.svg', 'logo-mark.svg');
    });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', still, { once: true });
    else still();
  }
})();

const ART = '/assets/art';
const CATEGORY_LABELS = {
  landmark: 'Landmarks',
  sculpture: 'Sculptures',
  lantern: 'Lanterns',
  'photo-op': 'Photo spots',
  ride: 'Rides',
  amenity: 'Amenities',
};
const SHRINE_VIEW_KEY = 'ic.shrineView.v1';
const REALM_META = {
  water: { label: 'Water', glyph: '💧', character: `${ART}/char-cascade.png?v=1601`, asleep: `${ART}/char-cascade-asleep.png?v=1`, pfp: `${ART}/pfp-cascade.png?v=3`, wave: `${ART}/wave-cascade.mp4?v=3`, idle: `${ART}/idle-cascade.mp4?v=1`, power: `${ART}/power-cascade.mp4?v=1`, celebrate: `${ART}/celebrate-cascade.mp4?v=1`, talk: `${ART}/talk-cascade.mp4?v=1`, sleep: `${ART}/sleep-cascade.mp4?v=1`, wake: `${ART}/wake-cascade.mp4?v=1`, masked: true },
  earth: { label: 'Earth', glyph: '🌲', character: `${ART}/char-granite.png?v=1600`, pfp: `${ART}/pfp-granite.png`, wave: `${ART}/wave-granite.mp4?v=2` },
  fire: { label: 'Fire', glyph: '🔥', character: `${ART}/char-ember.png?v=1600`, pfp: `${ART}/pfp-ember.png`, wave: `${ART}/wave-ember.mp4?v=2` },
  air: { label: 'Air', glyph: '🌬️', character: `${ART}/char-summit.png?v=1600`, pfp: `${ART}/pfp-summit.png`, wave: `${ART}/wave-summit.mp4?v=2` },
  spirit: { label: 'Spirit', glyph: '✦', character: `${ART}/char-aurora.png?v=1600`, pfp: `${ART}/pfp-aurora.png`, wave: `${ART}/wave-aurora.mp4?v=2` },
};
/* Landing circles use the same bust crop as the profile portraits.
   zoom is the source square as a fraction of frame width; top is a fraction of frame height. */
const WAVE_FACE = {
  water: { zoom: 0.56, top: 0.08 },
  earth: { zoom: 0.78, top: 0 },
  fire: { zoom: 0.7, top: 0.05 },
  air: { zoom: 0.76, top: 0.01 },
  spirit: { zoom: 0.7, top: 0.07 },
};
const REALM_ORDER = ['water', 'earth', 'fire', 'air', 'spirit'];
const ELEMENT_LINES = [
  'Your quest has begun. Five elements await.',
  'One element awakened. Four remain.',
  'Two elements awakened. Keep exploring.',
  'More than halfway. Two elements remain.',
  'One Guardian remains. Awaken the final element.',
  'All five elements are awake. Visit the Winter Keeper Throne to confirm your quest is complete.',
];

function t(message, vars) {
  return window.Lang ? Lang.t(message, vars) : String(message ?? '');
}
function realmLabel(realm) {
  return t(REALM_META[realm]?.label || realm || '');
}
function elementLine(count) {
  return t(ELEMENT_LINES[count] ?? ELEMENT_LINES[0]);
}

(function localizeStationReads() {
  if (!window.Store || Store.touchBySlugRaw) return;
  const rawSlug = Store.touchBySlug.bind(Store);
  const rawType = Store.touchByType.bind(Store);
  const rawPoi = Store.touchForPoi.bind(Store);
  const present = (row) => (row && window.Lang ? Lang.present(row) : row);
  Store.touchBySlugRaw = rawSlug;
  Store.touchBySlug = (slug) => present(rawSlug(slug));
  Store.touchByType = (type) => rawType(type).map(present);
  Store.touchForPoi = (id) => present(rawPoi(id));
})();
const RUNE_SHAPES = {
  vortex: { tray: "<svg viewBox=\"34.64 33.31 34.60 34.60\" aria-hidden=\"true\"><path d=\"M47.18 48.97 L46.53 48.57 L46.05 48.18 L45.63 47.77 L45.26 47.33 L44.94 46.87 L44.67 46.38 L44.43 45.88 L44.24 45.36 L44.09 44.82 L43.98 44.27 L43.90 43.70 L43.87 43.13 L43.88 42.54 L43.94 41.95\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M52.30 48.07 L52.97 47.71 L53.55 47.49 L54.12 47.33 L54.68 47.23 L55.24 47.19 L55.80 47.19 L56.35 47.24 L56.90 47.33 L57.44 47.47 L57.98 47.65 L58.50 47.87 L59.01 48.13 L59.51 48.43 L60.00 48.77\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M50.52 52.95 L50.50 53.72 L50.40 54.33 L50.25 54.90 L50.05 55.44 L49.81 55.95 L49.53 56.43 L49.22 56.88 L48.86 57.31 L48.47 57.71 L48.05 58.08 L47.59 58.43 L47.11 58.74 L46.60 59.02 L46.06 59.27\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>", full: "<svg viewBox=\"0 0 100 100\" aria-hidden=\"true\"><path d=\"M47.18 48.97 L46.53 48.57 L46.05 48.18 L45.63 47.77 L45.26 47.33 L44.94 46.87 L44.67 46.38 L44.43 45.88 L44.24 45.36 L44.09 44.82 L43.98 44.27 L43.90 43.70 L43.87 43.13 L43.88 42.54 L43.94 41.95\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M52.30 48.07 L52.97 47.71 L53.55 47.49 L54.12 47.33 L54.68 47.23 L55.24 47.19 L55.80 47.19 L56.35 47.24 L56.90 47.33 L57.44 47.47 L57.98 47.65 L58.50 47.87 L59.01 48.13 L59.51 48.43 L60.00 48.77\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M50.52 52.95 L50.50 53.72 L50.40 54.33 L50.25 54.90 L50.05 55.44 L49.81 55.95 L49.53 56.43 L49.22 56.88 L48.86 57.31 L48.47 57.71 L48.05 58.08 L47.59 58.43 L47.11 58.74 L46.60 59.02 L46.06 59.27\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>" },
  draft: { tray: "<svg viewBox=\"19.72 22.88 53.76 53.76\" aria-hidden=\"true\"><path d=\"M43.94 41.95 L44.03 41.36 L44.16 40.76 L44.34 40.17 L44.56 39.58 L44.81 38.99 L45.11 38.41 L45.45 37.84 L45.83 37.28 L46.25 36.73 L46.71 36.20 L47.20 35.69 L47.73 35.20 L48.30 34.73 L48.90 34.29 L49.54 33.87 L50.21 33.48 L50.91 33.12 L51.64 32.79 L52.39 32.50 L53.18 32.24 L53.99 32.02 L54.82 31.84 L55.67 31.70 L56.54 31.60 L57.43 31.54 L58.34 31.52 L59.25 31.56 L60.18 31.63\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M60.00 48.77 L60.47 49.15 L60.92 49.56 L61.34 50.01 L61.75 50.50 L62.13 51.02 L62.48 51.56 L62.81 52.14 L63.10 52.75 L63.37 53.39 L63.60 54.05 L63.79 54.73 L63.95 55.44 L64.07 56.16 L64.16 56.91 L64.20 57.67 L64.20 58.44 L64.17 59.22 L64.08 60.02 L63.96 60.82 L63.79 61.63 L63.58 62.44 L63.32 63.25 L63.02 64.06 L62.67 64.87 L62.27 65.67 L61.83 66.46 L61.35 67.24 L60.82 68.00\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M46.06 59.27 L45.50 59.49 L44.92 59.67 L44.32 59.82 L43.69 59.93 L43.06 60.00 L42.40 60.03 L41.74 60.02 L41.07 59.97 L40.38 59.88 L39.70 59.75 L39.01 59.58 L38.32 59.37 L37.63 59.11 L36.94 58.81 L36.26 58.47 L35.59 58.08 L34.93 57.66 L34.28 57.19 L33.65 56.68 L33.03 56.13 L32.44 55.54 L31.86 54.91 L31.31 54.24 L30.79 53.54 L30.30 52.79 L29.83 52.02 L29.40 51.21 L29.00 50.37\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>", full: "<svg viewBox=\"0 0 100 100\" aria-hidden=\"true\"><path d=\"M43.94 41.95 L44.03 41.36 L44.16 40.76 L44.34 40.17 L44.56 39.58 L44.81 38.99 L45.11 38.41 L45.45 37.84 L45.83 37.28 L46.25 36.73 L46.71 36.20 L47.20 35.69 L47.73 35.20 L48.30 34.73 L48.90 34.29 L49.54 33.87 L50.21 33.48 L50.91 33.12 L51.64 32.79 L52.39 32.50 L53.18 32.24 L53.99 32.02 L54.82 31.84 L55.67 31.70 L56.54 31.60 L57.43 31.54 L58.34 31.52 L59.25 31.56 L60.18 31.63\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M60.00 48.77 L60.47 49.15 L60.92 49.56 L61.34 50.01 L61.75 50.50 L62.13 51.02 L62.48 51.56 L62.81 52.14 L63.10 52.75 L63.37 53.39 L63.60 54.05 L63.79 54.73 L63.95 55.44 L64.07 56.16 L64.16 56.91 L64.20 57.67 L64.20 58.44 L64.17 59.22 L64.08 60.02 L63.96 60.82 L63.79 61.63 L63.58 62.44 L63.32 63.25 L63.02 64.06 L62.67 64.87 L62.27 65.67 L61.83 66.46 L61.35 67.24 L60.82 68.00\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M46.06 59.27 L45.50 59.49 L44.92 59.67 L44.32 59.82 L43.69 59.93 L43.06 60.00 L42.40 60.03 L41.74 60.02 L41.07 59.97 L40.38 59.88 L39.70 59.75 L39.01 59.58 L38.32 59.37 L37.63 59.11 L36.94 58.81 L36.26 58.47 L35.59 58.08 L34.93 57.66 L34.28 57.19 L33.65 56.68 L33.03 56.13 L32.44 55.54 L31.86 54.91 L31.31 54.24 L30.79 53.54 L30.30 52.79 L29.83 52.02 L29.40 51.21 L29.00 50.37\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>" },
  gale: { tray: "<svg viewBox=\"19.44 21.99 64.84 64.84\" aria-hidden=\"true\"><path d=\"M60.18 31.63 L62.03 32.25 L63.83 33.07 L65.58 34.07 L67.25 35.26 L68.81 36.63 L70.26 38.17 L71.57 39.87 L72.73 41.71 L73.71 43.68 L74.51 45.77 L75.10 47.95 L75.48 50.20 L75.64 52.50 L75.57 54.83 L75.27 57.16 L74.74 59.46 L73.98 61.72 L72.99 63.91 L71.78 66.00 L70.37 67.97 L68.76 69.79 L66.97 71.45 L65.02 72.93 L62.93 74.21 L60.72 75.28 L58.42 76.11 L56.04 76.72 L53.62 77.08 L51.19 77.20 L48.76 77.08 L46.37 76.71 L44.04 76.11 L41.79 75.28 L39.66 74.24 L37.66 72.99 L35.81 71.57 L34.13 69.98 L32.63 68.25 L31.34 66.39 L30.25 64.44 L29.37 62.42 L28.72 60.35 L28.29 58.25 L28.08 56.16 L28.08 54.09 L28.29 52.07 L28.70 50.12 L29.29 48.26 L30.06 46.51 L30.98 44.89 L32.04 43.41 L33.21 42.07 L34.49 40.90 L35.84 39.89 L37.25 39.06 L38.69 38.39 L40.15 37.89 L41.61 37.56\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>", full: "<svg viewBox=\"0 0 100 100\" aria-hidden=\"true\"><path d=\"M60.18 31.63 L62.03 32.25 L63.83 33.07 L65.58 34.07 L67.25 35.26 L68.81 36.63 L70.26 38.17 L71.57 39.87 L72.73 41.71 L73.71 43.68 L74.51 45.77 L75.10 47.95 L75.48 50.20 L75.64 52.50 L75.57 54.83 L75.27 57.16 L74.74 59.46 L73.98 61.72 L72.99 63.91 L71.78 66.00 L70.37 67.97 L68.76 69.79 L66.97 71.45 L65.02 72.93 L62.93 74.21 L60.72 75.28 L58.42 76.11 L56.04 76.72 L53.62 77.08 L51.19 77.20 L48.76 77.08 L46.37 76.71 L44.04 76.11 L41.79 75.28 L39.66 74.24 L37.66 72.99 L35.81 71.57 L34.13 69.98 L32.63 68.25 L31.34 66.39 L30.25 64.44 L29.37 62.42 L28.72 60.35 L28.29 58.25 L28.08 56.16 L28.08 54.09 L28.29 52.07 L28.70 50.12 L29.29 48.26 L30.06 46.51 L30.98 44.89 L32.04 43.41 L33.21 42.07 L34.49 40.90 L35.84 39.89 L37.25 39.06 L38.69 38.39 L40.15 37.89 L41.61 37.56\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>" },
  zephyr: { tray: "<svg viewBox=\"11.47 17.00 65.47 65.47\" aria-hidden=\"true\"><path d=\"M60.82 68.00 L59.36 69.29 L57.75 70.45 L56.01 71.46 L54.14 72.30 L52.17 72.98 L50.11 73.46 L47.99 73.75 L45.81 73.83 L43.61 73.69 L41.41 73.34 L39.23 72.76 L37.09 71.97 L35.01 70.96 L33.03 69.73 L31.17 68.31 L29.43 66.70 L27.86 64.91 L26.46 62.96 L25.26 60.87 L24.26 58.66 L23.48 56.35 L22.94 53.97 L22.63 51.54 L22.57 49.09 L22.75 46.65 L23.18 44.23 L23.84 41.87 L24.73 39.60 L25.85 37.43 L27.17 35.39 L28.69 33.50 L30.37 31.78 L32.21 30.25 L34.18 28.93 L36.26 27.81 L38.42 26.93 L40.63 26.26 L42.88 25.84 L45.14 25.64 L47.37 25.67 L49.56 25.93 L51.68 26.40 L53.71 27.07 L55.63 27.94 L57.42 28.97 L59.06 30.16 L60.54 31.49 L61.86 32.94 L62.99 34.47 L63.93 36.08 L64.69 37.74 L65.26 39.43 L65.64 41.12 L65.83 42.79 L65.85 44.43 L65.71 46.01 L65.41 47.53 L64.96 48.95\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>", full: "<svg viewBox=\"0 0 100 100\" aria-hidden=\"true\"><path d=\"M60.82 68.00 L59.36 69.29 L57.75 70.45 L56.01 71.46 L54.14 72.30 L52.17 72.98 L50.11 73.46 L47.99 73.75 L45.81 73.83 L43.61 73.69 L41.41 73.34 L39.23 72.76 L37.09 71.97 L35.01 70.96 L33.03 69.73 L31.17 68.31 L29.43 66.70 L27.86 64.91 L26.46 62.96 L25.26 60.87 L24.26 58.66 L23.48 56.35 L22.94 53.97 L22.63 51.54 L22.57 49.09 L22.75 46.65 L23.18 44.23 L23.84 41.87 L24.73 39.60 L25.85 37.43 L27.17 35.39 L28.69 33.50 L30.37 31.78 L32.21 30.25 L34.18 28.93 L36.26 27.81 L38.42 26.93 L40.63 26.26 L42.88 25.84 L45.14 25.64 L47.37 25.67 L49.56 25.93 L51.68 26.40 L53.71 27.07 L55.63 27.94 L57.42 28.97 L59.06 30.16 L60.54 31.49 L61.86 32.94 L62.99 34.47 L63.93 36.08 L64.69 37.74 L65.26 39.43 L65.64 41.12 L65.83 42.79 L65.85 44.43 L65.71 46.01 L65.41 47.53 L64.96 48.95\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>" },
  squall: { tray: "<svg viewBox=\"19.78 13.58 65.02 65.02\" aria-hidden=\"true\"><path d=\"M29.00 50.37 L28.62 48.46 L28.42 46.49 L28.42 44.47 L28.61 42.43 L29.02 40.39 L29.62 38.37 L30.44 36.38 L31.46 34.46 L32.67 32.62 L34.08 30.89 L35.67 29.29 L37.43 27.83 L39.34 26.54 L41.39 25.44 L43.56 24.53 L45.82 23.84 L48.16 23.37 L50.55 23.14 L52.96 23.14 L55.37 23.38 L57.76 23.86 L60.09 24.58 L62.35 25.53 L64.50 26.70 L66.53 28.08 L68.41 29.65 L70.12 31.41 L71.64 33.32 L72.96 35.37 L74.07 37.54 L74.95 39.79 L75.59 42.11 L75.99 44.47 L76.16 46.84 L76.08 49.19 L75.77 51.51 L75.24 53.76 L74.49 55.92 L73.53 57.97 L72.38 59.89 L71.07 61.65 L69.60 63.25 L68.00 64.68 L66.29 65.91 L64.50 66.94 L62.65 67.76 L60.76 68.39 L58.85 68.80 L56.95 69.01 L55.09 69.03 L53.27 68.85 L51.53 68.50 L49.88 67.98 L48.33 67.32 L46.90 66.52 L45.60 65.60 L44.44 64.58 L43.42 63.48\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>", full: "<svg viewBox=\"0 0 100 100\" aria-hidden=\"true\"><path d=\"M29.00 50.37 L28.62 48.46 L28.42 46.49 L28.42 44.47 L28.61 42.43 L29.02 40.39 L29.62 38.37 L30.44 36.38 L31.46 34.46 L32.67 32.62 L34.08 30.89 L35.67 29.29 L37.43 27.83 L39.34 26.54 L41.39 25.44 L43.56 24.53 L45.82 23.84 L48.16 23.37 L50.55 23.14 L52.96 23.14 L55.37 23.38 L57.76 23.86 L60.09 24.58 L62.35 25.53 L64.50 26.70 L66.53 28.08 L68.41 29.65 L70.12 31.41 L71.64 33.32 L72.96 35.37 L74.07 37.54 L74.95 39.79 L75.59 42.11 L75.99 44.47 L76.16 46.84 L76.08 49.19 L75.77 51.51 L75.24 53.76 L74.49 55.92 L73.53 57.97 L72.38 59.89 L71.07 61.65 L69.60 63.25 L68.00 64.68 L66.29 65.91 L64.50 66.94 L62.65 67.76 L60.76 68.39 L58.85 68.80 L56.95 69.01 L55.09 69.03 L53.27 68.85 L51.53 68.50 L49.88 67.98 L48.33 67.32 L46.90 66.52 L45.60 65.60 L44.44 64.58 L43.42 63.48\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>" },
  rift: { tray: "<svg viewBox=\"6.36 13.36 73.28 73.28\" aria-hidden=\"true\"><path d=\"M28 22 L38 34 L32 40 L48 52 L40 58 L58 72 L52 78\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>", full: "<svg viewBox=\"0 0 100 100\" aria-hidden=\"true\"><path d=\"M28 22 L38 34 L32 40 L48 52 L40 58 L58 72 L52 78\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>" },
  eddy: { tray: "<svg viewBox=\"19.36 19.36 63.28 63.28\" aria-hidden=\"true\"><path d=\"M50 28 C66 28 74 40 74 50 C74 64 62 74 50 74 C36 74 28 62 28 50 C28 40 34 34 42 34 C50 34 54 40 54 48 C54 54 50 58 46 58\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>", full: "<svg viewBox=\"0 0 100 100\" aria-hidden=\"true\"><path d=\"M50 28 C66 28 74 40 74 50 C74 64 62 74 50 74 C36 74 28 62 28 50 C28 40 34 34 42 34 C50 34 54 40 54 48 C54 54 50 58 46 58\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>" },
  shear: { tray: "<svg viewBox=\"9.36 3.48 89.28 89.28\" aria-hidden=\"true\"><path d=\"M22 38 C34 28 46 28 58 38 C70 48 82 48 90 40\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M18 58 C30 48 42 48 54 58 C66 68 78 68 86 60\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>", full: "<svg viewBox=\"0 0 100 100\" aria-hidden=\"true\"><path d=\"M22 38 C34 28 46 28 58 38 C70 48 82 48 90 40\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M18 58 C30 48 42 48 54 58 C66 68 78 68 86 60\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>" },
  plume: { tray: "<svg viewBox=\"17.36 13.36 73.28 73.28\" aria-hidden=\"true\"><path d=\"M36 78 L48 22\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M48 34 C58 30 68 36 72 46\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M48 48 C60 46 70 54 72 64\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M48 62 C58 62 66 68 68 76\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>", full: "<svg viewBox=\"0 0 100 100\" aria-hidden=\"true\"><path d=\"M36 78 L48 22\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M48 34 C58 30 68 36 72 46\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M48 48 C60 46 70 54 72 64\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M48 62 C58 62 66 68 68 76\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>" },
  cipher: { tray: "<svg viewBox=\"9.36 9.36 81.28 81.28\" aria-hidden=\"true\"><path d=\"M50 18 L50 82\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M50 42 L28 28\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M50 42 L72 28\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M50 58 L30 74\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M50 58 L70 74\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>", full: "<svg viewBox=\"0 0 100 100\" aria-hidden=\"true\"><path d=\"M50 18 L50 82\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M50 42 L28 28\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M50 42 L72 28\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M50 58 L30 74\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M50 58 L70 74\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>" }
};
const RUNE_FULL = "<svg viewBox=\"0 0 100 100\" aria-hidden=\"true\"><path d=\"M47.18 48.97 L46.53 48.57 L46.05 48.18 L45.63 47.77 L45.26 47.33 L44.94 46.87 L44.67 46.38 L44.43 45.88 L44.24 45.36 L44.09 44.82 L43.98 44.27 L43.90 43.70 L43.87 43.13 L43.88 42.54 L43.94 41.95\" fill=\"none\" stroke=\"currentColor\" opacity=\"0.22\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M52.30 48.07 L52.97 47.71 L53.55 47.49 L54.12 47.33 L54.68 47.23 L55.24 47.19 L55.80 47.19 L56.35 47.24 L56.90 47.33 L57.44 47.47 L57.98 47.65 L58.50 47.87 L59.01 48.13 L59.51 48.43 L60.00 48.77\" fill=\"none\" stroke=\"currentColor\" opacity=\"0.22\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M50.52 52.95 L50.50 53.72 L50.40 54.33 L50.25 54.90 L50.05 55.44 L49.81 55.95 L49.53 56.43 L49.22 56.88 L48.86 57.31 L48.47 57.71 L48.05 58.08 L47.59 58.43 L47.11 58.74 L46.60 59.02 L46.06 59.27\" fill=\"none\" stroke=\"currentColor\" opacity=\"0.22\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M43.94 41.95 L44.03 41.36 L44.16 40.76 L44.34 40.17 L44.56 39.58 L44.81 38.99 L45.11 38.41 L45.45 37.84 L45.83 37.28 L46.25 36.73 L46.71 36.20 L47.20 35.69 L47.73 35.20 L48.30 34.73 L48.90 34.29 L49.54 33.87 L50.21 33.48 L50.91 33.12 L51.64 32.79 L52.39 32.50 L53.18 32.24 L53.99 32.02 L54.82 31.84 L55.67 31.70 L56.54 31.60 L57.43 31.54 L58.34 31.52 L59.25 31.56 L60.18 31.63\" fill=\"none\" stroke=\"currentColor\" opacity=\"0.22\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M60.00 48.77 L60.47 49.15 L60.92 49.56 L61.34 50.01 L61.75 50.50 L62.13 51.02 L62.48 51.56 L62.81 52.14 L63.10 52.75 L63.37 53.39 L63.60 54.05 L63.79 54.73 L63.95 55.44 L64.07 56.16 L64.16 56.91 L64.20 57.67 L64.20 58.44 L64.17 59.22 L64.08 60.02 L63.96 60.82 L63.79 61.63 L63.58 62.44 L63.32 63.25 L63.02 64.06 L62.67 64.87 L62.27 65.67 L61.83 66.46 L61.35 67.24 L60.82 68.00\" fill=\"none\" stroke=\"currentColor\" opacity=\"0.22\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M46.06 59.27 L45.50 59.49 L44.92 59.67 L44.32 59.82 L43.69 59.93 L43.06 60.00 L42.40 60.03 L41.74 60.02 L41.07 59.97 L40.38 59.88 L39.70 59.75 L39.01 59.58 L38.32 59.37 L37.63 59.11 L36.94 58.81 L36.26 58.47 L35.59 58.08 L34.93 57.66 L34.28 57.19 L33.65 56.68 L33.03 56.13 L32.44 55.54 L31.86 54.91 L31.31 54.24 L30.79 53.54 L30.30 52.79 L29.83 52.02 L29.40 51.21 L29.00 50.37\" fill=\"none\" stroke=\"currentColor\" opacity=\"0.22\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M60.18 31.63 L62.03 32.25 L63.83 33.07 L65.58 34.07 L67.25 35.26 L68.81 36.63 L70.26 38.17 L71.57 39.87 L72.73 41.71 L73.71 43.68 L74.51 45.77 L75.10 47.95 L75.48 50.20 L75.64 52.50 L75.57 54.83 L75.27 57.16 L74.74 59.46 L73.98 61.72 L72.99 63.91 L71.78 66.00 L70.37 67.97 L68.76 69.79 L66.97 71.45 L65.02 72.93 L62.93 74.21 L60.72 75.28 L58.42 76.11 L56.04 76.72 L53.62 77.08 L51.19 77.20 L48.76 77.08 L46.37 76.71 L44.04 76.11 L41.79 75.28 L39.66 74.24 L37.66 72.99 L35.81 71.57 L34.13 69.98 L32.63 68.25 L31.34 66.39 L30.25 64.44 L29.37 62.42 L28.72 60.35 L28.29 58.25 L28.08 56.16 L28.08 54.09 L28.29 52.07 L28.70 50.12 L29.29 48.26 L30.06 46.51 L30.98 44.89 L32.04 43.41 L33.21 42.07 L34.49 40.90 L35.84 39.89 L37.25 39.06 L38.69 38.39 L40.15 37.89 L41.61 37.56\" fill=\"none\" stroke=\"currentColor\" opacity=\"0.22\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M60.82 68.00 L59.36 69.29 L57.75 70.45 L56.01 71.46 L54.14 72.30 L52.17 72.98 L50.11 73.46 L47.99 73.75 L45.81 73.83 L43.61 73.69 L41.41 73.34 L39.23 72.76 L37.09 71.97 L35.01 70.96 L33.03 69.73 L31.17 68.31 L29.43 66.70 L27.86 64.91 L26.46 62.96 L25.26 60.87 L24.26 58.66 L23.48 56.35 L22.94 53.97 L22.63 51.54 L22.57 49.09 L22.75 46.65 L23.18 44.23 L23.84 41.87 L24.73 39.60 L25.85 37.43 L27.17 35.39 L28.69 33.50 L30.37 31.78 L32.21 30.25 L34.18 28.93 L36.26 27.81 L38.42 26.93 L40.63 26.26 L42.88 25.84 L45.14 25.64 L47.37 25.67 L49.56 25.93 L51.68 26.40 L53.71 27.07 L55.63 27.94 L57.42 28.97 L59.06 30.16 L60.54 31.49 L61.86 32.94 L62.99 34.47 L63.93 36.08 L64.69 37.74 L65.26 39.43 L65.64 41.12 L65.83 42.79 L65.85 44.43 L65.71 46.01 L65.41 47.53 L64.96 48.95\" fill=\"none\" stroke=\"currentColor\" opacity=\"0.22\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><path d=\"M29.00 50.37 L28.62 48.46 L28.42 46.49 L28.42 44.47 L28.61 42.43 L29.02 40.39 L29.62 38.37 L30.44 36.38 L31.46 34.46 L32.67 32.62 L34.08 30.89 L35.67 29.29 L37.43 27.83 L39.34 26.54 L41.39 25.44 L43.56 24.53 L45.82 23.84 L48.16 23.37 L50.55 23.14 L52.96 23.14 L55.37 23.38 L57.76 23.86 L60.09 24.58 L62.35 25.53 L64.50 26.70 L66.53 28.08 L68.41 29.65 L70.12 31.41 L71.64 33.32 L72.96 35.37 L74.07 37.54 L74.95 39.79 L75.59 42.11 L75.99 44.47 L76.16 46.84 L76.08 49.19 L75.77 51.51 L75.24 53.76 L74.49 55.92 L73.53 57.97 L72.38 59.89 L71.07 61.65 L69.60 63.25 L68.00 64.68 L66.29 65.91 L64.50 66.94 L62.65 67.76 L60.76 68.39 L58.85 68.80 L56.95 69.01 L55.09 69.03 L53.27 68.85 L51.53 68.50 L49.88 67.98 L48.33 67.32 L46.90 66.52 L45.60 65.60 L44.44 64.58 L43.42 63.48\" fill=\"none\" stroke=\"currentColor\" opacity=\"0.22\" stroke-width=\"6.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>";
function runeShapeSvg(id, which = "tray") {
  const shape = RUNE_SHAPES[id];
  if (!shape) return "";
  return shape[which] || shape.tray || "";
}

const TILE_ART = {
  'ice-vein': `${ART}/cascade-ice-vein.svg`,
  'lantern-glow': `${ART}/cascade-lantern-glow.svg`,
  'ice-arch': `${ART}/cascade-ice-arch.svg`,
  'silk-wing': `${ART}/cascade-silk-wing.svg`,
  'ice-ripple': `${ART}/cascade-ice-ripple.svg`,
  'rune-cut': `${ART}/cascade-rune-cut.svg`,
};
const LANTERN_ART = {
  ice: `${ART}/lantern-ice.png`,
  amber: `${ART}/lantern-amber.png`,
  rose: `${ART}/lantern-rose.png`,
  violet: `${ART}/lantern-violet.png`,
};

function realmIcon(realm) {
  return `${ART}/realm-${realm}-on.svg?v=1`;
}
function realmPfp(realm) {
  return REALM_META[realm]?.pfp || realmIcon(realm);
}
function realmCharacter(realm) {
  return REALM_META[realm]?.character || realmPfp(realm);
}
function realmPad(realm) {
  return `${ART}/pad-${realm}.svg?v=1`;
}
const STATION_ICON = {
  threshold: `${ART}/icon-threshold.svg?v=2`,
  monument: `${ART}/icon-builders.svg?v=2`,
  heart: `${ART}/icon-throne.svg?v=2`,
};

function stationArt(station) {
  if (station.element && REALM_META[station.element]) return realmCharacter(station.element);
  if (station.imageUrl) return station.imageUrl;
  return STATION_ICON[station.type] || '';
}

/* Swirl that holds a character's frame until the painting has decoded.
   The veil canvas is 128% of the frame so the poof can leave the picture. */
const SUMMON_PAD = 1.28;
const SUMMON_REALMS = {
  water: {
    spin: 1.25, shape: 'bubble',
    glow: 'rgba(255, 255, 255, 0.72)', arc: 'rgba(255, 255, 255, 0.95)', flash: '#ffffff',
    colors: ['#0e6eae', '#1478c4', '#1c86c9', '#0b5f98', '#3aa0d8'],
  },
  earth: {
    spin: 0.58, shape: 'leaf',
    glow: 'rgba(198, 214, 120, 0.42)', arc: 'rgba(226, 206, 130, 0.85)', flash: '#f6efc4',
    colors: ['#8fd06a', '#d2c06a', '#c4a15a', '#e7f0c4', '#6ea84a', '#f0e2b0'],
  },
  fire: {
    spin: 1.55, shape: 'ember',
    glow: 'rgba(255, 150, 40, 0.5)', arc: 'rgba(255, 206, 110, 0.9)', flash: '#fff1c4',
    colors: ['#fff6d2', '#ffd27a', '#ff9a3c', '#ff5a1a', '#ffe7a8'],
  },
  air: {
    spin: 1.95, shape: 'streak',
    glow: 'rgba(255, 255, 255, 0.38)', arc: 'rgba(255, 255, 255, 0.9)', flash: '#ffffff',
    colors: ['#ffffff', '#f4fbff', '#d5e6f0', '#ffffff', '#e7f2f8'],
  },
  spirit: {
    spin: 0.74, shape: 'star',
    glow: 'rgba(220, 180, 255, 0.5)', arc: 'rgba(240, 220, 255, 0.92)', flash: '#f7ecff',
    colors: ['#ffffff', '#f3e4ff', '#d7b4ff', '#e7d0ff', '#fff6ff'],
  },
  ice: {
    spin: 1.02, shape: 'crystal',
    glow: 'rgba(130, 196, 232, 0.4)', arc: 'rgba(70, 150, 204, 0.75)', flash: '#ffffff',
    colors: ['#ffffff', '#7ec4e6', '#2f86b8', '#d4eefb', '#e8f6ff'],
  },
};
const SUMMON_RATIO = {
  water: [1600, 1600],
  earth: [1600, 1600],
  fire: [1600, 1600],
  air: [1600, 1600],
  spirit: [1600, 1600],
  ice: [819, 1024],
};
const SUMMON_SWIRL_MS = 1500;
const SUMMON_FRAME_MS = 100;
const summonJobs = new Set();
let summonRaf = 0;

function summonHtml(src, className, realm, { hero = false } = {}) {
  const key = SUMMON_REALMS[realm] ? realm : 'ice';
  const [w, h] = SUMMON_RATIO[key];
  const portrait = className === 'shrine__portrait';
  const cls = `summon${portrait ? ' summon--portrait' : ''}${hero ? ' shrine__hero' : ''}`;
  const priority = hero ? ' fetchpriority="high"' : '';
  return `<div class="${cls}" data-realm="${escapeHtml(key)}" style="--summon-w:${w};--summon-h:${h}" aria-busy="true">
    <canvas class="summon__veil" width="2" height="2" aria-hidden="true"></canvas>
    <img class="${className}" src="${escapeHtml(src)}" alt=""${priority}>
  </div>`;
}

function summonVisible(frame) {
  if (!frame.isConnected || document.hidden) return false;
  if (document.body.classList.contains('landing-open')) return false;
  if (document.body.classList.contains('guide-open')) return false;
  const panel = frame.closest('.shrinePanel');
  if (panel && !panel.classList.contains('is-open')) return false;
  const rect = frame.getBoundingClientRect();
  return rect.width > 2 && rect.bottom > 0 && rect.top < window.innerHeight + 48;
}

function makeSummonParts(count, spec) {
  const parts = [];
  for (let i = 0; i < count; i += 1) {
    const r = 0.14 + Math.random() ** 0.7 * 0.86;
    parts.push({
      a: Math.random() * Math.PI * 2,
      r,
      w: (Math.random() < 0.14 ? -1 : 1) * (0.55 + (1 - r) * 1.75) * (0.72 + Math.random() * 0.7),
      size: (spec.shape === 'bubble' ? 5.5 : spec.shape === 'streak' ? 2.2 : 3.2)
        + Math.random() * (spec.shape === 'bubble' ? 8 : spec.shape === 'star' ? 5.5 : 4.6),
      color: spec.colors[(Math.random() * spec.colors.length) | 0],
      seed: Math.random() * Math.PI * 2,
      tw: 0.6 + Math.random() * 1.7,
      spin: (Math.random() - 0.5) * 3.2,
      pebble: spec.shape === 'leaf' && Math.random() < 0.28,
    });
  }
  return parts;
}

function placeSummon(p, t, spec, R) {
  const a = p.a + t * p.w * spec.spin;
  let x = Math.cos(a) * p.r * R;
  let y = Math.sin(a) * p.r * R;
  let alpha = 0.62;
  let scale = 1;
  let rot = a;
  if (spec.shape === 'bubble') {
    y -= Math.sin(t * 1.5 + p.seed) * 8;
    scale = 0.9 + 0.22 * Math.sin(t * p.tw * 2 + p.seed);
    alpha = 0.88;
  } else if (spec.shape === 'leaf') {
    rot = t * p.spin + p.seed;
    y += Math.sin(t * 0.7 + p.seed) * 6;
    alpha = 0.82;
  } else if (spec.shape === 'ember') {
    const flicker = 0.4 + 0.6 * Math.abs(Math.sin(t * 8 * p.tw + p.seed));
    y -= R * 0.18 * (1.2 - p.r);
    alpha = flicker;
    scale = 0.72 + flicker * 0.5;
  } else if (spec.shape === 'streak') {
    x *= 1.08;
    y *= 0.68;
    rot = a + Math.PI / 2;
    alpha = 0.32 + 0.5 * (0.5 + 0.5 * Math.sin(t * 3 + p.seed));
  } else if (spec.shape === 'star') {
    const tw = Math.abs(Math.sin(t * p.tw * 2.4 + p.seed));
    alpha = 0.22 + 0.78 * tw;
    scale = 0.62 + tw * 0.75;
    rot = t * 0.45 + p.seed;
  } else {
    rot = t * p.spin + p.seed;
    alpha = 0.4 + 0.55 * Math.abs(Math.sin(t * p.tw + p.seed));
  }
  return { x, y, alpha: Math.max(0, alpha), scale, rot };
}

function traceStar(ctx, x, y, r, rot) {
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = rot + (i * Math.PI) / 4;
    const rad = i % 2 === 0 ? r : r * 0.38;
    ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
  }
  ctx.closePath();
}

function drawSummonMote(ctx, spec, p, x, y, alpha, scale) {
  if (alpha < 0.03) return;
  const size = Math.max(0.6, p.size * scale);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = p.color;
  ctx.strokeStyle = p.color;
  if (p.spark || spec.shape === 'crystal') {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(p.rot || 0);
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(size * 0.52, 0);
    ctx.lineTo(0, size * 1.2);
    ctx.lineTo(-size * 0.52, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return;
  }
  if (spec.shape === 'bubble') {
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.fill();
    ctx.lineWidth = Math.max(1.4, size * 0.16);
    ctx.strokeStyle = p.color;
    ctx.stroke();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.beginPath();
    ctx.arc(x - size * 0.3, y - size * 0.32, Math.max(0.8, size * 0.26), 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (spec.shape === 'leaf') {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(p.rot || 0);
    ctx.beginPath();
    if (p.pebble) ctx.ellipse(0, 0, size * 0.72, size * 0.52, 0, 0, Math.PI * 2);
    else ctx.ellipse(0, 0, size * 0.4, size * 1.05, 0, 0, Math.PI * 2);
    ctx.fill();
    if (!p.pebble) {
      ctx.globalAlpha = alpha * 0.4;
      ctx.strokeStyle = 'rgba(255, 248, 220, 0.8)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.lineTo(0, size);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }
  if (spec.shape === 'ember') {
    ctx.globalAlpha = alpha * 0.32;
    ctx.beginPath();
    ctx.arc(x, y, size * 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, size * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.fillStyle = '#fff6d4';
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0.5, size * 0.26), 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (spec.shape === 'streak') {
    const rot = p.rot || 0;
    const len = size * 4.4;
    const x2 = x + Math.cos(rot) * len;
    const y2 = y + Math.sin(rot) * len;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(24, 58, 84, 0.55)';
    ctx.lineWidth = Math.max(2.2, size * 0.85);
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(rot) * len * 0.15, y - Math.sin(rot) * len * 0.15);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1.2, size * 0.42);
    ctx.stroke();
    return;
  }
  traceStar(ctx, x, y, size * 1.15, p.rot || 0);
  ctx.fill();
}

function drawSummonField(job, t, fade) {
  const { ctx, cx, cy, R, spec } = job;
  ctx.clearRect(0, 0, job.cssW, job.cssH);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(t * spec.spin * 0.42);
  ctx.strokeStyle = spec.arc;
  ctx.globalAlpha = 0.62 * fade;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i += 1) {
    ctx.rotate(2.12);
    ctx.beginPath();
    ctx.arc(0, 0, R * (0.3 + i * 0.22), 0.2, 2.2);
    ctx.stroke();
  }
  ctx.restore();
  const glow = ctx.createRadialGradient(cx, cy, R * 0.02, cx, cy, R * 0.7);
  glow.addColorStop(0, 'rgba(255,255,255,0.92)');
  glow.addColorStop(0.28, spec.glow);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = (0.9 + Math.sin(t * 2.2) * 0.1) * fade;
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.66, 0, Math.PI * 2);
  ctx.fill();
  for (const p of job.parts) {
    drawSummonMote(ctx, spec, p, p.x, p.y, p.alpha * fade, p.scale);
  }
  ctx.globalAlpha = 1;
}

function layoutSummon(job) {
  const canvas = job.canvas;
  const cssW = canvas.clientWidth;
  const cssH = canvas.clientHeight;
  if (cssW < 2 || cssH < 2) return false;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(cssW * dpr);
  const h = Math.round(cssH * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  job.ctx = ctx;
  job.cssW = cssW;
  job.cssH = cssH;
  job.cx = cssW / 2;
  job.cy = cssH / 2;
  job.R = (Math.min(cssW, cssH) / SUMMON_PAD) * 0.46;
  return job.R > 4;
}

function positionSwirl(job, t) {
  for (const p of job.parts) {
    const at = placeSummon(p, t, job.spec, job.R);
    p.x = job.cx + at.x;
    p.y = job.cy + at.y;
    p.alpha = at.alpha;
    p.scale = at.scale;
    p.rot = at.rot;
  }
}

function beginSummonPoof(job, now) {
  job.phase = 'poof';
  job.poofAt = now;
  job.frame.dataset.summonAt = String(now);
  job.frame.classList.add('is-shown');
  job.frame.setAttribute('aria-busy', 'false');
  settleSummon(job.frame, false);
  const { cx, cy, spec } = job;
  for (const p of job.parts) {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const mag = Math.hypot(dx, dy) || 1;
    const kick = 78 + Math.random() * 90;
    p.vx = (dx / mag) * kick + (Math.random() - 0.5) * 28;
    p.vy = (dy / mag) * kick + (Math.random() - 0.5) * 28;
    p.px = p.x;
    p.py = p.y;
  }
  for (let i = 0; i < 16; i += 1) {
    const ang = (i / 16) * Math.PI * 2 + Math.random() * 0.35;
    const kick = 40 + Math.random() * 100;
    job.parts.push({
      spark: true,
      px: cx,
      py: cy,
      vx: Math.cos(ang) * kick,
      vy: Math.sin(ang) * kick,
      size: 1.6 + Math.random() * 2.4,
      color: spec.colors[i % spec.colors.length],
      rot: ang,
      alpha: 1,
      scale: 1,
    });
  }
}

function drawSummonPoof(job, now) {
  const sec = (now - job.poofAt) / 1000;
  const life = Math.max(0, 1 - sec / 0.44);
  const { ctx, cx, cy, spec } = job;
  ctx.clearRect(0, 0, job.cssW, job.cssH);
  const flash = Math.max(0, 1 - sec / 0.24);
  ctx.globalAlpha = flash * 0.9;
  ctx.strokeStyle = spec.flash;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(cx, cy, 6 + sec * 168, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = flash * 0.35;
  ctx.fillStyle = spec.flash;
  ctx.beginPath();
  ctx.arc(cx, cy, 10 + sec * 70, 0, Math.PI * 2);
  ctx.fill();
  for (const p of job.parts) {
    const x = p.px + p.vx * sec;
    const y = p.py + p.vy * sec;
    const pop = (p.spark ? 1 : Math.max(0.7, p.alpha || 1)) * life;
    drawSummonMote(ctx, spec, p, x, y, pop, (p.scale || 1) * (1 + sec * 0.45));
  }
  ctx.globalAlpha = 1;
  if (sec >= 0.44) {
    job.canvas.remove();
    job.done = true;
  }
}

function settleSummon(frame, instant) {
  if (instant) {
    frame.classList.add('is-settled');
    return;
  }
  const img = frame.querySelector('img');
  if (!img) {
    frame.classList.add('is-settled');
    return;
  }
  const onEnd = (event) => {
    if (event.animationName !== 'summonZoom') return;
    img.removeEventListener('animationend', onEnd);
    frame.classList.add('is-settled');
  };
  img.addEventListener('animationend', onEnd);
  window.setTimeout(() => {
    if (frame.isConnected) frame.classList.add('is-settled');
  }, 800);
}

function syncSkyWind() {
  const sky = document.querySelector('.realmSky .wind');
  if (!sky) return;
  const holding = [...summonJobs].some((job) => job.wind);
  sky.style.visibility = holding ? 'hidden' : '';
}

function stopSummonWind(job) {
  if (!job.wind) return;
  job.wind.stop();
  job.wind = null;
  syncSkyWind();
}

function showSummon(job, instant) {
  stopSummonWind(job);
  job.frame.dataset.summonAt = String(performance.now());
  job.frame.classList.add('is-shown');
  if (instant) job.frame.classList.add('is-instant');
  settleSummon(job.frame, instant);
  job.frame.setAttribute('aria-busy', 'false');
  if (job.canvas.isConnected) job.canvas.remove();
  job.done = true;
  job.phase = 'done';
}

function startSwirl(job, now) {
  job.phase = 'swirl';
  job.t0 = now;
  job.elapsed = 0;
  job.played = true;
  if (job.frame.dataset.realm === 'air' && typeof createWindWisps === 'function') {
    job.parts = [];
    job.wind = createWindWisps(job.canvas, {
      orbit: 1,
      speed: 1.2,
      density: 1.35,
      color: '#f4fbff',
      ink: '#ffffff',
      opacity: 1,
      trail: 1,
      spiral: 0.8,
      paused() { return !summonVisible(job.frame); },
    });
    job.wind.start();
    syncSkyWind();
    return;
  }
  const rect = job.frame.getBoundingClientRect();
  const n = Math.round(Math.min(rect.width, rect.height) / 3.3);
  job.parts = makeSummonParts(Math.max(44, Math.min(92, n)), job.spec);
}

function stepSummon(job, now) {
  if (!job.frame.isConnected) {
    stopSummonWind(job);
    job.done = true;
    return;
  }
  if (job.phase === 'wait') {
    if (!job.ready && job.img.complete && job.img.naturalWidth > 0) job.ready = true;
    if (job.failed) {
      showSummon(job, true);
      return;
    }
    if (!summonVisible(job.frame)) return;
    startSwirl(job, now);
  }
  if (job.phase === 'swirl') {
    if (!summonVisible(job.frame) || (!job.wind && !layoutSummon(job))) {
      job.seen = now;
      return;
    }
    if (job.seen) job.elapsed += Math.min(SUMMON_FRAME_MS, Math.max(0, now - job.seen));
    job.seen = now;
    const ripe = (job.ready || job.failed || job.elapsed > 12000) && job.elapsed >= SUMMON_SWIRL_MS;
    if (ripe) {
      stopSummonWind(job);
      if (!layoutSummon(job)) return;
      beginSummonPoof(job, now);
      drawSummonPoof(job, now);
      return;
    }
    if (job.wind) return;
    const t = job.elapsed / 1000;
    positionSwirl(job, t);
    drawSummonField(job, t, 1);
    return;
  }
  if (job.phase === 'poof') {
    if (!job.canvas.isConnected) {
      job.done = true;
      return;
    }
    if (!layoutSummon(job)) return;
    drawSummonPoof(job, now);
  }
}

function tickSummons(now) {
  summonRaf = 0;
  for (const job of summonJobs) stepSummon(job, now);
  for (const job of [...summonJobs]) if (job.done) summonJobs.delete(job);
  if (summonJobs.size) summonRaf = window.requestAnimationFrame(tickSummons);
}

function kickSummons() {
  if (!summonRaf && summonJobs.size) summonRaf = window.requestAnimationFrame(tickSummons);
}

function armSummon(frame) {
  if (frame.dataset.summonOn) return;
  frame.dataset.summonOn = '1';
  frame.classList.add('is-summoning');
  const img = frame.querySelector('img');
  const canvas = frame.querySelector('canvas');
  if (!img || !canvas) return;
  const realm = SUMMON_REALMS[frame.dataset.realm] ? frame.dataset.realm : 'ice';
  const job = {
    frame,
    img,
    canvas,
    spec: SUMMON_REALMS[realm],
    ready: img.complete && img.naturalWidth > 0,
    failed: img.complete && img.naturalWidth === 0,
    phase: 'wait',
    played: false,
    elapsed: 0,
    done: false,
  };
  if (!job.ready && !job.failed) {
    img.addEventListener('load', () => {
      const decoded = typeof img.decode === 'function' ? img.decode() : Promise.resolve();
      decoded.then(() => { job.ready = true; }).catch(() => { job.ready = true; });
    }, { once: true });
    img.addEventListener('error', () => { job.failed = true; }, { once: true });
  }
  if (job.failed) {
    showSummon(job, true);
    return;
  }
  summonJobs.add(job);
  kickSummons();
}

function armSummons(root) {
  root.querySelectorAll('.summon').forEach(armSummon);
}

const el = (id) => document.getElementById(id);
const escapeHtml = (value) =>
  String(value == null ? '' : value).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const dom = {
  parkName: el('parkName'), parkLocation: el('parkLocation'),
  progressFill: el('progressFill'), progressLabel: el('progressLabel'),
  progressButton: el('progressButton'), logoHome: el('logoHome'),
  questProgress: el('questProgress'), realmPips: el('realmPips'),
  landingProgressLine: el('landingProgressLine'),
  stationView: el('stationView'),
  guideToggle: el('guideToggle'), headerMap: el('headerMap'), guide: el('guide'),
  sheet: el('sheet'), sheetBody: el('sheetBody'), sheetGrip: el('sheetGrip'),
  journeyPanel: el('journeyPanel'), journeyBody: el('journeyBody'),
  passportPanel: el('passportPanel'), passportBody: el('passportBody'),
  toast: el('toast'), splash: el('bootSplash'),
  scanFab: el('scanFab'), recenter: el('recenterButton'),
  filterButton: el('filterButton'), legend: el('legend'), legendRows: el('legendRows'),
  legendHint: el('legendHint'),
  journeyButton: el('journeyButton'),
  threshold: el('threshold'), thresholdStart: el('thresholdStart'),
  landingPlace: el('landingPlace'), landingProgress: el('landingProgress'),
  landingMap: el('landingMap'),
  landingGate: el('landingGate'), landingScene: el('landingScene'),
  landingFx: el('landingFx'), landingFxDebug: el('landingFxDebug'),
  landingParty: el('landingParty'), landingPartySize: el('landingPartySize'),
  landingPartyHint: el('landingPartyHint'),
  landingLead: el('landingLead'), landingLeadOk: el('landingLeadOk'),
  landingTalk: el('landingTalk'), landingBubble: el('landingBubble'),
  landingBubbleWho: el('landingBubbleWho'), landingBubbleText: el('landingBubbleText'),
  landingRealms: el('landingRealms'),
  mapModal: el('mapModal'), mapModalEyebrow: el('mapModalEyebrow'),
  mapModalTitle: el('mapModalTitle'), mapModalGuardians: el('mapModalGuardians'),
  mapModalBody: el('mapModalBody'),
  mapModalPrimary: el('mapModalPrimary'), mapModalGhost: el('mapModalGhost'),
  finale: el('finale'), finaleCard: el('finaleCard'),
  award: el('award'), awardFx: el('awardFx'), awardHero: el('awardHero'), awardHeroSpot: el('awardHeroSpot'), awardMedallion: el('awardMedallion'), awardGlyph: el('awardGlyph'), awardTitle: el('awardTitle'),
  awardMeta: el('awardMeta'), awardKicker: el('awardKicker'), awardPips: el('awardPips'),
  awardDone: el('awardDone'),
};

let currentPanel = null;
let panelTrigger = null;
let awardQueue = [];
let awardShowing = false;
let mapReady = false;
let selectedImages = new Set();
let sequenceBuffer = [];
let spiritAssigning = false;
let shrineFocus = null;
let shrineSlug = null;
let mapModalMode = null;
let mapModalStation = null;
let visibleAward = null;
let finaleKind = null;
let landingFact = null;
let openPoi = null;
/** Bumps on every route / station paint so late async work cannot repaint a stale screen. */
let viewGeneration = 0;
let modalTrigger = null;
let keepersSubmitting = false;
let runeSelectedPiece = null;

function rememberShrineView(slug, focus) {
  if (!slug) return;
  try {
    sessionStorage.setItem(SHRINE_VIEW_KEY, JSON.stringify({
      slug,
      focus: focus || null,
      at: Date.now(),
    }));
  } catch { /* private mode */ }
}

function rememberedShrineFocus(slug) {
  try {
    const data = JSON.parse(sessionStorage.getItem(SHRINE_VIEW_KEY) || 'null');
    if (!data || data.slug !== slug) return null;
    return data.focus || null;
  } catch {
    return null;
  }
}

function markHistoryView(slug, view, focus = null) {
  const path = Store.stationPath(slug);
  const state = { station: slug, view, focus: focus || null };
  // A reload of the Throne page opened as the hub stays the hub.
  if (history.state?.hub && history.state?.station === slug && `${location.pathname}` === path && throneHub !== false) state.hub = true;
  if (`${location.pathname}` !== path) history.pushState(state, '', path);
  else history.replaceState(state, '', `${path}${location.search || ''}`);
  if (view === 'shrine') rememberShrineView(slug, focus);
}

function syncShrineHistoryFocus() {
  if (!shrineSlug) return;
  rememberShrineView(shrineSlug, shrineFocus);
  if (history.state?.view === 'shrine' && history.state?.station === shrineSlug) {
    history.replaceState(
      { station: shrineSlug, view: 'shrine', focus: shrineFocus || null, ...(history.state?.hub ? { hub: true } : {}) },
      '',
      `${location.pathname}${location.search || ''}`
    );
  }
}

const ICON_BADGE = `
  <circle class="bOut" cx="32" cy="32" r="26"/>
  <circle class="bIn" cx="32" cy="32" r="20.5"/>
  <g class="bGem">
    <path d="M32 4.2 34.3 8.2 32 12.2 29.7 8.2Z"/>
    <path d="M59.8 32 55.8 34.3 51.8 32 55.8 29.7Z"/>
    <path d="M32 59.8 29.7 55.8 32 51.8 34.3 55.8Z"/>
    <path d="M4.2 32 8.2 29.7 12.2 32 8.2 34.3Z"/>
  </g>
  <path class="bTip" d="M32 4.2 34.3 8.2 32 8.2Z"/>`;
const ICON_MEET = `<svg class="realmBtn" viewBox="0 0 64 64" aria-hidden="true">${ICON_BADGE}
  <g class="hand hand--warm" transform="rotate(14 33 33)">
    <rect x="38" y="28" width="15" height="12" rx="4"/>
    <rect x="24" y="23.5" width="18" height="5.2" rx="2.6"/>
    <rect x="22" y="30" width="20" height="5.2" rx="2.6"/>
    <rect x="25" y="36.5" width="16" height="5.2" rx="2.6"/>
  </g>
  <g class="hand hand--pale" transform="rotate(-14 31 33)">
    <rect x="11" y="26" width="15" height="12" rx="4"/>
    <rect x="22" y="21" width="16" height="5.2" rx="2.6"/>
    <rect x="20" y="27.5" width="18" height="5.2" rx="2.6"/>
    <rect x="22" y="34" width="14" height="5.2" rx="2.6"/>
    <ellipse cx="34" cy="20.5" rx="5.4" ry="3.3" transform="rotate(-28 34 20.5)"/>
  </g>
</svg>`;
const ICON_DISCOVER = `<svg class="realmBtn" viewBox="0 0 64 64" aria-hidden="true">${ICON_BADGE}
  <path class="bArc" d="M44 16.5a14 14 0 0 1 6.5 12"/>
  <path class="rose" d="M32 14.5 37.2 27.2 49.5 32 37.2 36.8 32 49.5 26.8 36.8 14.5 32 26.8 27.2Z"/>
  <path class="roseN" d="M32 14.5 37.2 27.2 32 32 26.8 27.2Z"/>
  <circle class="roseHub" cx="32" cy="32" r="2.4"/>
</svg>`;
const ICON_PLAY = `<svg class="realmBtn" viewBox="0 0 64 64" aria-hidden="true">${ICON_BADGE}
  <path class="playA" d="M25 19 45 32 25 45Z"/>
  <path class="playB" d="M25 19 45 32 33 32Z"/>
  <path class="playC" d="M25 19 33 32 25 32Z"/>
  <path class="playD" d="M25 32 33 32 25 45Z"/>
  <path class="playE" d="M33 32 45 32 25 45Z"/>
  <path class="playEdge" d="M25 19 45 32 25 45Z"/>
  <path class="playStar" d="M46 15.5 47.3 18.6 50.4 19.9 47.3 21.2 46 24.3 44.7 21.2 41.6 19.9 44.7 18.6Z"/>
</svg>`;

function setShrineScrollLock(on) {
  document.body.classList.toggle('shrine-fixed', Boolean(on));
}

/**
 * Every shrine with Meet / Discover / Play is laid out the same: the shrine
 * fills the screen below the top bar, the row of three sits at the bottom
 * with the station's bottom gap under it, and the art takes the space above.
 * Art too tall for a short screen is scaled down to fit, instead of pushing
 * the row under the phone's gesture bar.
 */
function fitShrineLayout() {
  const shrine = dom.stationView?.querySelector('.shrine');
  const gate = shrine?.querySelector('.shrineGate');
  if (!shrine || !gate || dom.stationView.hidden) return;
  const art = shrine.querySelector(':scope > .summon');
  const ring = shrine.querySelector('.jRing');
  shrine.classList.add('shrine--gated');
  art?.style.removeProperty('--art-max-h');
  ring?.style.removeProperty('--size');
  const view = window.visualViewport?.height || window.innerHeight;
  const top = shrine.getBoundingClientRect().top + window.scrollY;
  const pad = parseFloat(getComputedStyle(dom.stationView).paddingBottom) || 0;
  const room = Math.max(0, Math.floor(view - top - pad));
  shrine.style.setProperty('--shrine-room', `${room}px`);
  if (ring) {
    const panelsOpen = [...shrine.querySelectorAll('.shrinePanel.is-open')].reduce((sum, p) => sum + p.getBoundingClientRect().height, 0);
    const extra = shrine.getBoundingClientRect().height - panelsOpen - room;
    if (extra > 1) {
      const size = ring.getBoundingClientRect().width;
      ring.style.setProperty('--size', `${Math.max(190, Math.floor(size - extra))}px`);
    }
    return;
  }
  if (!art) return;
  // Only the closed shrine has to fit; open panels may run on below.
  const panels = [...shrine.querySelectorAll('.shrinePanel.is-open')];
  const panelH = panels.reduce((sum, p) => sum + p.getBoundingClientRect().height, 0);
  const over = shrine.getBoundingClientRect().height - panelH - room;
  if (over > 1) {
    const h = art.getBoundingClientRect().height;
    art.style.setProperty('--art-max-h', `${Math.max(140, Math.floor(h - over))}px`);
  }
}
let fitShrineRaf = 0;
function scheduleFitShrine() {
  if (fitShrineRaf) return;
  fitShrineRaf = window.requestAnimationFrame(() => {
    fitShrineRaf = 0;
    fitShrineLayout();
  });
}
window.addEventListener('resize', scheduleFitShrine);
window.visualViewport?.addEventListener('resize', scheduleFitShrine);

let shrineScrollQuiet = false;
let shrineScrollY = 0;
let shrineTouchY = null;

function quietShrineScroll(ms = 480) {
  shrineScrollQuiet = true;
  window.clearTimeout(quietShrineScroll.timer);
  quietShrineScroll.timer = window.setTimeout(() => {
    shrineScrollQuiet = false;
    shrineScrollY = window.scrollY;
  }, ms);
}

/* Quiz reveals / challenge step changes resize the card and can nudge
   scrollY upward — without a quiet window that looks like “swipe up to
   close” and dumps the guest back on the shrine gate. */
let challengeScrollGuard = null;
function armChallengeScrollGuard(root = document) {
  if (typeof ResizeObserver === 'undefined') return;
  challengeScrollGuard?.disconnect();
  challengeScrollGuard = null;
  const challenge = root.querySelector?.('.challenge');
  if (!challenge) return;
  challengeScrollGuard = new ResizeObserver(() => {
    if (!shrineFocus || !document.body.classList.contains('shrine-fixed')) return;
    quietShrineScroll(640);
  });
  challengeScrollGuard.observe(challenge);
}
function clearChallengeScrollGuard() {
  challengeScrollGuard?.disconnect();
  challengeScrollGuard = null;
}

/* Opening or closing the on-screen keyboard makes the browser shift
   scrollY (iOS pans the focused field into view; Android shrinks the
   viewport). That must never read as "swipe up to close". */
const TEXT_ENTRY_SELECTOR = 'input:not([type="button"]):not([type="submit"]):not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable="true"]';
function isTypingInShrine() {
  const el = document.activeElement;
  return Boolean(el && el !== document.body && el.matches?.(TEXT_ENTRY_SELECTOR));
}
function onShrineKeyboardShift(event) {
  if (event?.target && event.type !== 'resize' && !event.target.matches?.(TEXT_ENTRY_SELECTOR)) return;
  if (!shrineFocus || !document.body.classList.contains('shrine-fixed')) return;
  quietShrineScroll(900);
}

function closeShrineSectionByScroll() {
  if (!shrineFocus || shrineScrollQuiet) return;
  if (isTypingInShrine()) {
    shrineScrollY = window.scrollY;
    return;
  }
  if (!document.body.classList.contains('shrine-fixed')) return;
  quietShrineScroll(520);
  setShrineFocus(shrineFocus, { spin: false, scroll: true });
}

function blockShrineUserScroll(event) {
  if (!document.body.classList.contains('shrine-fixed')) return;
  if (document.body.classList.contains('panel-open')) return;
  if (document.body.classList.contains('guide-open')) return;
  if (document.body.classList.contains('map-modal-open')) return;
  if (document.body.classList.contains('award-open')) return;
  if (document.body.classList.contains('scanner-open')) return;
  if (document.body.classList.contains('finale-open')) return;
  if (spiritModalOpen()) return;
  if (
    event.type === 'touchmove'
    && event.target.closest('.challenge, .runePiece, .runeAltar, input, textarea, select')
  ) {
    return;
  }
  // While Meet/Discover/Play is open, allow reading downward; upward scroll closes.
  if (shrineFocus) {
    if (event.type === 'wheel' && event.deltaY < 0) {
      if (event.cancelable) event.preventDefault();
      closeShrineSectionByScroll();
      return;
    }
    if (event.type === 'touchmove' && shrineTouchY != null) {
      const y = event.touches[0]?.clientY;
      if (Number.isFinite(y) && y - shrineTouchY > 18) {
        if (event.cancelable) event.preventDefault();
        shrineTouchY = null;
        closeShrineSectionByScroll();
      }
    }
    return;
  }
  if (event.cancelable) event.preventDefault();
}

function onShrineTouchStart(event) {
  if (!shrineFocus || !document.body.classList.contains('shrine-fixed')) {
    shrineTouchY = null;
    return;
  }
  if (event.target.closest('.challenge, .runePiece, .runeAltar, input, textarea, select')) {
    shrineTouchY = null;
    return;
  }
  shrineTouchY = event.touches[0]?.clientY ?? null;
}

function onShrineWindowScroll() {
  if (!shrineFocus || shrineScrollQuiet) return;
  if (!document.body.classList.contains('shrine-fixed')) return;
  const y = window.scrollY;
  if (isTypingInShrine()) {
    shrineScrollY = y;
    return;
  }
  if (y < shrineScrollY - 10) {
    closeShrineSectionByScroll();
    return;
  }
  shrineScrollY = y;
}

function scrollShrineHome({ smooth = true } = {}) {
  quietShrineScroll(smooth ? 520 : 120);
  window.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });
}

function scrollShrinePanel(panelKey, { smooth = true } = {}) {
  quietShrineScroll(smooth ? 520 : 120);
  window.requestAnimationFrame(() => {
    const panel = document.querySelector(`.shrinePanel.is-open[data-panel="${panelKey}"]`);
    if (!panel) return;
    const target = panelKey === 'play'
      ? (panel.querySelector('.challenge') || panel)
      : panel;
    target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
    const heading = panel.querySelector('h3');
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
  });
}

function setShrineFocus(key, { spin = true, scroll = true, restore = false } = {}) {
  stopStoryAudio();
  const gate = document.querySelector('.shrineGate');
  if (!gate) return;
  // restore=true re-applies a remembered section after reload; do not toggle closed.
  const closing = !restore && shrineFocus === key;
  shrineFocus = closing ? null : key;
  gate.classList.toggle('is-focus', !closing);
  document.querySelector('.shrine')?.classList.toggle('is-play-open', shrineFocus === 'play');
  if (closing) {
    gate.dataset.focus = '';
    gate.classList.remove('is-spinning');
  } else {
    gate.dataset.focus = key;
    if (spin) {
      gate.classList.remove('is-spinning');
      void gate.offsetWidth;
      gate.classList.add('is-spinning');
      window.clearTimeout(setShrineFocus.spinTimer);
      setShrineFocus.spinTimer = window.setTimeout(() => {
        if (gate.isConnected) gate.classList.remove('is-spinning');
      }, 820);
    }
  }
  gate.querySelectorAll('[data-shrine-focus]').forEach((btn) => {
    const on = btn.dataset.shrineFocus === shrineFocus;
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-expanded', on ? 'true' : 'false');
  });
  document.querySelectorAll('.shrinePanel').forEach((panel) => {
    panel.classList.toggle('is-open', panel.dataset.panel === shrineFocus);
  });
  syncShrineHistoryFocus();
  if (!closing && shrineFocus === 'play') {
    const pending = document.querySelector('[data-challenge-type="button_lantern"][data-spirit-pending]');
    if (pending) ensureSpiritAssignment({ forceRender: true });
  }
  if (!scroll) return;
  if (closing || !shrineFocus) scrollShrineHome({ smooth: !restore });
  else scrollShrinePanel(shrineFocus, { smooth: !restore });
}

function goStartHero() {
  goStation('threshold');
}

function resetToastAnchor() {
  if (!dom.toast) return;
  dom.toast.classList.remove('is-anchored', 'is-challenge');
  dom.toast.style.left = '';
  dom.toast.style.top = '';
  dom.toast.style.bottom = '';
  dom.toast.style.transform = '';
}

function toast(message, { warm = false, ms = 3200, anchor = null, challenge = false } = {}) {
  if (!dom.toast) return;
  dom.toast.textContent = message;
  dom.toast.classList.toggle('is-warm', warm);
  if (anchor) {
    const rect = anchor.getBoundingClientRect();
    const left = Math.round(rect.left + (rect.width / 2));
    const top = Math.round(rect.top - 12);
    dom.toast.classList.add('is-anchored');
    dom.toast.classList.toggle('is-challenge', challenge);
    dom.toast.style.left = `${left}px`;
    dom.toast.style.top = `${top}px`;
    dom.toast.style.bottom = 'auto';
    dom.toast.style.transform = '';
  } else {
    resetToastAnchor();
  }
  dom.toast.classList.add('is-on');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    dom.toast.classList.remove('is-on');
  }, ms);
}

function challengeSubmitAnchor(root) {
  if (!root) return null;
  const preferred = root.querySelector(
    '[data-seq-submit], [data-challenge-submit], [data-image-submit], [data-rune-retry]:not([hidden])'
  );
  if (preferred) return preferred;
  const play = [...root.querySelectorAll('.textButton--play')].find((btn) => !btn.hidden);
  return play || root.querySelector('[data-rune-altar]') || root;
}

function showChallengeIssue(root, message) {
  if (!message) return;
  toast(message, {
    anchor: challengeSubmitAnchor(root),
    challenge: true,
    ms: 3800,
  });
}

function clearChallengeIssue() {
  if (!dom.toast?.classList.contains('is-challenge')) return;
  dom.toast.classList.remove('is-on');
  clearTimeout(toast.timer);
}

function challengeRootForSlug(slug) {
  if (!slug) return null;
  return document.querySelector(`.challenge[data-station="${slug}"]`)
    || document.querySelector(`[data-station="${slug}"]`);
}

function goStation(slug) {
  Store.state.path = Store.pathContext();
  hideMapModal();
  if (slug === 'threshold' || Store.touchBySlug(slug)?.type === 'threshold') {
    markHistoryView(slug, 'threshold');
    Store.state.path = Store.pathContext();
    closePanels();
    closeGuide({ force: true });
    showThreshold();
    return;
  }
  // Switching guardians always opens with Meet/Discover/Play closed.
  const nextFocus = shrineSlug === slug ? shrineFocus : null;
  if (shrineSlug !== slug) shrineFocus = null;
  markHistoryView(slug, 'shrine', nextFocus);
  Store.state.path = Store.pathContext();
  openStation(slug);
}

function goVenueHome() {
  const path = Store.stationPath(null);
  if (`${location.pathname}` !== path) history.replaceState({ station: null }, '', path);
  Store.state.path = Store.pathContext();
}

/* Testing only: /nh?welcome (or /mtl?welcome) opens the hero again after a session exists. */
function wantsWelcomePreview() {
  return new URLSearchParams(location.search).has('welcome');
}

function stripWelcomePreview() {
  const params = new URLSearchParams(location.search);
  if (!params.has('welcome')) return;
  params.delete('welcome');
  const q = params.toString();
  history.replaceState(history.state, '', `${location.pathname}${q ? `?${q}` : ''}${location.hash}`);
}

/* -------------------------------------------------------------------------- */
/* progress                                                                   */
/* -------------------------------------------------------------------------- */

function renderProgress() {
  const awakened = Store.realmsAwakened();
  const ratio = awakened / 5;
  const circumference = 2 * Math.PI * 18;
  dom.progressFill.style.strokeDasharray = String(circumference);
  dom.progressFill.style.strokeDashoffset = String(circumference * (1 - ratio));
  dom.progressLabel.textContent = String(awakened);
  dom.questProgress.textContent = `${awakened} / 5`;
  const line = elementLine(awakened);
  if (dom.landingProgress) dom.landingProgress.textContent = `${awakened} / 5`;
  if (dom.landingProgressLine) dom.landingProgressLine.textContent = line;
  const realms = Store.state.session?.realms || [];
  const guardians = Store.touchByType('guardian');
  dom.realmPips.removeAttribute('aria-hidden');
  dom.realmPips.innerHTML = REALM_ORDER.map((realm) => {
    const on = realms.some((r) => r.realm === realm && r.complete);
    const guardian = guardians.find((t) => t.element === realm);
    const name = guardian?.title || realmLabel(realm);
    const face = `<img class="realmPip__face" src="${realmPfp(realm)}" alt="">`;
    if (!guardian?.slug) {
      return `<span class="realmPip${on ? ' is-on' : ''}" data-realm="${escapeHtml(realm)}">${face}</span>`;
    }
    return `<button class="realmPip${on ? ' is-on' : ''}" type="button" data-realm="${escapeHtml(realm)}" data-go-station="${escapeHtml(guardian.slug)}" aria-label="${escapeHtml(t('Open {name}', { name }))}">${face}</button>`;
  }).join('');
}

/* -------------------------------------------------------------------------- */
/* shrine                                                                     */
/* -------------------------------------------------------------------------- */

function spiritColorMeta(challenge, id) {
  return (challenge?.colors || []).find((c) => c.id === id) || {
    id,
    label: id,
    symbol: '•',
    number: '',
    color: '#8ec9e8',
  };
}

function spiritChipHtml(meta, { index = null } = {}) {
  const ink = meta.id === 'icy' || meta.id === 'green' ? '#1a2433' : '#f4fbff';
  const mark = meta.symbol || String(meta.number || '');
  const order = index == null ? '' : `<span class="spiritChip__order">${index + 1}</span>`;
  return `<span class="spiritChip" style="--tile:${escapeHtml(meta.color || '#8ec9e8')};--chip-ink:${ink}">
    ${order}
    <span class="spiritChip__mark" aria-hidden="true">${escapeHtml(mark)}</span>
    <span class="spiritChip__num" aria-hidden="true">${escapeHtml(String(meta.number || ''))}</span>
    <span class="spiritChip__label">${escapeHtml(meta.label || meta.id)}</span>
  </span>`;
}

function spiritPadHtml(meta) {
  const ink = meta.id === 'icy' || meta.id === 'green' ? '#1a2433' : '#f4fbff';
  return `<button class="spiritPad" data-spirit-color="${escapeHtml(meta.id)}" type="button"
      style="--tile:${escapeHtml(meta.color || '#8ec9e8')};--chip-ink:${ink}"
      aria-label="${escapeHtml(meta.label)}">
    <span class="spiritPad__mark" aria-hidden="true">${escapeHtml(meta.symbol || '')}</span>
    <span class="spiritPad__num" aria-hidden="true">${escapeHtml(String(meta.number || ''))}</span>
    <span class="spiritPad__label">${escapeHtml(meta.label || meta.id)}</span>
  </button>`;
}

function spiritChallengeHtml(station) {
  const challenge = station.challenge || {};
  const assignment = Store.state.session?.spiritChallenge || null;
  const len = Number(challenge.length || assignment?.length || 4);
  const colors = challenge.colors || [];
  const pads = colors.map((c) => spiritPadHtml(c)).join('');
  const slots = Array.from({ length: len }, () =>
    '<span class="seqSlot spiritSlot" data-seq-slot><span class="seqSlot__dot"></span></span>'
  ).join('');

  if (!assignment?.buttons?.length) {
    return `<div class="challenge spiritPlay" data-station="${escapeHtml(station.slug)}" data-challenge-type="button_lantern" data-spirit-pending="1">
      <p class="challenge__prompt">${escapeHtml(challenge.prompt || t('Loading your Spirit challenge…'))}</p>
      <p class="challenge__hint">${escapeHtml(challenge.partyNote || t('This station serves one party at a time.'))}</p>
      <button class="textButton textButton--play" data-spirit-assign type="button">${escapeHtml(t('Get my button sequence'))}</button>
    </div>`;
  }

  const buttons = assignment.buttons.map((id, index) =>
    `<li>${spiritChipHtml(spiritColorMeta(challenge, id), { index })}</li>`
  ).join('');

  return `<div class="challenge spiritPlay" data-station="${escapeHtml(station.slug)}"
      data-challenge-type="button_lantern"
      data-seq-len="${len}"
      data-spirit-id="${escapeHtml(assignment.challengeId || '')}"
      data-spirit-step="press">
    <p class="challenge__prompt">${escapeHtml(challenge.prompt || t('Press the buttons, watch the lanterns, then enter what you saw.'))}</p>
    ${challenge.partyNote ? `<p class="challenge__hint">${escapeHtml(challenge.partyNote)}</p>` : ''}
    <div class="spiritPlay__step" data-spirit-panel="press">
      <p class="spiritPlay__lead">${escapeHtml(challenge.pressPrompt || t('Wait for Ready, then press these buttons in order.'))}</p>
      <ol class="spiritSeq" aria-label="${escapeHtml(t('Buttons to press'))}">${buttons}</ol>
      <button class="textButton textButton--play" data-spirit-continue type="button">${escapeHtml(challenge.continueLabel || t('I pressed the buttons'))}</button>
    </div>
    <div class="spiritPlay__step spiritModal" data-spirit-panel="enter" hidden role="dialog" aria-modal="true"
        aria-label="${escapeHtml(t('Enter the lantern colors'))}">
     <div class="spiritModal__sheet">
      <div class="spiritModal__bar">
        <button class="spiritModal__close" data-spirit-close type="button" aria-label="${escapeHtml(t('Close'))}">×</button>
      </div>
      <p class="spiritPlay__lead">${escapeHtml(challenge.watchPrompt || t('Watch the lanterns.'))}</p>
      <p class="spiritPlay__lead">${escapeHtml(challenge.enterPrompt || t('Tap the lantern colors you saw, in order.'))}</p>
      ${challenge.replayNote ? `<p class="challenge__hint">${escapeHtml(challenge.replayNote)}</p>` : ''}
      <div class="seqSlots spiritSlots" data-seq-readout style="--slots:${len}" aria-label="${escapeHtml(t('Entered lantern colors'))}">${slots}</div>
      <p class="seqReadout spiritReadout" data-spirit-readout>${escapeHtml(t('No colors yet'))}</p>
      <div class="seqRow spiritPads">${pads}</div>
      <div class="spiritPlay__tools">
        <button class="challenge__clear" data-spirit-undo type="button">${escapeHtml(challenge.undoLabel || t('Undo'))}</button>
        <button class="challenge__clear" data-seq-clear type="button">${escapeHtml(challenge.clearLabel || t('Clear'))}</button>
      </div>
      <button class="textButton textButton--play" data-seq-submit type="button">${escapeHtml(challenge.submitLabel || t('Awaken Spirit'))}</button>
      <button class="textButton" data-spirit-replay type="button">${escapeHtml(challenge.replayLabel || t('Show button sequence again'))}</button>
     </div>
    </div>
  </div>`;
}

async function ensureSpiritAssignment({ forceRender = false } = {}) {
  if (!Store.hasLiveSession()) return null;
  if (Store.state.session?.spiritChallenge?.buttons?.length) {
    return Store.state.session.spiritChallenge;
  }
  if (spiritAssigning) return null;
  const gen = viewGeneration;
  const expectedSlug = Store.state.path?.station
    || document.querySelector('[data-challenge-type="button_lantern"]')?.dataset.station
    || null;
  spiritAssigning = true;
  try {
    const result = await Store.assignSpiritChallenge();
    if (gen !== viewGeneration) return result.spiritChallenge || null;
    if (result.status === 'error') {
      toast(result.error === 'unknown_spirit_challenge'
        ? t('Your Spirit challenge could not be loaded. Ask a cast member for help.')
        : result.connection
          ? t('Could not reach the park. Check your signal and try again.')
          : t('Could not load your Spirit challenge. Try again.'));
      return null;
    }
    const stillOnSpirit = !expectedSlug || Store.state.path?.station === expectedSlug
      || document.querySelector(`[data-challenge-type="button_lantern"][data-station="${expectedSlug}"]`);
    if (stillOnSpirit && (forceRender || document.querySelector('[data-challenge-type="button_lantern"]'))) {
      const slug = document.querySelector('[data-challenge-type="button_lantern"]')?.dataset.station
        || expectedSlug
        || 'aurora';
      renderStation(slug);
    }
    return result.spiritChallenge || Store.state.session?.spiritChallenge || null;
  } finally {
    spiritAssigning = false;
  }
}

function setSpiritStep(root, step) {
  if (!root) return;
  root.dataset.spiritStep = step;
  root.querySelectorAll('[data-spirit-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.spiritPanel !== step;
  });
  if (step === 'enter') {
    quietShrineScroll(900);
    const sheet = root.querySelector('.spiritModal__sheet');
    if (sheet) sheet.scrollTop = 0;
    root.querySelector('[data-spirit-close]')?.focus({ preventScroll: true });
  }
}

function spiritModalOpen() {
  return Boolean(document.querySelector('.spiritModal:not([hidden])'));
}

function paintSpiritSequence(root) {
  if (!root) return;
  paintSequence(root);
  const challenge = Store.touchBySlug(root.dataset.station)?.challenge || {};
  const readout = root.querySelector('[data-spirit-readout]');
  if (!readout) return;
  readout.textContent = sequenceBuffer.length
    ? sequenceBuffer.map((id) => spiritColorMeta(challenge, id).label || id).join(' → ')
    : t('No colors yet');
}

function challengeHtml(station) {
  const type = station.challengeType;
  const challenge = station.challenge || {};
  if (!type || station.complete && station.type === 'guardian') {
    return station.type === 'guardian' && station.complete
      ? `<div class="challenge"><p class="challenge__prompt">${escapeHtml(t('This element is awake. Find the others, then scan the Winter Keeper Throne.'))}</p></div>`
      : '';
  }

  if (type === 'code_entry') {
    return `<div class="challenge" data-station="${escapeHtml(station.slug)}">
      <p class="challenge__prompt">${escapeHtml(challenge.prompt)}</p>
      ${challenge.hint ? `<p class="challenge__hint">${escapeHtml(challenge.hint)}</p>` : ''}
      <div class="challenge__row">
        ${challenge.fieldLabel ? `<p class="challenge__field">${escapeHtml(challenge.fieldLabel)}</p>` : ''}
        <input class="challenge__input" data-challenge-code inputmode="latin" autocapitalize="characters"
               autocomplete="off" spellcheck="false" maxlength="24" placeholder="${escapeHtml(challenge.placeholder || t('WORD'))}">
        <button class="textButton textButton--play" data-challenge-submit type="button">${escapeHtml(challenge.submitLabel || t('Go'))}</button>
      </div>
    </div>`;
  }

  if (type === 'image_select') {
    const need = Number(challenge.selectCount) || 3;
    const tiles = (challenge.images || []).map((img) => {
      const url = img.url || TILE_ART[img.id] || '';
      return `<button class="pickTile${url ? ' pickTile--art' : ''}" data-image-id="${escapeHtml(img.id)}" type="button" aria-pressed="false" style="--tile:${escapeHtml(img.color || '#5df0cf')}">
        ${url ? `<img src="${escapeHtml(url)}" alt="">` : ''}
        <span>${escapeHtml(img.label || img.id)}</span>
      </button>`;
    }).join('');
    return `<div class="challenge" data-station="${escapeHtml(station.slug)}" data-select-count="${need}">
      <p class="challenge__prompt">${escapeHtml(challenge.prompt)}</p>
      ${challenge.hint ? `<p class="challenge__hint">${escapeHtml(challenge.hint)}</p>` : ''}
      <p class="challenge__count" data-pick-count role="status" aria-live="polite">${escapeHtml(t('0 of {need} selected', { need }))}</p>
      <div class="pickGrid">${tiles}</div>
      <button class="textButton textButton--play" data-image-submit type="button">${escapeHtml(t('Check my three'))}</button>
    </div>`;
  }

  if (type === 'sequence' || type === 'multi_sequence') {
    const opts = (challenge.options || []).map((opt) => {
      const id = opt.id || opt;
      const label = opt.label || opt;
      const color = opt.color || '';
      const art = challenge.kind === 'color'
        ? LANTERN_ART[id]
        : (REALM_META[id] ? realmPad(id) : '');
      return `<button class="seqBtn${art ? ' seqBtn--art' : ''}" data-seq="${escapeHtml(id)}" type="button" style="${color ? `--tile:${escapeHtml(color)}` : ''}">
        ${art ? `<img src="${escapeHtml(art)}" alt="">` : ''}
        <span>${escapeHtml(label)}</span>
      </button>`;
    }).join('');
    const len = challenge.length || 5;
    const slots = Array.from({ length: len }, () =>
      '<span class="seqSlot" data-seq-slot><span class="seqSlot__dot"></span></span>'
    ).join('');
    const clearLabel = challenge.clearLabel || t('Clear');
    return `<div class="challenge" data-station="${escapeHtml(station.slug)}" data-seq-len="${len}">
      <p class="challenge__prompt">${escapeHtml(challenge.prompt)}</p>
      ${challenge.hint ? `<p class="challenge__hint">${escapeHtml(challenge.hint)}</p>` : ''}
      ${challenge.kind === 'color'
        ? `<div class="seqSlots" data-seq-readout style="--slots:${len}" aria-label="${escapeHtml(t('Chosen lanterns'))}">${slots}</div>`
        : `<p class="seqReadout" data-seq-readout>${escapeHtml(t('Tap the sequence'))}</p>`}
      <div class="seqRow">${opts}</div>
      <button class="${challenge.clearLabel ? 'challenge__clear' : 'textButton'}" data-seq-clear type="button">${escapeHtml(clearLabel)}</button>
      ${challenge.submitLabel ? `<button class="textButton textButton--play" data-seq-submit type="button">${escapeHtml(challenge.submitLabel)}</button>` : ''}
    </div>`;
  }

  if (type === 'button_lantern') {
    return spiritChallengeHtml(station);
  }

  if (type === 'shape_match') {
    const trayPieces = [...(challenge.pieces || [])];
    for (let i = trayPieces.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [trayPieces[i], trayPieces[j]] = [trayPieces[j], trayPieces[i]];
    }
    const pieces = trayPieces.map((piece) => `
      <button class="runePiece" type="button" data-piece="${escapeHtml(piece.id)}" data-fits="${piece.fits ? '1' : '0'}"
          aria-pressed="false" aria-grabbed="false">
        ${runeShapeSvg(piece.id, 'tray')}
        <span>${escapeHtml(piece.label || '')}</span>
      </button>`).join('');
    return `<div class="challenge runePlay" data-station="${escapeHtml(station.slug)}">
      <p class="challenge__prompt">${escapeHtml(challenge.prompt)}</p>
      <p class="challenge__hint">${escapeHtml(t('Drag a piece onto the rune, or tap to select it and tap the rune to place it. Keyboard: select a piece, then press Enter or Space on the rune.'))}</p>
      <p class="runeStatus" data-rune-status role="status" aria-live="polite">${escapeHtml(t('No piece selected.'))}</p>
      <div class="runeAltar" data-rune-altar tabindex="0" role="button" aria-label="${escapeHtml(t('Air rune drop target. Activate to place the selected piece.'))}">
        <div class="runeAltar__mark" aria-hidden="true">${RUNE_FULL}</div>
        <div class="runeAltar__set" data-rune-set></div>
        <p class="runeAltar__hint">${escapeHtml(t('Drag or tap the five pieces here'))}</p>
      </div>
      <div class="runeTray">${pieces}</div>
      <button class="textButton textButton--play" data-rune-retry type="button" hidden>${escapeHtml(t('Try again'))}</button>
    </div>`;
  }

  if (type === 'quiz') {
    return `<div class="challenge" data-station="${escapeHtml(station.slug)}" data-quiz-step="0">
      <p class="challenge__prompt">${escapeHtml(challenge.prompt)}</p>
      <div data-quiz-card>${quizCardHtml(station, 0, null)}</div>
      <button class="textButton" data-quiz-skip type="button">${escapeHtml(t('Skip the quiz'))}</button>
    </div>`;
  }

  // Never leave Play blank for an unknown challenge type after a deploy/cache miss.
  return `<div class="challenge" data-station="${escapeHtml(station.slug)}">
    <p class="challenge__prompt">${escapeHtml(challenge.prompt || t('This challenge could not load. Refresh the page and try again.'))}</p>
    <button class="textButton textButton--play" type="button" onclick="location.reload()">${escapeHtml(t('Refresh'))}</button>
  </div>`;
}

function shrineMeetTitle(station) {
  if (station.type === 'guardian') return t('Meet the Guardian');
  if (station.type === 'monument') return t('Meet the First Builder');
  if (station.type === 'heart') return t('The Winter Keeper Throne');
  return t('Meet {name}', { name: station.title });
}

function formatRealmList(realms) {
  const names = (realms || []).map((r) => realmLabel(r)).filter(Boolean);
  if (!names.length) return '';
  if (names.length === 1) return names[0];
  const fr = window.Lang?.french();
  if (names.length === 2) return fr ? `${names[0]} et ${names[1]}` : `${names[0]} and ${names[1]}`;
  const head = names.slice(0, -1).join(', ');
  return fr ? `${head} et ${names[names.length - 1]}` : `${head}, and ${names[names.length - 1]}`;
}

function heartRemainingRealms(heartResult) {
  if (Array.isArray(heartResult?.remaining) && heartResult.remaining.length) {
    return heartResult.remaining;
  }
  // A Guardian with no record yet is still sleeping.
  const realms = Store.state.session?.realms || [];
  return REALM_ORDER.filter((r) => !realms.some((x) => x.realm === r && x.complete));
}

function heartIntroHtml(session, heartResult) {
  if (session?.winterKeeper) {
    return storyHtml(t('Your quest is complete. Show this screen at the Gift Shop for your Winter Keeper medallion.'));
  }
  const remaining = heartRemainingRealms(heartResult);
  if (remaining.length) {
    const list = formatRealmList(remaining);
    const count = remaining.length;
    if (count === 5) {
      return storyHtml(t('The Winter Keeper Throne is the final scan — not a shortcut. None of the five elements are awake yet. Return here after you awaken them to confirm your quest and earn the Winter Keeper title.'));
    }
    if (count === 1) {
      return storyHtml(t('The Winter Keeper Throne is the final scan — not a shortcut. One element is still sleeping ({list}). Return here after you awaken it to confirm your quest and earn the Winter Keeper title.', { list }));
    }
    return storyHtml(t('The Winter Keeper Throne is the final scan — not a shortcut. {count} elements are still sleeping ({list}). Return here after you awaken them to confirm your quest and earn the Winter Keeper title.', { count, list }));
  }
  return storyHtml(t('All five elements are awake. Scan the Winter Keeper Throne now to confirm your quest is complete. You will be named Winter Keeper, Protector of Winter Magic. An optional group photo here is welcome. Then show the completion screen at the Gift Shop for your medallion.'));
}

/* Winter Keeper Throne hero: the medallion, ringed by the five Guardians.
   Awake Guardians glow; sleeping ones are dim and tap through to their shrine. */
function throneAwakeRealms(heartResult) {
  const session = Store.state.session;
  if (session?.winterKeeper) return new Set(REALM_ORDER);
  if (Array.isArray(heartResult?.remaining)) {
    const left = new Set(heartResult.remaining);
    return new Set(REALM_ORDER.filter((r) => !left.has(r)));
  }
  return new Set((session?.realms || []).filter((r) => r.complete).map((r) => r.realm));
}

function throneHeroHtml(heartResult) {
  const awake = throneAwakeRealms(heartResult);
  const guardians = Store.touchByType('guardian');
  const faces = REALM_ORDER.map((realm, i) => {
    const on = awake.has(realm);
    const guardian = guardians.find((g) => g.element === realm);
    const name = guardian?.title || realmLabel(realm);
    const label = on ? t('{name} is awake', { name }) : t('{name} is still sleeping', { name });
    const attrs = `class="throneHero__face${on ? ' is-awake' : ''}" data-realm="${escapeHtml(realm)}" style="--i:${i}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"`;
    const inner = `<img src="${realmPfp(realm)}" alt="">`;
    return guardian?.slug && !on
      ? `<button type="button" ${attrs} data-go-station="${escapeHtml(guardian.slug)}">${inner}</button>`
      : `<span role="img" ${attrs}>${inner}</span>`;
  }).join('');
  const count = awake.size;
  return `<div class="throneHero${count === 5 ? ' is-complete' : ''}" style="--awake:${count}">
    <div class="throneHero__ring">
      <span class="throneHero__halo" aria-hidden="true"></span>
      <span class="throneHero__orbit" aria-hidden="true"></span>
      <img class="throneHero__seal" src="${Store.state.session?.winterKeeper ? `${ART}/throne-crest.svg?v=1` : `${ART}/logo-mark-animated.svg?v=1`}" alt="">
      ${faces}
    </div>
    <p class="throneHero__count">${escapeHtml(count === 5
      ? t('All five elements awake')
      : t('{count} of 5 elements awake', { count }))}</p>
  </div>`;
}

function throneSkyHtml() {
  const stars = [
    ['8%', '10%', '4px', '#ffffff', '1.3s', '-0.2s'],
    ['21%', '22%', '3px', '#9fd8ff', '1.5s', '-0.9s'],
    ['35%', '8%', '5px', '#fff4c8', '1.2s', '-0.4s'],
    ['49%', '17%', '3px', '#ffffff', '1.7s', '-1.2s'],
    ['63%', '9%', '4px', '#d7b4ff', '1.4s', '-0.6s'],
    ['78%', '20%', '6px', '#fff4c8', '1.6s', '-1.5s'],
    ['92%', '12%', '3px', '#9fd8ff', '1.25s', '-0.3s'],
    ['14%', '40%', '3px', '#b8ffd4', '1.45s', '-0.8s'],
    ['44%', '36%', '4px', '#ffffff', '1.35s', '-1.1s'],
    ['70%', '42%', '3px', '#ffc9a8', '1.55s', '-0.5s'],
    ['88%', '34%', '4px', '#ffffff', '1.2s', '-1.4s'],
  ];
  const marks = stars.map(([x, y, sz, c, tm, d]) =>
    `<i style="--x:${x};--y:${y};--s:${sz};--c:${c};--t:${tm};--d:${d}"></i>`
  ).join('');
  const veils = '<span></span>'.repeat(5);
  return `<div class="realmSky" aria-hidden="true"><img class="realmSky__castle" src="${ART}/winterkeeper-background-lit-base.webp" alt=""><div class="borealis borealis--throne">${veils}</div>${marks}</div>`;
}

function shrineDiscoverTitle(station) {
  if (station.type === 'guardian') return t('Discover the Element');
  if (station.type === 'monument') return t('How Ice Castles Grow');
  return t('Discover');
}

function quizCardHtml(station, step, picked) {
  const questions = station.challenge?.questions || [];
  const q = questions[step];
  if (!q) return '';
  if (picked == null) {
    const choices = (q.choices || []).map((choice, index) =>
      `<button class="quizChoice" type="button" data-quiz-choice="${index}">${escapeHtml(choice)}</button>`
    ).join('');
    return `<p class="quizQ__ask">${escapeHtml(q.question)}</p><div class="quizChoices">${choices}</div>`;
  }
  const index = Number.isFinite(Number(q.correctIndex)) ? Number(q.correctIndex) : 0;
  const letter = 'ABCD'[index] || '';
  const correct = q.choices?.[index] || '';
  const last = step >= questions.length - 1;
  return `<p class="quizQ__ask">${escapeHtml(q.question)}</p>
    <p class="quizReveal__answer">${escapeHtml(t('Correct answer: {letter}. {answer}', { letter, answer: correct }))}</p>
    <p class="quizReveal__fact">${escapeHtml(q.fact || '')}</p>
    <button class="textButton textButton--play" data-quiz-next type="button">${escapeHtml(last ? t('Finish quiz') : t('Next question'))}</button>`;
}

function storyHtml(text) {
  const parts = String(text || '').split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
  return parts.map((part) => `<p>${escapeHtml(part)}</p>`).join('');
}

const LISTEN_ICON = `<svg class="listenButton__icon" viewBox="0 0 24 24" aria-hidden="true">
  <path d="M4 9.5v5h3.6L13 19V5L7.6 9.5H4z" fill="currentColor"/>
  <path d="M16 9.2a4.2 4.2 0 0 1 0 5.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M18.4 6.8a7.2 7.2 0 0 1 0 10.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
</svg>`;

function hearthHtml() {
  const src = `${ART}/ember-flames.mp4?v=2`;
  return `<video class="hearth__src" src="${src}" muted playsinline preload="auto" aria-hidden="true"></video>
    <video class="hearth__src" src="${src}" muted playsinline preload="auto" aria-hidden="true"></video>
    <canvas class="hearth" aria-hidden="true"></canvas>`;
}

function waterSkyHtml() {
  return `<div class="realmSky" aria-hidden="true"><canvas class="water" aria-hidden="true"></canvas></div>`;
}

function realmSkyHtml(element) {
  if (element === 'fire') {
    const embers = '<span class="ember"></span>'.repeat(14);
    return `<div class="realmSky" aria-hidden="true">${hearthHtml()}${embers}</div>`;
  }
  if (element === 'air') return airSkyHtml();
  if (element === 'earth') return earthSkyHtml();
  if (element === 'spirit') return spiritSkyHtml();
  if (element === 'water') return waterSkyHtml();
  return `<div class="realmSky" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>`;
}

function spiritSkyHtml() {
  const stars = [
    ['11%', '12%', '5px', '#ffffff', '1.05s', '-0.2s'],
    ['24%', '20%', '3px', '#d7b4ff', '1.35s', '-0.7s'],
    ['38%', '9%', '4px', '#7ef3ff', '1.15s', '-0.4s'],
    ['52%', '18%', '7px', '#fff4c8', '1.55s', '-1.1s'],
    ['67%', '11%', '3px', '#b8ffd4', '1.2s', '-0.3s'],
    ['81%', '16%', '5px', '#ffb7e8', '1.4s', '-0.9s'],
    ['16%', '36%', '4px', '#c9a6ff', '1.25s', '-0.5s'],
    ['33%', '44%', '3px', '#9af7ff', '1.1s', '-1.3s'],
    ['48%', '34%', '6px', '#ffffff', '1.6s', '-0.15s'],
    ['61%', '42%', '3px', '#e7ffb0', '1.3s', '-0.85s'],
    ['76%', '33%', '4px', '#ff9ad8', '1.45s', '-1.6s'],
    ['90%', '40%', '3px', '#d7b4ff', '1.2s', '-0.55s'],
  ];
  const marks = stars.map(([x, y, s, c, t, d]) =>
    `<i style="--x:${x};--y:${y};--s:${s};--c:${c};--t:${t};--d:${d}"></i>`
  ).join('');
  const veils = '<span></span>'.repeat(6);
  return `<div class="realmSky" aria-hidden="true"><div class="borealis" aria-hidden="true">${veils}</div>${marks}</div>`;
}

let windField = null;
let waterField = null;

function airSkyHtml() {
  return `<div class="realmSky" aria-hidden="true"><canvas class="wind" aria-hidden="true"></canvas></div>`;
}

function earthSkyHtml() {
  return `<div class="realmSky" aria-hidden="true"><canvas class="leaves" aria-hidden="true"></canvas></div>`;
}

const LEAF_COLORS = ['#6ea84a', '#c4a15a', '#3f7a34', '#8f6a32', '#d2c06a', '#4e8a3e'];
let leafField = null;

function createLeafFall(canvas, paused) {
  const ctx = canvas.getContext('2d');
  const AIR = 12;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let raf = 0;
  let running = false;
  let last = 0;
  let built = false;
  let bins = 1;
  let maxH = 120;
  let heights = [0];
  const falling = [];
  const pile = [];

  function layout() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.round(rect.width || canvas.clientWidth || 0);
    const h = Math.round(rect.height || canvas.clientHeight || 0);
    if (w < 2 || h < 2) return false;
    const next = Math.min(window.devicePixelRatio || 1, 2);
    const bw = Math.round(w * next);
    const bh = Math.round(h * next);
    if (canvas.width !== bw || canvas.height !== bh || dpr !== next) {
      canvas.width = bw;
      canvas.height = bh;
      dpr = next;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const resized = width !== w;
    width = w;
    height = h;
    if (resized || !built) {
      bins = Math.max(12, Math.round(w / 18));
      maxH = Math.min(200, h * 0.2);
      heights = Array(bins).fill(0);
      built = false;
    }
    return true;
  }

  function spawnX() {
    const u = (Math.random() + Math.random() + Math.random()) / 3;
    return width * (0.16 + u * 0.68);
  }

  function launch(leaf, fromTop) {
    leaf.x = spawnX();
    leaf.y = fromTop ? -24 - Math.random() * 90 : Math.random() * height;
    leaf.vy = 72 + Math.random() * 58;
    leaf.sway = 14 + Math.random() * 26;
    leaf.freq = 0.7 + Math.random() * 1.1;
    leaf.phase = Math.random() * Math.PI * 2;
    leaf.rot = Math.random() * Math.PI * 2;
    leaf.spin = (Math.random() - 0.5) * 2.4;
    leaf.w = 16 + Math.random() * 12;
    leaf.h = leaf.w * (1.05 + Math.random() * 0.35);
    leaf.color = LEAF_COLORS[(Math.random() * LEAF_COLORS.length) | 0];
  }

  function groundAt(x) {
    const f = (x / width) * (bins - 1);
    const i = Math.max(0, Math.min(bins - 2, Math.floor(f)));
    const t = f - i;
    return height - 26 - (heights[i] * (1 - t) + heights[i + 1] * t);
  }

  function settle(x, y, leaf) {
    const landed = {
      x: Math.max(10, Math.min(width - 10, x + (Math.random() - 0.5) * 14)),
      y: y + (Math.random() - 0.5) * 5,
      rot: leaf.rot,
      w: leaf.w,
      h: leaf.h,
      color: leaf.color,
    };
    if (pile.length >= 150) {
      const start = (pile.length * 0.5) | 0;
      pile[start + ((Math.random() * (pile.length - start)) | 0)] = landed;
      return;
    }
    pile.push(landed);
    const i = Math.max(0, Math.min(bins - 1, Math.round((x / width) * (bins - 1))));
    const gain = 6 + Math.random() * 4;
    heights[i] = Math.min(maxH, heights[i] + gain);
    if (i > 0) heights[i - 1] = Math.min(maxH, heights[i - 1] + gain * 0.38);
    if (i < bins - 1) heights[i + 1] = Math.min(maxH, heights[i + 1] + gain * 0.38);
  }

  function step(dt) {
    for (const leaf of falling) {
      leaf.y += leaf.vy * dt;
      leaf.rot += leaf.spin * dt;
      const drift = Math.sin(leaf.y * 0.012 + leaf.phase) * leaf.sway;
      const x = leaf.x + drift;
      const ground = groundAt(x);
      if (leaf.y >= ground) {
        settle(x, ground, leaf);
        launch(leaf, true);
      }
    }
  }

  function drawLeaf(leaf) {
    ctx.save();
    ctx.translate(leaf.x, leaf.y);
    ctx.rotate(leaf.rot);
    ctx.fillStyle = leaf.color;
    ctx.beginPath();
    ctx.moveTo(0, -leaf.h * 0.5);
    ctx.quadraticCurveTo(leaf.w * 0.72, -leaf.h * 0.08, 0, leaf.h * 0.5);
    ctx.quadraticCurveTo(-leaf.w * 0.72, leaf.h * 0.08, 0, -leaf.h * 0.5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(48, 62, 24, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -leaf.h * 0.38);
    ctx.lineTo(0, leaf.h * 0.38);
    ctx.stroke();
    ctx.restore();
  }

  function draw() {
    ctx.clearRect(0, 0, width, height);
    const settled = pile.slice().sort((a, b) => a.y - b.y);
    for (const leaf of settled) drawLeaf(leaf);
    for (const leaf of falling) {
      const drift = Math.sin(leaf.y * 0.012 + leaf.phase) * leaf.sway;
      drawLeaf({ ...leaf, x: leaf.x + drift });
    }
  }

  function prime() {
    falling.length = 0;
    pile.length = 0;
    heights.fill(0);
    for (let i = 0; i < AIR; i += 1) {
      const leaf = {};
      launch(leaf, false);
      falling.push(leaf);
    }
    let guard = 0;
    while (pile.length < 140 && guard < 4000) {
      step(0.05);
      guard += 1;
    }
    built = true;
  }

  function frame(now) {
    raf = 0;
    if (!running) return;
    if (!layout()) {
      raf = window.requestAnimationFrame(frame);
      return;
    }
    if (!built) prime();
    const hidden = document.hidden || (typeof paused === 'function' && paused());
    if (!hidden) {
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
      last = now;
      step(dt);
    } else last = 0;
    draw();
    raf = window.requestAnimationFrame(frame);
  }

  return {
    start() {
      if (running) return;
      running = true;
      document.addEventListener('visibilitychange', onHide);
      raf = window.requestAnimationFrame(frame);
    },
    stop() {
      running = false;
      document.removeEventListener('visibilitychange', onHide);
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    },
  };

  function onHide() {
    if (document.hidden) last = 0;
  }
}

function stopLeaves() {
  if (!leafField) return;
  leafField.stop();
  leafField = null;
}

function startLeaves() {
  stopLeaves();
  const canvas = document.querySelector('.realmSky .leaves');
  if (!canvas) return;
  leafField = createLeafFall(canvas, () => (
    document.body.classList.contains('map-moving')
    || document.body.classList.contains('guide-open')
    || document.body.classList.contains('landing-open')
  ));
  leafField.start();
}

function stopWind() {
  if (!windField) return;
  windField.stop();
  windField = null;
}

function startWind() {
  stopWind();
  const canvas = document.querySelector('.realmSky .wind');
  if (!canvas || typeof createWindWisps !== 'function') return;
  windField = createWindWisps(canvas, {
    direction: 0,
    speed: 1,
    density: 1,
    color: '#f4fbff',
    opacity: 0.8,
    trail: 1,
    spiral: 0.25,
    paused() {
      return document.body.classList.contains('map-moving')
        || document.body.classList.contains('guide-open')
        || document.body.classList.contains('landing-open');
    },
  });
  windField.start();
}

function stopWater() {
  if (!waterField) return;
  waterField.stop();
  waterField = null;
}

function startWater() {
  stopWater();
  const canvas = document.querySelector('.realmSky .water');
  if (!canvas || typeof createWaterSurface !== 'function') return;
  waterField = createWaterSurface(canvas, {
    still: document.documentElement.classList.contains('cq-motion-flag')
      && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
    paused: () => document.body.classList.contains('map-moving')
      || document.body.classList.contains('guide-open')
      || document.body.classList.contains('landing-open'),
  });
  waterField?.start();
}

/** Guardians and the Builder’s Monument have Listen buttons on Meet and Discover. */
const hasListen = (station) => station.type === 'guardian' || station.type === 'monument';

/** The reading in the guest's language: French on the French Montreal site, when it has one. */
function storyAudioUrl(station, kind) {
  const english = kind === 'meet' ? station.audioUrl : station.discoverAudioUrl;
  if (!window.Lang?.french?.()) return english;
  return (kind === 'meet' ? station.audioUrlFr : station.discoverAudioUrlFr) || english;
}

/* Beside Listen, a Guardian with a talk clip gets a portrait that speaks along with the story. */
function listenFaceHtml(station) {
  if (station.type !== 'guardian' || !REALM_META[station.element]?.talk) return '';
  return `<span class="landing__face listenFace" data-realm="${escapeHtml(station.element)}" aria-hidden="true"><img src="${realmPfp(station.element)}" alt=""></span>`;
}

function listenButtonHtml(src, station) {
  const audio = src ? `<audio preload="none" src="${escapeHtml(src)}"></audio>` : '';
  return `${listenFaceHtml(station)}<button class="listenButton" type="button" data-listen aria-pressed="false" aria-label="${escapeHtml(t('Play this story'))}">
    ${LISTEN_ICON}<span class="listenButton__label">${escapeHtml(t('Listen'))}</span>
  </button>
  ${audio}`;
}

let storyAudio = null;

function setListenButton(button, on) {
  button.classList.toggle('is-on', on);
  button.setAttribute('aria-pressed', on ? 'true' : 'false');
  button.setAttribute('aria-label', on ? t('Stop the recording') : t('Play this story'));
  const label = button.querySelector('.listenButton__label');
  if (label) label.textContent = on ? t('Stop') : t('Listen');
}

function stopStoryAudio() {
  if (storyAudio) {
    storyAudio.pause();
    try { storyAudio.currentTime = 0; } catch { /* not loaded yet */ }
    storyAudio = null;
    hushStoryFace();
  }
  document.querySelectorAll('[data-listen].is-on').forEach((button) => setListenButton(button, false));
}

function playStory(button) {
  const audio = button.nextElementSibling;
  if (!(audio instanceof HTMLAudioElement)) return;
  if (button.classList.contains('is-on')) {
    stopStoryAudio();
    return;
  }
  stopStoryAudio();
  storyAudio = audio;
  setListenButton(button, true);
  audio.onended = () => {
    if (storyAudio !== audio) return;
    storyAudio = null;
    setListenButton(button, false);
    hushStoryFace();
  };
  // Speak only while there is sound: not while it loads or stalls.
  audio.onplaying = () => { if (storyAudio === audio) speakStoryFace(button); };
  audio.onwaiting = () => { if (storyAudio === audio) hushStoryFace(); };
  audio.play().catch(() => {
    if (storyAudio === audio) storyAudio = null;
    setListenButton(button, false);
    hushStoryFace();
    toast(t('Couldn’t play that recording.'));
  });
}

async function speakStoryFace(button) {
  const face = button.previousElementSibling;
  const realm = face?.classList.contains('listenFace') ? face.dataset.realm : '';
  if (!realm || face.classList.contains('is-speaking')) return;
  // The big picture above may still be asleep; whoever is telling the story is awake.
  if (foundAsleep(realm)) {
    openedAwake = true;
    const art = document.querySelector('.shrine__hero .shrine__art');
    if (art) art.src = realmCharacter(realm);
  }
  haltWaves();
  const gen = waveGen;
  face.classList.add('is-speaking');
  let played = true;
  while (played && gen === waveGen && face.isConnected) {
    try { played = await runWave(realm, 'face', face, face, gen, 'talk'); } catch { played = false; }
  }
}

function hushStoryFace() {
  const face = document.querySelector('.listenFace.is-speaking');
  if (!face) return;
  face.classList.remove('is-speaking');
  haltWaves();
  const realm = document.body.dataset.realm;
  if (document.querySelector('.shrine__hero') && REALM_META[realm]?.wave) armShrineWaves(realm);
}

let hearthGen = 0;

function stopHearth() {
  hearthGen += 1;
  document.querySelectorAll('.hearth__src').forEach((video) => video.pause());
}

function punchGreen(data, width, height) {
  const count = width * height;
  const solid = new Uint8Array(count);
  for (let p = 0, i = 0; p < count; p += 1, i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const spill = g - Math.max(r, b);
    if (spill > 8 || data[i + 3] < 16) {
      data[i + 3] = 0;
    } else {
      if (spill > 0) data[i + 1] = Math.max(r, b);
      solid[p] = 1;
    }
  }
  const erode = (src) => {
    const dst = new Uint8Array(count);
    for (let y = 1; y < height - 1; y += 1) {
      const row = y * width;
      for (let x = 1; x < width - 1; x += 1) {
        const p = row + x;
        if (src[p] && src[p - 1] && src[p + 1] && src[p - width] && src[p + width]) dst[p] = 1;
      }
    }
    return dst;
  };
  const inner = erode(erode(solid));
  for (let y = 1; y < height - 1; y += 1) {
    const row = y * width;
    for (let x = 1; x < width - 1; x += 1) {
      const p = row + x;
      const i = p * 4 + 3;
      if (!inner[p]) {
        data[i] = 0;
        continue;
      }
      const edge = !inner[p - 1] || !inner[p + 1] || !inner[p - width] || !inner[p + width];
      data[i] = edge ? 160 : 255;
    }
  }
  for (let x = 0; x < width; x += 1) data[x * 4 + 3] = data[((height - 1) * width + x) * 4 + 3] = 0;
  for (let y = 0; y < height; y += 1) data[(y * width) * 4 + 3] = data[(y * width + width - 1) * 4 + 3] = 0;
}

const HEARTH_BLEND = 0.85;

function blendHearth(dst, src, mix) {
  const keep = 1 - mix;
  for (let i = 0; i < dst.length; i += 4) {
    const lead = dst[i + 3] * keep;
    const follow = src[i + 3] * mix;
    const out = lead + follow;
    if (out < 1) {
      dst[i + 3] = 0;
      continue;
    }
    dst[i] = (dst[i] * lead + src[i] * follow) / out;
    dst[i + 1] = (dst[i + 1] * lead + src[i + 1] * follow) / out;
    dst[i + 2] = (dst[i + 2] * lead + src[i + 2] * follow) / out;
    dst[i + 3] = out;
  }
}

function startHearth() {
  const canvas = document.querySelector('.realmSky .hearth');
  const videos = [...document.querySelectorAll('.realmSky .hearth__src')];
  let primary = videos[0];
  let secondary = videos[1] || null;
  if (!canvas || !primary) return;
  const gen = ++hearthGen;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const scratch = document.createElement('canvas');
  const scratchCtx = scratch.getContext('2d', { willReadFrequently: true });
  let lit = false;
  let bridging = false;
  videos.forEach((video) => {
    video.muted = true;
    video.defaultMuted = true;
    video.volume = 0;
    video.loop = false;
    video.playsInline = true;
  });
  const play = (video) => {
    if (video && video.paused && !video.ended && video.readyState >= 2) video.play().catch(() => {});
  };
  const paint = () => {
    if (gen !== hearthGen || !canvas.isConnected) return;
    try {
    const held = document.body.classList.contains('map-moving')
      || document.body.classList.contains('guide-open')
      || document.body.classList.contains('landing-open');
    if (held) {
      videos.forEach((video) => { if (!video.paused) video.pause(); });
    } else {
      play(primary);
      if (bridging) play(secondary);
    }
    if (!held && primary.readyState >= 2 && primary.videoWidth) {
      const dur = primary.duration;
      const blend = Number.isFinite(dur) ? Math.min(HEARTH_BLEND, dur * 0.2) : 0;
      const remaining = Number.isFinite(dur) ? dur - primary.currentTime : Infinity;
      if (secondary && blend > 0.2 && remaining <= blend && !bridging && !primary.ended) {
        bridging = true;
        const into = Math.max(0, blend - remaining);
        const begin = () => {
          if (gen !== hearthGen || !bridging) return;
          play(secondary);
        };
        if (Math.abs(secondary.currentTime - into) > 0.05) {
          secondary.addEventListener('seeked', begin, { once: true });
          try { secondary.currentTime = into; } catch { begin(); }
        } else begin();
      }
      const vw = primary.videoWidth;
      const vh = primary.videoHeight;
      const cropTop = Math.round(vh * 0.30);
      const cropBottom = Math.round(vh * 0.955);
      const cropH = cropBottom - cropTop;
      const scale = Math.min(1, 640 / vw);
      const w = Math.round(vw * scale);
      const h = Math.round(cropH * scale);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.drawImage(primary, 0, cropTop, vw, cropH, 0, 0, w, h);
      const frame = ctx.getImageData(0, 0, w, h);
      punchGreen(frame.data, w, h);
      const still = Number.isFinite(dur) ? dur - primary.currentTime : Infinity;
      if (bridging && secondary && secondary.readyState >= 2 && secondary.videoWidth && still <= blend) {
        if (scratch.width !== w || scratch.height !== h) {
          scratch.width = w;
          scratch.height = h;
        }
        const sw = secondary.videoWidth;
        const sh = secondary.videoHeight;
        scratchCtx.drawImage(secondary, 0, Math.round(sh * 0.30), sw, Math.round(sh * 0.955) - Math.round(sh * 0.30), 0, 0, w, h);
        const incoming = scratchCtx.getImageData(0, 0, w, h);
        punchGreen(incoming.data, w, h);
        blendHearth(frame.data, incoming.data, Math.min(1, Math.max(0, (blend - still) / blend)));
      }
      ctx.putImageData(frame, 0, 0);
      if (primary.ended || (bridging && remaining <= 0.03)) {
        if (secondary && bridging && secondary.readyState >= 2 && secondary.currentTime > 0.01) {
          const outgoing = primary;
          primary = secondary;
          secondary = outgoing;
          bridging = false;
          secondary.pause();
          try { secondary.currentTime = 0; } catch { /* next blend seeks again */ }
        } else if (primary.ended) {
          bridging = false;
          try { primary.currentTime = 0; } catch { /* replay from the start */ }
          primary.play().catch(() => {});
        }
      }
      if (!lit) {
        lit = true;
        const rise = canvas.animate(
          [{ opacity: 0 }, { opacity: 1 }],
          { duration: 900, easing: 'ease', fill: 'forwards' },
        );
        rise.onfinish = () => {
          canvas.style.opacity = '1';
          rise.cancel();
        };
      }
      }
    } catch {
      /* keep the next frame coming if one paint fails */
    }
    requestAnimationFrame(paint);
  };
  const boot = () => {
    if (gen !== hearthGen) return;
    primary.play().catch(() => {});
    if (secondary) {
      secondary.play().then(() => {
        if (gen !== hearthGen || bridging) return;
        secondary.pause();
        try { secondary.currentTime = 0; } catch { /* kept warm */ }
      }).catch(() => {});
    }
    requestAnimationFrame(paint);
  };
  if (primary.readyState >= 2) boot();
  else primary.addEventListener('loadeddata', boot, { once: true });
}

function bumpViewGeneration() {
  viewGeneration += 1;
  runeSelectedPiece = null;
  return viewGeneration;
}

function clearStationView() {
  bumpViewGeneration();
  stopStoryAudio();
  stopHearth();
  stopWind();
  stopWater();
  stopLeaves();
  if (!document.body.classList.contains('landing-open')) haltWaves();
  setShrineScrollLock(false);
  clearChallengeScrollGuard();
  delete document.body.dataset.realm;
  shrineSlug = null;
  shrineFocus = null;
  dom.stationView.innerHTML = '';
}

function renderStation(slug) {
  bumpViewGeneration();
  stopJourneyTalk();
  stopStoryAudio();
  stopHearth();
  stopWind();
  stopWater();
  stopLeaves();
  if (!document.body.classList.contains('landing-open')) haltWaves();
  // Never fall back to the Threshold station page — that slug is welcome-only.
  if (!slug || slug === 'threshold') {
    clearStationView();
    return;
  }
  const station = Store.touchBySlug(slug);
  if (!station || station.type === 'threshold') {
    clearStationView();
    if (!station) {
      dom.stationView.innerHTML = `<div class="empty"><p class="empty__title">${escapeHtml(t('This station isn’t on tonight’s quest.'))}</p></div>`;
    }
    return;
  }
  if (station.type === 'guardian' && station.element) document.body.dataset.realm = station.element;
  else if (station.type === 'heart') document.body.dataset.realm = 'throne';
  else delete document.body.dataset.realm;

  if (shrineSlug !== station.slug) {
    const prevSlug = shrineSlug;
    shrineSlug = station.slug;
    if (prevSlug) {
      // Coming from another station: never carry Meet/Discover/Play across.
      shrineFocus = null;
    } else if (history.state?.station === station.slug && history.state?.view === 'shrine' && history.state?.focus) {
      // First shrine paint (reload / direct restore) may reopen the saved section.
      shrineFocus = history.state.focus;
    } else {
      shrineFocus = null;
    }
    openedAwake = Boolean(shrineFocus) || realmIsAwake(station.element);
  }

  const gated = station.type === 'guardian' || station.type === 'monument';
  const playHtml = station.challengeType ? challengeHtml(station) : '';
  const monumentSession = station.type === 'monument' ? Store.state.session : null;
  const extra = monumentSession?.builderQuizAt
    ? `<p class="fineprint">${escapeHtml(t('You finished the builder quiz. This stop is optional.'))}</p>`
    : station.type === 'guardian' ? gameRealmHtml(station.element) : '';
  const art = station.type === 'guardian' && foundAsleep(station.element)
    ? REALM_META[station.element].asleep : stationArt(station);
  const sky = station.type === 'guardian' ? realmSkyHtml(station.element) : '';
  const waveRealm = station.type === 'guardian' && REALM_META[station.element]?.wave ? station.element : '';
  const artHtml = art ? summonHtml(art, 'shrine__art', station.element, { hero: Boolean(waveRealm) }) : '';

  if (station.type === 'heart') {
    setShrineScrollLock(true);
    lastHeartResult = null;
    const session = Store.state.session;
    const allAwake = heartRemainingRealms().length === 0;
    // Something to act on at the Throne opens its panel; otherwise keep what was open.
    if (session?.winterKeeper || allAwake) shrineFocus = 'throne';
    const gateBtn = (key, gem, label) => `<button class="shrineIcon" data-shrine-focus="${key}" type="button" aria-expanded="false">
        <span class="shrineIcon__orbit" aria-hidden="true"></span>
        <span class="shrineIcon__gem">${gem}</span>
        <span class="shrineIcon__label">${escapeHtml(label)}</span>
      </button>`;
    dom.stationView.innerHTML = `
      <article class="shrine shrine--throne shrine--hub" data-realm="throne">
        ${throneSkyHtml()}
        <div id="throneHero">${throneHubTopHtml()}</div>
        <div class="shrineGate shrineGate--hub" data-focus="">
          ${gateBtn('guardian', hubGuardianGem(), t('Guardian'))}
          ${gateBtn('throne', `<img src="${STATION_ICON.heart}" alt="">`, t('Throne'))}
          ${gateBtn('monument', `<img src="${STATION_ICON.monument}" alt="">`, t('Builders'))}
          ${gateBtn('play', ICON_PLAY, t('Play'))}
        </div>
        <section class="shrinePanel" data-panel="guardian"><div id="hubGuardian">${hubGuardianHtml()}</div></section>
        <section class="shrinePanel" data-panel="throne">
          <h3>${escapeHtml(shrineMeetTitle(station))}</h3>
          ${heartIntroHtml(session)}
          <div id="heartSlot"></div>
        </section>
        <section class="shrinePanel" data-panel="monument">${hubMonumentHtml()}</section>
        <section class="shrinePanel" data-panel="play">${gameRewardHtml() || `<p class="hubHint">${escapeHtml(t('Wake a Guardian to open their realm in the game.'))}</p>`}</section>
      </article>`;
    renderHeartSlot();
    fitShrineLayout();
    if (shrineFocus) setShrineFocus(shrineFocus, { spin: false, scroll: true, restore: true });
    else scrollShrineHome({ smooth: false });
    return;
  }

  if (!gated) {
    setShrineScrollLock(false);
    const intro = station.type === 'heart'
      ? heartIntroHtml(Store.state.session)
      : storyHtml(station.body);
    const heart = station.type === 'heart';
    dom.stationView.innerHTML = `
      <article class="shrine${heart ? ' shrine--throne' : ''}" data-realm="${escapeHtml(station.element || (heart ? 'throne' : ''))}">
        ${heart ? throneSkyHtml() : ''}
        ${heart ? '' : `<p class="shrine__kicker">${escapeHtml(station.subtitle || station.type)}</p>
        <h2 class="shrine__title">${escapeHtml(station.title)}</h2>`}
        ${heart ? `<div id="throneHero">${throneHubTopHtml()}</div><div id="heartSlot"></div><div id="throneHubMore">${throneHubBottomHtml()}</div>` : artHtml}
        <section class="shrine__block">
          <h3>${escapeHtml(shrineMeetTitle(station))}</h3>
          ${intro}
        </section>
        ${station.type !== 'heart' && station.discoverBody ? `<section class="shrine__block">
          <h3>${escapeHtml(shrineDiscoverTitle(station))}</h3>
          ${storyHtml(station.discoverBody)}
        </section>` : ''}
        ${heart ? '' : '<div id="heartSlot"></div>'}
      </article>`;
    if (station.type === 'heart') renderHeartSlot();
    armSummons(dom.stationView);
    return;
  }

  setShrineScrollLock(true);
  dom.stationView.innerHTML = `
    <article class="shrine" data-realm="${escapeHtml(station.element || '')}">
      ${sky}
      <p class="shrine__kicker">${escapeHtml(station.subtitle || station.type)}</p>
      <h2 class="shrine__title">${escapeHtml(station.title)}</h2>
      ${station.element ? `<p class="chip chip--target">${escapeHtml(realmLabel(station.element))}</p>` : ''}
      ${artHtml}
      <div class="shrineGate" data-focus="">
        <button class="shrineIcon" data-shrine-focus="meet" type="button" aria-expanded="false">
          <span class="shrineIcon__orbit" aria-hidden="true"></span>
          <span class="shrineIcon__gem">${ICON_MEET}</span>
          <span class="shrineIcon__label">${escapeHtml(t('Meet'))}</span>
        </button>
        <button class="shrineIcon" data-shrine-focus="discover" type="button" aria-expanded="false">
          <span class="shrineIcon__orbit" aria-hidden="true"></span>
          <span class="shrineIcon__gem">${ICON_DISCOVER}</span>
          <span class="shrineIcon__label">${escapeHtml(t('Discover'))}</span>
        </button>
        <button class="shrineIcon" data-shrine-focus="play" type="button" aria-expanded="false">
          <span class="shrineIcon__orbit" aria-hidden="true"></span>
          <span class="shrineIcon__gem shrineIcon__gem--play">${ICON_PLAY}</span>
          <span class="shrineIcon__label">${escapeHtml(t('Play'))}</span>
        </button>
      </div>
      <section class="shrinePanel" data-panel="meet">
        <h3>${escapeHtml(shrineMeetTitle(station))}</h3>
        ${hasListen(station) ? listenButtonHtml(storyAudioUrl(station, 'meet'), station) : ''}
        ${storyHtml(station.body)}
      </section>
      <section class="shrinePanel" data-panel="discover">
        <h3>${escapeHtml(shrineDiscoverTitle(station))}</h3>
        ${hasListen(station) ? listenButtonHtml(storyAudioUrl(station, 'discover'), station) : ''}
        ${storyHtml(station.discoverBody || t('Look around this shrine. The castle keeps its own clues.'))}
      </section>
      <section class="shrinePanel" data-panel="play" id="challenge">
        <h3>${escapeHtml(t('Play the challenge'))}</h3>
        ${playHtml}
        ${extra}
      </section>
    </article>`;

  selectedImages = new Set();
  sequenceBuffer = [];
  fitShrineLayout();
  document.querySelector('.shrine')?.classList.toggle('is-play-open', shrineFocus === 'play');
  if (shrineFocus) setShrineFocus(shrineFocus, { spin: false, scroll: true, restore: true });
  else scrollShrineHome({ smooth: false });
  armSummons(dom.stationView);
  armChallengeScrollGuard(dom.stationView);
  if (waveRealm && !document.body.classList.contains('landing-open')) armShrineWaves(waveRealm);
  if (station.element === 'fire') startHearth();
  if (station.element === 'water') startWater();
  if (station.element === 'air') startWind();
  if (station.element === 'earth') startLeaves();
  if (
    station.challengeType === 'button_lantern'
    && !station.complete
    && Store.hasLiveSession()
    && !Store.state.session?.spiritChallenge?.buttons?.length
  ) {
    ensureSpiritAssignment({ forceRender: true });
  }
}

async function openStation(slug, { recordVisit = true } = {}) {
  hideThreshold();
  hideMapModal();
  closePanels();
  closeGuide({ force: true });
  Store.setIntendedStation(slug);
  if (shrineSlug && shrineSlug !== slug) shrineFocus = null;
  markHistoryView(slug, 'shrine', shrineFocus);
  Store.state.path = Store.pathContext();
  renderStation(slug);
  const gen = viewGeneration;
  if (recordVisit && Store.hasLiveSession() && slug) {
    try {
      await Store.visitStation(slug);
      if (gen === viewGeneration) renderProgress();
    } catch { /* offline — snapshot still holds prior progress */ }
    if (gen !== viewGeneration) return;
    if (slug === 'heart' || Store.touchBySlug(slug)?.type === 'heart') {
      const method = pendingHeartMethod;
      pendingHeartMethod = null;
      const result = await Store.scanHeart(method);
      if (gen !== viewGeneration) return;
      const station = Store.touchBySlug(slug);
      if (station) {
        const block = dom.stationView.querySelector('.shrine__block');
        if (block) {
          const title = block.querySelector('h3');
          block.innerHTML = `${title ? title.outerHTML : `<h3>${escapeHtml(shrineMeetTitle(station))}</h3>`}${heartIntroHtml(Store.state.session, result)}`;
        }
      }
      renderHeartSlot(result);
    }
  }
}

function renderHeartSlot(heartResult) {
  const slot = el('heartSlot');
  if (!slot) return;
  if (heartResult) lastHeartResult = heartResult;
  const hero = el('throneHero');
  if (hero) hero.innerHTML = throneHubTopHtml(heartResult || lastHeartResult);
  const pickPanel = el('hubGuardian');
  if (pickPanel) pickPanel.innerHTML = hubGuardianHtml(heartResult || lastHeartResult);
  const openThrone = () => {
    if (document.querySelector('.shrineGate--hub') && shrineFocus !== 'throne') setShrineFocus('throne', { spin: false, restore: true });
  };
  const session = Store.state.session;
  if (!session?.live) return;

  if (session.winterKeeper) {
    slot.innerHTML = staffScreenHtml(session);
    openThrone();
    return;
  }

  const remaining = heartRemainingRealms(heartResult);

  if (!remaining.length && inThroneHub()) {
    slot.innerHTML = throneScanCardHtml();
    openThrone();
    return;
  }

  if (remaining.length) {
    // The ring and the Next Guardian card show what is left.
    slot.innerHTML = '';
    return;
  }
  if (!throneRevealPlayed) {
    throneRevealPlayed = true;
    openThroneReveal();
  }
  slot.innerHTML = keepersFormHtml();
  openThrone();
}

function keepersFormHtml(values = {}) {
  const known = Store.state.session?.partySize;
  const namesValue = escapeHtml(values.names || '');
  const sizeValue = escapeHtml(String(values.partySize || known || '1'));
  const sizeField = known
    ? `<p class="fineprint">${escapeHtml(t('Party of {count}.', { count: known }))}</p>`
    : `<label>${escapeHtml(t('How many adventurers?'))}
      <input class="challenge__input" name="partySize" type="number" min="1" max="20" value="${sizeValue}" required>
    </label>`;
  // Delivery of a digital copy is not live yet (Keep hook is deferred). Do not
  // collect an address solely for an undelivered email.
  return `<form class="challenge keepers" id="keepersForm">
    <p class="challenge__prompt">${escapeHtml(t('Water, Earth, Fire, Air, and Spirit are awake. You completed all five Guardian challenges, and the Throne confirms your quest is complete. You are Winter Keepers, Protectors of Winter Magic. Enter your first names for your recognition.'))}</p>
    ${sizeField}
    <label>${escapeHtml(t('First names'))}
      <input class="challenge__input" name="names" placeholder="${escapeHtml(t('Ada, Sam, Juniper'))}" value="${namesValue}" required>
    </label>
    <p class="challenge__error" data-keepers-error hidden role="alert"></p>
    <button class="threshold__primary threshold__primary--earned" type="submit">${escapeHtml(t('Become Winter Keepers'))}</button>
  </form>`;
}

function staffScreenHtml(session) {
  const names = session.keeperNames || [];
  const park = Store.state.park || {};
  const count = session.partySize || names.length || 1;
  return `<div class="staffCard">
    <p class="staffCard__kicker">${escapeHtml(t('Gift Shop'))}</p>
    <h3>${escapeHtml(t('Winter Keeper medallion'))}</h3>
    <p class="staffCard__names">${escapeHtml(names.join(' · ') || t('This party'))}</p>
    <p class="staffCard__count">${escapeHtml(t('Winter Keepers in this party: {count}', { count }))}</p>
    <p class="fineprint">${escapeHtml(t(park.badgeRedemption || 'Show this screen at the Gift Shop to receive your Winter Keeper medallion.'))}</p>
  </div>`;
}

function sealHtml(session) {
  const names = (session.keeperNames || []).join(', ') || 'Winter Keepers';
  const park = Store.state.park || {};
  const year = Store.state.adventure?.year || '';
  return `<div class="seal">
    <img class="seal__art" src="${ART}/seal-winter-keeper.png" alt="">
    <img class="seal__wordmark" src="${ART}/wordmark-winter-keeper.png" alt="${escapeHtml(t('Winter Keeper'))}">
    <h2 class="seal__names">${escapeHtml(names)}</h2>
    <p class="seal__meta">${escapeHtml(park.locationName || park.name || '')} · ${escapeHtml(String(year))}</p>
  </div>`;
}

async function submitKeepers(form) {
  if (keepersSubmitting) return;
  const namesRaw = String(form.names?.value || '');
  const names = namesRaw.split(/[,;/]+/).map((n) => n.trim()).filter(Boolean);
  const partySize = Store.state.session?.partySize || Number(form.partySize?.value || names.length || 1);
  const err = form.querySelector('[data-keepers-error]');
  const submitBtn = form.querySelector('[type="submit"]');
  if (err) { err.hidden = true; err.textContent = ''; }
  keepersSubmitting = true;
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.setAttribute('aria-busy', 'true');
  }
  try {
    await Store.finishQuest({
      names,
      partySize,
      email: null,
      marketingOptIn: false,
    });
    renderProgress();
    renderHeartSlot();
    showFinale();
  } catch {
    if (err) {
      err.textContent = navigator.onLine
        ? t('Could not finish just now. Your names are still here — try again.')
        : t('You appear offline. Your names are still here — reconnect and try again.');
      err.hidden = false;
    } else {
      toast(t('Could not finish just now. Try again.'));
    }
    // Preserve entered values if the slot was re-rendered elsewhere.
    if (!form.isConnected) {
      const slot = el('heartSlot');
      if (slot && !Store.state.session?.winterKeeper) {
        slot.innerHTML = keepersFormHtml({ names: namesRaw, partySize });
      }
    }
  } finally {
    keepersSubmitting = false;
    if (submitBtn && submitBtn.isConnected) {
      submitBtn.disabled = false;
      submitBtn.removeAttribute('aria-busy');
    }
  }
}

let throneRevealPlayed = false;
/* How the guest reached the Throne page: 'qr' (in-app scan), 'skip'
   (skipped the final scan), or null (link / phone camera). Reported to the
   server for analytics only; it never changes the reward. */
let pendingHeartMethod = null;

function isHeartSlug(slug) {
  return slug === 'heart' || Store.touchBySlug(slug)?.type === 'heart';
}

function throneScanWanted() {
  const session = Store.state.session;
  return Boolean(Store.hasLiveSession() && session?.realmsComplete && !session?.winterKeeper);
}

function releaseScannerChrome() {
  document.body.classList.remove('scanner-open');
  if (!currentPanel
    && !document.body.classList.contains('map-modal-open')
    && !document.body.classList.contains('award-open')
    && !document.body.classList.contains('finale-open')) {
    setChromeInert(false);
  }
}

/* All five elements awake: tapping the Throne in My Journey opens a scanner
   that asks for the Throne's QR code, with a small skip for guests who can't. */
function openThroneScanner() {
  rememberModalTrigger();
  document.body.classList.add('scanner-open');
  setChromeInert(true);
  const arrive = (method) => {
    releaseScannerChrome();
    modalTrigger = null;
    closePanels();
    closeGuide();
    pendingHeartMethod = method;
    throneHub = false;
    goStation(heartStationSlug());
  };
  let checking = false;
  Scanner.open(async (payload) => {
    if (checking) return;
    let isThrone = payload.kind === 'station' && isHeartSlug(payload.slug);
    // Printed short codes (and /s/CODE signs) point at a map POI tied to the Throne.
    if (!isThrone && payload.kind === 'amenity') {
      checking = true;
      try {
        const result = await Store.scan(payload.code);
        const touch = result?.poi ? Store.touchForPoi(result.poi.id) : null;
        isThrone = Boolean(touch && (touch.type === 'heart' || isHeartSlug(touch.slug)));
      } catch { /* offline: fall through to the hint */ }
      checking = false;
      if (!Scanner.isOpen()) return;
    }
    if (!isThrone) {
      Scanner.hint('That’s not the Throne’s code. Look for the code on the Winter Keeper Throne.');
      return;
    }
    Scanner.close();
    arrive('qr');
  }, {
    mode: 'throne',
    onSkip: () => arrive('skip'),
    onDismiss: () => {
      releaseScannerChrome();
      restoreModalTrigger();
    },
  });
}

function openFinaleOverlay() {
  rememberModalTrigger();
  document.body.classList.add('finale-open');
  setChromeInert(true);
  dom.finale.hidden = false;
  requestAnimationFrame(() => {
    dom.finale.classList.add('is-open');
    focusables(dom.finale)[0]?.focus();
  });
}

function openThroneReveal() {
  finaleKind = 'reveal';
  // A fresh query each time so the SVG's animation starts from the top.
  const unlock = `${ART}/throne-unlock.svg?v=1&t=${Date.now()}`;
  dom.finaleCard.innerHTML = `
    <div class="finaleStage combine combine--crest">
      <div class="combine__stage combine__stage--crest" aria-hidden="true">
        <img class="combine__crest" src="${unlock}" alt="">
      </div>
      <p class="combine__kicker">${escapeHtml(t('Winter Keeper'))}</p>
      <h2 class="combine__title">${escapeHtml(t('Protector of Winter Magic'))}</h2>
      <p class="finaleStage__lead">${escapeHtml(t('The compass unlocks, and the Winter Keeper Throne crest appears.'))}</p>
      <p class="combine__photo">${escapeHtml(t('If you like, take a group photo here at the Throne. That part is entirely optional.'))}</p>
      <button class="threshold__primary threshold__primary--earned finaleStage__btn" data-close-finale type="button">${escapeHtml(t('Continue'))}</button>
    </div>`;
  openFinaleOverlay();
  // The sound starts with the picture, so the two stay in step.
  const crest = dom.finaleCard.querySelector('.combine__crest');
  let sounded = false;
  const sound = () => {
    if (sounded) return;
    sounded = true;
    try { window.ThroneSound?.play(); } catch { /* no sound */ }
  };
  if (crest?.complete) sound();
  else crest?.addEventListener('load', sound, { once: true });
}

function showFinale() {
  finaleKind = 'staff';
  const session = Store.state.session;
  if (!session?.winterKeeper) return;
  dom.finaleCard.innerHTML = `
    <div class="finaleStage finaleStage--staff">
      ${staffScreenHtml(session)}
      <button class="textButton finaleStage__btn" data-close-finale type="button">${escapeHtml(t('Done'))}</button>
    </div>`;
  openFinaleOverlay();
}

function showReward() {
  const session = Store.state.session;
  dom.finaleCard.innerHTML = `
    <div class="finaleStage finaleStage--staff">
      ${staffScreenHtml(session)}
      <button class="textButton finaleStage__btn" data-close-finale type="button">${escapeHtml(t('Done'))}</button>
    </div>`;
}

function hideFinale() {
  dom.finale.classList.remove('is-open');
  document.body.classList.remove('finale-open');
  if (!currentPanel
    && !document.body.classList.contains('map-modal-open')
    && !document.body.classList.contains('award-open')
    && !document.body.classList.contains('scanner-open')) {
    setChromeInert(false);
  }
  restoreModalTrigger();
  setTimeout(() => { dom.finale.hidden = true; }, 320);
  if (Store.state.session?.winterKeeper) renderHeartSlot();
}


/* -------------------------------------------------------------------------- */
/* Winter Guardians Rescue — the 2D game, opened full screen over the app      */
/* -------------------------------------------------------------------------- */
/* The game is its own page (/play) in a frame, so the map and the quest stay
   alive underneath. It tells us when a realm is freed and when to close.
   Rules live in server/game.js. */

let gameFrame = null;
let gameTrigger = null;

/** Monument Play step: the game as the other way through. Empty when the park has no game. */
/**
 * On a guardian's page, once that guardian is awakened: their realm in the game is open.
 * The game is a reward only. It is not offered at the Builder's Monument.
 */
function gameRealmHtml(realm) {
  if (!Store.gameEnabled() || !realm) return '';
  const done = (Store.state.session?.realms || []).some((r) => r.realm === realm && r.complete);
  if (!done) return '';
  return `<div class="gameOffer">
    <p class="gameOffer__ask">${escapeHtml(t('You awakened this guardian. Their realm is now open in Winter Guardians Rescue.'))}</p>
    <button class="textButton textButton--play" data-open-game="${escapeHtml(realm)}" type="button">${escapeHtml(t('Play their realm'))}</button>
  </div>`;
}

/**
 * Each guardian awakened in the park opens that guardian's realm, so the card appears once
 * the first one is earned. Winter Keepers also get the extended version of every realm.
 */
function gameRewardHtml() {
  if (!Store.gameUnlocked()) {
    if (!Store.gameRealmsEarned()) return '';
    return `<div class="gameReward">
    <h3 class="gameReward__title">${escapeHtml(t('Winter Guardians Rescue'))}</h3>
    <p class="gameReward__body">${escapeHtml(t('Each guardian you awaken opens their realm in the game. Finish the quest at the Throne to open the extended realms.'))}</p>
    <button class="textButton textButton--play" data-open-game type="button">${escapeHtml(t('Play the game'))}</button>
  </div>`;
  }
  return `<div class="gameReward">
    <h3 class="gameReward__title">${escapeHtml(t('Winter Guardians Rescue'))}</h3>
    <p class="gameReward__body">${escapeHtml(t('A reward for Winter Keepers: the extended realms are open, along with the timed quest and the leaderboards.'))}</p>
    <button class="textButton textButton--play" data-open-game type="button">${escapeHtml(t('Play Winter Guardians Rescue'))}</button>
  </div>`;
}

function openGame(realm) {
  if (gameFrame || !Store.gameEnabled()) return;
  const venue = Store.state.adventure?.venueCode || Store.state.path.venueCode || 'nh';
  gameTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const wrap = document.createElement('div');
  wrap.className = 'gameOverlay';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.setAttribute('aria-label', t('Winter Guardians Rescue'));
  const frame = document.createElement('iframe');
  frame.className = 'gameOverlay__frame';
  frame.title = t('Winter Guardians Rescue');
  frame.setAttribute('allow', 'autoplay; fullscreen');
  // The game follows the language the guest is reading the site in.
  const lang = window.Lang?.french() ? 'fr' : 'en';
  // Opened from a guardian's page, the game goes straight to that guardian's realm.
  const at = REALM_META[realm] ? `&realm=${encodeURIComponent(realm)}` : '';
  frame.src = `/play/?venue=${encodeURIComponent(venue)}&lang=${lang}${at}&v=${encodeURIComponent(window.__CQ_BUILD__ || '')}`;
  wrap.appendChild(frame);
  document.body.appendChild(wrap);
  document.body.classList.add('is-gaming');
  gameFrame = wrap;
  frame.addEventListener('load', () => { try { frame.contentWindow.focus(); } catch { /* not ready */ } });
}

function closeGame() {
  if (!gameFrame) return;
  gameFrame.remove();
  gameFrame = null;
  document.body.classList.remove('is-gaming');
  const trigger = gameTrigger;
  gameTrigger = null;
  if (trigger && document.contains(trigger)) requestAnimationFrame(() => trigger.focus());
  Store.reconcile().then(repaintAfterGame);
}

/** Show what the game changed on whichever screen sits under it. */
function repaintAfterGame() {
  if (gameFrame) return;
  if (shrineSlug) renderStation(shrineSlug);
  if (currentPanel === 'passport') renderPassport();
}

window.addEventListener('message', (event) => {
  if (event.origin !== location.origin) return;
  const data = event.data;
  if (!data || data.source !== 'wgr' || !gameFrame) return;
  if (data.type === 'close') closeGame();
});

/* -------------------------------------------------------------------------- */
/* journey dashboard                                                          */
/* -------------------------------------------------------------------------- */

/* -------------------------------------------------------------------------- */
/* The Winter Keeper Throne page is also the guest's journey hub               */
/* -------------------------------------------------------------------------- */
/* The Quest button, the progress ring and "View my journey" open the Throne
   page in hub mode. In hub mode a party with all five Guardians awake is sent
   to scan the Throne's code; only arriving at the Throne (its code, or the
   camera link on its sign) plays the reveal and asks for names. */
let throneHub = null; // null: not set in this page load
let lastHeartResult = null;

function heartStationSlug() {
  return Store.touchByType('heart')[0]?.slug || 'heart';
}

function inThroneHub() {
  if (throneHub !== null) return throneHub;
  return Boolean(history.state?.hub && isHeartSlug(history.state?.station));
}

function openJourney() {
  closePanels();
  closeGuide({ force: true });
  throneHub = true;
  const slug = heartStationSlug();
  goStation(slug);
  if (history.state?.station === slug) history.replaceState({ ...history.state, hub: true }, '', location.href);
}

/** The Guardian the guest last tapped on the wheel. No order is implied. */
let hubPick = null;

/** The ring of Guardians around the compass (the crest once they are Winter Keepers). */
function throneHubTopHtml(heartResult) {
  const session = Store.state.session;
  const awakeSet = throneAwakeRealms(heartResult);
  const awakened = awakeSet.size;
  const complete = Boolean(session?.winterKeeper);
  const faces = REALM_ORDER.map((realm, i) => {
    const on = awakeSet.has(realm);
    const picked = realm === hubPick;
    const name = LANDING_FACTS[realm]?.[0]?.who || realmLabel(realm);
    const state = on ? t('awake') : t('sleeping');
    return `<button class="journeyHead__pal jRing__pal${on ? ' is-on' : ''}${picked ? ' is-picked' : ''}" data-realm="${escapeHtml(realm)}" data-hub-pick type="button" style="--i:${i}"
        aria-pressed="${picked ? 'true' : 'false'}" aria-label="${escapeHtml(`${name}, ${realmLabel(realm)}, ${state}`)}">
      <span class="journeyHead__face${on ? ' is-on' : ''}" data-realm="${escapeHtml(realm)}"><img src="${realmPfp(realm)}" alt=""></span>
    </button>`;
  }).join('');
  const emblem = complete ? `${ART}/throne-crest.svg?v=1` : `${ART}/logo-mark-animated.svg?v=1`;
  const heart = Store.touchBySlug(heartStationSlug());
  const place = heart ? (window.Lang ? Lang.present(heart) : heart).title : t('Winter Keeper Throne');
  return `<section class="jHub${complete ? ' is-complete' : ''}">
      <p class="jHub__eyebrow">${escapeHtml(complete ? t('Quest complete') : place)}</p>
      <h2 class="jHub__title">${escapeHtml(complete ? t('Winter Keeper') : t('Wake the five Guardians'))}</h2>
      <div class="jRing" style="--awake:${awakened}">
        <span class="jRing__halo" aria-hidden="true"></span>
        <span class="jRing__orbit" aria-hidden="true"></span>
        <img class="jRing__emblem" src="${emblem}" alt="">
        <div class="journeyHead__crew" role="group" aria-label="${escapeHtml(t('The five Guardians. Tap one to see where to find them.'))}">${faces}</div>
      </div>
      <p class="jHub__count">${escapeHtml(awakened === 5 ? t('All five elements awake') : t('{count} of 5 elements awake', { count: awakened }))}</p>
    </section>`;
}

/** The Guardian panel: whoever is picked on the wheel. */
function hubGuardianHtml(heartResult) {
  if (!hubPick) {
    return `<p class="hubHint">${escapeHtml(t('Tap a Guardian on the wheel to see where to find them.'))}</p>`;
  }
  const realm = hubPick;
  const awake = throneAwakeRealms(heartResult).has(realm);
  const g = Store.touchByType('guardian').map((tp) => (window.Lang ? Lang.present(tp) : tp)).find((x) => x.element === realm);
  const name = LANDING_FACTS[realm]?.[0]?.who || g?.title || realmLabel(realm);
  return `<div class="jNext${awake ? ' is-awake' : ''}" data-realm="${escapeHtml(realm)}">
      <button class="jNext__open" type="button" ${g?.slug ? `data-go-station="${escapeHtml(g.slug)}"` : 'disabled'} aria-label="${escapeHtml(t('Open {name}', { name }))}">
        <img class="jNext__face" src="${realmPfp(realm)}" alt="">
        <span class="jNext__copy">
          <span class="jNext__kicker">${escapeHtml(awake ? t('Awake') : t('Still sleeping'))}</span>
          <span class="jNext__name">${escapeHtml(name)}</span>
          <span class="jNext__realm">${escapeHtml(realmLabel(realm))}</span>
        </span>
      </button>
      ${g?.poiId ? `<button class="jNext__map" type="button" data-journey-map="${escapeHtml(g.slug)}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>
        <span>${escapeHtml(t('Map'))}</span></button>` : ''}
    </div>`;
}

/** The Monument panel. */
function hubMonumentHtml() {
  const monument = Store.touchByType('monument')[0];
  if (!monument) return '';
  const session = Store.state.session;
  const tp = window.Lang ? Lang.present(monument) : monument;
  const status = session?.builderQuizAt ? t('Quiz done') : session?.builderGameAt ? t('Played')
    : session?.buildersVisitedAt ? t('Visited') : t('Optional');
  const done = Boolean(session?.builderQuizAt || session?.builderGameAt || session?.buildersVisitedAt);
  return `<button class="jTile jTile--wide${done ? ' is-done' : ''}" type="button" data-kind="monument" data-go-station="${escapeHtml(tp.slug)}">
      <img src="${STATION_ICON.monument}" alt="">
      <span class="jTile__text"><span class="jTile__name">${escapeHtml(tp.title)}</span>
      <span class="jTile__status">${escapeHtml(status)}</span></span>
    </button>`;
}

/** The gem on the Guardian button: the picked Guardian's face, else the five. */
function hubGuardianGem() {
  return hubPick
    ? `<img class="hubGem__face" src="${realmPfp(hubPick)}" alt="">`
    : `<img src="${ART}/ui/icon-guardians.svg" alt="">`;
}

/** Tap on the wheel: pick that Guardian, open its panel, and let it wave. */
function hubSelect(realm) {
  hubPick = realm;
  const root = hubRoot();
  root?.querySelectorAll('.jRing__pal').forEach((btn) => {
    const on = btn.dataset.realm === realm;
    btn.classList.toggle('is-picked', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  const panel = el('hubGuardian');
  if (panel) panel.innerHTML = hubGuardianHtml(lastHeartResult);
  const gem = document.querySelector('[data-shrine-focus="guardian"] .shrineIcon__gem');
  if (gem) gem.innerHTML = hubGuardianGem();
  if (shrineFocus !== 'guardian') setShrineFocus('guardian');
  haltWaves();
  const btn = root?.querySelector(`.jRing__pal[data-realm="${realm}"]`);
  const face = btn?.querySelector('.journeyHead__face');
  if (btn && face) runWave(realm, 'face', face, btn, waveGen).catch(() => {});
}

/** All five awake, opened from anywhere: the last step is at the Throne itself. */
function throneScanCardHtml() {
  return `<div class="jScan">
    <img class="jScan__icon" src="${ART}/ui/icon-scan.svg" alt="">
    <p class="jScan__title">${escapeHtml(t('All five elements are awake!'))}</p>
    <p class="jScan__body">${escapeHtml(t('Go to the Winter Keeper Throne and scan its code to finish your quest.'))}</p>
    <button class="threshold__primary threshold__primary--earned" type="button" data-throne-scan>${escapeHtml(t('Scan the Throne'))}</button>
  </div>`;
}

/** From My Journey: the park map, centred on that Guardian's shrine. */
function showStationOnMap(slug) {
  const station = Store.touchBySlug(slug);
  closePanels();
  if (!station) return;
  goVenueHome();
  openMapHome();
  if (station.poiId) {
    setTimeout(() => ParkMap.focusOn(station.poiId, Store.state.pois, { zoom: 0.5, offsetY: 0.1 }), 260);
  }
}

function backgroundChrome() {
  return [
    document.querySelector('.topbar'),
    dom.stationView,
    dom.guide,
    dom.threshold,
  ].filter(Boolean);
}

function setChromeInert(on) {
  backgroundChrome().forEach((node) => {
    if (on) node.setAttribute('inert', '');
    else node.removeAttribute('inert');
  });
}

function focusables(root) {
  if (!root) return [];
  return [...root.querySelectorAll(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )].filter((node) => !node.hasAttribute('disabled') && node.getAttribute('aria-hidden') !== 'true');
}

function trapModalFocus(event, root) {
  if (event.key !== 'Tab' || !root || root.hidden) return;
  const nodes = focusables(root);
  if (!nodes.length) return;
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function rememberModalTrigger() {
  modalTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
}

function restoreModalTrigger() {
  const trigger = modalTrigger;
  modalTrigger = null;
  if (trigger && document.contains(trigger) && typeof trigger.focus === 'function') {
    requestAnimationFrame(() => trigger.focus());
  }
}

function openPanel(name) {
  // Keep the map/shrine underneath. Closing My Journey should return there,
  // not to an empty station view.
  panelTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  ['journeyPanel', 'passportPanel'].forEach((key) => {
    if (!dom[key]) return;
    dom[key].classList.remove('is-open');
    dom[key].hidden = true;
    dom[key].inert = true;
  });
  if (name === 'passport') { renderPassport(); showPanel(dom.passportPanel); }
  currentPanel = name;
  document.body.classList.add('panel-open');
  setChromeInert(true);
}

function showPanel(panel) {
  panel.inert = false;
  panel.hidden = false;
  requestAnimationFrame(() => {
    panel.classList.add('is-open');
    panel.querySelector('.panel__close')?.focus();
  });
}

function closePanels() {
  const trigger = panelTrigger;
  stopJourneyTalk();
  ['journeyPanel', 'passportPanel'].forEach((key) => {
    if (!dom[key]) return;
    dom[key].classList.remove('is-open');
    dom[key].inert = true;
    // Hide immediately so closed panels leave the a11y tree / tab order.
    dom[key].hidden = true;
  });
  currentPanel = null;
  panelTrigger = null;
  document.body.classList.remove('panel-open');
  if (!document.body.classList.contains('map-modal-open')
    && !document.body.classList.contains('award-open')
    && !document.body.classList.contains('scanner-open')
    && !document.body.classList.contains('finale-open')) {
    setChromeInert(false);
  }
  // If nothing sits under the panel (no map, no shrine, no welcome), reopen the map.
  if (
    Store.hasLiveSession()
    && !document.body.classList.contains('guide-open')
    && !document.body.classList.contains('landing-open')
    && !shrineSlug
  ) {
    openGuide();
  }
  if (trigger && document.contains(trigger) && typeof trigger.focus === 'function') {
    requestAnimationFrame(() => trigger.focus());
  }
}

function renderPassport() {
  const session = Store.state.session;
  const park = Store.state.park || {};
  dom.passportBody.innerHTML = session?.winterKeeper
    ? `${staffScreenHtml(session)}<p class="fineprint">${escapeHtml(t(park.badgeBody || ''))}</p>${gameRewardHtml()}`
    : `<div class="empty">
        <h3 class="empty__title">${escapeHtml(t('Not a Winter Keeper yet'))}</h3>
        <p class="empty__body">${escapeHtml(t('Awaken five elements, then scan the Winter Keeper Throne. Progress lasts until 4 AM Eastern.'))}</p>
      </div>`;
}

/* -------------------------------------------------------------------------- */
/* threshold / guide                                                          */
/* -------------------------------------------------------------------------- */

const LANDING_FACTS = {
  water: [
    { who: 'Cascade', text: 'Cascade notices water’s smallest wonders.' },
    { who: 'Cascade', text: 'A bubble, a ripple, a reflection. The smallest detail may hold the biggest wonder.' },
    { who: 'Cascade', text: 'Every Ice Castle begins and ends with water.' },
  ],
  earth: [
    { who: 'Granite', text: 'Granite remembers the ground beneath the ice.' },
    { who: 'Granite', text: 'The castle begins with a place to build and a plan for people to move through it.' },
    { who: 'Granite', text: 'Notice what supports the magic, not only what sparkles above it.' },
  ],
  fire: [
    { who: 'Ember', text: 'Ember finds balance in cold and light.' },
    { who: 'Ember', text: 'Light reveals color, bubbles, and texture that daylight may hide.' },
    { who: 'Ember', text: 'Fire and ice can share a story without one conquering the other.' },
  ],
  air: [
    { who: 'Summit', text: 'Summit follows the wind.' },
    { who: 'Summit', text: 'Watch a flag flutter, snow drift, or warm breath appear in the cold.' },
    { who: 'Summit', text: 'Curiosity moves like the wind. It carries you toward something you had not noticed yet.' },
  ],
  spirit: [
    { who: 'Aurora', text: 'Aurora gathers the memories people carry away.' },
    { who: 'Aurora', text: 'What lasts is the fond memories people carry with them.' },
    { who: 'Aurora', text: 'Wonder can continue as a memory, long after the ice has changed.' },
  ],
};

const talkCursor = { water: 0, earth: 0, fire: 0, air: 0, spirit: 0 };
let talkDelay = 0;
let talkPulse = 0;
let talkHide = 0;

/* -------------------------------------------------------------------------- */
/* guardian wave clips — muted, one at a time                                */
/* -------------------------------------------------------------------------- */

let waveGen = 0;
let waveTimer = 0;
let waveRaf = 0;
let waveRvcf = 0;
const WAVE_STILL_S = 0.25;

function waveStillEl(paintHost, mode) {
  if (mode === 'award') return paintHost.querySelector('.award__hero');
  return mode === 'face'
    ? paintHost.querySelector('img')
    : paintHost.querySelector('.shrine__art');
}

function primeWaveStill(el) {
  if (!el) return;
  el.style.animation = 'none';
  el.style.transition = 'none';
  el.style.opacity = '1';
}

function fadeWaveStill(el, to, seconds) {
  if (!el) return;
  el.style.transition = `opacity ${Math.max(0.05, seconds)}s linear`;
  el.style.opacity = String(to);
}

function clearWaveStill(el) {
  if (!el) return;
  el.style.opacity = '';
  el.style.transition = '';
  el.style.animation = '';
}

function waveVideoEl() {
  if (waveVideoEl.el) return waveVideoEl.el;
  const video = document.createElement('video');
  video.className = 'waveSource';
  video.muted = true;
  video.defaultMuted = true;
  video.volume = 0;
  video.playsInline = true;
  video.preload = 'auto';
  video.controls = false;
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');
  video.setAttribute('aria-hidden', 'true');
  document.body.appendChild(video);
  waveVideoEl.el = video;
  return video;
}

function silenceWave(video) {
  video.muted = true;
  video.defaultMuted = true;
  video.volume = 0;
  try {
    const tracks = video.audioTracks;
    if (tracks) {
      for (let i = 0; i < tracks.length; i += 1) tracks[i].enabled = false;
    }
  } catch { /* not supported */ }
}

function isBackdrop(r, g, b) {
  const m = r > g ? (r > b ? r : b) : (g > b ? g : b);
  // Near-black only. Granite's fur is dark brown and shares an edge with the
  // vignette, so a wider match eats his legs.
  return m < 18;
}

function keyBackdrop(image, mode = 'hero') {
  const { data, width: w, height: h } = image;
  const count = w * h;
  if (keyBackdrop.n !== count) {
    keyBackdrop.n = count;
    keyBackdrop.bg = new Uint8Array(count);
    keyBackdrop.qx = new Int16Array(count);
    keyBackdrop.qy = new Int16Array(count);
  }
  const bg = keyBackdrop.bg;
  bg.fill(0);
  const qx = keyBackdrop.qx;
  const qy = keyBackdrop.qy;
  let qe = 0;
  let qs = 0;
  const push = (x, y) => {
    const p = y * w + x;
    if (bg[p]) return;
    const i = p * 4;
    if (!isBackdrop(data[i], data[i + 1], data[i + 2])) return;
    bg[p] = 1;
    qx[qe] = x;
    qy[qe] = y;
    qe += 1;
  };
  for (let x = 0; x < w; x += 1) {
    push(x, 0);
    if (h > 1) push(x, h - 1);
  }
  for (let y = 0; y < h; y += 1) {
    push(0, y);
    if (w > 1) push(w - 1, y);
  }
  while (qs < qe) {
    const x = qx[qs];
    const y = qy[qs];
    qs += 1;
    if (x > 0) push(x - 1, y);
    if (x + 1 < w) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y + 1 < h) push(x, y + 1);
  }
  // Pose pockets (Ember arm gaps, wing holes) matter on the full shrine hero.
  // Landing faces are a tight bust crop inside a circle, so skip that BFS.
  if (mode !== 'face') {
    if (!keyBackdrop.seen || keyBackdrop.seen.length !== count) {
      keyBackdrop.seen = new Uint8Array(count);
      keyBackdrop.stack = new Int32Array(count);
      keyBackdrop.comp = new Int32Array(count);
    }
    const seen = keyBackdrop.seen;
    const stack = keyBackdrop.stack;
    const comp = keyBackdrop.comp;
    seen.fill(0);
    const minPocket = Math.max(12, Math.round(count * 0.00085));
    for (let start = 0; start < count; start += 1) {
      if (bg[start] || seen[start]) continue;
      const s0 = start * 4;
      if (Math.max(data[s0], data[s0 + 1], data[s0 + 2]) >= 24) continue;
      let sp = 0;
      let cp = 0;
      let touchLinks = 0;
      let pure = 0;
      const x0 = start % w;
      const y0 = (start / w) | 0;
      let minX = x0;
      let maxX = x0;
      let minY = y0;
      let maxY = y0;
      stack[sp] = start;
      sp += 1;
      seen[start] = 1;
      while (sp) {
        sp -= 1;
        const q = stack[sp];
        comp[cp] = q;
        cp += 1;
        const qi = q * 4;
        const qm = data[qi] > data[qi + 1]
          ? (data[qi] > data[qi + 2] ? data[qi] : data[qi + 2])
          : (data[qi + 1] > data[qi + 2] ? data[qi + 1] : data[qi + 2]);
        if (qm < 8) pure += 1;
        const x = q % w;
        const y = (q / w) | 0;
        if (x < minX) minX = x;
        else if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        else if (y > maxY) maxY = y;
        let ni = x > 0 ? q - 1 : -1;
        if (ni >= 0 && bg[ni]) touchLinks += 1;
        else if (ni >= 0 && !seen[ni]) {
          const o = ni * 4;
          if (Math.max(data[o], data[o + 1], data[o + 2]) < 24) {
            seen[ni] = 1;
            stack[sp] = ni;
            sp += 1;
          }
        }
        ni = x + 1 < w ? q + 1 : -1;
        if (ni >= 0 && bg[ni]) touchLinks += 1;
        else if (ni >= 0 && !seen[ni]) {
          const o = ni * 4;
          if (Math.max(data[o], data[o + 1], data[o + 2]) < 24) {
            seen[ni] = 1;
            stack[sp] = ni;
            sp += 1;
          }
        }
        ni = y > 0 ? q - w : -1;
        if (ni >= 0 && bg[ni]) touchLinks += 1;
        else if (ni >= 0 && !seen[ni]) {
          const o = ni * 4;
          if (Math.max(data[o], data[o + 1], data[o + 2]) < 24) {
            seen[ni] = 1;
            stack[sp] = ni;
            sp += 1;
          }
        }
        ni = y + 1 < h ? q + w : -1;
        if (ni >= 0 && bg[ni]) touchLinks += 1;
        else if (ni >= 0 && !seen[ni]) {
          const o = ni * 4;
          if (Math.max(data[o], data[o + 1], data[o + 2]) < 24) {
            seen[ni] = 1;
            stack[sp] = ni;
            sp += 1;
          }
        }
      }
      const frame = w < h ? w : h;
      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const shortSide = bw < bh ? bw : bh;
      const longSide = bw > bh ? bw : bh;
      const pureRatio = pure / cp;
      const chunky = bw >= frame * 0.07 && bh >= frame * 0.07;
      const open = shortSide >= frame * 0.03 && longSide >= frame * 0.04;
      const neck = Math.max(8, Math.round(frame * 0.03));
      const hole = cp >= minPocket && pureRatio >= 0.86
        && (touchLinks === 0 || touchLinks <= neck)
        && (chunky || open);
      if (hole) {
        for (let k = 0; k < cp; k += 1) bg[comp[k]] = 1;
      }
    }
  }
  // Dark fringe clinging to the silhouette. Face crops only need one pass.
  if (!keyBackdrop.rim || keyBackdrop.rim.length !== count) {
    keyBackdrop.rim = new Int32Array(count);
  }
  const rim = keyBackdrop.rim;
  const rimLimit = 52;
  const rimPasses = mode === 'face' ? 1 : 2;
  for (let depth = 0; depth < rimPasses; depth += 1) {
    let n = 0;
    for (let y = 1; y < h - 1; y += 1) {
      for (let x = 1; x < w - 1; x += 1) {
        const p = y * w + x;
        if (bg[p]) continue;
        if (!(bg[p - 1] || bg[p + 1] || bg[p - w] || bg[p + w])) continue;
        const i = p * 4;
        const m = data[i] > data[i + 1]
          ? (data[i] > data[i + 2] ? data[i] : data[i + 2])
          : (data[i + 1] > data[i + 2] ? data[i + 1] : data[i + 2]);
        if (m < rimLimit) {
          rim[n] = p;
          n += 1;
        }
      }
    }
    for (let k = 0; k < n; k += 1) bg[rim[k]] = 1;
  }
  for (let p = 0; p < count; p += 1) {
    if (bg[p]) data[p * 4 + 3] = 0;
  }
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const p = y * w + x;
      if (bg[p]) continue;
      if (!(bg[p - 1] || bg[p + 1] || bg[p - w] || bg[p + w])) continue;
      const i = p * 4;
      const m = data[i] > data[i + 1]
        ? (data[i] > data[i + 2] ? data[i] : data[i + 2])
        : (data[i + 1] > data[i + 2] ? data[i + 1] : data[i + 2]);
      if (m < 42) data[i + 3] = Math.round((m / 42) * 255);
    }
  }
  return image;
}

function waveCanvasCtx(canvas, masked = false) {
  if (canvas._cqWaveCtx) return canvas._cqWaveCtx;
  const ctx = canvas.getContext('2d', { willReadFrequently: !masked, alpha: true });
  canvas._cqWaveCtx = ctx;
  return ctx;
}

/* Masked clips (REALM_META.masked) are twice as tall as they look: the color picture on
   top, its transparency mask underneath. The graphics chip joins them, so there is no
   per-pixel background removal and the canvas can be full size. One shared context,
   because browsers only allow a few. */
function maskPainter() {
  if (maskPainter.it && !maskPainter.it.gl.isContextLost()) return maskPainter.it;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
  if (!gl) return null;
  const shader = (type, src) => {
    const made = gl.createShader(type);
    gl.shaderSource(made, src);
    gl.compileShader(made);
    return made;
  };
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER,
    'attribute vec2 a; varying vec2 v; void main() { v = vec2(a.x * .5 + .5, .5 - a.y * .5); gl_Position = vec4(a, 0., 1.); }'));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER,
    'precision mediump float; varying vec2 v; uniform sampler2D t; void main() {'
    + ' float y = clamp(v.y, .001, .999) * .5;'
    + ' vec3 c = texture2D(t, vec2(v.x, y)).rgb;'
    + ' float m = clamp((texture2D(t, vec2(v.x, y + .5)).r - .02) / .96, 0., 1.);'
    + ' gl_FragColor = vec4(c * m, m); }'));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  maskPainter.it = {
    gl,
    paint(video) {
      const w = video.videoWidth;
      const h = video.videoHeight / 2;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return canvas;
    },
  };
  return maskPainter.it;
}

function paintWaveFrame(canvas, video, mode, realm) {
  const ctx = waveCanvasCtx(canvas, Boolean(REALM_META[realm]?.masked));
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  if (!video.videoWidth || !video.videoHeight) return;
  const masked = Boolean(REALM_META[realm]?.masked);
  const source = masked ? maskPainter()?.paint(video) : video;
  if (!source) return;
  const vw = masked ? source.width : video.videoWidth;
  const vh = masked ? source.height : video.videoHeight;
  ctx.clearRect(0, 0, w, h);
  if (masked) ctx.imageSmoothingQuality = 'high';
  if (mode === 'face') {
    const crop = WAVE_FACE[realm] || { zoom: 0.74, top: 0.02 };
    const side = vw * crop.zoom;
    ctx.drawImage(source, (vw - side) / 2, vh * crop.top, side, side, 0, 0, w, h);
  } else {
    const scale = Math.min(w / vw, h / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    ctx.drawImage(source, (w - dw) / 2, (h - dh) / 2, dw, dh);
  }
  if (masked) return;
  ctx.putImageData(keyBackdrop(ctx.getImageData(0, 0, w, h), mode), 0, 0);
}

function sizeWaveCanvas(canvas, cssW, cssH, masked = false) {
  // Chroma-key cost scales with pixels; keep display sharp enough, not retina-max.
  // Masked clips have no such cost, so they get the screen's full sharpness.
  const maxEdge = masked ? 1080 : (cssH > 140 ? 288 : 160);
  const dpr = Math.min(window.devicePixelRatio || 1, masked ? 3 : 1.5);
  let w = Math.max(2, Math.round(cssW * dpr));
  let h = Math.max(2, Math.round(cssH * dpr));
  const edge = Math.max(w, h);
  if (edge > maxEdge) {
    const fit = maxEdge / edge;
    w = Math.max(2, Math.round(w * fit));
    h = Math.max(2, Math.round(h * fit));
  }
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    canvas._cqWaveCtx = null;
  }
}

function cancelWavePaint(video) {
  if (waveRvcf && video && typeof video.cancelVideoFrameCallback === 'function') {
    try { video.cancelVideoFrameCallback(waveRvcf); } catch { /* closed */ }
  }
  waveRvcf = 0;
  if (waveRaf) window.cancelAnimationFrame(waveRaf);
  waveRaf = 0;
}

function scheduleWavePaint(video, draw) {
  cancelWavePaint(video);
  if (typeof video.requestVideoFrameCallback === 'function') {
    waveRvcf = video.requestVideoFrameCallback(() => {
      waveRvcf = 0;
      draw();
    });
    return;
  }
  waveRaf = window.requestAnimationFrame(draw);
}

function loadWave(video, realm, clip = 'wave') {
  const src = REALM_META[realm]?.[clip];
  if (!src) return Promise.reject(new Error('wave'));
  silenceWave(video);
  if (video.getAttribute('data-src') === src && video.readyState >= 2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const ok = () => { cleanup(); resolve(); };
    const bad = () => { cleanup(); reject(new Error('wave')); };
    const cleanup = () => {
      video.removeEventListener('loadeddata', ok);
      video.removeEventListener('error', bad);
    };
    video.addEventListener('loadeddata', ok);
    video.addEventListener('error', bad);
    video.setAttribute('data-src', src);
    video.src = src;
    video.load();
  });
}

function haltWaves() {
  waveGen += 1;
  window.clearTimeout(waveTimer);
  const video = waveVideoEl.el;
  cancelWavePaint(video);
  if (video) {
    video.onended = null;
    video.pause();
    silenceWave(video);
  }
  document.querySelectorAll('.is-waving').forEach((node) => node.classList.remove('is-waving'));
  document.querySelectorAll('.landing__wave, .shrine__wave, .shrine__water, .award__wave').forEach((node) => node.remove());
  document.querySelectorAll('.landing__face img, .journeyHead__face img, .shrine__hero .shrine__art, .award__hero').forEach((el) => clearWaveStill(el));
}

/* Cascade's water, one layer behind the picture and one ahead of it. */
function waterLayers(host, canvas) {
  if (!window.CascadeWater) return null;
  const [back, front] = ['back', 'front'].map((side) => {
    const layer = document.createElement('canvas');
    layer.className = `shrine__water shrine__water--${side}`;
    layer.setAttribute('aria-hidden', 'true');
    layer.width = Math.round(canvas.width * 1.16);
    layer.height = Math.round(canvas.height * 1.16);
    return layer;
  });
  host.insertBefore(back, canvas);
  host.appendChild(front);
  return {
    paint: (seconds) => window.CascadeWater.paint(back, front, seconds),
    remove: () => { back.remove(); front.remove(); },
  };
}

/* Until its element is awake, a Guardian with a wake clip is found asleep each time its page
   opens. It sleeps for one slow breath, or until it is tapped, then wakes up. */
let openedAwake = true;
function foundAsleep(realm) {
  return Boolean(REALM_META[realm]?.asleep) && !openedAwake;
}
function realmIsAwake(realm) {
  return (Store.state.session?.realms || []).some((r) => (r.realm || r.element) === realm && r.complete);
}

/* The win screen: once the Guardian has made its entrance it jumps for joy, then breathes
   until the screen closes. `is-live` holds the picture still under the clips. */
let awardTimer = 0;
function celebrateAward(realm) {
  const spot = dom.awardHeroSpot;
  window.clearTimeout(awardTimer);
  if (!spot || !REALM_META[realm]?.celebrate) return;
  awardTimer = window.setTimeout(async () => {
    if (dom.award.hidden || dom.award.dataset.realm !== realm) return;
    haltWaves();
    const gen = waveGen;
    spot.classList.add('is-live');
    for (let turn = 0; gen === waveGen && !dom.award.hidden; turn += 1) {
      let played = false;
      try { played = await runWave(realm, 'award', spot, spot, gen, turn % 3 ? 'idle' : 'celebrate'); } catch { /* keep the picture */ }
      if (!played) break;
    }
  }, 1200);
}
function endAwardCelebration() {
  window.clearTimeout(awardTimer);
  if (!dom.awardHeroSpot?.classList.contains('is-live')) return;
  haltWaves();
  const realm = document.body.dataset.realm;
  if (document.querySelector('.shrine__hero') && REALM_META[realm]?.wave) armShrineWaves(realm);
}

async function runWakeUp(realm, hero, gen) {
  const art = hero.querySelector('.shrine__art');
  const live = () => gen === waveGen && hero.isConnected;
  const until = (ready) => new Promise((resolve) => {
    const look = () => { if (!live() || ready()) resolve(); else window.setTimeout(look, 60); };
    look();
  });
  // Have the awake picture and the wake clip ready before they are needed.
  const awake = new Image();
  awake.src = realmCharacter(realm);
  fetch(REALM_META[realm].wake).catch(() => {});
  let canvas = null;
  let on = true;
  let woke = false;
  const video = waveVideoEl();
  const draw = () => {
    if (!on || !live()) return;
    if (video.readyState >= 2 && !video.seeking) paintWaveFrame(canvas, video, 'hero', realm);
    scheduleWavePaint(video, draw);
  };
  try {
    if (!maskPainter()) throw new Error('mask');
    await loadWave(video, realm, 'sleep');
    if (!live()) return false;
    canvas = document.createElement('canvas');
    canvas.className = 'shrine__wave';
    canvas.setAttribute('aria-hidden', 'true');
    hero.appendChild(canvas);
    sizeWaveCanvas(canvas, art.offsetWidth, art.offsetHeight, true);
    primeWaveStill(art);
    void art.offsetWidth;
    paintWaveFrame(canvas, video, 'hero', realm);
    hero.classList.add('is-waving');
    await video.play();
    scheduleWavePaint(video, draw);
    fadeWaveStill(art, 0, WAVE_STILL_S);
    await until(() => video.ended || hero.dataset.wakeNow);
    if (!live()) return false;
    await loadWave(video, realm, 'wake');
    if (!live()) return false;
    openedAwake = true;
    await video.play();
    scheduleWavePaint(video, draw);
    await until(() => awake.complete);
    if (live()) art.src = awake.src;
    await until(() => video.ended || video.duration - video.currentTime <= WAVE_STILL_S);
    if (live()) fadeWaveStill(art, 1, WAVE_STILL_S);
    await until(() => video.ended);
    woke = live();
  } catch { /* fall through to the awake picture */ }
  on = false;
  if (live()) {
    openedAwake = true;
    cancelWavePaint(video);
    art.src = awake.src;
    canvas?.remove();
    clearWaveStill(art);
    hero.classList.remove('is-waving');
  }
  return woke;
}

async function runWave(realm, mode, paintHost, wavingHost, gen, clip = 'wave') {
  const masked = Boolean(REALM_META[realm]?.masked);
  if (masked && !maskPainter()) return false;
  const video = waveVideoEl();
  silenceWave(video);
  await loadWave(video, realm, clip);
  if (gen !== waveGen || !paintHost.isConnected) return false;
  silenceWave(video);
  if (video.currentTime > 0.04) {
    await new Promise((resolve) => {
      video.addEventListener('seeked', resolve, { once: true });
      try { video.currentTime = 0; } catch { resolve(); }
    });
  }
  if (gen !== waveGen || !paintHost.isConnected) return false;
  const canvas = document.createElement('canvas');
  canvas.className = { face: 'landing__wave', award: 'award__wave' }[mode] || 'shrine__wave';
  canvas.setAttribute('aria-hidden', 'true');
  paintHost.appendChild(canvas);
  if (mode === 'face') sizeWaveCanvas(canvas, paintHost.offsetWidth, paintHost.offsetHeight, masked);
  else {
    const img = waveStillEl(paintHost, mode);
    sizeWaveCanvas(canvas, img?.offsetWidth || paintHost.offsetWidth, img?.offsetHeight || paintHost.offsetHeight, masked);
  }
  if (canvas.width < 2 || canvas.height < 2) {
    canvas.remove();
    return false;
  }
  const water = clip === 'power' ? waterLayers(paintHost, canvas) : null;
  const still = waveStillEl(paintHost, mode);
  primeWaveStill(still);
  if (still) void still.offsetWidth;
  paintWaveFrame(canvas, video, mode, realm);
  wavingHost.classList.add('is-waving');
  try {
    await video.play();
  } catch {
    wavingHost.classList.remove('is-waving');
    clearWaveStill(still);
    canvas.remove();
    water?.remove();
    return false;
  }
  silenceWave(video);
  fadeWaveStill(still, 0, WAVE_STILL_S);
  let outroAt = 0;
  let outroMs = WAVE_STILL_S * 1000;
  let outroTimer = 0;
  const armOutro = () => {
    if (outroAt || gen !== waveGen) return;
    window.clearTimeout(outroTimer);
    const dur = video.duration;
    const remain = Number.isFinite(dur) ? Math.max(0, dur - (video.currentTime || 0)) : WAVE_STILL_S;
    const seconds = remain > 0.08 ? Math.min(WAVE_STILL_S, remain) : WAVE_STILL_S;
    outroMs = seconds * 1000;
    outroAt = performance.now();
    fadeWaveStill(still, 1, seconds);
  };
  const planOutro = () => {
    if (outroAt || gen !== waveGen) return;
    const dur = video.duration;
    if (!Number.isFinite(dur)) return;
    const ms = (dur - (video.currentTime || 0) - WAVE_STILL_S) * 1000;
    window.clearTimeout(outroTimer);
    if (ms <= 0) armOutro();
    else outroTimer = window.setTimeout(armOutro, ms);
  };
  planOutro();
  const natural = await new Promise((resolve) => {
    let safety = 0;
    let live = true;
    const finish = (ok) => {
      if (!live) return;
      live = false;
      window.clearTimeout(safety);
      cancelWavePaint(video);
      video.removeEventListener('ended', onEnd);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('durationchange', planOutro);
      if (!outroAt) armOutro();
      window.clearTimeout(outroTimer);
      resolve(ok);
    };
    const onEnd = () => finish(gen === waveGen);
    const onPause = () => {
      if (gen !== waveGen || video.ended) finish(gen === waveGen && video.ended);
    };
    video.addEventListener('ended', onEnd);
    video.addEventListener('pause', onPause);
    video.addEventListener('durationchange', planOutro);
    safety = window.setTimeout(() => finish(false), 8000);
    let lastPaintT = -1;
    const draw = () => {
      if (!live || gen !== waveGen || !canvas.isConnected) return;
      if (!outroAt && Number.isFinite(video.duration) && video.duration - video.currentTime <= WAVE_STILL_S) {
        armOutro();
      }
      if (video.ended) return;
      if (!video.muted || video.volume !== 0) silenceWave(video);
      const t = video.currentTime;
      // Video often runs ~24–30fps; skip duplicate rAF ticks that re-key the same frame.
      if (t !== lastPaintT) {
        lastPaintT = t;
        paintWaveFrame(canvas, video, mode, realm);
        water?.paint(t);
      }
      scheduleWavePaint(video, draw);
    };
    scheduleWavePaint(video, draw);
  });
  if (gen === waveGen && !outroAt) armOutro();
  if (gen === waveGen && outroAt) {
    const left = outroMs - (performance.now() - outroAt);
    if (left > 20) await new Promise((resolve) => window.setTimeout(resolve, left));
  }
  window.clearTimeout(outroTimer);
  if (gen === waveGen && canvas.isConnected) canvas.remove();
  water?.remove();
  clearWaveStill(still);
  wavingHost.classList.remove('is-waving');
  return natural;
}

function landingCanWave() {
  return document.body.classList.contains('landing-open')
    && Boolean(dom.threshold?.classList.contains('is-open'));
}

const greeted = new Set();
function armLandWaves(realm) {
  const gen = waveGen;
  const again = async () => {
    if (gen !== waveGen || !landingCanWave()) return;
    const btn = document.querySelector(`.landing__realm.is-talking[data-realm="${realm}"]`);
    const face = btn?.querySelector('.landing__face');
    if (!btn || !face) return;
    let played = false;
    // Says hello with a wave the first time, then talks along with its facts.
    const clip = greeted.has(realm) && REALM_META[realm]?.talk ? 'talk' : 'wave';
    greeted.add(realm);
    try { played = await runWave(realm, 'face', face, btn, gen, clip); } catch { /* skip */ }
    if (!played || gen !== waveGen) return;
    if (!document.querySelector(`.landing__realm.is-talking[data-realm="${realm}"]`)) return;
    again();
  };
  again();
}

function armShrineWaves(realm, first = '') {
  const gen = waveGen;
  // With an idle clip the Guardian breathes between moves instead of standing still.
  const meta = REALM_META[realm] || {};
  const moves = meta.idle ? ['wave', 'idle', ...(meta.power ? ['power'] : []), 'idle', 'idle'] : ['wave'];
  let turn = 0;
  const nextGap = () => (meta.idle ? 0 : 3000 + Math.random() * 2000);
  const tick = (delay) => {
    window.clearTimeout(waveTimer);
    waveTimer = window.setTimeout(async () => {
      if (gen !== waveGen) return;
      const hero = document.querySelector('.shrine__hero');
      if (!hero || document.body.dataset.realm !== realm) return;
      const shownAt = Number(hero.dataset.summonAt || 0);
      const summoning = hero.classList.contains('summon')
        && (!hero.classList.contains('is-shown') || performance.now() - shownAt < 760);
      if (summoning) {
        tick(280);
        return;
      }
      if (meta.power && !hero.dataset.tapPower) {
        hero.dataset.tapPower = '1';
        hero.addEventListener('click', () => {
          if (hero.dataset.move === 'wake') { hero.dataset.wakeNow = '1'; return; }
          if (hero.dataset.move === 'power') return;
          haltWaves();
          armShrineWaves(realm, 'power');
        });
      }
      const clip = foundAsleep(realm) ? 'wake' : (first || moves[turn % moves.length]);
      hero.dataset.move = clip;
      let played = false;
      try {
        played = clip === 'wake'
          ? await runWakeUp(realm, hero, gen)
          : await runWave(realm, 'hero', hero, hero, gen, clip);
      } catch { /* try later */ }
      if (gen !== waveGen) return;
      // Awake now, or its clips can't play here: either way carry on with the usual round.
      if (clip === 'wake') { tick(played ? 0 : 3000); return; }
      // A tapped move is extra; the usual round carries on from the idle that follows it.
      if (first) turn = moves.indexOf(first) + 1;
      else if (played) turn += 1;
      first = '';
      tick(played ? nextGap() : 3000);
    }, delay);
  };
  tick(first || foundAsleep(realm) ? 0 : 1500);
}

function hideLandTalk() {
  document.querySelectorAll('.landing__realm.is-talking').forEach((n) => n.classList.remove('is-talking'));
  if (dom.landingTalk) dom.landingTalk.hidden = true;
  haltWaves();
}

function fitLandingBubbleText() {
  const bubble = dom.landingBubble;
  const text = dom.landingBubbleText;
  if (!bubble || !text) return;
  const max = 13.5;
  const min = 9.5;
  let size = max;
  text.style.fontSize = `${size}px`;
  // Shrink until the fixed bubble box fully contains the copy.
  while (size > min && bubble.scrollHeight > bubble.clientHeight + 1) {
    size -= 0.5;
    text.style.fontSize = `${size}px`;
  }
}

function landTalk(realm, hold = 4800) {
  const facts = LANDING_FACTS[realm];
  if (!facts?.length || !dom.landingBubble || !dom.landingTalk) return;
  const fact = facts[talkCursor[realm] % facts.length];
  landingFact = fact;
  talkCursor[realm] += 1;
  document.querySelectorAll('.landing__realm.is-talking').forEach((n) => n.classList.remove('is-talking'));
  document.querySelector(`.landing__realm[data-realm="${realm}"]`)?.classList.add('is-talking');
  const slot = (REALM_ORDER.indexOf(realm) + 0.5) / REALM_ORDER.length * 100;
  dom.landingBubble.dataset.realm = realm;
  dom.landingBubble.style.setProperty('--tail', `${slot}%`);
  if (dom.landingBubbleWho) dom.landingBubbleWho.textContent = fact.who;
  if (dom.landingBubbleText) dom.landingBubbleText.textContent = t(fact.text);
  dom.landingTalk.hidden = false;
  fitLandingBubbleText();
  dom.landingBubble.classList.remove('is-fresh');
  void dom.landingBubble.offsetWidth;
  dom.landingBubble.classList.add('is-fresh');
  requestAnimationFrame(fitLandingBubbleText);
  window.clearTimeout(talkHide);
  talkHide = window.setTimeout(hideLandTalk, hold);
  haltWaves();
  armLandWaves(realm);
}

function startLandTalk() {
  stopLandTalk();
  talkDelay = window.setTimeout(() => {
    if (dom.threshold?.classList.contains('is-open') && !landingLeadUp()) landTalk('water');
    talkPulse = window.setInterval(() => {
      if (!dom.threshold?.classList.contains('is-open') || landingLeadUp()) return;
      const realm = REALM_ORDER[Math.floor(Math.random() * REALM_ORDER.length)];
      landTalk(realm);
    }, 7000);
  }, 1400);
}

function stopLandTalk() {
  window.clearTimeout(talkDelay);
  window.clearInterval(talkPulse);
  window.clearTimeout(talkHide);
  hideLandTalk();
}

/* My Journey: the same Guardian chatter and waves as the welcome page.
   Tap a face for a castle fact; while the panel is open they take turns. */
let journeyTalkDelay = 0;
let journeyTalkPulse = 0;
let journeyTalkHide = 0;
let journeyFact = null;

function hubRoot() {
  return el('throneHero');
}

function journeyOpen() {
  const root = hubRoot();
  return Boolean(root && root.isConnected && !dom.stationView.hidden && !currentPanel
    && !document.body.classList.contains('guide-open') && !document.hidden);
}

function hideJourneyTalk() {
  hubRoot()?.querySelectorAll('.journeyHead__pal.is-talking').forEach((n) => n.classList.remove('is-talking'));
  hubRoot()?.querySelector('.journeyHead__talk')?.classList.remove('is-on');
  journeyFact = null;
  haltWaves();
}

function armJourneyWaves(realm) {
  const gen = waveGen;
  const again = async () => {
    if (gen !== waveGen || !journeyOpen()) return;
    const btn = hubRoot()?.querySelector(`.journeyHead__pal.is-talking[data-realm="${realm}"]`);
    const face = btn?.querySelector('.journeyHead__face');
    if (!btn || !face) return;
    let played = false;
    try { played = await runWave(realm, 'face', face, btn, gen, REALM_META[realm]?.talk ? 'talk' : 'wave'); } catch { /* skip */ }
    if (!played || gen !== waveGen || !btn.classList.contains('is-talking')) return;
    again();
  };
  again();
}

function journeyTalk(realm, hold = 5200) {
  const facts = LANDING_FACTS[realm];
  const talk = hubRoot()?.querySelector('.journeyHead__talk');
  if (!facts?.length || !talk) return;
  const fact = facts[talkCursor[realm] % facts.length];
  talkCursor[realm] += 1;
  journeyFact = fact;
  hubRoot().querySelectorAll('.journeyHead__pal.is-talking').forEach((n) => n.classList.remove('is-talking'));
  const btn = hubRoot().querySelector(`.journeyHead__pal[data-realm="${realm}"]`);
  btn?.classList.add('is-talking');
  const bubble = talk.querySelector('.journeyHead__bubble');
  bubble.dataset.realm = realm;
  if (btn) {
    const head = talk.getBoundingClientRect();
    const box = btn.getBoundingClientRect();
    const x = head.width ? ((box.left + box.width / 2 - head.left) / head.width) * 100 : 50;
    bubble.style.setProperty('--tail', `${Math.min(94, Math.max(6, x))}%`);
  }
  talk.querySelector('.journeyHead__who').textContent = fact.who;
  talk.querySelector('.journeyHead__say').textContent = t(fact.text);
  talk.classList.add('is-on');
  bubble.classList.remove('is-fresh');
  void bubble.offsetWidth;
  bubble.classList.add('is-fresh');
  window.clearTimeout(journeyTalkHide);
  journeyTalkHide = window.setTimeout(hideJourneyTalk, hold);
  haltWaves();
  armJourneyWaves(realm);
}

function startJourneyTalk() {
  stopJourneyTalk();
  journeyTalkDelay = window.setTimeout(() => {
    if (!journeyOpen()) return;
    // Open with a Guardian still waiting to be found, if there is one.
    const realms = Store.state.session?.realms || [];
    const waiting = REALM_ORDER.find((r) => !realms.some((x) => x.realm === r && x.complete));
    journeyTalk(waiting || 'water');
    journeyTalkPulse = window.setInterval(() => {
      if (!journeyOpen()) return;
      journeyTalk(REALM_ORDER[Math.floor(Math.random() * REALM_ORDER.length)]);
    }, 8000);
  }, 700);
}

function stopJourneyTalk() {
  window.clearTimeout(journeyTalkDelay);
  window.clearInterval(journeyTalkPulse);
  window.clearTimeout(journeyTalkHide);
  if (hubRoot()?.querySelector('.journeyHead__pal.is-talking')) hideJourneyTalk();
}

/* Landing hero: one shared 941×1672 image-coordinate scene (photo + fx).
   Cover scale = max(cw/941, ch/1672), then center; bias framing to keep
   lanterns in view when cover allows. Effects stay glued to the scene. */
const LANDING_SCENE_W = 941;
const LANDING_SCENE_H = 1672;
const LANDING_LANTERN = {
  left: { x: 0.105, y: 0.657 },
  right: { x: 0.893, y: 0.657 },
};
let landingSceneObserver = null;
let landingSceneRaf = 0;

function landingFxDebugEnabled() {
  try {
    if (new URLSearchParams(window.location.search).get('fxdebug') === '1') return true;
    if (window.localStorage?.getItem('cqLandingFxDebug') === '1') return true;
  } catch {
    /* ignore */
  }
  return false;
}

function syncLandingFxPause() {
  const gate = dom.landingGate;
  if (!gate) return;
  const pause = document.hidden || !document.body.classList.contains('landing-open');
  gate.classList.toggle('is-fx-paused', pause);
}

function fitLandingScene() {
  const gate = dom.landingGate;
  const scene = dom.landingScene;
  if (!gate || !scene) return;
  const cw = gate.clientWidth;
  const ch = gate.clientHeight;
  if (cw < 2 || ch < 2) return;

  const scale = Math.max(cw / LANDING_SCENE_W, ch / LANDING_SCENE_H);
  const w = LANDING_SCENE_W * scale;
  const h = LANDING_SCENE_H * scale;
  let left = (cw - w) / 2;
  let top = (ch - h) / 2;

  /* When the cover crop has slack on an axis, nudge framing so lantern
     centers stay inside the viewport instead of sliding off with the art. */
  const minLeft = Math.min(0, cw - w);
  const minTop = Math.min(0, ch - h);
  const pad = Math.min(18, Math.max(8, Math.min(cw, ch) * 0.03));

  if (w > cw + 0.5) {
    const lx = left + LANDING_LANTERN.left.x * w;
    const rx = left + LANDING_LANTERN.right.x * w;
    const leftOut = lx < pad;
    const rightOut = rx > cw - pad;
    /* Only nudge when one lantern is clipped and the other still has room.
       If both are clipped (very narrow cover), centered remains best. */
    if (leftOut && !rightOut) left += pad - lx;
    else if (rightOut && !leftOut) left -= rx - (cw - pad);
    left = Math.min(0, Math.max(minLeft, left));
  }
  if (h > ch + 0.5) {
    /* Prefer a mid-low focus so sky aurora and lanterns share the frame. */
    const focusY = 0.56;
    top = ch * 0.5 - h * focusY;
    const ly = top + LANDING_LANTERN.left.y * h;
    if (ly < pad) top += pad - ly;
    else if (ly > ch - pad) top -= ly - (ch - pad);
    top = Math.min(0, Math.max(minTop, top));
  }

  /* Photo, fx and debug get the very same whole-pixel box, set the same way
     (left/top, no transform). The photo used to move by transform while the
     fx moved by left/top; some phones place those two differently, which
     left the lantern glows off their lanterns. */
  const box = {
    width: `${Math.round(w)}px`,
    height: `${Math.round(h)}px`,
    left: `${Math.round(left)}px`,
    top: `${Math.round(top)}px`,
  };
  [scene, dom.landingFx, dom.landingFxDebug].forEach((layer) => {
    if (!layer) return;
    Object.assign(layer.style, box);
    layer.style.transform = 'none';
  });
}

/* Twinkling stars in the night sky above the castle. Seeded, so every visit
   shows the same sky; positions are in scene percent so they stay put. */
function initLandingStars() {
  const host = document.getElementById('landingStars');
  if (!host || host.childElementCount) return;
  let seed = 20261207;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 70; i += 1) {
    const star = document.createElement('i');
    const big = rand() < 0.12;
    star.className = big && rand() < 0.6 ? 'landing__star landing__star--glint' : 'landing__star';
    const size = big ? 2.6 + rand() * 1.4 : 1.2 + rand() * 1.4;
    star.style.left = `${(rand() * 100).toFixed(2)}%`;
    // Mostly high in the sky, thinning out toward the spires.
    star.style.top = `${(Math.pow(rand(), 1.4) * 96).toFixed(2)}%`;
    star.style.setProperty('--s', `${size.toFixed(2)}px`);
    star.style.setProperty('--d', `${(2.2 + rand() * 3.6).toFixed(2)}s`);
    star.style.setProperty('--delay', `${(-rand() * 6).toFixed(2)}s`);
    star.style.setProperty('--lo', (0.12 + rand() * 0.25).toFixed(2));
    star.style.setProperty('--hi', (big ? 1 : 0.65 + rand() * 0.35).toFixed(2));
    frag.appendChild(star);
  }
  host.appendChild(frag);
}

function scheduleLandingSceneFit() {
  if (landingSceneRaf) return;
  landingSceneRaf = window.requestAnimationFrame(() => {
    landingSceneRaf = 0;
    fitLandingScene();
    placeLandingLead();
  });
}

function landingLeadUp() {
  return Boolean(dom.landingLead && !dom.landingLead.hidden && !dom.landingLead.classList.contains('is-gone'));
}

/** The welcome card starts just below the park name and runs to the bottom,
    covering the logo, title and Guardian faces (it carries its own). */
function placeLandingLead() {
  const card = dom.landingLead;
  const place = dom.landingPlace;
  const host = dom.threshold;
  if (!card || card.hidden || !place || !host || host.hidden) return;
  const top = place.getBoundingClientRect().bottom - host.getBoundingClientRect().top;
  if (!(top > 0)) return;
  card.style.setProperty('--lead-top', `${Math.round(top + 10)}px`);
}

function initLandingScene() {
  const gate = dom.landingGate;
  if (!gate || !dom.landingScene) return;
  const debugOn = landingFxDebugEnabled();
  gate.classList.toggle('is-fx-debug', debugOn);
  if (dom.landingFxDebug) dom.landingFxDebug.hidden = !debugOn;
  initLandingStars();
  fitLandingScene();
  syncLandingFxPause();
  if (!landingSceneObserver && typeof ResizeObserver === 'function') {
    landingSceneObserver = new ResizeObserver(() => scheduleLandingSceneFit());
    landingSceneObserver.observe(gate);
  }
  window.addEventListener('orientationchange', scheduleLandingSceneFit);
  // Phone toolbars sliding in and out change the visible height.
  window.visualViewport?.addEventListener('resize', scheduleLandingSceneFit);
  window.addEventListener('resize', scheduleLandingSceneFit);
  document.addEventListener('visibilitychange', syncLandingFxPause);
}

function dismissLandingLead() {
  const card = dom.landingLead;
  if (!card || card.hidden) return;
  card.classList.add('is-gone');
  dom.threshold?.classList.remove('is-lead-up');
  const hide = () => { card.hidden = true; };
  card.addEventListener('transitionend', hide, { once: true });
  window.setTimeout(hide, 240);
  // The Guardians start talking once the card is out of the way.
  window.clearTimeout(talkDelay);
  talkDelay = window.setTimeout(() => {
    if (dom.threshold?.classList.contains('is-open')) landTalk('water');
  }, 500);
}

function showThreshold() {
  const park = Store.state.park || {};
  if (dom.landingPlace) {
    dom.landingPlace.textContent = t(park.locationName || park.name || 'Ice Castles');
  }
  if (dom.landingProgress) {
    const awakened = Store.realmsAwakened();
    dom.landingProgress.textContent = `${awakened} / 5`;
    if (dom.landingProgressLine) dom.landingProgressLine.textContent = elementLine(awakened);
  }
  clearPartyReminder();
  const known = Store.state.session?.partySize;
  if (dom.landingPartySize && known && !String(dom.landingPartySize.value || '').trim()) {
    dom.landingPartySize.value = String(known);
  }
  clearStationView();
  setShrineScrollLock(false);
  document.body.classList.add('landing-open');
  dom.threshold.hidden = false;
  dom.threshold.inert = false;
  dom.threshold.classList.add('is-open');
  scheduleLandingSceneFit();
  syncLandingFxPause();
  startLandTalk();
}

function readPartySize() {
  const raw = String(dom.landingPartySize?.value || '').trim();
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 20) return null;
  return n;
}

function clearPartyReminder() {
  dom.landingPartyHint?.classList.remove('is-on');
  dom.landingParty?.classList.remove('is-nudge');
  dom.landingPartySize?.removeAttribute('aria-invalid');
  dom.landingPartySize?.removeAttribute('aria-errormessage');
  if (dom.landingPartyHint) {
    dom.landingPartyHint.setAttribute('role', 'status');
    dom.landingPartyHint.textContent = t('Enter your party size to continue.');
  }
}

function remindPartySize() {
  const raw = String(dom.landingPartySize?.value || '').trim();
  const message = raw
    ? t('Enter a party size from 1 to 20.')
    : t('Enter your party size to continue.');
  if (dom.landingPartyHint) {
    dom.landingPartyHint.textContent = message;
    dom.landingPartyHint.setAttribute('role', 'alert');
    dom.landingPartyHint.classList.add('is-on');
  }
  dom.landingPartySize?.setAttribute('aria-invalid', 'true');
  dom.landingPartySize?.setAttribute('aria-errormessage', 'landingPartyHint');
  if (dom.landingParty) {
    dom.landingParty.classList.remove('is-nudge');
    void dom.landingParty.offsetWidth;
    dom.landingParty.classList.add('is-nudge');
  }
  dom.landingPartySize?.focus();
}

function hideThreshold() {
  stopLandTalk();
  haltWaves();
  document.body.classList.remove('landing-open');
  syncLandingFxPause();
  dom.threshold.classList.remove('is-open');
  dom.threshold.inert = true;
  setTimeout(() => { dom.threshold.hidden = true; }, 320);
}

async function enterFromLanding({ journeyMode }) {
  const partySize = readPartySize();
  if (!partySize) {
    remindPartySize();
    return;
  }
  if (!Store.hasLiveSession()) {
    try {
      await Store.startSession(Store.intendedStation(), partySize);
    } catch {
      toast(t('Couldn’t start just yet. Try again in a moment.'));
      return;
    }
  }
  stripWelcomePreview();
  Store.setIntendedStation(null);
  // Either way in, guests first see the whole park with every pin on. Begin Quest adds the
  // Guardian card over it; "Guardian stops only" is still one tap away on the map.
  Store.showAllCategories();
  Store.setJourneyMode(false);
  goVenueHome();
  hideThreshold();
  renderProgress();
  openMapHome({ fit: journeyMode ? 'quest' : 'park' });
}

function hideMapModal() {
  if (!dom.mapModal) return;
  // The Begin Quest card made room under the park. Once it goes, the park fills the screen.
  if (mapModalMode === 'beginGuide' && document.body.classList.contains('begin-frame')) setTimeout(() => frameWholePark(), 300);
  mapModalMode = null;
  mapModalStation = null;
  if (dom.mapModalGuardians) {
    dom.mapModalGuardians.hidden = true;
    dom.mapModalGuardians.innerHTML = '';
  }
  dom.mapModal.classList.remove('is-open', 'mapModal--hint');
  dom.mapModal.inert = true;
  document.body.classList.remove('map-modal-open');
  if (!currentPanel
    && !document.body.classList.contains('award-open')
    && !document.body.classList.contains('scanner-open')
    && !document.body.classList.contains('finale-open')) {
    setChromeInert(false);
  }
  setTimeout(() => {
    if (!dom.mapModal.classList.contains('is-open')) dom.mapModal.hidden = true;
  }, 280);
  restoreModalTrigger();
}

function renderBeginGuideGuardians() {
  if (!dom.mapModalGuardians) return;
  const guardians = Store.touchByType('guardian')
    .slice()
    .sort((a, b) => REALM_ORDER.indexOf(a.element) - REALM_ORDER.indexOf(b.element));
  if (!guardians.length) {
    dom.mapModalGuardians.hidden = true;
    dom.mapModalGuardians.innerHTML = '';
    return;
  }
  dom.mapModalGuardians.hidden = false;
  dom.mapModalGuardians.innerHTML = guardians.map((g) => {
    const realm = g.element || '';
    const name = g.title || realmLabel(realm) || t('Guardian');
    const elementName = realmLabel(realm);
    const done = g.complete ? ' is-done' : '';
    return `<button class="mapModal__guardian${done}" type="button" data-slug="${escapeHtml(g.slug)}" aria-label="${escapeHtml(name)}">
      <span class="mapModal__face mapModal__face--${escapeHtml(realm)}"><img src="${realmPfp(realm)}" alt=""></span>
      <span class="mapModal__guardianName">${escapeHtml(elementName || name)}</span>
    </button>`;
  }).join('');
}

function showMapModal({ mode, eyebrow, title, body, primary, ghost, placement }) {
  rememberModalTrigger();
  mapModalMode = mode;
  dom.mapModalEyebrow.textContent = t(eyebrow);
  dom.mapModalTitle.textContent = t(title);
  if (mode === 'beginGuide') renderBeginGuideGuardians();
  else if (dom.mapModalGuardians) {
    dom.mapModalGuardians.hidden = true;
    dom.mapModalGuardians.innerHTML = '';
  }
  dom.mapModalBody.textContent = t(body);
  dom.mapModalPrimary.textContent = t(primary);
  dom.mapModalGhost.textContent = ghost ? t(ghost) : '';
  dom.mapModalGhost.hidden = !ghost;
  dom.mapModal.hidden = false;
  dom.mapModal.inert = false;
  dom.mapModal.classList.toggle('mapModal--hint', placement === 'hint');
  document.body.classList.add('map-modal-open');
  setChromeInert(true);
  dom.mapModal.classList.add('is-open');
  requestAnimationFrame(() => {
    (dom.mapModalPrimary || focusables(dom.mapModal)[0])?.focus();
  });
}

function showChoiceModal() {
  showMapModal({
    mode: 'choice',
    eyebrow: 'Castle Quest',
    title: 'Where to first?',
    body: 'Wander the whole castle, or begin the quest and pick a Guardian challenge.',
    primary: 'Begin the quest',
    ghost: 'Explore the map',
  });
}

function showBeginStationModal(station) {
  mapModalStation = station;
  showMapModal({
    mode: 'begin',
    eyebrow: station.subtitle || t('Guardian'),
    title: station.title,
    body: t('Begin this shrine when you are ready.'),
    primary: t('Begin {name}', { name: station.title }),
    ghost: t('Stay on the map'),
  });
}

function showBeginGuide() {
  showMapModal({
    mode: 'beginGuide',
    placement: 'hint',
    eyebrow: 'Begin Quest',
    title: 'Pick a Guardian',
    body: 'Tap a Guardian above, or pick an element from the map, to meet them and play their challenge.',
    primary: 'Got it',
  });
}

function frameGuardians(attempt = 0) {
  const ids = Store.guardianPoiIds();
  const points = Store.state.pois.filter((poi) => ids.has(poi.id));
  ParkMap.invalidate?.();
  const size = ParkMap.getMap?.()?.getSize?.();
  if ((!size || size.y < 40) && attempt < 6) {
    setTimeout(() => frameGuardians(attempt + 1), 50);
    return;
  }
  const card = document.querySelector('.mapModal.is-open .mapModal__card');
  const insetBottom = card ? Math.ceil(card.getBoundingClientRect().height) + 28 : 0;
  ParkMap.fitToPoints(points, { insetBottom });
}

/** The whole park in view, above the card at the bottom when one is open. */
function frameWholePark(attempt = 0) {
  const size = ParkMap.getMap?.()?.getSize?.();
  if ((!size || size.y < 40) && attempt < 6) {
    setTimeout(() => frameWholePark(attempt + 1), 50);
    return;
  }
  const { width, height } = Store.state.map || {};
  if (!width || !height) {
    ParkMap.fit();
    return;
  }
  const card = document.querySelector('.mapModal.is-open .mapModal__card');
  const insetBottom = card ? Math.ceil(card.getBoundingClientRect().height) + 28 : 0;
  ParkMap.fitToPoints([{ x: 0, y: 0 }, { x: width, y: height }], { insetBottom });
}

function applyMapMode(on) {
  Store.setJourneyMode(on);
  renderMap();
  setTimeout(() => ParkMap.fit(), 80);
}

function handleMapModalPrimary() {
  if (mapModalMode === 'choice') {
    hideMapModal();
    applyMapMode(true);
    return;
  }
  if (mapModalMode === 'begin' && mapModalStation) {
    const slug = mapModalStation.slug;
    hideMapModal();
    goStation(slug);
    return;
  }
  if (mapModalMode === 'beginGuide') hideMapModal();
}

function handleMapModalGhost() {
  if (mapModalMode === 'choice') {
    hideMapModal();
    applyMapMode(false);
    return;
  }
  hideMapModal();
}

function openMapHome({ showChoice = false, fit = 'park' } = {}) {
  hideThreshold();
  if (!showChoice) hideMapModal();
  const quest = fit === 'guardians' || fit === 'quest';
  const frame = () => (fit === 'guardians' ? frameGuardians() : fit === 'quest' ? frameWholePark() : ParkMap.fit());
  document.body.classList.toggle('begin-frame', quest);
  clearStationView();
  openGuide();
  setTimeout(() => {
    ParkMap.invalidate?.();
    frame();
  }, 80);
  if (showChoice) showChoiceModal();
  if (quest) {
    setTimeout(() => {
      if (!document.body.classList.contains('guide-open')) return;
      showBeginGuide();
      frame();
    }, 420);
  }
}

function showGuardianQrLanding(station) {
  hideThreshold();
  markHistoryView(station.slug, 'map-begin');
  Store.state.path = Store.pathContext();
  clearStationView();
  openGuide();
  document.body.classList.remove('sheet-open');
  showBeginStationModal(station);
  setTimeout(() => {
    ParkMap.invalidate?.();
    if (station.poiId) ParkMap.focusOn(station.poiId, Store.state.pois, { zoom: 0.5, offsetY: 0.2 });
  }, 120);
}

function syncQuestFab() {
  const guideLabel = dom.guideToggle?.querySelector('span');
  if (guideLabel) guideLabel.textContent = t('Quest');
  dom.guideToggle?.setAttribute('aria-label', t('Open My Journey'));
  dom.guideToggle?.removeAttribute('aria-pressed');
}

function openGuide() {
  document.body.classList.add('guide-open');
  dom.guide.hidden = false;
  syncQuestFab();
  if (dom.headerMap) dom.headerMap.setAttribute('aria-pressed', 'true');
  ensureMap();
  setTimeout(() => ParkMap.invalidate?.(), 80);
}

function closeGuide({ force = false } = {}) {
  if (!force && mapModalMode === 'choice') return;
  if (force || mapModalMode === 'begin' || mapModalMode === 'beginGuide') hideMapModal();
  document.body.classList.remove('guide-open');
  document.body.classList.remove('sheet-open');
  dom.guide.hidden = true;
  syncQuestFab();
  if (dom.headerMap) dom.headerMap.setAttribute('aria-pressed', 'false');
}

function ensureMap() {
  if (mapReady) {
    renderMap();
    return;
  }
  ParkMap.init(document.getElementById('map'), Store.state.map, {
    onSelect: (poiId) => {
      if (!poiId) {
        document.body.classList.remove('sheet-open');
        return;
      }
      const touch = Store.touchForPoi(poiId);
      if (Store.state.journeyMode && touch?.type === 'guardian') {
        document.body.classList.remove('sheet-open');
        goStation(touch.slug);
        return;
      }
      const poi = Store.poiById(poiId);
      if (poi) openPoiSheet(poi);
    },
  });
  mapReady = true;
  renderMap();
  renderLegend();
}

function renderMap() {
  if (!mapReady) return;
  const guardians = Store.guardianPoiIds();
  const completed = Store.completedGuardianPoiIds();
  const glowing = new Set([...guardians].filter((id) => !completed.has(id)));
  const realmByPoi = {};
  const markByPoi = {};
  (Store.state.touchpoints || []).forEach((tp) => {
    if (!tp.poiId) return;
    if (tp.element) realmByPoi[tp.poiId] = tp.element;
    else if (STATION_ICON[tp.type]) markByPoi[tp.poiId] = tp.type;
  });
  ParkMap.render(Store.state.pois, {
    scanned: Store.scannedIds(),
    targets: Store.state.journeyMode ? guardians : Store.journeyPoiIds(),
    hidden: Store.state.hiddenCategories,
    journeyOnly: Store.state.journeyMode,
    journeyIds: guardians,
    // The Guardians' seals glow until they are met, on the full map as well as on the Guardian stops.
    completed,
    glowing,
    realmByPoi,
    markByPoi,
  });
  if (dom.journeyButton) {
    dom.journeyButton.setAttribute('aria-pressed', Store.state.journeyMode ? 'true' : 'false');
  }
}

function openPoiSheet(poi) {
  openPoi = poi;
  const touch = Store.touchForPoi(poi.id);
  dom.sheetBody.innerHTML = `
    <div>
      <p class="poi__eyebrow">${escapeHtml(categoryLabel(poi.category))}</p>
      <h2 class="poi__name">${escapeHtml(t(poi.name))}</h2>
      ${poi.blurb ? `<p class="poi__blurb">${escapeHtml(t(poi.blurb))}</p>` : ''}
      ${poi.description ? `<p class="poi__body">${escapeHtml(t(poi.description))}</p>` : ''}
      ${touch ? `<button class="textButton" data-go-station="${escapeHtml(touch.slug)}" type="button">${escapeHtml(t('Open {name}', { name: touch.title }))}</button>` : ''}
    </div>`;
  document.body.classList.add('sheet-open');
}

function categoryLabel(category) {
  const english = CATEGORY_LABELS[category] || String(category || '')
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
  return t(english);
}

function syncFilterChrome() {
  const hidden = Store.state.hiddenCategories?.size || 0;
  const filtering = hidden > 0;
  if (dom.filterButton) {
    dom.filterButton.classList.toggle('is-filtered', filtering);
    dom.filterButton.setAttribute(
      'aria-label',
      filtering ? t('Filter map ({count} hidden)', { count: hidden }) : t('Filter what the map shows')
    );
  }
  if (dom.legendHint) {
    dom.legendHint.textContent = filtering
      ? t(hidden === 1 ? '{count} category hidden' : '{count} categories hidden', { count: hidden })
      : t('All categories on');
    dom.legendHint.classList.toggle('is-filtered', filtering);
  }
}

function renderLegend() {
  const counts = {};
  Store.state.pois.forEach((poi) => {
    counts[poi.category] = (counts[poi.category] || 0) + 1;
  });
  const rows = Object.entries(counts).sort((a, b) => categoryLabel(a[0]).localeCompare(categoryLabel(b[0])));
  dom.legendRows.innerHTML = rows.map(([category, count]) => {
    const on = !Store.state.hiddenCategories.has(category);
    const label = categoryLabel(category);
    return `<button class="legend__row legend__row--${escapeHtml(category)}" data-category="${escapeHtml(category)}" aria-pressed="${on}" type="button">
      <span class="legend__gem" aria-hidden="true"></span>
      <span>${escapeHtml(label)}</span><span class="legend__count">${count}</span>
    </button>`;
  }).join('');
  syncFilterChrome();
}

function paintImagePick(root, { clearError = false } = {}) {
  if (!root) return;
  const need = Number(root.dataset.selectCount || 3);
  const count = selectedImages.size;
  root.querySelectorAll('[data-image-id]').forEach((btn) => {
    const on = selectedImages.has(btn.dataset.imageId);
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  const readout = root.querySelector('[data-pick-count]');
  if (readout) {
    readout.textContent = t('{count} of {need} selected', { count, need });
    readout.classList.toggle('is-ready', count === need);
  }
  if (clearError) clearChallengeIssue();
}

/* -------------------------------------------------------------------------- */
/* awards                                                                     */
/* -------------------------------------------------------------------------- */

function enqueueAward(award) {
  awardQueue.push(award);
  if (!awardShowing) showNextAward();
}

function showNextAward() {
  const next = awardQueue.shift();
  if (!next) { awardShowing = false; return; }
  awardShowing = true;
  rememberModalTrigger();
  document.body.classList.add('award-open');
  setChromeInert(true);
  dom.award.classList.toggle('is-final', Boolean(next.final));
  // An awakened element brings its Guardian onto the screen, and takes it over in its own way.
  const realm = REALM_META[next.realm] ? next.realm : '';
  if (realm) dom.award.dataset.realm = realm;
  else delete dom.award.dataset.realm;
  if (dom.awardHero) {
    if (realm) dom.awardHero.src = REALM_META[realm].character;
    else dom.awardHero.removeAttribute('src');
  }
  if (next.glyphUrl) {
    dom.awardGlyph.innerHTML = `<img src="${escapeHtml(next.glyphUrl)}" alt="">`;
  } else {
    dom.awardGlyph.textContent = next.glyph || '';
  }
  visibleAward = next;
  dom.awardKicker.textContent = t(next.kicker);
  dom.awardTitle.textContent = t(next.title);
  dom.awardMeta.textContent = t(next.meta);
  dom.awardDone.textContent = t(next.action || 'Keep exploring');
  const awakened = Store.realmsAwakened();
  dom.awardPips.innerHTML = Array.from({ length: 5 }, (_, i) =>
    `<span class="award__pip ${i < awakened ? 'is-on' : ''}"></span>`).join('');
  dom.award.hidden = false;
  requestAnimationFrame(() => {
    dom.award.classList.add('is-open');
    dom.awardDone?.focus();
    const calm = document.documentElement.classList.contains('cq-motion-flag')
      && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    if (realm && !calm) window.AwardFx?.play(dom.awardFx, realm, { hero: dom.awardHeroSpot, medal: dom.awardMedallion });
    if (realm && !calm) celebrateAward(realm);
  });
  // Each element hits differently: a crash, a quake, a roar, a gust, a shimmer.
  const BUZZ = { water: [30, 60, 120], earth: [80, 40, 80, 40, 160], fire: [40, 30, 200], air: [20, 20, 20, 20, 90], spirit: [25, 90, 25, 90, 25] };
  if (navigator.vibrate) navigator.vibrate(BUZZ[realm] || 45);
}

function dismissAward() {
  window.AwardFx?.stop();
  endAwardCelebration();
  dom.award.classList.remove('is-open');
  document.body.classList.remove('award-open');
  if (!currentPanel
    && !document.body.classList.contains('map-modal-open')
    && !document.body.classList.contains('scanner-open')
    && !document.body.classList.contains('finale-open')) {
    setChromeInert(false);
  }
  restoreModalTrigger();
  setTimeout(() => { dom.award.hidden = true; dom.awardHeroSpot?.classList.remove('is-live'); showNextAward(); }, 340);
}

function announceRune(root, message) {
  const status = root?.querySelector('[data-rune-status]');
  if (status) status.textContent = message;
}

function showRuneError(root, message, { retry = false } = {}) {
  const retryBtn = root?.querySelector('[data-rune-retry]');
  if (retryBtn) retryBtn.hidden = !retry;
  if (message) showChallengeIssue(root, message);
}

function placeRunePiece(piece, root) {
  if (!piece || !root || piece.classList.contains('is-placed')) return false;
  const altar = root.querySelector('[data-rune-altar]');
  if (!altar || altar.classList.contains('is-forged') || altar.classList.contains('is-submitting')) return false;
  if (piece.dataset.fits !== '1') {
    const station = Store.touchBySlug(root.dataset.station);
    const raw = Store.touchBySlugRaw?.(root.dataset.station);
    showChallengeIssue(root, t(raw?.challenge?.retry || station?.challenge?.retry || 'These shapes have not found each other yet.'));
    piece.classList.add('is-rejected');
    setTimeout(() => piece.classList.remove('is-rejected'), 450);
    announceRune(root, t('{piece} does not fit.', { piece: piece.querySelector('span')?.textContent || t('Piece') }));
    return false;
  }
  const label = piece.querySelector('span');
  piece.innerHTML = `${runeShapeSvg(piece.dataset.piece, 'full')}${label ? label.outerHTML : ''}`;
  piece.classList.add('is-placed');
  piece.setAttribute('aria-pressed', 'false');
  piece.setAttribute('aria-grabbed', 'false');
  altar.querySelector('[data-rune-set]').appendChild(piece);
  if (runeSelectedPiece === piece) runeSelectedPiece = null;
  const need = root.querySelectorAll('.runePiece[data-fits="1"]').length;
  const placed = [...altar.querySelectorAll('.runePiece.is-placed')];
  announceRune(root, t('{placed} of {need} pieces placed.', { placed: placed.length, need }));
  showRuneError(root, '');
  if (placed.length < need) return true;
  submitRuneArrangement(root);
  return true;
}

async function submitRuneArrangement(root) {
  const altar = root?.querySelector('[data-rune-altar]');
  if (!altar || altar.classList.contains('is-submitting')) return;
  const placed = [...altar.querySelectorAll('.runePiece.is-placed')];
  const need = root.querySelectorAll('.runePiece[data-fits="1"]').length;
  if (placed.length < need) return;
  altar.classList.add('is-forged', 'is-submitting');
  showRuneError(root, '');
  const ids = placed.map((node) => node.dataset.piece);
  const slug = root.dataset.station;
  const gen = viewGeneration;
  const result = await Store.completeStation(slug, { ids });
  if (gen !== viewGeneration) return;
  altar.classList.remove('is-submitting');
  if (result.status === 'error') {
    // Keep the solved arrangement for retry; do not treat UI forge as completion.
    altar.classList.remove('is-forged');
    const raw = Store.touchBySlugRaw?.(slug);
    const message = result.connection
      ? t('Could not reach the park. Your rune is still assembled — try again when you have signal.')
      : t(raw?.challenge?.retry
        || (result.error === 'bad_shapes'
          ? 'These shapes have not found each other yet.'
          : 'Not quite — try again.'));
    showRuneError(root, message, { retry: true });
    return;
  }
  await applyChallengeSuccess(slug, result);
}

async function applyChallengeSuccess(slug, result) {
  renderProgress();
  if (Store.state.path?.station === slug || document.querySelector(`[data-station="${slug}"]`)) {
    renderStation(slug);
  }
  renderMap();
  if (result.realmAwakened) {
    const meta = REALM_META[result.realmAwakened] || { label: result.realmAwakened, glyph: '✦' };
    const raw = Store.touchBySlugRaw?.(slug);
    enqueueAward({
      realm: result.realmAwakened,
      glyph: meta.glyph,
      glyphUrl: realmIcon(result.realmAwakened),
      kicker: 'Element Awakened',
      title: meta.label,
      meta: raw?.challenge?.success || `${Store.realmsAwakened()} / 5`,
      action: 'Keep exploring',
    });
  } else if (result.status === 'repeat') {
    toast(t('Already recorded.'));
  } else {
    toast(t('Saved.'), { warm: true });
  }
}

async function handleStationChallenge(slug, answer) {
  const gen = viewGeneration;
  const pathSlug = Store.state.path?.station;
  const result = await Store.completeStation(slug, answer);
  // Always keep server progress in memory/snapshot; only repaint if still on this station.
  if (gen !== viewGeneration && pathSlug !== slug) return result;
  if (result.status === 'error') {
    if (gen !== viewGeneration) return result;
    const raw = Store.touchBySlugRaw?.(slug);
    const messages = {
      bad_code: 'That word isn’t right. Try again.',
      bad_images: 'Not those three — look again at the ice.',
      bad_sequence: 'Not that order. Watch once more.',
      bad_shapes: 'These shapes have not found each other yet.',
      no_spirit_challenge: 'Get your button sequence first, then try again.',
    };
    const message = result.connection
      ? t('Could not reach the park. Check your signal and try again.')
      : t(raw?.challenge?.retry || messages[result.error] || 'Not quite — try again.');
    showChallengeIssue(challengeRootForSlug(slug), message);
    return result;
  }
  if (gen !== viewGeneration && Store.state.path?.station !== slug) {
    renderProgress();
    return result;
  }
  await applyChallengeSuccess(slug, result);
  return result;
}

function normalizeScanInput(raw) {
  if (raw && typeof raw === 'object' && raw.kind) return raw;
  if (window.GuestSupport?.parseScanPayload) return window.GuestSupport.parseScanPayload(raw);
  if (window.Scanner?.parsePayload) return window.Scanner.parsePayload(raw);
  return { kind: 'amenity', code: String(raw || '').trim().toUpperCase() };
}

async function handleCode(raw) {
  const payload = normalizeScanInput(raw);
  Scanner.close();
  if (payload.kind === 'invalid') return toast(t('Enter a station link or the printed code.'));
  if (payload.kind === 'station') {
    const venue = Store.state.adventure?.venueCode || Store.state.path.venueCode;
    if (venue && payload.venue && payload.venue !== venue) {
      toast(t('That code is for {venue}, not this park.', { venue: payload.venue.toUpperCase() }));
      return;
    }
    if (isHeartSlug(payload.slug)) pendingHeartMethod = 'qr';
    goStation(payload.slug);
    return;
  }
  const result = await Store.scan(payload.code);
  if (result.status === 'unknown') return toast(t('That code isn’t one of ours.'));
  if (result.status === 'invalid') return toast(t('Enter the printed code.'));
  if (result.status === 'queued') return toast(t('Saved until you have signal.'), { warm: true });
  if (result.poi) {
    ensureMap();
    openGuide();
    openPoiSheet(result.poi);
    const touch = Store.touchForPoi(result.poi.id);
    if (touch) toast(t('{name} — open the quest station if you like.', { name: t(result.poi.name) }));
  }
}

async function reportQueueFlush(result) {
  if (!result) return;
  const synced = result.synced?.length || 0;
  const failed = result.failed?.length || 0;
  const pending = result.pending?.length || 0;
  if (!synced && !failed && !pending) return;
  if (synced && !pending && !failed) toast(synced === 1 ? t('Saved scan synced.') : t('{count} saved scans synced.', { count: synced }), { warm: true });
  else if (failed && !pending) toast(failed === 1 ? t('One saved code was not recognized.') : t('{count} saved codes were not recognized.', { count: failed }));
  else if (pending) toast(t('Still saving scans until signal returns.'), { warm: true });
}

/* -------------------------------------------------------------------------- */
/* routing                                                                    */
/* -------------------------------------------------------------------------- */

async function route() {
  bumpViewGeneration();
  Store.state.path = Store.pathContext();
  const slug = Store.state.path.station;
  const live = Store.hasLiveSession();

  if (!live || wantsWelcomePreview() || slug === 'threshold') {
    if (!live && slug && slug !== 'threshold') Store.setIntendedStation(slug);
    hideMapModal();
    closePanels();
    closeGuide({ force: true });
    showThreshold();
    return;
  }

  hideThreshold();

  if (!slug) {
    Store.setIntendedStation(null);
    openMapHome();
    return;
  }

  const station = Store.touchBySlug(slug);
  if (station?.type === 'guardian' && !station.complete) {
    // Direct QR / fresh station URL → begin modal. History/reload after Begin
    // restores the shrine (and last Meet/Discover/Play section when known).
    if (history.state?.view === 'shrine' && history.state?.station === slug) {
      shrineFocus = history.state.focus || rememberedShrineFocus(slug) || shrineFocus;
      await openStation(slug);
      return;
    }
    showGuardianQrLanding(station);
    return;
  }

  await openStation(slug);
}

/* -------------------------------------------------------------------------- */
/* wiring                                                                     */
/* -------------------------------------------------------------------------- */

function bindFunButtons() {
  const skip = (btn) =>
    !btn || btn.disabled || btn.closest('.leaflet-container') || btn.classList.contains('landing__realm')
    || btn.classList.contains('jRing__pal') || btn.classList.contains('throneHero__face');

  const spark = (btn, event) => {
    if (btn.classList.contains('sheet__grip')) return;
    const pos = window.getComputedStyle(btn).position;
    if (pos === 'static') btn.classList.add('is-fun');
    const rect = btn.getBoundingClientRect();
    const x = (event.clientX || rect.left + rect.width / 2) - rect.left;
    const y = (event.clientY || rect.top + rect.height / 2) - rect.top;
    const burst = document.createElement('span');
    burst.className = 'btnBurst';
    burst.setAttribute('aria-hidden', 'true');
    burst.style.setProperty('--x', `${x}px`);
    burst.style.setProperty('--y', `${y}px`);
    burst.innerHTML = '<i></i><i></i><i></i><i></i><i></i><i></i>';
    btn.appendChild(burst);
    window.setTimeout(() => burst.remove(), 560);
  };

  document.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const btn = event.target.closest('button');
    if (skip(btn)) return;
    btn.classList.add('is-pressed');
    spark(btn, event);
  });

  const release = () => {
    document.querySelectorAll('button.is-pressed').forEach((btn) => {
      btn.classList.remove('is-pressed');
      btn.classList.remove('is-pop');
      void btn.offsetWidth;
      btn.classList.add('is-pop');
    });
  };
  document.addEventListener('pointerup', release);
  document.addEventListener('pointercancel', release);
  document.addEventListener('animationend', (event) => {
    if (event.animationName === 'btnPop') event.target.classList.remove('is-pop');
  });
}

function paintSequence(root) {
  if (!root) return;
  const slots = root.querySelectorAll('[data-seq-slot]');
  if (slots.length) {
    const buttons = [...root.querySelectorAll('[data-seq], [data-spirit-color]')];
    const challenge = Store.touchBySlug(root.dataset.station)?.challenge || {};
    slots.forEach((slot, index) => {
      const id = sequenceBuffer[index];
      slot.classList.toggle('is-filled', Boolean(id));
      slot.replaceChildren();
      if (!id) {
        const dot = document.createElement('span');
        dot.className = 'seqSlot__dot';
        slot.appendChild(dot);
        return;
      }
      const source = buttons.find((btn) => (btn.dataset.seq || btn.dataset.spiritColor) === id);
      const img = source?.querySelector('img');
      if (img) {
        const clone = img.cloneNode(true);
        clone.alt = '';
        slot.appendChild(clone);
        return;
      }
      if (root.dataset.challengeType === 'button_lantern') {
        const meta = spiritColorMeta(challenge, id);
        slot.insertAdjacentHTML('beforeend', spiritChipHtml(meta));
        return;
      }
      const mark = document.createElement('span');
      mark.className = 'seqSlot__dot';
      slot.appendChild(mark);
    });
    return;
  }
  const readout = root.querySelector('[data-seq-readout]');
  if (!readout) return;
  readout.textContent = sequenceBuffer.length
    ? sequenceBuffer.map((id) => realmLabel(id)).join(' → ')
    : t('Tap the sequence');
}

function wire() {
  bindFunButtons();
  initLandingScene();
  document.addEventListener('wheel', blockShrineUserScroll, { passive: false });
  document.addEventListener('touchmove', blockShrineUserScroll, { passive: false });
  document.addEventListener('touchstart', onShrineTouchStart, { passive: true });
  window.addEventListener('scroll', onShrineWindowScroll, { passive: true });
  document.addEventListener('focusin', onShrineKeyboardShift);
  document.addEventListener('focusout', onShrineKeyboardShift);
  window.visualViewport?.addEventListener('resize', onShrineKeyboardShift);
  dom.progressButton.addEventListener('click', openJourney);
  dom.logoHome?.addEventListener('click', goStartHero);
  // Map chip toggles the park map. Quest FAB opens My Journey.
  // Welcome hero is only via the Castle Quest logo or a Threshold QR.
  const toggleMap = () => {
    if (mapModalMode === 'choice') return;
    if (document.body.classList.contains('guide-open')) {
      closeGuide();
      return;
    }
    openGuide();
    // Back from a shrine: the whole park in full frame, unless the guest had zoomed in on a spot.
    setTimeout(() => ParkMap.fullFrameUnlessZoomedIn?.(), 90);
  };
  dom.guideToggle.addEventListener('click', openJourney);
  if (dom.headerMap) dom.headerMap.addEventListener('click', toggleMap);

  dom.landingLeadOk?.addEventListener('click', dismissLandingLead);
  dom.thresholdStart.addEventListener('click', () => enterFromLanding({ journeyMode: true }));
  dom.landingMap?.addEventListener('click', () => enterFromLanding({ journeyMode: false }));
  dom.landingPartySize?.addEventListener('input', () => {
    if (readPartySize()) clearPartyReminder();
  });
  dom.landingRealms?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-realm]');
    if (!btn) return;
    landTalk(btn.dataset.realm);
  });
  dom.landingRealms?.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'mouse') return;
    const btn = event.target.closest('[data-realm]');
    if (!btn || btn.classList.contains('is-talking')) return;
    landTalk(btn.dataset.realm);
  }, true);

  dom.mapModalPrimary.addEventListener('click', handleMapModalPrimary);
  dom.mapModalGhost.addEventListener('click', handleMapModalGhost);
  dom.mapModalGuardians?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-slug]');
    if (!btn || mapModalMode !== 'beginGuide') return;
    goStation(btn.dataset.slug);
  });
  dom.mapModal.addEventListener('click', (event) => {
    if (event.target !== dom.mapModal) return;
    if (mapModalMode === 'begin' || mapModalMode === 'beginGuide') hideMapModal();
  });

  dom.sheetGrip.addEventListener('click', () => document.body.classList.remove('sheet-open'));
  dom.recenter.addEventListener('click', () => {
    const framed = document.body.classList.contains('begin-frame');
    document.body.classList.remove('begin-frame');
    const refit = () => {
      ParkMap.invalidate?.();
      ParkMap.fit();
      toast(t('Whole park in view'));
    };
    if (framed) setTimeout(refit, 40);
    else refit();
  });
  dom.journeyButton.addEventListener('click', () => {
    const on = Store.toggleJourneyMode();
    renderMap();
    toast(on ? t('Guardian stops only') : t('Full park map'));
  });
  const closeLegend = () => {
    if (!dom.legend) return;
    dom.legend.hidden = true;
    dom.filterButton?.setAttribute('aria-expanded', 'false');
  };
  const openLegend = () => {
    if (!dom.legend) return;
    renderLegend();
    dom.legend.hidden = false;
    dom.filterButton?.setAttribute('aria-expanded', 'true');
  };
  dom.filterButton.addEventListener('click', () => {
    if (dom.legend.hidden) openLegend();
    else closeLegend();
  });
  el('legendClose')?.addEventListener('click', () => {
    closeLegend();
    dom.filterButton?.focus();
  });
  dom.legendRows.addEventListener('click', (event) => {
    const button = event.target.closest('[data-category]');
    if (!button) return;
    Store.toggleCategory(button.dataset.category);
    renderLegend();
    renderMap();
  });
  dom.scanFab.addEventListener('click', () => {
    rememberModalTrigger();
    document.body.classList.add('scanner-open');
    setChromeInert(true);
    Scanner.open(async (payload) => {
      releaseScannerChrome();
      restoreModalTrigger();
      await handleCode(payload);
    }, {
      // Closed without scanning: the page behind must come back to life too.
      onDismiss: () => {
        releaseScannerChrome();
        restoreModalTrigger();
      },
    });
  });
  dom.awardDone.addEventListener('click', () => {
    const goJourney = !dom.award.classList.contains('is-final');
    dismissAward();
    if (goJourney) openJourney();
  });
  document.querySelectorAll('[data-close-panel]').forEach((button) => {
    button.addEventListener('click', closePanels);
  });

  document.addEventListener('click', (event) => {
    const listen = event.target.closest('[data-listen]');
    if (listen) {
      playStory(listen);
      return;
    }
    const shrineBtn = event.target.closest('[data-shrine-focus]');
    if (shrineBtn) {
      setShrineFocus(shrineBtn.dataset.shrineFocus);
      return;
    }
    if (
      shrineFocus
      && document.body.classList.contains('shrine-fixed')
      && event.target.closest('.shrine')
      && !event.target.closest('.shrinePanel, .shrineGate, .topbar, button, a, input, textarea, select, label')
    ) {
      setShrineFocus(shrineFocus);
      return;
    }
    const mapGo = event.target.closest('[data-journey-map]');
    if (mapGo) {
      showStationOnMap(mapGo.dataset.journeyMap);
      return;
    }
    const go = event.target.closest('[data-go-station]');
    if (go && go.dataset.kind === 'heart' && isHeartSlug(go.dataset.goStation) && throneScanWanted()) {
      openThroneScanner();
      return;
    }
    if (go) {
      closePanels();
      closeGuide();
      goStation(go.dataset.goStation);
      return;
    }
    if (event.target.closest('[data-open-journey]')) { openJourney(); return; }
    if (event.target.closest('[data-throne-scan]')) { openThroneScanner(); return; }
    const pick = event.target.closest('[data-hub-pick]');
    if (pick) {
      hubSelect(pick.dataset.realm);
      return;
    }
    const play = event.target.closest('[data-open-game]');
    if (play) { openGame(play.dataset.openGame); return; }
    if (event.target.closest('[data-show-reward]')) { showReward(); return; }
    if (event.target.closest('[data-close-finale]')) { hideFinale(); return; }

    const image = event.target.closest('[data-image-id]');
    if (image) {
      const root = image.closest('[data-station]');
      const need = Number(root?.dataset.selectCount || 3);
      const id = image.dataset.imageId;
      if (selectedImages.has(id)) {
        selectedImages.delete(id);
        paintImagePick(root, { clearError: true });
      } else if (selectedImages.size >= need) {
        showChallengeIssue(root, 'You already chose three. Deselect one to change.');
        paintImagePick(root);
      } else {
        selectedImages.add(id);
        paintImagePick(root, { clearError: true });
      }
      return;
    }
    if (event.target.closest('[data-image-submit]')) {
      const root = event.target.closest('[data-station]');
      const need = Number(root?.dataset.selectCount || 3);
      if (selectedImages.size !== need) {
        showChallengeIssue(root, need === 3 ? 'Choose three images' : `Choose ${need} images`);
        paintImagePick(root);
        return;
      }
      paintImagePick(root, { clearError: true });
      handleStationChallenge(root.dataset.station, { ids: [...selectedImages] });
      return;
    }
    if (event.target.closest('[data-spirit-assign]')) {
      ensureSpiritAssignment({ forceRender: true });
      return;
    }
    if (event.target.closest('[data-spirit-continue]')) {
      const root = event.target.closest('[data-station]');
      sequenceBuffer = [];
      paintSpiritSequence(root);
      setSpiritStep(root, 'enter');
      return;
    }
    if (event.target.closest('[data-spirit-replay]') || event.target.closest('[data-spirit-close]')) {
      const root = event.target.closest('[data-station]');
      quietShrineScroll(900);
      setSpiritStep(root, 'press');
      return;
    }
    if (event.target.classList?.contains('spiritModal')) {
      // Tap on the dim backdrop outside the sheet closes it.
      quietShrineScroll(900);
      setSpiritStep(event.target.closest('[data-station]'), 'press');
      return;
    }
    if (event.target.closest('[data-spirit-undo]')) {
      const root = event.target.closest('[data-station]');
      sequenceBuffer.pop();
      clearChallengeIssue();
      paintSpiritSequence(root);
      return;
    }
    const spiritColor = event.target.closest('[data-spirit-color]');
    if (spiritColor) {
      const root = spiritColor.closest('[data-station]');
      const len = Number(root.dataset.seqLen || 4);
      if (sequenceBuffer.length >= len) return;
      sequenceBuffer.push(spiritColor.dataset.spiritColor);
      clearChallengeIssue();
      paintSpiritSequence(root);
      return;
    }
    const seq = event.target.closest('[data-seq]');
    if (seq) {
      const root = seq.closest('[data-station]');
      const len = Number(root.dataset.seqLen || 5);
      if (sequenceBuffer.length >= len) return;
      sequenceBuffer.push(seq.dataset.seq);
      clearChallengeIssue();
      paintSequence(root);
      if (!root.querySelector('[data-seq-submit]') && sequenceBuffer.length >= len) {
        const answer = { sequence: [...sequenceBuffer] };
        sequenceBuffer = [];
        handleStationChallenge(root.dataset.station, answer);
      }
      return;
    }
    if (event.target.closest('[data-seq-clear]')) {
      const root = event.target.closest('[data-station]');
      sequenceBuffer = [];
      clearChallengeIssue();
      if (root?.dataset.challengeType === 'button_lantern') paintSpiritSequence(root);
      else paintSequence(root);
      return;
    }
    if (event.target.closest('[data-seq-submit]')) {
      const root = event.target.closest('[data-station]');
      const len = Number(root.dataset.seqLen || 5);
      if (sequenceBuffer.length < len) {
        showChallengeIssue(root, root?.dataset.challengeType === 'button_lantern'
          ? 'Enter the full lantern sequence first.'
          : 'Tap the full sequence first.');
        return;
      }
      clearChallengeIssue();
      const answer = { sequence: [...sequenceBuffer] };
      if (root.dataset.challengeType === 'button_lantern') {
        answer.challengeId = root.dataset.spiritId
          || Store.state.session?.spiritChallengeId
          || Store.state.session?.spiritChallenge?.challengeId;
      }
      sequenceBuffer = [];
      if (root.dataset.challengeType === 'button_lantern') paintSpiritSequence(root);
      else paintSequence(root);
      handleStationChallenge(root.dataset.station, answer);
      return;
    }
    if (event.target.closest('[data-challenge-submit]')) {
      const root = event.target.closest('[data-station]');
      const code = root.querySelector('[data-challenge-code]')?.value;
      if (!String(code || '').trim()) {
        showChallengeIssue(root, 'Enter the word first.');
        return;
      }
      clearChallengeIssue();
      handleStationChallenge(root.dataset.station, { code });
      return;
    }
    if (event.target.closest('[data-quiz-choice]')) {
      const root = event.target.closest('[data-station]');
      const station = Store.touchBySlug(root.dataset.station);
      const step = Number(root.dataset.quizStep || 0);
      const card = root.querySelector('[data-quiz-card]');
      // Reveal swaps tall choice list for shorter fact card — quiet before
      // layout so upward scroll does not close Play.
      quietShrineScroll(640);
      if (card) card.innerHTML = quizCardHtml(station, step, Number(event.target.closest('[data-quiz-choice]').dataset.quizChoice));
      return;
    }
    if (event.target.closest('[data-quiz-next]')) {
      const root = event.target.closest('[data-station]');
      const station = Store.touchBySlug(root.dataset.station);
      const questions = station?.challenge?.questions || [];
      const step = Number(root.dataset.quizStep || 0) + 1;
      if (step >= questions.length) {
        handleStationChallenge(root.dataset.station, { done: true });
        return;
      }
      quietShrineScroll(640);
      root.dataset.quizStep = String(step);
      const card = root.querySelector('[data-quiz-card]');
      if (card) card.innerHTML = quizCardHtml(station, step, null);
      return;
    }
    if (event.target.closest('[data-quiz-skip]')) {
      // Skipping leaves the quiz for the park map. The monument stays optional, quiz or no quiz.
      goVenueHome();
      openMapHome();
      toast(t('The quiz is optional. It does not change your quest.'));
      return;
    }
    if (event.target.closest('[data-rune-retry]')) {
      const root = event.target.closest('[data-station]');
      submitRuneArrangement(root);
      return;
    }
  });

  function clearRuneSelection(root) {
    root?.querySelectorAll('.runePiece[aria-pressed="true"]').forEach((node) => {
      node.setAttribute('aria-pressed', 'false');
      node.setAttribute('aria-grabbed', 'false');
    });
    runeSelectedPiece = null;
  }

  function selectRunePiece(piece, root) {
    if (!piece || piece.classList.contains('is-placed')) return;
    if (piece.closest('.runeAltar.is-forged, .runeAltar.is-submitting')) return;
    clearRuneSelection(root);
    runeSelectedPiece = piece;
    piece.setAttribute('aria-pressed', 'true');
    piece.setAttribute('aria-grabbed', 'true');
    const label = piece.querySelector('span')?.textContent || t('Piece');
    announceRune(root, t('{piece} selected. Activate the rune to place it.', { piece: label }));
  }

  let runeDrag = null;
  const releaseRunePiece = (piece) => {
    piece.classList.remove('is-dragging');
    piece.style.zIndex = '';
    piece.style.transform = '';
  };
  document.addEventListener('pointerdown', (event) => {
    const piece = event.target.closest('.runePiece');
    if (!piece || piece.classList.contains('is-placed')) return;
    if (piece.closest('.runeAltar.is-forged, .runeAltar.is-submitting')) return;
    // Keyboard / switch users get click-to-select; pointer drag remains for touch.
    if (event.pointerType === 'mouse' && !event.shiftKey) {
      // Still allow drag for mouse; selection is also updated for click-without-move.
    }
    event.preventDefault();
    try { piece.setPointerCapture?.(event.pointerId); } catch { /* synthetic drags have no capture */ }
    runeDrag = {
      piece,
      pointerId: event.pointerId,
      root: piece.closest('[data-station]'),
      cx: event.clientX,
      cy: event.clientY,
      moved: false,
    };
    piece.classList.add('is-dragging');
    piece.style.zIndex = '40';
  });
  document.addEventListener('pointermove', (event) => {
    if (!runeDrag || event.pointerId !== runeDrag.pointerId) return;
    event.preventDefault();
    const dx = event.clientX - runeDrag.cx;
    const dy = event.clientY - runeDrag.cy;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) runeDrag.moved = true;
    runeDrag.piece.style.transform = `translate(${dx}px, ${dy}px)`;
  });
  const finishRuneDrag = (event) => {
    if (!runeDrag || event.pointerId !== runeDrag.pointerId) return;
    const { piece, root, moved } = runeDrag;
    runeDrag = null;
    releaseRunePiece(piece);
    if (event.type === 'pointercancel') return;
    const altar = root?.querySelector('[data-rune-altar]');
    if (!altar || altar.classList.contains('is-forged') || altar.classList.contains('is-submitting')) return;
    if (!moved) {
      // Tap / click without drag → select for keyboard or second-tap place.
      selectRunePiece(piece, root);
      return;
    }
    const rect = altar.getBoundingClientRect();
    const inside = event.clientX >= rect.left && event.clientX <= rect.right
      && event.clientY >= rect.top && event.clientY <= rect.bottom;
    if (!inside) return;
    placeRunePiece(piece, root);
  };
  document.addEventListener('pointerup', finishRuneDrag);
  document.addEventListener('pointercancel', finishRuneDrag);

  document.addEventListener('click', (event) => {
    const altar = event.target.closest('[data-rune-altar]');
    if (!altar) return;
    const root = altar.closest('[data-station]');
    if (!root || !runeSelectedPiece || runeSelectedPiece.closest('[data-station]') !== root) return;
    placeRunePiece(runeSelectedPiece, root);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && spiritModalOpen()) {
      const modal = document.querySelector('.spiritModal:not([hidden])');
      setSpiritStep(modal.closest('[data-station]'), 'press');
      return;
    }
    const altar = event.target.closest?.('[data-rune-altar]');
    if (altar && (event.key === 'Enter' || event.key === ' ')) {
      const root = altar.closest('[data-station]');
      if (runeSelectedPiece && runeSelectedPiece.closest('[data-station]') === root) {
        event.preventDefault();
        placeRunePiece(runeSelectedPiece, root);
      }
      return;
    }
    const piece = event.target.closest?.('.runePiece');
    if (piece && (event.key === 'Enter' || event.key === ' ')) {
      const root = piece.closest('[data-station]');
      event.preventDefault();
      if (runeSelectedPiece === piece) {
        // Second activation places onto the rune when already selected.
        placeRunePiece(piece, root);
      } else {
        selectRunePiece(piece, root);
      }
    }
  });

  document.addEventListener('input', (event) => {
    if (!event.target.closest?.('[data-challenge-code]')) return;
    clearChallengeIssue();
  });

  document.addEventListener('submit', (event) => {
    if (event.target.id !== 'keepersForm') return;
    event.preventDefault();
    submitKeepers(event.target);
  });

  window.addEventListener('popstate', route);
  // An owner reset everyone's progress while this page was open.
  let sessionGoneHandled = false;
  window.addEventListener('quest-session-gone', async () => {
    if (sessionGoneHandled) return;
    sessionGoneHandled = true;
    const done = await Store.reconcile();
    sessionGoneHandled = false;
    if (!done?.ok) return;
    throneRevealPlayed = false;
    closePanels();
    hideFinale();
    toast(t('Your quest was reset. Begin again when you’re ready.'), { warm: true });
    await route();
  });
  window.addEventListener('pagehide', stopStoryAudio);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Tab') {
      if (Scanner.isOpen()) trapModalFocus(event, dom.scanner || document.getElementById('scanner'));
      else if (!dom.award.hidden) trapModalFocus(event, dom.award);
      else if (!dom.finale.hidden) trapModalFocus(event, dom.finale);
      else if (mapModalMode) trapModalFocus(event, dom.mapModal);
      else if (currentPanel === 'journey') trapModalFocus(event, dom.journeyPanel);
      else if (currentPanel === 'passport') trapModalFocus(event, dom.passportPanel);
      return;
    }
    if (event.key !== 'Escape') return;
    if (Scanner.isOpen()) {
      Scanner.dismiss();
      document.body.classList.remove('scanner-open');
      if (!currentPanel
        && !document.body.classList.contains('map-modal-open')
        && !document.body.classList.contains('award-open')
        && !document.body.classList.contains('finale-open')) {
        setChromeInert(false);
      }
      restoreModalTrigger();
    } else if (!dom.award.hidden) dismissAward();
    else if (!dom.finale.hidden) hideFinale();
    else if (mapModalMode === 'choice') return;
    else if (mapModalMode === 'begin' || mapModalMode === 'beginGuide') hideMapModal();
    else if (currentPanel) closePanels();
    else if (dom.legend && !dom.legend.hidden) {
      dom.legend.hidden = true;
      dom.filterButton?.setAttribute('aria-expanded', 'false');
      dom.filterButton?.focus();
    }
    else if (document.body.classList.contains('guide-open')) closeGuide();
  });
}

function consumePendingScanDeepLink() {
  const params = new URLSearchParams(location.search);
  const fromQuery = params.get('scan');
  const fromHash = window.GuestSupport?.legacyHashScan?.(location.hash)
    || (location.hash.match(/^#\/?scan\/([A-Za-z0-9-]+)/i) || [])[1];
  const code = (fromQuery || fromHash || '').toUpperCase();
  if (!code) return null;
  params.delete('scan');
  const q = params.toString();
  history.replaceState(history.state, '', `${location.pathname}${q ? `?${q}` : ''}`);
  return { kind: 'amenity', code };
}

function applyLanguage() {
  if (window.Lang) Lang.applyStatic();
  const park = Store.state?.park || {};
  if (dom.parkLocation) dom.parkLocation.textContent = t(park.locationName || park.name || '');
  if (dom.landingPlace) dom.landingPlace.textContent = t(park.locationName || park.name || 'Ice Castles');
  document.title = `Castle Quest — ${t(park.name || 'Ice Castles')}`;
  renderProgress();
  const journeySay = hubRoot()?.querySelector('.journeyHead__talk.is-on .journeyHead__say');
  if (journeyFact && journeySay) journeySay.textContent = t(journeyFact.text);
  if (landingFact && dom.landingBubbleText && dom.landingTalk && !dom.landingTalk.hidden) {
    dom.landingBubbleText.textContent = t(landingFact.text);
    fitLandingBubbleText();
  }
  if (dom.landingPartyHint) {
    const raw = String(dom.landingPartySize?.value || '').trim();
    dom.landingPartyHint.textContent = dom.landingPartyHint.classList.contains('is-on') && raw && !readPartySize()
      ? t('Enter a party size from 1 to 20.')
      : t('Enter your party size to continue.');
  }
  syncQuestFab();
  if (shrineSlug) renderStation(shrineSlug);
  if (document.body.classList.contains('guide-open')) renderLegend();
  if (currentPanel === 'passport') renderPassport();
  if (mapModalMode === 'choice') showChoiceModal();
  else if (mapModalMode === 'begin' && mapModalStation) {
    showBeginStationModal(Store.touchBySlug(mapModalStation.slug) || mapModalStation);
  } else if (mapModalMode === 'beginGuide') showBeginGuide();
  if (openPoi && document.body.classList.contains('sheet-open')) openPoiSheet(openPoi);
  if (!dom.finale.hidden && finaleKind === 'reveal') openThroneReveal();
  else if (!dom.finale.hidden && finaleKind === 'staff') showFinale();
  if (!dom.award.hidden && visibleAward) {
    dom.awardKicker.textContent = t(visibleAward.kicker);
    dom.awardTitle.textContent = t(visibleAward.title);
    dom.awardMeta.textContent = t(visibleAward.meta);
    dom.awardDone.textContent = t(visibleAward.action || 'Keep exploring');
  }
  window.Scanner?.syncHint?.();
}

if (window.Lang) Lang.onChange(() => applyLanguage());

async function boot() {
  wire();
  try {
    await Store.load();
  } catch {
    dom.splash.innerHTML = `<div class="empty"><h3 class="empty__title">${escapeHtml(t('Can’t reach Castle Quest'))}</h3><p class="empty__body">${escapeHtml(t('Check your connection and reload.'))}</p></div>`;
    return;
  }

  const park = Store.state.park || {};
  const adventure = Store.state.adventure || {};
  if (dom.parkName) dom.parkName.textContent = 'Castle Quest';
  dom.parkLocation.textContent = t(park.locationName || park.name || '');
  document.title = `Castle Quest — ${t(park.name || 'Ice Castles')}`;
  if (adventure.venueCode && !Store.state.path.venueCode) {
    history.replaceState(null, '', `${Store.stationPath(Store.state.path.station)}${location.search}${location.hash || ''}`);
    Store.state.path = Store.pathContext();
  }

  if (window.Lang) Lang.useVenue(adventure.venueCode || Store.state.path.venueCode, { notify: false });
  renderProgress();
  await route();

  if (Store.state.online) {
    try {
      const flushed = await Store.flushQueue();
      await reportQueueFlush(flushed);
    } catch { /* keep queued */ }
  }

  const pendingScan = consumePendingScanDeepLink();
  if (pendingScan) {
    await handleCode(pendingScan);
  }

  if (Store.state.session?.winterKeeper && Store.state.path.station === 'heart') {
    showFinale();
  }

  dom.splash.classList.add('is-gone');
  setTimeout(() => { dom.splash.hidden = true; }, 520);

  watchForAppUpdates();
}

async function clearAppCaches() {
  if (!('caches' in window)) return;
  const keys = await caches.keys();
  await Promise.all(keys.map((key) => caches.delete(key)));
}

async function reloadForFreshBuild() {
  if (window.__CQ_RELOADING__) return;
  window.__CQ_RELOADING__ = true;
  try { await clearAppCaches(); } catch { /* still reload */ }
  location.reload();
}

function watchForAppUpdates() {
  const build = window.__CQ_BUILD__;
  const checkVersion = async () => {
    if (!build || window.__CQ_RELOADING__) return;
    try {
      const res = await fetch(`/api/version?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data.build && data.build !== build) await reloadForFreshBuild();
    } catch { /* offline — keep the cached shell */ }
  };

  if ('serviceWorker' in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // First install claims the page; only reload when a *new* worker takes over.
      if (!hadController) return;
      reloadForFreshBuild();
    });
    navigator.serviceWorker.register('/sw.js').then((reg) => {
      const ping = () => { reg.update().catch(() => {}); };
      ping();
      setInterval(ping, 60_000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') ping();
      });
    }).catch(() => {});
  }

  checkVersion();
  setInterval(checkVersion, 60_000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkVersion();
  });
  window.addEventListener('online', checkVersion);
}

boot();
