#!/usr/bin/env node
/**
 * Reference images: several per park, kept as layers, and never swapped for
 * the photo that ships with the site. Runs against a temporary SQLite database
 * and a temporary disk.
 * Run: node scripts/test-reference-images.js
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ic-refs-'));

(async () => {
  const { migrate } = require('../server/schema');
  const db = require('../server/db');
  const parkMap = require('../server/parkMap');
  const { installBundledMaps } = require('../server/installBundledMaps');

  await migrate();
  const park = await db.get('SELECT id FROM locations WHERE venue_code = ?', ['nh']);
  assert.ok(park, 'the New Hampshire park is seeded');
  const id = park.id;
  const dir = path.join(parkMap.MAPS_DIR, id);
  const shippedPhoto = fs.readFileSync(path.join(__dirname, '..', 'server', 'bundled-maps', 'nh', 'reference.jpg'));
  const picture = (seed, size = 4000) => Buffer.from(Array.from({ length: size }, (_, i) => (i * 31 + seed * 7) % 251));
  const layers = async () => (await parkMap.getParkMap(id)).document.references;
  const names = async () => (await layers()).map((ref) => ref.name);
  const onDisk = (name) => fs.existsSync(path.join(dir, name));
  // What a deploy does: the site starts again on the same database and disk.
  const deploy = () => installBundledMaps();

  // A new park gets the drawing with the photo it was traced from as its first reference image.
  await deploy();
  let refs = await layers();
  assert.strictEqual(refs.length, 1, 'the shipped drawing brings one reference image');
  assert.deepStrictEqual([refs[0].id, refs[0].shipped, refs[0].visible], ['shipped', true, true]);
  assert.ok(refs[0].url.endsWith(`/map/references/${refs[0].id}`), 'each image has its own address');
  assert.ok(onDisk('ref-shipped.jpg'), 'its picture is on disk');
  const placed = { x: refs[0].x, y: refs[0].y, w: refs[0].w, h: refs[0].h };

  // Adding an image puts a new one on top and leaves the first alone.
  const plan = picture(1);
  const added = await parkMap.saveReference(id, plan, 'image/png', 'Site plan <2026>');
  assert.ok(added.added, 'the new image is named in the reply');
  refs = added.document.references;
  assert.deepStrictEqual(refs.map((ref) => ref.name), ['Original photo', 'Site plan 2026'], 'the new image sits on top, with a clean name');
  assert.ok(onDisk(`ref-${added.added}.png`) && onDisk('ref-shipped.jpg'), 'both pictures are on disk');
  assert.deepStrictEqual(fs.readFileSync(path.join(dir, 'ref-shipped.jpg')), shippedPhoto, 'the first picture is untouched');
  const drone = await parkMap.saveReference(id, picture(2), 'image/webp', '');
  assert.strictEqual((await layers())[2].name, 'Reference 3', 'an image with no name gets one');

  // Each picture is read by its own id, and only for an image the park holds.
  const read = await parkMap.readReference(id, added.added);
  assert.deepStrictEqual([read.mime, fs.readFileSync(read.file).equals(plan)], ['image/png', true]);
  assert.strictEqual(await parkMap.readReference(id, 'nope'), null, 'no picture for an image the park does not hold');
  assert.strictEqual(await parkMap.readReference(id, '../published'), null, 'an id is never a path');
  assert.ok((await parkMap.readReference(id)).file.endsWith('ref-shipped.jpg'), 'an old editor asking for "the" photo gets the bottom one');

  // A deploy changes nothing: the newer images are still there, still on top, still showing.
  const before = JSON.stringify(await layers());
  await deploy();
  await deploy();
  assert.strictEqual(JSON.stringify(await layers()), before, 'a deploy leaves every reference image as it was');
  assert.ok(fs.readFileSync(path.join(dir, `ref-${added.added}.png`)).equals(plan), 'and its picture');

  // A save can move, rename, hide and reorder images. It cannot add one, drop one, or mark one as shipped.
  const doc = (await parkMap.getParkMap(id)).document;
  const [first, second, third] = doc.references;
  const saved = await parkMap.saveParkMap(id, {
    ...doc,
    references: [
      { ...third, name: 'Drone, December', visible: false, shipped: true },
      { ...first, x: 12, opacity: 0.2, locked: true },
      { id: 'invented', name: 'Not a real image', x: 0, y: 0, w: 10, h: 10 },
    ],
  });
  refs = saved.document.references;
  assert.deepStrictEqual(refs.map((ref) => ref.id), [third.id, first.id, second.id], 'reordered as sent, and the one left out is kept');
  assert.deepStrictEqual([refs[0].name, refs[0].visible, refs[0].shipped], ['Drone, December', false, undefined], 'renamed and hidden, but not marked as shipped');
  assert.deepStrictEqual([refs[1].x, refs[1].opacity, refs[1].locked, refs[1].shipped], [12, 0.2, true, true], 'moved, faded and locked, and still the shipped one');
  // An editor left open from before layers sends no list at all, and changes none of them.
  const stale = await parkMap.saveParkMap(id, { ...doc, references: undefined, reference: { url: 'x', x: 999, y: 999, w: 50, h: 50 } });
  assert.strictEqual(JSON.stringify(stale.document.references), JSON.stringify(refs), 'an old editor leaves the images alone');
  assert.ok(stale.document.features.length > 200, 'while its drawing still saves');

  // Removing one image removes that one and its picture.
  const cleared = await parkMap.clearReference(id, added.added);
  assert.deepStrictEqual(cleared.document.references.map((ref) => ref.id), [third.id, first.id]);
  assert.ok(!onDisk(`ref-${added.added}.png`) && onDisk('ref-shipped.jpg') && onDisk(`ref-${drone.added}.webp`), 'only its picture is deleted');
  assert.strictEqual(await parkMap.clearReference(id, added.added), null, 'removing it twice does nothing');

  // The shipped photo is put back if its file is lost. Nothing else is touched.
  fs.unlinkSync(path.join(dir, 'ref-shipped.jpg'));
  await deploy();
  assert.ok(fs.readFileSync(path.join(dir, 'ref-shipped.jpg')).equals(shippedPhoto), 'the shipped photo is restored');
  assert.deepStrictEqual((await layers()).map((ref) => ref.id), [third.id, first.id], 'and the list is as it was');

  // A park can hold only so many.
  for (let i = 0; i < 20; i += 1) {
    const more = await parkMap.saveReference(id, picture(10 + i), 'image/png', `Extra ${i}`);
    if (more.error) {
      assert.strictEqual(more.error, 'too_many');
      break;
    }
  }
  assert.strictEqual((await layers()).length, 12, 'twelve at most');
  assert.strictEqual(await parkMap.saveReference(id, Buffer.from('tiny'), 'image/png', 'x'), null, 'not a picture');
  assert.strictEqual(await parkMap.saveReference(id, picture(3), 'image/gif', 'x'), null, 'not a kind of picture it takes');

  // ---- Carrying over a park from before layers ---------------------------------------------
  // Then a park had one photo, saved as reference.jpg, .png or .webp. `before` sets that up.
  const row = async () => JSON.parse((await db.get('SELECT document FROM park_maps WHERE location_id = ?', [id])).document);
  const old = async (files, reference = { url: `/api/admin/locations/${id}/map/reference`, ...placed, rotation: 3, opacity: 0.4, locked: true }) => {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    Object.entries(files).forEach(([name, bytes]) => fs.writeFileSync(path.join(dir, name), bytes));
    const raw = await row();
    delete raw.references;
    raw.reference = reference;
    await db.run('UPDATE park_maps SET document = ? WHERE location_id = ?', [JSON.stringify(raw), id]);
  };

  // The fault this fixes: a newer photo uploaded as a PNG, and the shipped JPEG put back beside it by a deploy.
  const newer = picture(77, 9000);
  await old({ 'reference.png': newer, 'reference.jpg': shippedPhoto });
  await deploy();
  refs = await layers();
  assert.deepStrictEqual(refs.map((ref) => [ref.name, ref.visible, Boolean(ref.shipped)]), [['Original photo', false, true], ['Reference photo', true, false]], 'both are kept: the newer one showing on top, the shipped one switched off');
  assert.ok(fs.readFileSync(parkMap.referenceFile(id, refs[1].id)).equals(newer), 'the newer photo is the one on top');
  assert.ok(fs.readFileSync(parkMap.referenceFile(id, refs[0].id)).equals(shippedPhoto), 'the shipped photo is the one beneath');
  refs.forEach((ref) => assert.deepStrictEqual([ref.x, ref.y, ref.w, ref.h, ref.rotation, ref.opacity, ref.locked], [placed.x, placed.y, placed.w, placed.h, 3, 0.4, true], 'each sits where the photo sat'));
  assert.ok(onDisk('reference.png') && onDisk('reference.jpg'), 'the old files are left where they were');
  assert.strictEqual((await row()).reference, undefined, 'the drawing no longer holds a single photo');
  assert.ok((await row()).features.length > 200, 'and its drawing is whole');
  const settled = JSON.stringify(await layers());
  await deploy();
  assert.strictEqual(JSON.stringify(await layers()), settled, 'the next deploy changes nothing');

  // A park with only the shipped photo keeps it, showing.
  await old({ 'reference.jpg': shippedPhoto });
  await deploy();
  assert.deepStrictEqual((await layers()).map((ref) => [ref.id, ref.visible, ref.shipped]), [['shipped', true, true]]);

  // A park whose own photo was a JPEG keeps that, and gains nothing it never had.
  const own = picture(5, 7000);
  await old({ 'reference.jpg': own });
  await deploy();
  refs = await layers();
  assert.deepStrictEqual(refs.map((ref) => [ref.name, ref.visible, Boolean(ref.shipped)]), [['Reference photo', true, false]]);
  assert.ok(fs.readFileSync(parkMap.referenceFile(id, refs[0].id)).equals(own));

  // A park whose photo was taken off stays without one, even with a stray file on disk.
  await old({ 'reference.jpg': shippedPhoto }, null);
  await deploy();
  assert.deepStrictEqual(await names(), [], 'no photo comes back that was removed');

  console.log('reference image checks passed');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
