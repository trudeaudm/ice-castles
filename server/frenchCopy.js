/**
 * The French a Montreal guest reads for a story.
 *
 * Stories stay in the database in English. The guest site overlays French from
 * public/js/i18n.js at display time, keyed by the exact English text. This loads
 * that same file, so the French a recording reads is the French guests see.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const FILE = path.join(__dirname, '..', 'public', 'js', 'i18n.js');
let cached = null;

function loadLang() {
  const stat = fs.statSync(FILE);
  if (cached && cached.mtimeMs === stat.mtimeMs) return cached.lang;
  const noop = () => {};
  const node = { setAttribute: noop, classList: { toggle: noop }, querySelectorAll: () => [] };
  const sandbox = {
    window: {},
    document: {
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      documentElement: { ...node, lang: '' },
    },
    // Montreal, with French chosen: the guest site's default there.
    localStorage: { getItem: () => 'fr', setItem: noop },
    location: { pathname: '/mtl' },
  };
  vm.runInNewContext(fs.readFileSync(FILE, 'utf8'), sandbox, { filename: FILE });
  const lang = sandbox.window.Lang;
  cached = { mtimeMs: stat.mtimeMs, lang };
  return lang;
}

/** French for an English story, or null when the translation list has none. */
function frenchFor(english) {
  const source = String(english || '');
  if (!source.trim()) return null;
  const lang = loadLang();
  if (!lang || !lang.covers(source)) return null;
  return lang.t(source);
}

module.exports = { frenchFor };
