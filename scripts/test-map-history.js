#!/usr/bin/env node
/**
 * Users, the publish gate, per-user maps and the map history, against a
 * temporary SQLite database and a temporary disk.
 * Run: node scripts/test-map-history.js
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ic-history-'));
process.env.MAP_HISTORY_KEEP = '4';
process.env.ADMIN_PASSWORD = 'the-server-password';

(async () => {
  const { migrate } = require('../server/schema');
  const db = require('../server/db');
  const parkMap = require('../server/parkMap');
  const drawings = require('../server/drawings');
  const history = require('../server/mapHistory');
  const users = require('../server/adminUsers');
  const { installBundledMaps } = require('../server/installBundledMaps');

  await migrate();
  const park = await db.get('SELECT id FROM locations WHERE venue_code = ?', ['nh']);
  const id = park.id;
  const dir = path.join(parkMap.MAPS_DIR, id);
  const picture = (seed, size = 5000) => Buffer.from(Array.from({ length: size }, (_, i) => (i * 13 + seed * 29) % 251));
  const liveBytes = () => fs.readFileSync(path.join(dir, 'published.webp'));
  const seasons = () => db.all('SELECT map_image_url, map_width, map_height FROM adventures WHERE location_id = ?', [id]);
  const pause = () => new Promise((resolve) => setTimeout(resolve, 6));

  /* ---------------------------------- users --------------------------------- */

  // Before anyone has an account, the server password is the only way in, as the owner.
  assert.deepStrictEqual(await users.listUsers(), []);
  const recovery = await users.signIn({ password: 'the-server-password' });
  assert.ok(/^[a-f0-9]{64}$/.test(recovery.token), 'a sign-in hands back a session token, not the password');
  assert.deepStrictEqual([recovery.user.role, recovery.user.recovery, recovery.user.can.publish, recovery.user.can.users], ['owner', true, true, true]);
  assert.strictEqual((await users.sessionUser(recovery.token)).recovery, true);
  assert.strictEqual(await users.sessionUser('the-server-password'), null, 'the server password is not itself a token: every guess goes through sign-in');
  assert.strictEqual(await users.sessionUser('nonsense'), null);
  assert.strictEqual(await users.sessionUser(''), null);
  assert.strictEqual(await users.sessionUser('f'.repeat(64)), null, 'a token nobody was given is nobody');
  assert.deepStrictEqual((await users.signIn({ password: 'wrong' })).error, 'bad_login');
  users.resetTries();

  // Adding users.
  for (const [bad, why] of [
    [{ username: 'A', name: 'A', role: 'editor', password: 'long-enough-1' }, 'bad_username'],
    [{ username: 'has space', name: 'A', role: 'editor', password: 'long-enough-1' }, 'bad_username'],
    [{ username: 'sam', name: 'Sam', role: 'boss', password: 'long-enough-1' }, 'bad_role'],
    [{ username: 'sam', name: 'Sam', role: 'editor', password: 'short' }, 'bad_password_length'],
    [{ username: 'sam', name: 'Sam', role: 'editor' }, 'bad_password_length'],
  ]) {
    assert.strictEqual((await users.createUser(bad)).error, why);
  }
  const david = (await users.createUser({ username: 'David', name: 'David T', role: 'owner', password: 'davids-password' })).user;
  const pat = (await users.createUser({ username: 'pat', name: 'Pat', role: 'publisher', password: 'pats-password-1' })).user;
  const sam = (await users.createUser({ username: 'sam', name: 'Sam', role: 'editor', password: 'sams-password-1' })).user;
  assert.strictEqual(david.username, 'david', 'sign-in names are kept in lower case');
  assert.strictEqual((await users.createUser({ username: 'SAM', name: 'Other Sam', role: 'editor', password: 'another-pass-1' })).error, 'username_taken');
  assert.deepStrictEqual((await users.listUsers()).map((u) => [u.username, u.role, u.active]), [['david', 'owner', true], ['pat', 'publisher', true], ['sam', 'editor', true]]);
  assert.ok(!JSON.stringify(await users.listUsers()).includes('password'), 'a list of users never carries passwords');
  const kept = (await db.get('SELECT password FROM admin_users WHERE id = ?', [sam.id])).password;
  assert.ok(kept.startsWith('scrypt$') && !kept.includes('sams-password-1'), 'a password is kept as a salted hash, never as itself');

  // Signing in.
  const samIn = await users.signIn({ username: ' Sam ', password: 'sams-password-1' });
  assert.deepStrictEqual([samIn.user.name, samIn.user.role, samIn.user.can.publish, samIn.user.can.users], ['Sam', 'editor', false, false]);
  assert.strictEqual((await users.sessionUser(samIn.token)).id, sam.id);
  assert.deepStrictEqual(await users.signIn({ username: 'sam', password: 'nope' }), { error: 'bad_login', wait: undefined, left: 4 });
  assert.deepStrictEqual(await users.signIn({ username: 'nobody', password: 'nope' }), { error: 'bad_login', wait: undefined, left: 4 }, 'a name nobody has is answered like a wrong password');
  assert.strictEqual((await users.signIn({ username: 'sam', password: 'the-server-password' })).error, 'bad_login', 'the server password is not a user\'s password');
  assert.strictEqual((await users.signIn({ username: 'sam', password: 'sams-password-1' })).user.id, sam.id, 'the right password clears the count');
  // Five wrong tries in a row from one address lock that name out from there, the right password included.
  const there = '203.0.113.9';
  for (let i = 1; i < users.MAX_TRIES; i += 1) assert.strictEqual((await users.signIn({ username: 'sam', password: 'x', ip: there })).left, users.MAX_TRIES - i);
  assert.deepStrictEqual(await users.signIn({ username: 'sam', password: 'x', ip: there }), { error: 'locked', wait: 300, left: undefined });
  assert.strictEqual((await users.signIn({ username: 'sam', password: 'sams-password-1', ip: there })).error, 'locked', 'even the right password waits out the lock');
  assert.ok((await users.signIn({ username: 'pat', password: 'pats-password-1', ip: there })).token, 'one name being locked does not lock another');
  assert.ok((await users.signIn({ username: 'sam', password: 'sams-password-1', ip: '198.51.100.4' })).token, 'and someone guessing from elsewhere does not lock Sam out of Sam\'s own computer');
  // Each lock in a row lasts twice as long, up to an hour.
  const waits = [];
  for (let lock = 0; lock < 5; lock += 1) {
    users.resetTries({ keepLocks: true });
    let last = null;
    for (let i = 0; i < users.MAX_TRIES; i += 1) last = await users.signIn({ username: 'sam', password: 'x', ip: there });
    waits.push(last.wait);
  }
  assert.deepStrictEqual(waits, [600, 1200, 2400, 3600, 3600]);
  users.resetTries();
  // Guessing spread over many addresses is capped too: sixty wrong in an hour lock the name everywhere for a while.
  let spreadOut = null;
  for (let i = 0; i < 60; i += 1) spreadOut = await users.signIn({ username: 'sam', password: 'x', ip: `10.0.${Math.floor(i / 4)}.${i % 4}` });
  assert.deepStrictEqual(spreadOut, { error: 'locked', wait: 900, left: undefined });
  assert.strictEqual((await users.signIn({ username: 'sam', password: 'sams-password-1', ip: '192.0.2.77' })).error, 'locked');
  assert.ok((await users.signIn({ username: 'pat', password: 'pats-password-1', ip: '192.0.2.77' })).token);
  users.resetTries();

  // An owner changes users, but cannot lock themselves out by a slip.
  assert.strictEqual((await users.updateUser(david.id, { role: 'editor' }, david)).error, 'not_yourself');
  assert.strictEqual((await users.updateUser(david.id, { active: false }, david)).error, 'not_yourself');
  assert.strictEqual((await users.deleteUser(david.id, david)).error, 'not_yourself');
  assert.strictEqual((await users.updateUser(sam.id, { role: 'publisher' }, david)).user.role, 'publisher');
  assert.strictEqual((await users.updateUser(sam.id, { role: 'editor' }, david)).user.role, 'editor');
  assert.strictEqual(await users.updateUser('nobody', { role: 'editor' }, david), null);
  // A password set by an owner signs that user out everywhere.
  await users.updateUser(sam.id, { password: 'sams-new-password' }, david);
  assert.strictEqual(await users.sessionUser(samIn.token), null, 'the old session is gone');
  assert.strictEqual((await users.signIn({ username: 'sam', password: 'sams-password-1' })).error, 'bad_login');
  let samToken = (await users.signIn({ username: 'sam', password: 'sams-new-password' })).token;
  // A user changes their own, given the one they have.
  const samUser = await users.sessionUser(samToken);
  assert.strictEqual((await users.changeOwnPassword(samUser, 'wrong', 'sams-third-password')).error, 'bad_password');
  assert.strictEqual((await users.changeOwnPassword(samUser, 'sams-new-password', 'short')).error, 'bad_password_length');
  assert.deepStrictEqual(await users.changeOwnPassword(samUser, 'sams-new-password', 'sams-third-password'), { ok: true });
  assert.strictEqual((await users.changeOwnPassword(users.RECOVERY, 'the-server-password', 'whatever-else')).error, 'not_a_user', 'the server password is changed on the server');
  // Switched off: no sign-in, and the session stops working.
  await users.updateUser(sam.id, { active: false }, david);
  assert.strictEqual(await users.sessionUser(samToken), null);
  assert.strictEqual((await users.signIn({ username: 'sam', password: 'sams-third-password' })).error, 'bad_login');
  await users.updateUser(sam.id, { active: true }, david);
  samToken = (await users.signIn({ username: 'sam', password: 'sams-third-password' })).token;
  await users.signOut(samToken);
  assert.strictEqual(await users.sessionUser(samToken), null, 'signing out ends the session');
  users.resetTries();

  /* ----------------------------- the publish gate ---------------------------- */

  const patUser = await users.sessionUser((await users.signIn({ username: 'pat', password: 'pats-password-1' })).token);
  const davidUser = await users.sessionUser((await users.signIn({ username: 'david', password: 'davids-password' })).token);
  const samNow = await users.sessionUser((await users.signIn({ username: 'sam', password: 'sams-third-password' })).token);
  // An editor cannot get a ticket at all, right password or not.
  assert.deepStrictEqual(await users.issueTicket(samNow, 'sams-third-password'), { error: 'not_publisher' });
  // A publisher types their own password again.
  assert.deepStrictEqual(await users.issueTicket(patUser, 'nope'), { error: 'bad_password', wait: undefined, left: 4 });
  // Wrong sign-ins from outside cannot use up a signed-in publisher's tries, or lock them out of publishing.
  for (let i = 0; i < users.MAX_TRIES; i += 1) await users.signIn({ username: 'pat', password: 'x', ip: '203.0.113.50' });
  assert.strictEqual((await users.signIn({ username: 'pat', password: 'pats-password-1', ip: '203.0.113.50' })).error, 'locked');
  assert.deepStrictEqual(await users.issueTicket(patUser, 'nope'), { error: 'bad_password', wait: undefined, left: 3 }, 'the count is Pat\'s own');
  assert.strictEqual((await users.issueTicket(patUser, 'davids-password')).error, 'bad_password', 'somebody else\'s password is not theirs');
  const issued = await users.issueTicket(patUser, 'pats-password-1');
  assert.ok(/^[a-f0-9]{48}$/.test(issued.ticket) && issued.expires_in === 900);
  assert.strictEqual(users.useTicket(davidUser, issued.ticket), false, 'a ticket is good only for the person it was issued to');
  assert.strictEqual(users.useTicket(patUser, issued.ticket), false, 'and trying it spends it');
  const spare = (await users.issueTicket(patUser, 'pats-password-1')).ticket;
  assert.strictEqual(users.useTicket(patUser, spare), true);
  assert.strictEqual(users.useTicket(patUser, spare), false, 'a ticket is good once');
  assert.strictEqual(users.useTicket(patUser, ''), false);
  // It runs out.
  const third = (await users.issueTicket(patUser, 'pats-password-1')).ticket;
  const realNow = Date.now;
  Date.now = () => realNow() + 16 * 60 * 1000;
  assert.strictEqual(users.useTicket(patUser, third), false, 'a ticket runs out after a quarter of an hour');
  Date.now = realNow;
  // The recovery sign-in publishes with the server password.
  assert.strictEqual((await users.issueTicket(users.RECOVERY, 'davids-password')).error, 'bad_password');
  assert.ok((await users.issueTicket(users.RECOVERY, 'the-server-password')).ticket);
  // A route that changes what guests see turns away anyone without both.
  const ask = (user, ticket) => {
    const seen = { status: 200, body: null, passed: false };
    const res = { status(code) { seen.status = code; return res; }, json(body) { seen.body = body; return res; } };
    users.requireTicket({ user, get: (name) => (name === 'x-publish-ticket' ? ticket : undefined) }, res, () => { seen.passed = true; });
    return seen;
  };
  const good = (await users.issueTicket(patUser, 'pats-password-1')).ticket;
  assert.deepStrictEqual(ask(samNow, good), { status: 403, body: { error: 'not_publisher' }, passed: false }, 'an editor with a publisher\'s ticket is still an editor');
  assert.deepStrictEqual(ask(patUser, undefined), { status: 403, body: { error: 'ticket_needed' }, passed: false });
  assert.deepStrictEqual(ask(patUser, good), { status: 200, body: null, passed: true });
  assert.deepStrictEqual(ask(patUser, good), { status: 403, body: { error: 'ticket_needed' }, passed: false });
  users.resetTries();

  /* ------------------------------ per-user maps ----------------------------- */

  await installBundledMaps();
  const parkDoc = (await parkMap.getParkMap(id)).document;
  let maps = await drawings.listMaps(id, samNow);
  assert.deepStrictEqual(maps.map((m) => [m.id, m.name, m.owner_name, m.shared, m.mine, m.can_edit]), [['park', 'Park map', 'Shared', true, false, false]], 'a park starts with its shared park map, which an editor can open but not change');
  assert.strictEqual((await drawings.listMaps(id, davidUser))[0].can_edit, true, 'owners look after the park map');
  assert.strictEqual((await drawings.listMaps(id, patUser))[0].can_edit, false, 'a publisher is not an owner');
  assert.strictEqual(await drawings.listMaps('no-such-park', samNow), null);

  // Everyone can open every map. Only its person can change it.
  const opened = await drawings.openMap(id, 'park', samNow);
  assert.strictEqual(opened.document.features.length, parkDoc.features.length);
  assert.strictEqual(opened.map.can_edit, false);
  assert.deepStrictEqual(await drawings.saveMap(id, 'park', { ...parkDoc, features: [] }, samNow), { error: 'not_yours' });
  assert.strictEqual((await parkMap.getParkMap(id)).document.features.length, parkDoc.features.length, 'the park map is untouched');

  // Sam copies the park map and works on the copy.
  const samMap = await drawings.createMap(id, samNow, { name: 'Sam’s winter idea', copyOf: 'park' });
  assert.deepStrictEqual([samMap.map.name, samMap.map.owner_name, samMap.map.mine, samMap.map.can_edit, samMap.map.features], ['Sam’s winter idea', 'Sam', true, true, parkDoc.features.length]);
  assert.deepStrictEqual(samMap.document.references, parkDoc.references, 'a map is traced over the park\'s reference images');
  const trimmed = await drawings.saveMap(id, samMap.map.id, { ...samMap.document, features: samMap.document.features.slice(0, 120) }, samNow);
  assert.strictEqual(trimmed.map.features, 120);
  assert.strictEqual((await parkMap.getParkMap(id)).document.features.length, parkDoc.features.length, 'saving a map of your own leaves the park map alone');
  const skinned = await drawings.saveMapSkin(id, samMap.map.id, { active: false, preset: 'moonlit', seed: 7 }, samNow);
  assert.deepStrictEqual([skinned.document.skin.preset, skinned.document.skin.seed], ['moonlit', 7]);
  assert.strictEqual((await parkMap.getParkMap(id)).document.skin, undefined, 'and so does its skin');
  // A later save from the Draw tab, which may hold an older skin, does not disturb the saved one.
  await drawings.saveMap(id, samMap.map.id, { ...trimmed.document, skin: { preset: 'stale' } }, samNow);
  assert.strictEqual((await drawings.openMap(id, samMap.map.id, samNow)).document.skin.preset, 'moonlit');

  // Pat can see Sam's map and copy it, but not change it.
  const patView = await drawings.openMap(id, samMap.map.id, patUser);
  assert.deepStrictEqual([patView.map.mine, patView.map.can_edit, patView.map.owner_name, patView.document.features.length], [false, false, 'Sam', 120]);
  assert.deepStrictEqual(await drawings.saveMap(id, samMap.map.id, { ...patView.document, features: [] }, patUser), { error: 'not_yours' });
  assert.deepStrictEqual(await drawings.saveMapSkin(id, samMap.map.id, { active: true }, patUser), { error: 'not_yours' });
  assert.deepStrictEqual(await drawings.renameMap(id, samMap.map.id, 'Pat was here', patUser), { error: 'not_yours' });
  assert.deepStrictEqual(await drawings.deleteMap(id, samMap.map.id, patUser), { error: 'not_yours' });
  const patCopy = await drawings.createMap(id, patUser, { copyOf: samMap.map.id });
  assert.deepStrictEqual([patCopy.map.name, patCopy.map.owner_name, patCopy.map.features, patCopy.document.skin.preset], ['Copy of Sam’s winter idea', 'Pat', 120, 'moonlit'], 'a copy carries the drawing and its look');
  await drawings.saveMap(id, patCopy.map.id, { ...patCopy.document, features: patCopy.document.features.slice(0, 60) }, patUser);
  assert.strictEqual((await drawings.openMap(id, samMap.map.id, samNow)).document.features.length, 120, 'changing the copy leaves the original alone');
  // A blank map takes the park's canvas, so the reference images line up.
  const blank = await drawings.createMap(id, patUser, { name: '' });
  assert.deepStrictEqual([blank.map.name, blank.map.features, blank.document.width, blank.document.height], ['New map', 0, parkDoc.width, parkDoc.height]);
  assert.deepStrictEqual(await drawings.createMap(id, patUser, { copyOf: 'mnosuchmap1' }), { error: 'no_such_map' });
  assert.strictEqual(await drawings.openMap(id, '../park', patUser), null, 'a map id is never a path');

  maps = await drawings.listMaps(id, patUser);
  assert.deepStrictEqual(maps.map((m) => [m.name, m.owner_name, m.mine]).sort(), [['Copy of Sam’s winter idea', 'Pat', true], ['New map', 'Pat', true], ['Park map', 'Shared', false], ['Sam’s winter idea', 'Sam', false]]);
  assert.strictEqual(maps[0].id, 'park', 'the park map is listed first');
  assert.strictEqual((await drawings.renameMap(id, blank.map.id, 'Scratch', patUser)).map.name, 'Scratch');
  assert.strictEqual(await drawings.renameMap(id, 'park', 'Mine now', davidUser), null, 'the park map keeps its name');
  assert.strictEqual(await drawings.deleteMap(id, 'park', davidUser), null, 'and cannot be deleted');
  assert.deepStrictEqual(await drawings.deleteMap(id, blank.map.id, davidUser), { ok: true }, 'an owner can clear away anybody\'s map');
  // Renaming a user renames them on their maps. Removing a user leaves their maps for everyone, under their name.
  await users.updateUser(sam.id, { name: 'Sam R' }, david);
  assert.strictEqual((await drawings.openMap(id, samMap.map.id, patUser)).map.owner_name, 'Sam R');

  /* ------------------------------- the history ------------------------------ */

  // The site's own first publish is the first build kept.
  let list = await history.listBuilds(id);
  assert.strictEqual(list.builds.length, 1, 'the map the site ships with is the first build');
  const shipped = list.builds[0];
  assert.deepStrictEqual([list.live.build, list.live.map_id, list.live.published_by, shipped.by_name, shipped.map_name], [shipped.id, 'park', 'Ice Castles site', 'Ice Castles site', 'Park map']);
  assert.strictEqual(await history.seedHistory(), 0, 'a park with history is not given another start');
  const shippedBytes = liveBytes();

  // Pat publishes Sam's map as it stands. The build keeps the picture, the drawing, who, and which map.
  await pause();
  const first = await history.publish(id, picture(1), 'image/webp', 160, { skinned: true, mapId: samMap.map.id, user: patUser, sig: 'sabc123' });
  assert.ok(first.build, 'a publish names the build it made');
  assert.deepStrictEqual([first.live.build, first.live.map_id, first.live.map_name, first.live.sig, first.live.skinned, first.live.published_by, first.live.by], [first.build, samMap.map.id, 'Sam’s winter idea', 'sabc123', true, 'Pat', 'Pat']);
  assert.ok(liveBytes().equals(picture(1)), 'guests see the new picture');
  (await seasons()).forEach((season) => {
    assert.ok(season.map_image_url.includes('border=160'));
    assert.deepStrictEqual([season.map_width, season.map_height], [String(parkDoc.width), String(parkDoc.height)]);
  });
  assert.strictEqual((await drawings.openMap(id, samMap.map.id, samNow)).document.skin.active, true, 'the map is marked as published with its skin on');
  assert.strictEqual((await drawings.openMap(id, samMap.map.id, samNow)).document.features.length, 120, 'and is otherwise as Sam left it');
  assert.strictEqual(await history.publish(id, picture(1), 'image/webp', 0, { mapId: 'mnosuchmap1', user: patUser }), null);
  assert.strictEqual(await history.publish(id, picture(1), 'image/gif', 0, { mapId: 'park', user: patUser }), null);

  // David publishes the park map, plain.
  await pause();
  const second = await history.publish(id, picture(2), 'image/webp', 0, { skinned: false, mapId: 'park', user: davidUser, sig: 'not a fingerprint!' });
  list = await history.listBuilds(id);
  assert.deepStrictEqual(list.builds.map((b) => b.id), [second.build, first.build, shipped.id], 'newest first');
  assert.deepStrictEqual(list.builds.map((b) => [b.by_name, b.map_name, b.features, b.border, b.skinned, b.has_image]), [
    ['David T', 'Park map', parkDoc.features.length, 0, false, true],
    ['Pat', 'Sam’s winter idea', 120, 160, true, true],
    ['Ice Castles site', 'Park map', parkDoc.features.length, 0, false, true],
  ]);
  assert.deepStrictEqual([list.live.build, list.live.sig], [second.build, ''], 'the newest publish is live, and a fingerprint that is not one is dropped');
  assert.ok((await history.readBuildFile(id, first.build)).file.includes(`${path.sep}history${path.sep}`), 'a build\'s picture is kept apart from the live one');
  assert.ok(fs.readFileSync((await history.readBuildFile(id, first.build)).file).equals(picture(1)));
  assert.strictEqual(await history.readBuildFile(id, 'b../../x'), null, 'a build id is never a path');
  assert.strictEqual(await history.readBuildFile(id, 'bnothere1'), null);

  // A small preview can be added to a build, and only a small one.
  assert.strictEqual(await history.readBuildFile(id, first.build, 'thumb'), null);
  assert.deepStrictEqual(await history.saveThumb(id, first.build, picture(3, 900), 'image/webp'), { ok: true });
  assert.ok(fs.readFileSync((await history.readBuildFile(id, first.build, 'thumb')).file).equals(picture(3, 900)));
  assert.strictEqual(await history.saveThumb(id, first.build, picture(3, 500 * 1024), 'image/webp'), null, 'too big for a preview');
  assert.strictEqual(await history.saveThumb(id, 'bnothere1', picture(3, 900), 'image/webp'), null);
  assert.strictEqual((await history.listBuilds(id)).builds[1].has_thumb, true);

  // Sam carries on with the map after it was published.
  await drawings.saveMap(id, samMap.map.id, { ...(await drawings.openMap(id, samMap.map.id, samNow)).document, features: samMap.document.features.slice(0, 90) }, samNow);

  // Putting an older picture back live changes what guests see and nothing in anybody's map.
  await pause();
  const back = await history.putBuildLive(id, first.build, davidUser);
  assert.ok(liveBytes().equals(picture(1)), 'guests see the first build\'s picture again');
  assert.deepStrictEqual([back.live.build, back.live.map_name, back.live.published_by, back.live.by], [first.build, 'Sam’s winter idea', 'Pat', 'David T'], 'it says who published it and who put it back');
  assert.ok(back.live.at > back.live.published_at, 'and when each happened');
  (await seasons()).forEach((season) => assert.ok(season.map_image_url.includes('border=160'), 'every season is pointed at it, with its own border'));
  list = await history.listBuilds(id);
  assert.strictEqual(list.builds.length, 3, 'going back adds no build of its own');
  assert.strictEqual((await drawings.openMap(id, samMap.map.id, samNow)).document.features.length, 90, 'Sam\'s map is untouched');
  assert.strictEqual((await parkMap.getParkMap(id)).document.features.length, parkDoc.features.length, 'and so is the park map');
  assert.strictEqual(await history.putBuildLive(id, 'bnothere1', davidUser), null);

  // Opening an older drawing makes a new map for whoever asked. Nothing is overwritten.
  // (A request always carries the user as they are now. Sam was renamed above.)
  const reopened = await history.openBuildAsMap(id, first.build, { ...samNow, name: 'Sam R' });
  assert.deepStrictEqual([reopened.map.owner_name, reopened.map.mine, reopened.map.features, reopened.document.skin.preset, reopened.document.skin.active], ['Sam R', true, 120, 'moonlit', true], 'the drawing and look as they were published');
  assert.ok(reopened.map.name.startsWith('Sam’s winter idea as published '));
  assert.notStrictEqual(reopened.map.id, samMap.map.id);
  assert.strictEqual((await drawings.openMap(id, samMap.map.id, samNow)).document.features.length, 90, 'the map it came from still holds the newer work');
  assert.strictEqual((await history.openBuildAsMap(id, first.build, patUser, 'Pat’s take')).map.name, 'Pat’s take');
  assert.strictEqual(await history.openBuildAsMap(id, 'bnothere1', samNow), null);

  // A removed user's maps stay for everyone, under their name, and their builds still say who published them.
  await users.deleteUser(sam.id, david);
  const orphan = await drawings.openMap(id, samMap.map.id, patUser);
  assert.deepStrictEqual([orphan.map.owner_name, orphan.map.shared, orphan.map.can_edit], ['Sam R', true, false]);
  assert.strictEqual((await drawings.openMap(id, samMap.map.id, davidUser)).map.can_edit, true, 'owners look after them');

  // Only so many builds are kept, and the oldest go first, pictures and previews with them.
  assert.strictEqual(history.KEEP, 4);
  for (let i = 0; i < 6; i += 1) {
    await pause();
    await history.publish(id, picture(20 + i), 'image/webp', 0, { mapId: 'park', user: davidUser });
  }
  list = await history.listBuilds(id);
  assert.strictEqual(list.builds.length, 4, 'the four newest');
  assert.strictEqual(list.live.build, list.builds[0].id, 'the newest is live');
  assert.ok(!list.builds.some((b) => b.id === first.build || b.id === shipped.id), 'older ones are dropped');
  assert.strictEqual(await history.readBuildFile(id, first.build), null);
  assert.strictEqual(fs.readdirSync(path.join(dir, 'history')).filter((name) => !name.includes('.thumb')).length, 4, 'and their pictures with them');
  assert.ok(!fs.readdirSync(path.join(dir, 'history')).some((name) => name.startsWith(first.build)), 'previews too');
  // The build guests are looking at is never dropped, however old it is.
  const oldest = list.builds[3];
  await history.putBuildLive(id, oldest.id, patUser);
  await history.prune(id, 2);
  assert.deepStrictEqual((await history.listBuilds(id)).builds.map((b) => b.id), [list.builds[0].id, list.builds[1].id, oldest.id], 'two newest and the live one');
  assert.ok(liveBytes().equals(picture(22)), 'and guests still see it');

  // A park that was publishing before history was kept starts one from what is live,
  // and carries over the fingerprint the editor used to keep on the skin.
  await db.run('DELETE FROM map_builds WHERE location_id = ?', [id]);
  await db.run('UPDATE park_maps SET live_build = NULL, live_at = NULL, live_by = NULL WHERE location_id = ?', [id]);
  await parkMap.saveSkin(id, { active: true, preset: 'forest', bakedSig: 'sold123', bakedAt: '2026-11-30T10:00:00.000Z' });
  assert.strictEqual(await history.liveInfo(id), null);
  assert.strictEqual(await history.seedHistory(), 1);
  list = await history.listBuilds(id);
  assert.strictEqual(list.builds.length, 1);
  assert.deepStrictEqual([list.live.build, list.live.map_id, list.live.sig, list.live.skinned], [list.builds[0].id, 'park', 'sold123', true]);
  assert.strictEqual(list.live.published_at, '2026-11-30T10:00:00.000Z', 'and when it was published, where the editor noted that');
  assert.ok(fs.readFileSync((await history.readBuildFile(id, list.live.build)).file).equals(liveBytes()), 'its picture is the one guests see');
  assert.ok(list.builds[0].note.startsWith('Live when map history began'));
  assert.ok(shippedBytes.length > 0);

  console.log('users, maps and history checks passed');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
