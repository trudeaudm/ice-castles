/**
 * The park drawing lives in the database, and its reference images live on disk.
 * Render's database is not this computer's database, and its disk starts empty,
 * so the New Hampshire drawing ships with the site and is copied in on boot.
 *
 * An empty park receives the drawing once, with the photo it was traced from
 * as its first reference image. A park that already has a drawing keeps it,
 * and keeps every reference image added since. Only the shipped photo is ever
 * put back, and only when its own file is missing, because a host without a
 * kept disk loses files at each deploy.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const db = require('./db');
const { normalizeDocument, saveParkMap, publishMap, migrateReferences, referenceFile, writeReferenceFile } = require('./parkMap');

const SHIPPED = 'shipped';
const digest = (file) => crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex');

const BUNDLES = [
  {
    venue: 'nh',
    revision: 'nh-draw-1',
    // Guest picture with the dark sky removed, so the park sits on the page.
    pictureRevision: 'nh-sky-1',
    dir: path.join(__dirname, 'bundled-maps', 'nh'),
  },
];

/** Whether a file on disk is one of the photos that ship with the site. */
function shippedPhotos() {
  const known = BUNDLES.map((bundle) => path.join(bundle.dir, 'reference.jpg'))
    .filter((file) => fs.existsSync(file))
    .map((file) => ({ size: fs.statSync(file).size, hash: digest(file) }));
  return (file) => {
    const size = fs.statSync(file).size;
    return known.some((photo) => photo.size === size && photo.hash === digest(file));
  };
}

async function installBundledMaps() {
  // Parks drawn before reference images came in layers have one photo to carry over.
  try {
    await migrateReferences(shippedPhotos());
  } catch (err) {
    console.error('[map] could not carry over the tracing photos:', err.message);
  }
  for (const bundle of BUNDLES) {
    const documentPath = path.join(bundle.dir, 'document.json');
    const referencePath = path.join(bundle.dir, 'reference.jpg');
    if (!fs.existsSync(documentPath)) continue;

    const location = await db.get('SELECT id FROM locations WHERE venue_code = ?', [bundle.venue]);
    if (!location) {
      console.log(`[map] no ${bundle.venue} park yet; the drawing waits until that park exists`);
      continue;
    }

    const row = await db.get('SELECT document FROM park_maps WHERE location_id = ?', [location.id]);
    let existing = null;
    if (row?.document) {
      try {
        existing = JSON.parse(row.document);
      } catch {
        existing = null;
      }
    }
    const count = Array.isArray(existing?.features) ? existing.features.length : 0;
    // A park that already has a drawing keeps it. The revision marks the copy
    // that shipped with the site, so an empty park still receives that copy.
    const installed = existing?.bundleRevision === bundle.revision || count >= 3;

    let document = existing;
    if (!installed) {
      const raw = JSON.parse(fs.readFileSync(documentPath, 'utf8'));
      raw.bundleRevision = bundle.revision;
      // The photo the drawing was traced from comes along as its first reference image.
      const photo = raw.reference;
      delete raw.reference;
      raw.references = [];
      if (photo && fs.existsSync(referencePath)) {
        writeReferenceFile(location.id, SHIPPED, '.jpg', referencePath);
        raw.references.push({ ...photo, id: SHIPPED, name: 'Original photo', shipped: true, visible: true });
      }
      const normalized = normalizeDocument(raw, location.id);
      if (!normalized.references.length || normalized.features.length < 200) {
        throw new Error(`bundled ${bundle.venue} map is incomplete (${normalized.features.length} features)`);
      }
      const saved = await saveParkMap(location.id, raw, { trusted: true });
      if (!saved?.document?.references.length || saved.document.features.length < 200) {
        throw new Error(`bundled ${bundle.venue} map did not save`);
      }
      document = saved.document;
      console.log(`[map] installed ${bundle.venue} drawing (${saved.document.features.length} features)`);
    } else if (fs.existsSync(referencePath)) {
      const shipped = (existing?.references || []).find((reference) => reference?.shipped === true);
      if (shipped && !referenceFile(location.id, shipped.id)) {
        writeReferenceFile(location.id, shipped.id, '.jpg', referencePath);
        console.log(`[map] restored ${bundle.venue} original photo`);
      }
    }

    await installPicture(bundle, location.id, document);
  }
}

// The guest map is a picture saved on the server disk, not in git. Ship the
// corrected picture once. A later publish from the map editor is left alone.
async function installPicture(bundle, locationId, existing) {
  const src = path.join(bundle.dir, 'published.webp');
  if (!bundle.pictureRevision || !fs.existsSync(src)) return;
  if (existing?.pictureRevision === bundle.pictureRevision) return;
  const published = await publishMap(locationId, fs.readFileSync(src), 'image/webp', 0, { note: 'The map the site shipped with.', by: 'Ice Castles site' });
  if (!published) throw new Error(`bundled ${bundle.venue} picture did not publish`);
  const saved = await saveParkMap(locationId, { ...(existing || {}), pictureRevision: bundle.pictureRevision });
  if (saved?.document?.pictureRevision !== bundle.pictureRevision) {
    throw new Error(`bundled ${bundle.venue} picture revision did not save`);
  }
  console.log(`[map] installed ${bundle.venue} picture (${bundle.pictureRevision})`);
}

module.exports = { installBundledMaps };
