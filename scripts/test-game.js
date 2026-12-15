#!/usr/bin/env node
/**
 * Winter Guardians Rescue: the game API against a temporary SQLite database.
 * Covers realm unlocks, the Throne unlock, generated names, score checks,
 * per-park boards and the shipped game page.
 * Run: node scripts/test-game.js
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

if (!process.env.DATA_DIR) {
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ic-game-'));
}
process.env.GAME_VENUES = 'nh';

(async () => {
  const express = require('express');
  const { migrate } = require('../server/schema');
  const db = require('../server/db');
  const quest = require('../server/quest');
  const game = require('../server/game');
  const { uuid, now } = require('../server/helpers');

  await migrate();

  const app = express();
  app.use(express.json());
  app.use('/api/game', require('../server/routes/game'));
  app.use('/api', require('../server/routes/public'));
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;

  async function call(token, method, url, body) {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { 'x-guest-token': token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  }

  async function newGuest() {
    const id = uuid();
    const ts = now();
    await db.run(
      'INSERT INTO guests (id, nickname, created_at, last_seen_at, visits) VALUES (?,?,?,?,1)',
      [id, null, ts, ts]
    );
    return id;
  }

  const nh = await db.get(
    `SELECT a.* FROM adventures a JOIN locations l ON l.id = a.location_id
      WHERE l.venue_code = 'nh' AND a.is_active = 1`
  );
  assert.ok(nh, 'expected the seeded NH adventure');

  /** Make the guest a Winter Keeper the way the Throne does. */
  async function crown(guestId, adventureId = nh.id) {
    const started = await quest.startSession(guestId, adventureId, 'threshold', null, 2);
    await db.run('UPDATE quest_sessions SET quest_complete_at = ? WHERE id = ?', [now(), started.row.id]);
    return started.row.id;
  }

  /* ---------------- who may call ---------------- */
  assert.strictEqual((await call(null, 'GET', '/api/game/state?venue=nh')).status, 401, 'no guest token');
  assert.strictEqual((await call('not-a-guest', 'GET', '/api/game/state?venue=nh')).status, 401, 'unknown token');

  const guest = await newGuest();
  // Montreal is not offered until the French copy is in.
  const mtl = await call(guest, 'GET', '/api/game/state?venue=mtl');
  assert.strictEqual(mtl.status, 404);
  assert.strictEqual(mtl.body.error, 'game_not_offered');

  /* ---------------- generated names ---------------- */
  const state = await call(guest, 'GET', '/api/game/state?venue=nh');
  assert.strictEqual(state.status, 200);
  assert.strictEqual(state.body.unlocked, false);
  assert.strictEqual('monumentDone' in state.body, false, 'the game is no longer part of the Monument');
  assert.deepStrictEqual(state.body.realms, [false, false, false, false, false], 'no realm is open before a guardian is awakened');
  const NAME = new RegExp(`^(${game.NAME_FIRST.join('|')}) (${game.NAME_SECOND.join('|')}) [1-9][0-9]?$`);
  assert.match(state.body.name, NAME, 'name comes from the word lists');
  assert.strictEqual((await call(guest, 'GET', '/api/game/state?venue=nh')).body.name, state.body.name, 'name is kept');
  const rerolled = await call(guest, 'POST', '/api/game/name?venue=nh', { name: 'something rude' });
  assert.match(rerolled.body.name, NAME, 'a typed name is ignored');
  assert.notStrictEqual(rerolled.body.name, 'something rude');

  /* ---------------- the game is not a way through the Monument ---------------- */
  await quest.startSession(guest, nh.id, 'builders', null, 3);
  assert.strictEqual((await call(guest, 'POST', '/api/game/realm?venue=nh', { realm: 0, ms: 500 })).status, 400, 'too quick to be a realm');
  assert.strictEqual((await call(guest, 'POST', '/api/game/realm?venue=nh', { realm: 9, ms: 90000 })).status, 400);
  const early = await call(guest, 'POST', '/api/game/realm?venue=nh', { realm: 0, ms: 90000 });
  assert.strictEqual(early.status, 200);
  assert.strictEqual(early.body.logged, false, 'a realm that is not open to the guest is not logged');
  assert.strictEqual('counted' in early.body, false);
  assert.strictEqual(typeof quest.markBuilderGame, 'undefined', 'nothing marks the Monument from the game');

  /* ---------------- awakening a guardian in the park opens their realm ---------------- */
  {
    const walker = await newGuest();
    const started = await quest.startSession(walker, nh.id, 'threshold', null, 2);
    const awaken = (realm) => db.run(
      'INSERT INTO session_realms (id, session_id, realm, station_id, completed_at) VALUES (?,?,?,?,?)',
      [uuid(), started.row.id, realm, null, now()]
    );
    await awaken('water');
    await awaken('fire');
    const st = await call(walker, 'GET', '/api/game/state?venue=nh');
    // game order: spirit, water, earth, air, fire
    assert.deepStrictEqual(st.body.realms, [false, true, false, false, true]);
    assert.strictEqual(st.body.unlocked, false, 'the timed quest and leaderboards still wait for the Throne');
    const bootW = await call(walker, 'GET', '/api/bootstrap?venue=nh');
    assert.deepStrictEqual(bootW.body.game.realms, [false, true, false, false, true]);
    const earth = await call(walker, 'POST', '/api/game/realm?venue=nh', { realm: 2, ms: 90000 });
    assert.strictEqual(earth.body.logged, false, 'Earth is still locked for this guest');
    const spirit = await call(walker, 'POST', '/api/game/realm?venue=nh', { realm: 0, ms: 90000 });
    assert.strictEqual(spirit.body.logged, false, 'Spirit is locked too until Aurora is awakened');
    const fire = await call(walker, 'POST', '/api/game/realm?venue=nh', { realm: 4, ms: 90000 });
    assert.strictEqual(fire.body.logged, true, 'an opened realm is logged');
    const fireX = await call(walker, 'POST', '/api/game/realm?venue=nh', { realm: 4, ms: 90000, extended: true });
    assert.strictEqual(fireX.body.logged, false, 'extended realms wait for the Throne');
    const after = await quest.loadSession(walker, nh.id);
    assert.strictEqual(after.builder_game_at, null, 'playing never touches the Monument');
    const ev = await db.all('SELECT type FROM quest_events WHERE guest_id = ?', [walker]);
    assert.strictEqual(ev.filter((e) => e.type === 'game_realm').length, 1, 'logged once');
    assert.strictEqual((await call(walker, 'POST', '/api/game/run?venue=nh')).status, 403, 'no timed quest before the Throne');
    // It stays open on a later day, and a wiped quest takes it away again.
    await db.run(`UPDATE quest_sessions SET operating_date = '2020-01-01' WHERE id = ?`, [started.row.id]);
    assert.deepStrictEqual((await call(walker, 'GET', '/api/game/state?venue=nh')).body.realms, [false, true, false, false, true]);
    await db.run('UPDATE quest_sessions SET reset_at = ? WHERE id = ?', [now(), started.row.id]);
    assert.deepStrictEqual((await call(walker, 'GET', '/api/game/state?venue=nh')).body.realms, [false, false, false, false, false]);
  }

  const session = await quest.loadSession(guest, nh.id);
  assert.strictEqual(quest.publicSession(session, []).winterKeeper, false, 'the game never makes a Winter Keeper');

  /* ---------------- locked until the Throne ---------------- */
  assert.strictEqual((await call(guest, 'POST', '/api/game/run?venue=nh')).status, 403);
  const lockedSubmit = await call(guest, 'POST', '/api/game/submit?venue=nh', {
    board: 'full', ms: 300000, version: 'mobile', parts: [60000, 60000, 60000, 60000, 60000],
  });
  assert.strictEqual(lockedSubmit.status, 403);
  let boot = await call(guest, 'GET', '/api/bootstrap?venue=nh');
  assert.deepStrictEqual(boot.body.game, { enabled: true, unlocked: false, realms: [false, false, false, false, false] });

  await db.run('UPDATE quest_sessions SET quest_complete_at = ? WHERE id = ?', [now(), session.id]);
  assert.strictEqual((await call(guest, 'GET', '/api/game/state?venue=nh')).body.unlocked, true);
  boot = await call(guest, 'GET', '/api/bootstrap?venue=nh');
  assert.deepStrictEqual(boot.body.game, { enabled: true, unlocked: true, realms: [true, true, true, true, true] });
  const keeperX = await call(guest, 'POST', '/api/game/realm?venue=nh', { realm: 2, ms: 150000, extended: true });
  assert.strictEqual(keeperX.body.logged, true, 'a Winter Keeper plays the extended realms');

  // Still open on a later day: an old finished quest is enough.
  await db.run(`UPDATE quest_sessions SET operating_date = '2020-01-01' WHERE id = ?`, [session.id]);
  assert.strictEqual(await quest.loadSession(guest, nh.id), null, 'no quest today');
  assert.strictEqual((await call(guest, 'GET', '/api/game/state?venue=nh')).body.unlocked, true);
  // A quest wiped by the admin reset no longer counts.
  await db.run('UPDATE quest_sessions SET reset_at = ? WHERE id = ?', [now(), session.id]);
  assert.strictEqual((await call(guest, 'GET', '/api/game/state?venue=nh')).body.unlocked, false);
  await db.run('UPDATE quest_sessions SET reset_at = NULL WHERE id = ?', [session.id]);

  /* ---------------- score checks ---------------- */
  const player = await game.ensurePlayer(guest);
  const at = Date.now();
  const longAgo = { started_at: new Date(at - 3600 * 1000).toISOString() };
  const good = { board: 'full', ms: 300000, version: 'desktop', parts: [60000, 60000, 60000, 60000, 60000] };
  assert.strictEqual(game.validateScore(good, { run: longAgo, player, at }).ok, true);
  const bad = (change, opts = {}) => game.validateScore({ ...good, ...change }, { run: longAgo, player, at, ...opts });
  assert.strictEqual(bad({ board: 'speedrun' }).error, 'bad_board');
  assert.strictEqual(bad({ version: 'console' }).error, 'bad_version');
  assert.strictEqual(bad({ ms: 1000, parts: [200, 200, 200, 200, 200] }).error, 'bad_time');
  assert.strictEqual(bad({ ms: 300000.5 }).error, 'bad_time');
  assert.strictEqual(bad({ parts: [60000, 60000, 60000, 60000] }).error, 'bad_parts', 'five parts for a quest');
  assert.strictEqual(bad({ parts: [296000, 1000, 1000, 1000, 1000] }).error, 'bad_parts', 'no realm in a second');
  assert.strictEqual(bad({ parts: [60000, 60000, 60000, 60000, 70000] }).error, 'bad_parts', 'parts add up');
  assert.strictEqual(bad({}, { run: null }).error, 'bad_run', 'a quest needs its run');
  assert.strictEqual(
    bad({}, { run: { started_at: new Date(at - 100000).toISOString() } }).error,
    'too_fast',
    'five minutes of play cannot fit in 100 seconds'
  );
  const full100 = { board: 'completion', ms: 360000, version: 'mobile', parts: [60000, 60000, 60000, 60000, 60000, 60000] };
  assert.strictEqual(game.validateScore(full100, { player, at }).error, 'too_fast', 'player only just created');
  assert.strictEqual(
    game.validateScore(full100, { player: { created_at: new Date(at - 7200 * 1000).toISOString() }, at }).ok,
    true
  );

  /* ---------------- submitting over HTTP ---------------- */
  const run = await call(guest, 'POST', '/api/game/run?venue=nh');
  assert.strictEqual(run.status, 200);
  assert.ok(run.body.runId);
  // Straight after Start Quest, a five-minute time is impossible.
  const instant = await call(guest, 'POST', '/api/game/submit?venue=nh', { ...good, runId: run.body.runId });
  assert.strictEqual(instant.status, 400);
  assert.strictEqual(instant.body.error, 'too_fast');
  // Someone else's run id is no use.
  const other = await newGuest();
  await crown(other);
  const stolen = await call(other, 'POST', '/api/game/submit?venue=nh', { ...good, runId: run.body.runId });
  assert.strictEqual(stolen.body.error, 'bad_run');

  const backdate = (id, minutes) => db.run(
    'UPDATE game_runs SET started_at = ? WHERE id = ?',
    [new Date(Date.now() - minutes * 60000).toISOString(), id]
  );
  await backdate(run.body.runId, 30);
  const first = await call(guest, 'POST', '/api/game/submit?venue=nh', { ...good, runId: run.body.runId });
  assert.strictEqual(first.status, 200);
  assert.deepStrictEqual(
    { best: first.body.best, bestMs: first.body.bestMs, rank: first.body.rank, hasPrev: 'previousMs' in first.body },
    { best: true, bestMs: 300000, rank: 1, hasPrev: false }
  );

  // A slower time keeps the best; a faster one replaces it.
  const slower = await call(guest, 'POST', '/api/game/submit?venue=nh', {
    ...good, ms: 400000, parts: [80000, 80000, 80000, 80000, 80000], runId: run.body.runId,
  });
  assert.deepStrictEqual([slower.body.best, slower.body.bestMs, slower.body.previousMs], [false, 300000, 300000]);
  const faster = await call(guest, 'POST', '/api/game/submit?venue=nh', {
    ...good, ms: 250000, parts: [50000, 50000, 50000, 50000, 50000], runId: run.body.runId,
  });
  assert.deepStrictEqual([faster.body.best, faster.body.bestMs, faster.body.previousMs], [true, 250000, 300000]);

  const otherRun = await call(other, 'POST', '/api/game/run?venue=nh');
  await backdate(otherRun.body.runId, 30);
  const otherScore = await call(other, 'POST', '/api/game/submit?venue=nh', {
    ...good, ms: 200000, parts: [40000, 40000, 40000, 40000, 40000], version: 'mobile', runId: otherRun.body.runId,
  });
  assert.strictEqual(otherScore.body.rank, 1);

  const board = await call(guest, 'GET', '/api/game/leaderboard?venue=nh&board=full&limit=25');
  assert.strictEqual(board.status, 200);
  assert.deepStrictEqual(board.body.entries.map((e) => e.ms), [200000, 250000], 'one row per guest, fastest first');
  assert.deepStrictEqual(board.body.entries.map((e) => e.me), [false, true]);
  assert.strictEqual(board.body.entries[0].version, 'mobile');
  assert.match(board.body.entries[1].name, NAME);
  const raw = JSON.stringify(board.body);
  assert.ok(!raw.includes(guest) && !raw.includes(other), 'guest tokens never appear on the board');
  assert.deepStrictEqual(
    (await call(guest, 'GET', '/api/game/leaderboard?venue=nh&board=completion')).body.entries,
    [],
    'boards are separate'
  );
  assert.strictEqual((await call(guest, 'GET', '/api/game/leaderboard?venue=nh&board=nope')).status, 400);

  /* ---------------- each park has its own boards ---------------- */
  const mtlAdv = await db.get(
    `SELECT a.* FROM adventures a JOIN locations l ON l.id = a.location_id
      WHERE l.venue_code = 'mtl' AND a.is_active = 1`
  );
  assert.ok(mtlAdv, 'expected the Montreal adventure');
  assert.strictEqual(await game.isUnlocked(guest, mtlAdv), false, 'a New Hampshire Winter Keeper is not one in Montreal');
  process.env.GAME_VENUES = 'nh,mtl';
  assert.strictEqual((await call(guest, 'GET', '/api/game/state?venue=mtl')).body.unlocked, false);
  const visitor = await newGuest();
  await crown(visitor, mtlAdv.id);
  const mtlRun = await call(visitor, 'POST', '/api/game/run?venue=mtl');
  await backdate(mtlRun.body.runId, 30);
  const mtlScore = await call(visitor, 'POST', '/api/game/submit?venue=mtl', { ...good, runId: mtlRun.body.runId });
  assert.strictEqual(mtlScore.body.rank, 1, 'Montreal ranks on its own');
  assert.strictEqual((await call(visitor, 'GET', '/api/game/leaderboard?venue=mtl&board=full')).body.entries.length, 1);
  assert.strictEqual((await call(guest, 'GET', '/api/game/leaderboard?venue=nh&board=full')).body.entries.length, 2);
  process.env.GAME_VENUES = 'nh';

  /* ---------------- rate limit ---------------- */
  let limited = false;
  for (let i = 0; i < 25 && !limited; i += 1) {
    limited = (await call(other, 'POST', '/api/game/name?venue=nh')).status === 429;
  }
  assert.ok(limited, 'renaming over and over is slowed down');

  /* ---------------- the shipped game page ---------------- */
  const page = fs.readFileSync(path.join(__dirname, '..', 'public', 'play', 'index.html'), 'utf8');
  const code = page.split('\n').filter((line) => !line.startsWith('const DATA=')).join('\n');
  assert.ok(!code.includes('window.__cq'), 'debug hook removed');
  assert.ok(!code.includes('#secret-realm') && !code.includes('prog.cheat'), 'secret-realm link removed');
  assert.ok(!code.includes('wgr_player_id'), 'no player id of its own');
  assert.ok(!code.includes("'cq_save'") && !code.includes("'cq_prog'"), 'save keys renamed');
  assert.ok(!/<input\b/i.test(code), 'no typed name');
  assert.ok(!code.includes('you are now a'), 'the game does not hand out the title');
  assert.ok(code.includes("'x-guest-token'") && code.includes('ic.guest.v1'), 'uses the Castle Quest guest');
  // Controls: fingers are followed across the whole pad, and held input is dropped when play stops.
  assert.ok(!code.includes("'pointerleave'") && !code.includes('bindT('), 'old per-button touch handling is gone');
  assert.ok(code.includes('function clearInput()') && code.includes("addEventListener('pointermove'"), 'pad tracks fingers');
  assert.ok(!code.includes('backdrop-filter'), 'no live blur over the moving picture');
  // Feel, music and fair mechanics.
  assert.ok(code.includes('const MUS=') && ['title', 'aurora', 'cascade', 'granite', 'summit', 'ember'].every((k) => code.includes(`${k}:{bpm:`)), 'a piece of music for the title and each realm');
  assert.ok(code.includes('function gustStrength()') && !code.includes('windF'), 'wind is a steady headwind, not a growing force');
  assert.ok(!code.includes('startLevel(lvlIdx,true);return;}'), 'running out of hearts does not restart the realm');
  assert.ok(!/e\.vx=[^;]*Math\.random/.test(code), 'critters start the same way every run');
  assert.ok(code.includes('const MEDAL_S=') && code.includes('function realmOpen('), 'medals and per-realm unlocks');

  /* ---------------- French: every story line, sign and generated name has a translation ---------------- */
  {
    const table = code.slice(code.indexOf('const FR={'), code.indexOf('const TR_CACHE='));
    const rest = code.replace(table, '');
    const quoted = (text) => [`'${text}'`, `"${text}"`].some((q) => table.includes(`${q}:`));
    // the five guardians' stories, as written in the realm data
    const lore = [...rest.matchAll(/lore:(\{.*?\})\},?\n/g)].map((m) => JSON.parse(m[1]));
    assert.strictEqual(lore.length, 5, 'five guardian stories');
    for (const story of lore) {
      for (const line of [...story.tease, story.prin, story.awake, story.meet, story.fact]) {
        assert.ok(quoted(line), `French for story line: ${line.slice(0, 60)}`);
      }
    }
    // every signpost in the platform realms
    const signs = [...rest.matchAll(/\.sign\(\d+,(?:tc\?)?'([^']+)'(?::'([^']+)')?,(?:tc\?)?'([^']+)'(?::'([^']+)')?\)/g)]
      .flatMap((m) => m.slice(1).filter(Boolean));
    assert.ok(signs.length >= 18, 'found the signposts');
    for (const text of signs) assert.ok(quoted(text), `French for sign: ${text}`);
    // every word the server can put in a generated name
    for (const word of game.NAME_FIRST) assert.ok(new RegExp(`\\b${word}:\\[`).test(table), `French for name word: ${word}`);
    for (const word of game.NAME_SECOND) assert.ok(table.includes(`${word}:[`) || table.includes(`'${word}':[`), `French for name animal: ${word}`);
    // the site's convention: guests are addressed as "vous"
    assert.ok(!/\b(tu|ton|ta|tes|toi)\b/i.test(table.replace(/[A-Za-z ]+':/g, '')), 'French uses vous, not tu');
  }
  // the game is a reward only, and the extended realms are there for Winter Keepers
  {
    const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app.js'), 'utf8');
    assert.ok(!/gameOfferHtml|It counts here in place of the quiz|marked as played/.test(app), 'no game offer at the Monument');
    assert.ok(/data-open-game="\$\{escapeHtml\(realm\)\}"/.test(app), "an awakened guardian's page opens their realm");
    assert.ok(!/SRV\.realms\[0\]=true/.test(code) && /realms:\[false,false,false,false,false\]/.test(code), 'no starter realm in the game');
    assert.ok(!/monumentDone/.test(code), 'the game knows nothing of the Monument');
    const extBlock = (code.match(/function EXT_SCRIPTS\(b\)\{return \[([\s\S]*?)\n\];\}/) || [])[1] || '';
    assert.strictEqual((extBlock.match(/\(\)=>b\./g) || []).length, 4, 'four extended platform realms');
    assert.ok(/\n null,\n/.test(extBlock), 'the slide has its own extension');
    assert.ok(/if\(ext&&!sec\)b\.s\(/.test(code), 'extended slide');
    assert.ok(/const open=rExt\?SRV\.unlocked:realmOpen\(i\)/.test(code), 'extended realms need the Throne');
    const medals = JSON.parse('[' + (code.match(/const MEDAL_S=\[([\s\S]*?)\];/) || [])[1].replace(/\/\/[^\n]*/g, '') + ']');
    assert.strictEqual(medals.length, 10, 'medal times for five realms and five extended realms');
    for (const text of ['Extended', 'EXTENDED REALM', '🔒 Opens at the Throne',
      'Each guardian you awaken in the park opens their realm here. Finish the quest at the Throne to open the extended realms.',
      'Longer, tougher versions of every realm. A reward for finishing the quest at the Throne.']) {
      assert.ok(code.includes(`'${text}':'`), `French for: ${text}`);
    }
  }
  // the heading font kerns "oo" and "he" into an overlap; every element that uses it must switch kerning off
  {
    const rule = (code.match(/\n([^\n{]+)\{font-kerning:none;[^}]*\}/) || [])[1] || '';
    assert.ok(rule, 'heading kerning rule present');
    const sels = [...code.matchAll(/\n([#.][^{\n]+)\{font-family:'Cinzel Decorative'/g)].map((m) => m[1].trim());
    assert.ok(sels.length >= 8, 'found the heading styles');
    for (const sel of sels) assert.ok(rule.split(',').map((x) => x.trim()).includes(sel), `kerning off for ${sel}`);
    assert.ok(rule.includes('[style*="Cinzel"]'), 'kerning off for inline heading styles');
    for (const m of code.matchAll(/g\.font='\d+ \d+px "Cinzel Decorative"'/g)) {
      assert.ok(/fontKerning='none'/.test(code.slice(Math.max(0, m.index - 200), m.index)), 'kerning off for canvas headings');
    }
  }
  assert.ok(/'use strict';\n\(\(\)=>\{/.test(code) && /\}\)\(\);\n<\/script>/.test(code), 'script is wrapped');

  await new Promise((resolve) => server.close(resolve));
  console.log('game: ok');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
