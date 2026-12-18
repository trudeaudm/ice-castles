/**
 * The pins a park map usually has: the Castle Quest stations (the Threshold,
 * the five Guardians, the Builder's Monument and the Winter Keeper Throne), the
 * usual park facilities (tickets, restrooms, food, a bar…) and a few sights
 * and rides. Each comes filled in: name, kind, pin art and a line for its card.
 *
 * An admin picks the ones a park wants from a list and each is added as a
 * draft, to drag into place and then make visible. Nothing is added to a map
 * unasked. (ensureStandardPins, which adds the whole standard set at once, is
 * kept for seeding a sample park.)
 */
const db = require('./db');
const { uuid, now, slugify, shortCode } = require('./helpers');

/** Facility pin art, beside the park pin and the element seals. */
const AMENITY_MARKERS = [
  'tickets', 'restrooms', 'food', 'bar', 'gift', 'warming', 'firstaid', 'exit', 'parking', 'info',
  // Sights and rides.
  'castle', 'photo', 'lantern', 'aviary', 'butterfly', 'deer', 'dragon', 'yeti', 'fairy', 'tundra', 'sleigh', 'tubing', 'slide',  // The Castle Quest station art, for a pin that should wear it without being linked to its station.
  'threshold', 'builders', 'throne',
];

/**
 * Pins still wearing the plain park pin get art of their own, by what they are
 * called, or failing that by their kind. Each pin is looked at once, so the
 * plain pin, chosen again afterwards, stays.
 */
const ART_BY_NAME = [
  [/castle|ch[aâ]teau/i, 'castle'],
  [/aviary|bird|voli[eè]re|oiseau/i, 'aviary'],
  [/butterfl|papillon/i, 'butterfly'],
  [/deer|reindeer|cerf|renne/i, 'deer'],
  [/dragon/i, 'dragon'],
  [/yeti|y[ée]ti/i, 'yeti'],
  [/fairy|f[ée]e/i, 'fairy'],
  [/tundra|toundra|polar|bear|ours/i, 'tundra'],
  [/horse|sleigh|cheva|tra[iî]neau|carriole/i, 'sleigh'],
  [/tubing|tube|glissade sur/i, 'tubing'],
  [/slide|glissade|toboggan/i, 'slide'],
  [/photo|selfie/i, 'photo'],
  [/parking|stationnement/i, 'parking'],
  [/info|guest services|service/i, 'info'],
  [/lantern|lanterne/i, 'lantern'],
];
const ART_BY_CATEGORY = { 'photo-op': 'photo', lantern: 'lantern', ride: 'slide' };

async function ensurePinArt(adventureId) {
  const pois = await db.all(
    `SELECT id, name, category, marker FROM pois WHERE adventure_id = ? AND (marker IS NULL OR marker = '' OR marker = 'park')`,
    [adventureId]
  );
  if (!pois.length) return 0;
  const stations = new Set((await db.all('SELECT poi_id FROM touchpoints WHERE adventure_id = ? AND poi_id IS NOT NULL', [adventureId])).map((tp) => tp.poi_id));
  const ts = now();
  let changed = 0;
  for (const poi of pois) {
    // A quest station's pin shows its station's own art whatever its marker.
    if (stations.has(poi.id)) continue;
    const flag = `pin_art:${poi.id}`;
    if (await db.get('SELECT value FROM settings WHERE "key" = ?', [flag])) continue;
    const named = ART_BY_NAME.find(([pattern]) => pattern.test(poi.name || ''));
    const art = named ? named[1] : ART_BY_CATEGORY[poi.category];
    if (art) {
      await db.run('UPDATE pois SET marker = ?, updated_at = ? WHERE id = ?', [art, ts, poi.id]);
      changed += 1;
    }
    await db.run('INSERT INTO settings ("key", "value") VALUES (?, ?) ON CONFLICT ("key") DO NOTHING', [flag, art || 'park']);
  }
  if (changed) console.log(`Map pins: gave ${changed} pin${changed === 1 ? '' : 's'} art of their own in adventure ${adventureId}`);
  return changed;
}

const STATION_PINS = [
  { key: 'threshold', station: 'threshold', name: 'The Threshold', category: 'landmark', marker: 'park', blurb: 'Castle Quest begins here.', also: ['Threshold'] },
  { key: 'cascade', station: 'cascade', name: 'Cascade · Water', category: 'sculpture', marker: 'water', blurb: 'Meet Cascade, Guardian of Water.' },
  { key: 'granite', station: 'granite', name: 'Granite · Earth', category: 'sculpture', marker: 'earth', blurb: 'Meet Granite, Guardian of Earth.' },
  { key: 'ember', station: 'ember', name: 'Ember · Fire', category: 'sculpture', marker: 'fire', blurb: 'Meet Ember, Guardian of Fire.' },
  { key: 'summit', station: 'summit', name: 'Summit · Air', category: 'sculpture', marker: 'air', blurb: 'Meet Summit, Guardian of Air.' },
  { key: 'aurora', station: 'aurora', name: 'Aurora · Spirit', category: 'sculpture', marker: 'spirit', blurb: 'Meet Aurora, Guardian of Spirit.' },
  { key: 'builders', station: 'builders', name: 'Builder’s Monument', category: 'landmark', marker: 'park', blurb: 'Optional: discover how an Ice Castle is built.', also: ['Builders Monument', 'The Builder’s Monument', 'Builder Monument', 'Monument'] },
  { key: 'heart', station: 'heart', name: 'Winter Keeper Throne', category: 'landmark', marker: 'park', blurb: 'The final scan of Castle Quest.', also: ['Throne', 'The Winter Keeper Throne', 'Winter Keeper’s Throne', 'The Throne'] },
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

/** More pins a park may want, offered in the admin's list beside the standard ones. */
const EXTRA_PINS = [
  { key: 'info', name: 'Guest Services', category: 'amenity', marker: 'info', blurb: 'Questions, lost and found, and help from park staff.' },
  { key: 'parking', name: 'Parking', category: 'amenity', marker: 'parking', blurb: 'Guest parking.' },
  { key: 'castle', name: 'The Ice Castle', category: 'landmark', marker: 'castle', blurb: 'Towers, tunnels, and archways, all built from ice.' },
  { key: 'photo', name: 'Photo Spot', category: 'photo-op', marker: 'photo', blurb: 'A favorite place for a photo.' },
  { key: 'lantern', name: 'Lantern Walk', category: 'lantern', marker: 'lantern', blurb: 'A path lit by lanterns after dark.' },
  { key: 'fairy', name: 'Fairy Village', category: 'landmark', marker: 'fairy', blurb: 'Tiny houses tucked in among the trees.' },
  { key: 'slide', name: 'Ice Slide', category: 'ride', marker: 'slide', blurb: 'A slide carved from ice. Wait for the attendant’s signal.' },
  { key: 'tubing', name: 'Tubing Hill', category: 'ride', marker: 'tubing', blurb: 'Snow tubing. Tubes are provided at the top of the hill.' },
  { key: 'sleigh', name: 'Sleigh Rides', category: 'ride', marker: 'sleigh', blurb: 'Horse-drawn sleigh rides leave from here.' },
];

const GROUPS = { station: 'Castle Quest', amenity: 'Facilities', sight: 'Sights and rides' };
// A station's pin wears its station's own art even before it is linked.
const STATION_ART = { threshold: 'threshold', builders: 'builders', heart: 'throne' };

/** Every pin on offer, in the order the admin lists them. */
const PIN_CATALOG = [
  ...STATION_PINS.map((pin) => ({ ...pin, marker: STATION_ART[pin.key] || pin.marker, group: GROUPS.station })),
  ...AMENITY_PINS.map((pin) => ({ ...pin, group: GROUPS.amenity })),
  ...EXTRA_PINS.map((pin) => ({ ...pin, group: pin.category === 'amenity' ? GROUPS.amenity : GROUPS.sight })),
];

/** The list for one park, each marked with whether a pin of that name is on its map already. */
async function standardPinList(adventureId) {
  const have = new Set((await db.all('SELECT name FROM pois WHERE adventure_id = ?', [adventureId])).map((p) => same(p.name)));
  return PIN_CATALOG.map((pin) => ({
    key: pin.key,
    name: pin.name,
    group: pin.group,
    category: pin.category,
    marker: pin.marker,
    blurb: pin.blurb,
    quest: Boolean(pin.station),
    on_map: [pin.name, ...(pin.also || [])].some((name) => have.has(same(name))),
  }));
}

/**
 * Add one pin from the list to a park, filled in, as a draft at the given spot.
 * A Castle Quest pin takes its station if that station has no pin yet; a station
 * already on another pin stays where it is.
 */
async function addStandardPin(adventureId, key, x, y) {
  const pin = PIN_CATALOG.find((entry) => entry.key === key);
  const adventure = await db.get('SELECT id, map_width, map_height FROM adventures WHERE id = ?', [adventureId]);
  if (!pin || !adventure) return null;
  const width = Number(adventure.map_width) > 0 ? Number(adventure.map_width) : 2000;
  const height = Number(adventure.map_height) > 0 ? Number(adventure.map_height) : 1400;
  const at = {
    x: Number.isFinite(x) ? Math.min(width, Math.max(0, Math.round(x))) : Math.round(width / 2),
    y: Number.isFinite(y) ? Math.min(height, Math.max(0, Math.round(y))) : Math.round(height / 2),
  };
  const top = await db.get('SELECT MAX(sort_order) AS n FROM pois WHERE adventure_id = ?', [adventureId]);
  const ts = now();
  const id = uuid();
  await db.run(
    `INSERT INTO pois
       (id, adventure_id, name, slug, category, zone, blurb, description, fun_fact, image_url,
        x, y, scan_code, published, sort_order, marker, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      id, adventureId, pin.name, await uniqueSlug(adventureId, pin.name), pin.category, null,
      pin.blurb, null, null, null, at.x, at.y, await uniqueScanCode(),
      0, (Number(top?.n) || 0) + 1, pin.marker, ts, ts,
    ]
  );
  let station = null;
  if (pin.station) {
    const tp = await db.get('SELECT id, slug, poi_id FROM touchpoints WHERE adventure_id = ? AND slug = ?', [adventureId, pin.station]);
    if (tp && !tp.poi_id) {
      await db.run('UPDATE touchpoints SET poi_id = ?, updated_at = ? WHERE id = ?', [id, ts, tp.id]);
      station = { id: tp.id, slug: tp.slug, linked: true };
    } else if (tp) {
      station = { id: tp.id, slug: tp.slug, linked: false };
    }
  }
  // The plain-pin art step has nothing to decide for a pin made with its art.
  await db.run('INSERT INTO settings ("key", "value") VALUES (?, ?) ON CONFLICT ("key") DO NOTHING', [`pin_art:${id}`, pin.marker]);
  return { poi: await db.get('SELECT * FROM pois WHERE id = ?', [id]), station };
}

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

/**
 * On boot. Pins are no longer added to a park's map here: an admin adds the
 * ones wanted from the list (see addStandardPin). This only keeps what is
 * there in order.
 */
async function ensureStandardPinsAll() {
  const rows = await db.all('SELECT id FROM adventures WHERE is_active = 1');
  for (const row of rows) {
    await settleStationPins(row.id);
    await ensurePinArt(row.id);
  }
  return 0;
}

/**
 * When a new station pin is first made visible, its station moves onto it,
 * from the pin it was sharing.
 */
async function claimStation(poi) {
  if (!poi || !(poi.published === 1 || poi.published === true)) return false;
  const pending = await db.get('SELECT value FROM settings WHERE "key" = ?', [pendingKey(poi.id)]);
  if (!pending) return false;
  // Only while it is still the pin it was made as. Renamed to be something else (the entrance,
  // say), it must not carry the station off with it.
  const made = STATION_PINS.find((pin) => pin.station === pending.value);
  if (!made || ![made.name, ...(made.also || [])].map(same).includes(same(poi.name))) {
    await db.run('DELETE FROM settings WHERE "key" = ?', [pendingKey(poi.id)]);
    return false;
  }
  await db.run(
    'UPDATE touchpoints SET poi_id = ?, updated_at = ? WHERE adventure_id = ? AND slug = ?',
    [poi.id, now(), poi.adventure_id, pending.value]
  );
  await db.run('DELETE FROM settings WHERE "key" = ?', [pendingKey(poi.id)]);
  return true;
}

/**
 * Once: each quest station sits on the visible pin that carries its name, where
 * there is one, and no pin is left waiting to take a station over later.
 *
 * The take-over on first being made visible went by the pin, not by its name.
 * Pins renamed in the meantime (the new Threshold pin made into the entrance,
 * the old entrance into the Threshold) left the Threshold station, and its
 * arch, on the pin called Entrance & Ticketing, and the ticket on the Threshold.
 */
async function settleStationPins(adventureId) {
  // (2: the first go wanted the name exactly, and missed a pin called plain "Threshold".)
  const flag = `station_pins_settled:2:${adventureId}`;
  if (await db.get('SELECT value FROM settings WHERE "key" = ?', [flag])) return 0;
  const pois = await db.all('SELECT id, name, published FROM pois WHERE adventure_id = ?', [adventureId]);
  const stations = await db.all('SELECT id, slug, poi_id FROM touchpoints WHERE adventure_id = ?', [adventureId]);
  const ts = now();
  let moved = 0;
  for (const pin of STATION_PINS) {
    const station = stations.find((tp) => tp.slug === pin.station);
    if (!station) continue;
    const names = [pin.name, ...(pin.also || [])].map(same);
    const named = pois.filter((p) => names.includes(same(p.name)) && (p.published === 1 || p.published === true));
    if (named.length !== 1 || station.poi_id === named[0].id) continue;
    await db.run('UPDATE touchpoints SET poi_id = ?, updated_at = ? WHERE id = ?', [named[0].id, ts, station.id]);
    moved += 1;
  }
  for (const poi of pois) await db.run('DELETE FROM settings WHERE "key" = ?', [pendingKey(poi.id)]);
  await db.run('INSERT INTO settings ("key", "value") VALUES (?, ?) ON CONFLICT ("key") DO NOTHING', [flag, ts]);
  if (moved) console.log(`Map pins: put ${moved} quest station${moved === 1 ? '' : 's'} back on the pin of its name in adventure ${adventureId}`);
  return moved;
}

module.exports = {
  settleStationPins,
  PIN_CATALOG,
  standardPinList,
  addStandardPin,
  AMENITY_MARKERS,
  STANDARD_PINS,
  ensureStandardPins,
  ensureStandardPinsAll,
  ensurePinArt,
  claimStation,
};
