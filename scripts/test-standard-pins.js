#!/usr/bin/env node
/**
 * Standard park pins: every active park gets the Castle Quest station pins and
 * the usual facilities, once, as drafts to drag into place. A park that has
 * some already keeps them; a pin deleted stays deleted; a station that shared
 * another pin moves onto its own when that pin goes live.
 * Run: node scripts/test-standard-pins.js
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ic-pins-'));
process.env.ADMIN_PASSWORD = 'the-server-password';

(async () => {
  const { migrate } = require('../server/schema');
  const db = require('../server/db');
  const { createLocation, createAdventure } = require('../server/adventures');
  const { STANDARD_PINS, ensureStandardPins, claimStation } = require('../server/standardPins');
  const { uuid, now } = require('../server/helpers');

  await migrate();
  const active = await db.all('SELECT * FROM adventures WHERE is_active = 1');
  assert.ok(active.length >= 2, 'New Hampshire and Montreal are both active');

  /* ----------------------------- an empty park ----------------------------- */

  // Nothing is put on a park's map unasked. (The whole standard set at once is kept for seeding.)
  for (const adventure of active) {
    const unasked = await db.get('SELECT COUNT(*) AS n FROM pois WHERE adventure_id = ?', [adventure.id]);
    assert.strictEqual(Number(unasked.n), 0, `${adventure.name} starts with no pins added for it`);
    await ensureStandardPins(adventure.id);
  }
  for (const adventure of active) {
    const pins = await db.all('SELECT * FROM pois WHERE adventure_id = ?', [adventure.id]);
    const byName = new Map(pins.map((p) => [p.name, p]));
    STANDARD_PINS.forEach((pin) => assert.ok(byName.has(pin.name), `${adventure.name} has ${pin.name}`));
    assert.strictEqual(pins.length, STANDARD_PINS.length, 'and nothing twice');
    const width = Number(adventure.map_width) || 2000;
    const height = Number(adventure.map_height) || 1400;
    pins.forEach((p) => {
      assert.strictEqual(Number(p.published), 0, `${p.name} waits as a draft`);
      assert.ok(p.x > 0 && p.x < width && p.y > 0 && p.y < height * 0.3, `${p.name} waits along the top of the map`);
    });
    assert.strictEqual(new Set(pins.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`)).size, pins.length, 'each in its own spot');
    assert.strictEqual(byName.get('Restrooms').marker, 'restrooms', 'facilities wear their own pin art');
    assert.strictEqual(byName.get('Cascade · Water').marker, 'water', 'Guardians wear their seal');
    assert.ok(byName.get('The Threshold').scan_code && !byName.get('Restrooms').scan_code, 'only quest stations get scan codes');
    const stations = await db.all('SELECT slug, poi_id FROM touchpoints WHERE adventure_id = ?', [adventure.id]);
    const want = { threshold: 'The Threshold', cascade: 'Cascade · Water', granite: 'Granite · Earth', ember: 'Ember · Fire', summit: 'Summit · Air', aurora: 'Aurora · Spirit', builders: 'Builder’s Monument', heart: 'Winter Keeper Throne' };
    Object.entries(want).forEach(([slug, name]) => {
      assert.strictEqual(stations.find((s) => s.slug === slug).poi_id, byName.get(name).id, `the ${slug} station is on its pin`);
    });
  }

  // Again on the next boot: nothing more. Delete one: it stays gone.
  const first = active[0];
  const count = async () => (await db.get('SELECT COUNT(*) AS n FROM pois WHERE adventure_id = ?', [first.id])).n;
  await migrate();
  await ensureStandardPins(first.id);
  assert.strictEqual(Number(await count()), STANDARD_PINS.length, 'a second go adds nothing');
  await db.run('DELETE FROM pois WHERE adventure_id = ? AND name = ?', [first.id, 'Exit']);
  await ensureStandardPins(first.id);
  assert.strictEqual(Number(await count()), STANDARD_PINS.length - 1, 'a deleted pin stays deleted');

  /* ---------------------- a park with its own pins already ---------------------- */

  const location = await createLocation({ name: 'Test Park', slug: 'test-park', venue_code: 'tp' });
  const adventure = await createAdventure(location.id, { name: 'Test', year: 2026, is_active: true, map_width: 1400, map_height: 2000 });
  const ts = now();
  const add = async (name, extra = {}) => {
    const id = uuid();
    await db.run(
      `INSERT INTO pois (id, adventure_id, name, slug, category, x, y, published, sort_order, marker, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [id, adventure.id, name, name.toLowerCase().replace(/[^a-z]+/g, '-'), extra.category || 'landmark', 500, 500, 1, 0, extra.marker ?? null, ts, ts]
    );
    return id;
  };
  const entrance = await add('Entrance & Ticketing', { category: 'amenity' });
  const water = await add('Mystic Forest — Water', { marker: 'water' });
  const castle = await add('The Ice Castle');
  const shop = await add('Gift shop', { category: 'amenity', marker: 'park' });
  await db.run('UPDATE touchpoints SET poi_id = ? WHERE adventure_id = ? AND slug = ?', [entrance, adventure.id, 'threshold']);
  await db.run('UPDATE touchpoints SET poi_id = ? WHERE adventure_id = ? AND slug = ?', [water, adventure.id, 'cascade']);
  await db.run('UPDATE touchpoints SET poi_id = ? WHERE adventure_id = ? AND slug = ?', [castle, adventure.id, 'builders']);
  await db.run('UPDATE touchpoints SET poi_id = NULL WHERE adventure_id = ? AND slug = ?', [adventure.id, 'heart']);
  await db.run(`DELETE FROM settings WHERE "key" LIKE ?`, [`standard_pin:${adventure.id}:%`]);
  await db.run('DELETE FROM pois WHERE adventure_id = ? AND id NOT IN (?,?,?,?)', [adventure.id, entrance, water, castle, shop]);

  await ensureStandardPins(adventure.id);
  const pins = await db.all('SELECT * FROM pois WHERE adventure_id = ?', [adventure.id]);
  const named = (name) => pins.filter((p) => p.name === name);
  assert.strictEqual(named('Entrance & Ticketing').length, 1, 'the entrance it has is kept, not doubled');
  assert.strictEqual(named('Entrance & Ticketing')[0].marker, 'tickets', 'and given its pin art, as none was chosen');
  assert.strictEqual(named('Gift Shop').length, 0, 'a gift shop by another spelling counts');
  assert.strictEqual(named('Gift shop')[0].marker, 'park', 'and a pin art someone chose stays');
  assert.strictEqual(named('Cascade · Water').length, 0, 'a Guardian already on a pin needs no other');
  assert.strictEqual(named('Granite · Earth').length, 1, 'one without gets one');
  const threshold = named('The Threshold')[0];
  assert.ok(threshold && Number(threshold.published) === 0, 'the Threshold gets its own pin, as a draft');
  const stationOn = async (slug) => (await db.get('SELECT poi_id FROM touchpoints WHERE adventure_id = ? AND slug = ?', [adventure.id, slug])).poi_id;
  assert.strictEqual(await stationOn('threshold'), entrance, 'while a draft, guests still find the Threshold at the entrance');
  assert.strictEqual(await stationOn('heart'), named('Winter Keeper Throne')[0].id, 'a station with no pin takes its new one at once');

  assert.strictEqual(await claimStation({ ...threshold, published: 0 }), false, 'a draft takes nothing over');
  await db.run('UPDATE pois SET published = 1 WHERE id = ?', [threshold.id]);
  assert.strictEqual(await claimStation({ ...threshold, published: 1 }), true);
  assert.strictEqual(await stationOn('threshold'), threshold.id, 'made visible, the Threshold pin takes its station');
  assert.strictEqual(await claimStation({ ...threshold, published: 1 }), false, 'once');
  const monument = named('Builder’s Monument')[0];
  assert.strictEqual(await stationOn('builders'), castle, 'the Monument waits on its own until it goes live');
  await claimStation({ ...monument, published: 1 });
  assert.strictEqual(await stationOn('builders'), monument.id);

  /* ------------------------- art for the plain park pins ------------------------- */

  const { ensurePinArt } = require('../server/standardPins');
  const horse = await add('Horse Station', { category: 'ride' });
  const yeti = await add('Yeti Bend', { marker: 'park' });
  const spot = await add('Sunset Overlook', { category: 'photo-op' });
  const plain = await add('Quiet Corner');
  const chosen = await add('Dragon Roost', { category: 'lantern', marker: 'food' });
  await ensurePinArt(adventure.id);
  const markerOf = async (id) => (await db.get('SELECT marker FROM pois WHERE id = ?', [id])).marker;
  assert.strictEqual(await markerOf(horse), 'sleigh', 'a pin gets art by its name');
  assert.strictEqual(await markerOf(yeti), 'yeti', 'the plain park pin counts as none chosen');
  assert.strictEqual(await markerOf(spot), 'photo', 'or by its kind, where the name says nothing');
  assert.ok(!(await markerOf(plain)), 'a pin nothing fits keeps the park pin');
  assert.strictEqual(await markerOf(chosen), 'food', 'art someone chose is left alone');
  assert.strictEqual(await markerOf(castle), 'castle', 'The Ice Castle, no longer a station pin, gets its castle');
  assert.ok(!(await markerOf(threshold.id)) || (await markerOf(threshold.id)) === 'park', 'a quest station pin is left to its station art');
  await db.run('UPDATE pois SET marker = ? WHERE id = ?', ['park', horse]);
  await ensurePinArt(adventure.id);
  assert.strictEqual(await markerOf(horse), 'park', 'the park pin, chosen again, stays');

  /* ---------------- stations go by the pin's name, not by which pin it was ---------------- */

  const { settleStationPins } = require('../server/standardPins');
  // The live mix-up: the new Threshold pin was renamed the entrance, the old entrance the
  // Threshold, and the station was carried off to the pin now called the entrance.
  const park = await createAdventure(location.id, { name: 'Mixed', year: 2027, is_active: true, map_width: 1400, map_height: 2000 });
  await ensureStandardPins(park.id);
  const pinNamed = async (name) => db.get('SELECT * FROM pois WHERE adventure_id = ? AND name = ?', [park.id, name]);
  const newThreshold = await pinNamed('The Threshold');
  const oldEntrance = await pinNamed('Entrance & Ticketing');
  await db.run('UPDATE pois SET name = ?, published = 1 WHERE id = ?', ['Entrance & Ticketing', newThreshold.id]);
  // (On the live map it is called plain "Threshold".)
  await db.run('UPDATE pois SET name = ?, published = 1 WHERE id = ?', ['Threshold', oldEntrance.id]);
  const thresholdOn = async () => (await db.get('SELECT poi_id FROM touchpoints WHERE adventure_id = ? AND slug = ?', [park.id, 'threshold'])).poi_id;
  assert.strictEqual(await thresholdOn(), newThreshold.id, 'the station sits on the pin now called the entrance');
  await db.run('DELETE FROM settings WHERE "key" = ?', [`station_pins_settled:2:${park.id}`]);
  assert.strictEqual(await settleStationPins(park.id), 1);
  assert.strictEqual(await thresholdOn(), oldEntrance.id, 'settled: the Threshold station is on the pin called The Threshold');
  await db.run('UPDATE touchpoints SET poi_id = ? WHERE adventure_id = ? AND slug = ?', [newThreshold.id, park.id, 'threshold']);
  assert.strictEqual(await settleStationPins(park.id), 0, 'once only: a link chosen by hand afterwards stays');
  // A pin waiting to take a station over does not, once it is renamed to be something else.
  await db.run('INSERT INTO settings ("key", "value") VALUES (?, ?)', [`pin_station:${newThreshold.id}`, 'builders']);
  const buildersBefore = (await db.get('SELECT poi_id FROM touchpoints WHERE adventure_id = ? AND slug = ?', [park.id, 'builders'])).poi_id;
  assert.strictEqual(await claimStation({ ...newThreshold, name: 'Entrance & Ticketing', published: 1 }), false, 'a renamed pin takes no station');
  assert.strictEqual((await db.get('SELECT poi_id FROM touchpoints WHERE adventure_id = ? AND slug = ?', [park.id, 'builders'])).poi_id, buildersBefore);

  /* --------------------------- pins added from the list --------------------------- */

  const { PIN_CATALOG, standardPinList, addStandardPin, AMENITY_MARKERS: ART } = require('../server/standardPins');
  assert.ok(PIN_CATALOG.every((pin) => pin.name && pin.blurb && pin.category && pin.group && (ART.includes(pin.marker) || ['water', 'earth', 'fire', 'air', 'spirit'].includes(pin.marker))), 'every pin on offer comes filled in, with art of its own');
  assert.strictEqual(new Set(PIN_CATALOG.map((pin) => pin.key)).size, PIN_CATALOG.length, 'and a key of its own');
  const fresh = await createAdventure(location.id, { name: 'Fresh', year: 2028, is_active: true, map_width: 1400, map_height: 2000 });
  let list = await standardPinList(fresh.id);
  assert.ok(list.length === PIN_CATALOG.length && list.every((pin) => !pin.on_map), 'a new park is offered them all, none on its map');
  const rest = await addStandardPin(fresh.id, 'restrooms', 300.4, 9999);
  assert.ok(rest.poi.name === 'Restrooms' && rest.poi.marker === 'restrooms' && rest.poi.blurb && Number(rest.poi.published) === 0, 'one is added filled in, as a draft');
  assert.ok(rest.poi.x === 300 && rest.poi.y === 2000 && rest.station === null, 'at the spot given, kept on the map');
  const gate = await addStandardPin(fresh.id, 'threshold', 700, 900);
  assert.ok(gate.poi.marker === 'threshold' && gate.station.linked, 'a quest pin wears its station art and takes its station, which had no pin');
  const again = await addStandardPin(fresh.id, 'threshold', 710, 900);
  assert.strictEqual(again.station.linked, false, 'a second one leaves the station where it is');
  assert.strictEqual((await db.get('SELECT poi_id FROM touchpoints WHERE adventure_id = ? AND slug = ?', [fresh.id, 'threshold'])).poi_id, gate.poi.id);
  list = await standardPinList(fresh.id);
  assert.deepStrictEqual(list.filter((pin) => pin.on_map).map((pin) => pin.key).sort(), ['restrooms', 'threshold'], 'the list marks what is on the map');
  assert.strictEqual(await addStandardPin(fresh.id, 'nonsense', 1, 1), null, 'only what is on the list');

  console.log('standard pin checks passed');
  process.exit(0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
