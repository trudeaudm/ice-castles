#!/usr/bin/env node
/**
 * Motion on the guest map, through the real routes: a publish carries what
 * moves, the server checks it hard, keeps it with the build, and hands guests
 * the live build's motion only.
 * Run: node scripts/test-map-motion.js
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ic-motion-'));
process.env.ADMIN_PASSWORD = 'the-server-password';

(async () => {
  const express = require('express');
  const { migrate } = require('../server/schema');
  const db = require('../server/db');
  const users = require('../server/adminUsers');
  const { normalizeMotion, splitBundle } = require('../server/mapMotion');
  const { installBundledMaps } = require('../server/installBundledMaps');
  const { router: admin } = require('../server/routes/admin');
  const publicRoutes = require('../server/routes/public');
  const maps = require('../server/routes/maps');

  /* --------------------------- the server's check --------------------------- */

  assert.strictEqual(normalizeMotion(null), null);
  assert.strictEqual(normalizeMotion({ items: [] }), null, 'nothing that moves is no motion');
  assert.strictEqual(normalizeMotion({ items: [{ k: 'script', x: 1 }] }), null, 'unknown kinds are dropped');
  const checked = normalizeMotion({
    ink: '#ABCDEF',
    outline: 1,
    sneaky: '<script>alert(1)</script>',
    items: [
      { k: 'fire', x: 10.12345, y: 20, r: 6, onload: 'alert(1)', c: 'url(javascript:alert(1))' },
      { k: 'horse', x: '12', y: 4, coat: '#7A4B2E', rug: 'red' },
      { k: 'walk', pts: [[1, 2], [3, 4], ['x', 5], [Infinity, 1], [7, 8]], coat: '#123456' },
      { k: 'walk', pts: [[1, 2]] },
      { k: 'fountain', x: 1, y: 2, arcs: [[1, 2, 3], [4, 5]] },
      { k: 'flag', x: 1e9, y: -1e9 },
    ],
  });
  assert.deepStrictEqual(checked, {
    v: 1,
    ink: '#abcdef',
    outline: 1,
    items: [
      { k: 'fire', x: 10.123, y: 20, r: 6 },
      { k: 'horse', y: 4, coat: '#7a4b2e' },
      { k: 'walk', coat: '#123456', pts: [[1, 2], [3, 4], [7, 8]] },
      { k: 'fountain', x: 1, y: 2, arcs: [[1, 2, 3]] },
      { k: 'flag', x: 100000, y: -100000 },
    ],
  }, 'only known kinds, numbers that are numbers, #rrggbb colours and short point lists come through');
  assert.strictEqual(normalizeMotion({ items: Array.from({ length: 5000 }, () => ({ k: 'glow', x: 1, y: 1 })) }).items.length, 600, 'at most 600 things move');
  assert.strictEqual(normalizeMotion({ items: [{ k: 'sleigh', pts: [[1, 2], [3, 4]], one: 1 }] }).items[0].one, 1, 'a one-way sleigh stays one way');
  // Where someone passes out of sight under something: circles, x, y and radius.
  assert.deepStrictEqual(normalizeMotion({ items: [{ k: 'walk', pts: [[1, 2], [3, 4]], hide: [[5, 6, 7], [1, 2], ['x', 1, 2], [8, 9, 10]] }] }).items[0].hide, [[5, 6, 7], [8, 9, 10]], 'hidden stretches are kept, checked');
  assert.ok(!('hide' in normalizeMotion({ items: [{ k: 'walk', pts: [[1, 2], [3, 4]], hide: 'all' }] }).items[0]), 'and nothing else');
  const picture = Buffer.from(Array.from({ length: 4000 }, (_, i) => (i * 7) % 251));
  assert.strictEqual(splitBundle(picture.subarray(0, 10)), null, 'a picture alone is not a bundle');
  const split = splitBundle(Buffer.concat([Buffer.from(`${JSON.stringify({ items: [{ k: 'fire', x: 1, y: 2, r: 3 }] })}\n`), picture]));
  assert.deepStrictEqual(split.motion.items, [{ k: 'fire', x: 1, y: 2, r: 3 }]);
  assert.ok(split.image.equals(picture), 'the picture comes through byte for byte');
  assert.strictEqual(splitBundle(Buffer.concat([Buffer.from('{not json\n'), picture])), null);

  /* ------------------------------ the routes ------------------------------ */

  await migrate();
  await installBundledMaps();
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));
  app.use('/api/admin', admin);
  app.use('/api', publicRoutes.router || publicRoutes);
  app.use('/maps', maps);
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, { token, body, headers = {}, raw, type } = {}) => {
    const res = await fetch(base + url, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(type ? { 'Content-Type': type } : {}),
        ...headers,
      },
      body: raw || (body !== undefined ? JSON.stringify(body) : undefined),
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, body: json, headers: res.headers };
  };

  await users.createUser({ username: 'pub', name: 'Pub', role: 'publisher', password: 'pubs-password-1' });
  const token = (await call('POST', '/api/admin/login', { body: { username: 'pub', password: 'pubs-password-1' } })).body.token;
  const state = (await call('GET', '/api/admin/state', { token })).body;
  const loc = state.adventure.location_id;
  const advId = state.adventure.id;
  const ticket = async () => (await call('POST', '/api/admin/publish-ticket', { token, body: { password: 'pubs-password-1' } })).body.ticket;
  const boot = async () => (await call('GET', `/api/bootstrap?adventure_id=${advId}`)).body.map;

  // The map the site ships with is still. Guests get no motion.
  assert.strictEqual((await boot()).motionUrl, null, 'a still map has no motion');

  // A skinned publish carries its motion.
  const motion = { ink: '#1f2a3a', outline: 1, items: [{ k: 'fire', x: 600, y: 700, r: 8 }, { k: 'tube', pts: [[100, 100], [200, 300]], r: 4, c: '#2f7fd8', dur: 5 }] };
  let res = await call('POST', `/api/admin/locations/${loc}/map/publish?map=park&skin=1&type=webp`, {
    token,
    raw: Buffer.concat([Buffer.from(`${JSON.stringify(motion)}\n`), picture]),
    type: 'application/x-ice-map',
    headers: { 'X-Publish-Ticket': await ticket() },
  });
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  const moving = res.body.build;
  const published = await call('GET', `/maps/${loc}/published.webp`);
  assert.strictEqual(published.status, 200, 'the picture went live');
  const url = (await boot()).motionUrl;
  assert.strictEqual(url, `/maps/${loc}/motion/${moving}.json`, 'guests are pointed at the live build\'s motion');
  res = await call('GET', url);
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(res.body.items, motion.items, 'guests get the motion as it was checked');
  assert.match(res.headers.get('content-type'), /^application\/json/);
  assert.strictEqual(res.headers.get('content-security-policy'), "default-src 'none'", 'nothing in it may run');
  assert.strictEqual(res.headers.get('x-content-type-options'), 'nosniff');
  assert.match(res.headers.get('cache-control'), /immutable/, 'a build\'s motion never changes, so phones keep it');
  assert.strictEqual((await call('GET', `/api/admin/locations/${loc}/map/history`, { token })).body.builds[0].moves, true, 'the history knows this build moves');

  // A picture with its ?v= never changes, so phones keep it for good. Without one, only for the hour.
  const live = (await call('GET', '/api/bootstrap?adventure_id=' + advId)).body.map.imageUrl;
  assert.match((await call('GET', live)).headers.get('cache-control'), /max-age=31536000.*immutable/, 'a published picture is kept for good');
  assert.match((await call('GET', `/maps/${loc}/published.webp`)).headers.get('cache-control'), /max-age=3600\b/, 'the bare address is checked again within the hour');

  // The small preview shows while the full picture loads. Until the editor has sent one, there is none.
  assert.strictEqual((await boot()).previewUrl, null, 'no preview yet');
  const thumb = Buffer.from(Array.from({ length: 900 }, (_, i) => (i * 3) % 251));
  res = await call('POST', `/api/admin/locations/${loc}/map/history/${moving}/thumb`, { token, raw: thumb, type: 'image/webp' });
  assert.strictEqual(res.status, 200);
  const previewUrl = (await boot()).previewUrl;
  assert.strictEqual(previewUrl, `/maps/${loc}/preview/${moving}`, 'guests are pointed at the live build\'s preview');
  res = await fetch(base + previewUrl);
  assert.strictEqual(res.status, 200);
  assert.ok(Buffer.from(await res.arrayBuffer()).equals(thumb), 'the preview is the one the editor made');
  assert.match(res.headers.get('cache-control'), /immutable/);

  // A bundle that is not one is refused, and costs the ticket nothing it could misuse.
  res = await call('POST', `/api/admin/locations/${loc}/map/publish?map=park&skin=1`, { token, raw: Buffer.from('{oops\nabc'), type: 'application/x-ice-map', headers: { 'X-Publish-Ticket': await ticket() } });
  assert.deepStrictEqual([res.status, res.body], [400, { error: 'bad_publish' }]);

  // A still publish next: guests' motion goes away with it.
  res = await call('POST', `/api/admin/locations/${loc}/map/publish?map=park&skin=0`, { token, raw: picture, type: 'image/webp', headers: { 'X-Publish-Ticket': await ticket() } });
  assert.strictEqual(res.status, 200);
  assert.strictEqual((await boot()).motionUrl, null, 'a still map that goes live takes the motion with it');
  assert.strictEqual((await boot()).previewUrl, null, 'and its preview: the new build has none yet');
  assert.strictEqual((await call('GET', previewUrl)).status, 404, 'an old build\'s preview is not served once another is live');
  assert.strictEqual((await call('GET', url)).status, 404, 'the old build\'s motion is not served once another is live');

  // Putting the moving build back live brings its motion back.
  res = await call('POST', `/api/admin/locations/${loc}/map/history/${moving}/live`, { token, headers: { 'X-Publish-Ticket': await ticket() } });
  assert.strictEqual(res.status, 200);
  assert.strictEqual((await boot()).motionUrl, url);
  assert.strictEqual((await call('GET', url)).status, 200);
  assert.strictEqual((await boot()).previewUrl, previewUrl, 'its preview comes back with it');

  // A season pointed at some other picture by hand gets no motion: it would not line up.
  await db.run('UPDATE adventures SET map_image_url = ? WHERE id = ?', ['/assets/park-map.webp', advId]);
  assert.strictEqual((await boot()).motionUrl, null);
  assert.strictEqual((await boot()).previewUrl, null);

  // Nothing else in the folder is public, and a made-up build is nobody's.
  assert.strictEqual((await call('GET', `/maps/${loc}/motion/bnothere1.json`)).status, 404);
  assert.strictEqual((await call('GET', `/maps/${loc}/history/${moving}.webp`)).status, 404);
  assert.strictEqual((await call('GET', `/maps/${loc}/ref-shipped.jpg`)).status, 404);

  server.close();
  console.log('map motion checks passed');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
