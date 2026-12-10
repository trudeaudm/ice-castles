/**
 * The pins every park map should have: the Castle Quest stations (the
 * Threshold, the five Guardians, the Builder's Monument and the Winter Keeper
 * Throne) and the usual park facilities (tickets, restrooms, food, a bar…).
 *
 * On boot, each active adventure gets any of these it is missing, once, as a
 * draft in a row along the top of its map, for an admin to drag into place
 * and then make visible. A pin is only ever added once: delete it and it
 * stays deleted. A pin the park already has (matched by name) is left where
 * it is.
 *
 * A quest station with no pin yet is linked to its new pin straight away. One
 * whose station already points at another pin (the NH Threshold sat on
 * Entrance & Ticketing) moves over to its own pin when that pin is first made
 * visible to guests, so guests never lose a station pin in between.
 */
const db = require('./db');
const { uuid, now, slugify, shortCode } = require('./helpers');

/** Facility pin art, beside the park pin and the element seals. */
const AMENITY_MARKERS = ['tickets', 'restrooms', 'food', 'bar', 'gift', 'warming', 'firstaid', 'exit'];

const STATION_PINS = [
  { key: 'threshold', station: 'threshold', name: 'The Threshold', category: 'landmark', marker: 'park', blurb: 'Castle Quest begins here.' },
  { key: 'cascade', station: 'cascade', name: 'Cascade · Water', category: 'sculpture', marker: 'water', blurb: 'Meet Cascade, Guardian of Water.' },
  { key: 'granite', station: 'granite', name: 'Granite · Earth', category: 'sculpture', marker: 'earth', blurb: 'Meet Granite, Guardian of Earth.' },
  { key: 'ember', station: 'ember', name: 'Ember · Fire', category: 'sculpture', marker: 'fire', blurb: 'Meet Ember, Guardian of Fire.' },
  { key: 'summit', station: 'summit', name: 'Summit · Air', category: 'sculpture', marker: 'air', blurb: 'Meet Summit, Guardian of Air.' },
  { key: 'aurora', station: 'aurora', name: 'Aurora · Spirit', category: 'sculpture', marker: 'spirit', blurb: 'Meet Aurora, Guardian of Spirit.' },
  { key: 'builders', station: 'builders', name: 'Builder’s Monument', category: 'landmark', marker: 'park', blurb: 'Optional: discover how an Ice Castle is built.' },
  { key: 'heart', station: 'heart', name: 'Winter Keeper Throne', category: 'landmark', marker: 'park', blurb: 'The final scan of Castle Quest.' },
];

const AMENITY_PINS = [
  { key: 'tickets', name: 'Entrance & Ticketing', marker: 'tickets', blurb: 'Have your ticket ready to scan at the gate.', also: ['Entrance', 'Ticketing', 'Tickets', 'Entrance and Ticketing'] },
  { key: 'restrooms', name: 'Restrooms', marker: 'restrooms', blurb: 'Restrooms for guests.', also: ['Restroom', 'Bathrooms', 'Toilets'] },
  { key: 'food', name: 'Food', marker: 'food', blurb: 'Warm food, snacks, and hot drinks.', also: ['Food & Drinks', 'Concessions', 'Snacks'] },
  { key: 'bar', name: 'Bar', marker: 'bar', blurb: 'Drinks for guests of legal drinking age. Bring your ID.', also: [] },
  { key: 'gift', name: 'Gift Shop', marker: 'gift', blurb: 'Souvenirs, and where you receive your Winter Keeper medallion.', also: ['Gift shop', 'Shop'] },
  { key: 'warming', name: 'Warming Hut', marker: 'warming', blurb: 'A place to warm up.', also: ['Fire Pits', 'Warming Area'] },
  { key: 'firstaid', name: 'First Aid', marker: 'firstaid', blurb: 'First aid and help from park staff.', also: ['Guest Services'] },
  { key: 'exit', name: 'Exit', marker: 'exit', blurb: 'The way out of the park.', also: [] },
].map((pin) => ({ ...pin, category: 'amenity' }));

const STANDARD_PINS = [...STATION_PINS, ...AMENITY_PINS];

/** Names compare without case, spacing, or which dash or apostrophe was typed. */
const same = (name) => String(name || '')
  .toLowerCase()
  .replace(/[‐-―−-]/g, '-')
  .replace(/[’‘`]/g, "'")
  .replace(/\s+/g, ' ')
  .trim();

const doneKey = (adventureId, key) => `standard_pin:${adventureId}:${key}`;
/** Set on a new station pin whose station still points at another pin. */
const pendingKey = (poiId) => `pin_station:${poiId}`;

async function uniqueSlug(adventureId, name) {
  const base = slugify(name, 'marker');
  for (let n = 1; n < 100; n += 1) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const clash = await db.get('SELECT id FROM pois WHERE adventure_id = ? AND slug = ?', [adventureId, slug]);
    if (!clash) return slug;
  }
  return `${base}-${shortCode(4).toLowerCase()}`;
}

async function uniqueScanCode() {
  for (let i = 0; i < 50; i += 1) {
    const code = shortCode(6);
    const clash = await db.get('SELECT id FROM pois WHERE scan_code = ?', [code]);
    if (!clash) return code;
  }
  return shortCode(10);
}

/** Where the n-th new pin waits: rows along the top of the map, clear of the edge. */
function waitingSpot(n, width, height) {
  const perRow = 8;
  const row = Math.floor(n / perRow);
  const col = n % perRow;
  return {
    x: Math.round(width * (0.1 + (0.8 * col) / (perRow - 1))),
    y: Math.round(height * 0.07 + row * Math.max(110, height * 0.09)),
  };
}

/**
 * Give one adventure the standard pins it is missing. Returns how many were added.
 */
async function ensureStandardPins(adventureId) {
  const adventure = await db.get('SELECT id, map_width, map_height FROM adventures WHERE id = ?', [adventureId]);
  if (!adventure) return 0;
  const width = Number(adventure.map_width) > 0 ? Number(adventure.map_width) : 2000;
  const height = Number(adventure.map_height) > 0 ? Number(adventure.map_height) : 1400;
  const pois = await db.all('SELECT id, name, marker, sort_order FROM pois WHERE adventure_id = ?', [adventureId]);
  const stations = await db.all('SELECT id, slug, poi_id FROM touchpoints WHERE adventure_id = ?', [adventureId]);
  const ts = now();
  let sort = pois.reduce((max, p) => Math.max(max, Number(p.sort_order) || 0), 0);
  let added = 0;

  for (const pin of STANDARD_PINS) {
    const flag = doneKey(adventureId, pin.key);
    if (await db.get('SELECT value FROM settings WHERE "key" = ?', [flag])) continue;
    const mark = () => db.run(
      'INSERT INTO settings ("key", "value") VALUES (?, ?) ON CONFLICT ("key") DO NOTHING',
      [flag, ts]
    );

    const names = [pin.name, ...(pin.also || [])].map(same);
    const have = pois.find((p) => names.includes(same(p.name)));
    const station = pin.station ? stations.find((tp) => tp.slug === pin.station) : null;
    const linked = station?.poi_id ? pois.find((p) => p.id === station.poi_id) : null;

    if (have) {
      // The park has this one already: give a facility its pin art if none was chosen, and leave it be.
      if (pin.category === 'amenity' && !have.marker) {
        await db.run(
          `UPDATE pois SET marker = ?, updated_at = ? WHERE id = ? AND (marker IS NULL OR marker = '')`,
          [pin.marker, ts, have.id]
        );
      }
      if (station && !station.poi_id) {
        await db.run('UPDATE touchpoints SET poi_id = ?, updated_at = ? WHERE id = ?', [have.id, ts, station.id]);
      }
      await mark();
      continue;
    }
    // A Guardian whose station already has a pin (the NH Mystic Forest seals) needs no other.
    if (station && linked && ['cascade', 'granite', 'ember', 'summit', 'aurora'].includes(pin.key)) {
      await mark();
      continue;
    }

    sort += 1;
    const id = uuid();
    const at = waitingSpot(added, width, height);
    await db.run(
      `INSERT INTO pois
         (id, adventure_id, name, slug, category, zone, blurb, description, fun_fact, image_url,
          x, y, scan_code, published, sort_order, marker, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        id, adventureId, pin.name, await uniqueSlug(adventureId, pin.name), pin.category, null,
        pin.blurb, null, null, null, at.x, at.y, pin.station ? await uniqueScanCode() : null,
        0, sort, pin.marker, ts, ts,
      ]
    );
    pois.push({ id, name: pin.name, marker: pin.marker, sort_order: sort });
    added += 1;

    if (station && !station.poi_id) {
      await db.run('UPDATE touchpoints SET poi_id = ?, updated_at = ? WHERE id = ?', [id, ts, station.id]);
      station.poi_id = id;
    } else if (station) {
      await db.run(
        'INSERT INTO settings ("key", "value") VALUES (?, ?) ON CONFLICT ("key") DO NOTHING',
        [pendingKey(id), station.slug]
      );
    }
    await mark();
  }

  if (added) console.log(`Map pins: added ${added} draft pin${added === 1 ? '' : 's'} to adventure ${adventureId}`);
  return added;
}

async function ensureStandardPinsAll() {
  const rows = await db.all('SELECT id FROM adventures WHERE is_active = 1');
  let total = 0;
  for (const row of rows) total += await ensureStandardPins(row.id);
  return total;
}

/**
 * When a new station pin is first made visible, its station moves onto it,
 * from the pin it was sharing.
 */
async function claimStation(poi) {
  if (!poi || !(poi.published === 1 || poi.published === true)) return false;
  const pending = await db.get('SELECT value FROM settings WHERE "key" = ?', [pendingKey(poi.id)]);
  if (!pending) return false;
  await db.run(
    'UPDATE touchpoints SET poi_id = ?, updated_at = ? WHERE adventure_id = ? AND slug = ?',
    [poi.id, now(), poi.adventure_id, pending.value]
  );
  await db.run('DELETE FROM settings WHERE "key" = ?', [pendingKey(poi.id)]);
  return true;
}

module.exports = {
  AMENITY_MARKERS,
  STANDARD_PINS,
  ensureStandardPins,
  ensureStandardPinsAll,
  claimStation,
};
