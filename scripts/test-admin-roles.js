#!/usr/bin/env node
/**
 * Who may change what, through the real admin routes. An editor may look at
 * everything and change only their own account and maps. Every route that
 * changes anything else is tried as an editor and must be refused, so a
 * route added later without thought is caught here.
 * Run: node scripts/test-admin-roles.js
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ic-roles-'));
process.env.ADMIN_PASSWORD = 'the-server-password';

(async () => {
  const express = require('express');
  const { migrate } = require('../server/schema');
  const db = require('../server/db');
  const users = require('../server/adminUsers');
  const { installBundledMaps } = require('../server/installBundledMaps');
  const { router } = require('../server/routes/admin');
  const publicRoutes = require('../server/routes/public');

  await migrate();
  await installBundledMaps();
  const app = express();
  app.use(express.json({ limit: '256kb' }));
  app.use('/api/admin', router);
  app.use('/api', publicRoutes.router || publicRoutes);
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
    return { status: res.status, body: json };
  };

  await users.createUser({ username: 'ed', name: 'Ed', role: 'editor', password: 'eds-password-1' });
  await users.createUser({ username: 'pub', name: 'Pub', role: 'publisher', password: 'pubs-password-1' });
  const signIn = async (username, password) => (await call('POST', '/api/admin/login', { body: { username, password } })).body.token;
  const ed = await signIn('ed', 'eds-password-1');
  const pub = await signIn('pub', 'pubs-password-1');
  assert.ok(ed && pub);

  const owner = await signIn('', 'the-server-password');
  const state = (await call('GET', '/api/admin/state', { token: ed })).body;
  const advId = state.adventure.id;
  const locId = state.adventure.location_id;
  // A marker guests can see, put there by the owner.
  const made = await call('POST', '/api/admin/pois', { token: owner, body: { adventure_id: advId, name: 'Dragon Roost', x: 500, y: 600, published: true } });
  assert.strictEqual(made.status, 201, 'an owner adds markers');
  const poi = made.body;

  // Every route an editor may not use, tried with an editor's session. Placeholder ids are fine:
  // the guard answers before a route looks anything up.
  const fill = (route) => route.replace(/:id\b/g, locId).replace(/:[a-z]+(\([^)]*\))?/gi, 'x1x1x1x1');
  const changing = router.stack
    .filter((layer) => layer.route)
    .flatMap((layer) => Object.keys(layer.route.methods).map((method) => ({ method: method.toUpperCase(), route: layer.route.path })))
    .filter(({ method }) => method !== 'GET' && method !== 'HEAD');
  assert.ok(changing.length > 30, `found the routes (${changing.length})`);
  const closed = changing.filter(({ method, route }) => !users.editorMay(method, fill(route)));
  const open = changing.filter(({ method, route }) => users.editorMay(method, fill(route)));
  for (const { method, route } of closed) {
    // Signing in comes before anyone is known, so the guard never sees it.
    if (route === '/login') continue;
    const res = await call(method, `/api/admin${fill(route)}`, { token: ed, body: {} });
    assert.deepStrictEqual([res.status, res.body?.error], [403, 'not_publisher'], `${method} ${route} must be closed to editors`);
  }
  // The routes an editor may use are exactly these, and no others slip in unnoticed.
  assert.deepStrictEqual(open.map(({ method, route }) => `${method} ${route}`).sort(), [
    'DELETE /locations/:id/map/references/:ref',
    'DELETE /locations/:id/maps/:map',
    'DELETE /users/:id',
    'PATCH /locations/:id/maps/:map',
    'PATCH /users/:id',
    'POST /locations/:id/map/history/:build/open',
    'POST /locations/:id/map/history/:build/thumb',
    'POST /locations/:id/map/references',
    'POST /locations/:id/maps',
    'POST /logout',
    'POST /publish-ticket',
    'POST /users',
    'PUT /locations/:id/map',
    'PUT /locations/:id/map/skin',
    'PUT /me/password',
  ].sort());
  // Those answer editors themselves where it matters.
  assert.deepStrictEqual((await call('POST', '/api/admin/users', { token: ed, body: {} })).body, { error: 'not_owner' });
  assert.deepStrictEqual((await call('POST', '/api/admin/publish-ticket', { token: ed, body: { password: 'eds-password-1' } })).body, { error: 'not_publisher' });
  assert.deepStrictEqual((await call('PUT', `/api/admin/locations/${locId}/map?map=park`, { token: ed, body: { document: {} } })).body, { error: 'not_yours' }, 'the shared park map is not an editor\'s');
  assert.strictEqual((await call('POST', `/api/admin/locations/${locId}/maps`, { token: ed, body: { name: 'Mine', copy_of: 'park' } })).status, 201, 'an editor still draws maps of their own');

  // The case that was reported: an editor drags a marker. Guests must not see it move.
  const guestMarker = async () => {
    const boot = (await call('GET', `/api/bootstrap?adventure_id=${advId}`)).body;
    return boot.pois.find((item) => item.id === poi.id);
  };
  const before = await guestMarker();
  assert.ok(before, 'guests see the marker');
  let res = await call('PATCH', `/api/admin/pois/${poi.id}/position`, { token: ed, body: { x: 5, y: 5 } });
  assert.deepStrictEqual([res.status, res.body], [403, { error: 'not_publisher' }]);
  res = await call('PATCH', `/api/admin/pois/${poi.id}`, { token: ed, body: { name: 'Renamed by an editor', published: false } });
  assert.strictEqual(res.status, 403);
  res = await call('DELETE', `/api/admin/pois/${poi.id}`, { token: ed });
  assert.strictEqual(res.status, 403);
  res = await call('POST', '/api/admin/pois', { token: ed, body: { adventure_id: advId, name: 'Sneaky' } });
  assert.strictEqual(res.status, 403);
  res = await call('POST', `/api/admin/adventures/${advId}/activate`, { token: ed });
  assert.strictEqual(res.status, 403);
  res = await call('PUT', '/api/admin/settings', { token: ed, body: { adventure_id: advId, welcome_headline: 'Hello from an editor' } });
  assert.strictEqual(res.status, 403);
  const after = await guestMarker();
  assert.deepStrictEqual([after.x, after.y, after.name], [before.x, before.y, before.name], 'guests see the marker exactly as it was');
  assert.strictEqual((await db.get('SELECT COUNT(*) AS n FROM pois WHERE name = ?', ['Sneaky'])).n, 0);

  // A publisher's change still goes live at once, with no password.
  res = await call('PATCH', `/api/admin/pois/${poi.id}/position`, { token: pub, body: { x: 321, y: 654 } });
  assert.deepStrictEqual([res.status, res.body], [200, { ok: true }]);
  const moved = await guestMarker();
  assert.deepStrictEqual([moved.x, moved.y], [321, 654], 'a publisher\'s move reaches guests straight away');
  res = await call('PUT', '/api/admin/settings', { token: pub, body: { adventure_id: advId, welcome_headline: 'Welcome back' } });
  assert.strictEqual(res.status, 200);
  // The map artwork by hand still takes the publisher's password, as before.
  res = await call('PUT', '/api/admin/settings', { token: pub, body: { adventure_id: advId, map_image_url: '/assets/elsewhere.webp' } });
  assert.deepStrictEqual([res.status, res.body], [403, { error: 'ticket_needed' }]);

  // Someone moved from publisher to editor is refused from their next request, with no new sign-in.
  const pubRow = await db.get('SELECT id FROM admin_users WHERE username = ?', ['pub']);
  await users.updateUser(pubRow.id, { role: 'editor' });
  res = await call('PATCH', `/api/admin/pois/${poi.id}/position`, { token: pub, body: { x: 1, y: 1 } });
  assert.deepStrictEqual([res.status, res.body], [403, { error: 'not_publisher' }]);
  assert.deepStrictEqual((await call('GET', '/api/admin/me', { token: pub })).body.can, { publish: false, users: false });

  server.close();
  console.log('admin role checks passed');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
