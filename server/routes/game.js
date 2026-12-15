/**
 * Guest API for Winter Guardians Rescue (/play). Mounted at /api/game.
 * Every route takes ?venue= like the rest of the guest API and reads the
 * guest from x-guest-token. The game never makes a guest of its own: it is
 * only opened from inside Castle Quest, which already has one.
 */
const express = require('express');
const db = require('../db');
const { clean } = require('../helpers');
const { resolveAdventure } = require('../adventures');
const quest = require('../quest');
const game = require('../game');

const router = express.Router();

/* ------------------------------------------------------------------ *
 * A small fixed-window limiter, kept in memory. One web service runs the
 * park, so there is nothing to share it with.
 * ------------------------------------------------------------------ */
const WINDOW_MS = 60 * 1000;
const buckets = new Map();

function limit(max, bucket) {
  return (req, res, next) => {
    const who = req.get('x-guest-token') || req.ip || 'anon';
    const key = `${bucket}:${who}`;
    const at = Date.now();
    let entry = buckets.get(key);
    if (!entry || at - entry.start >= WINDOW_MS) {
      entry = { start: at, n: 0 };
      buckets.set(key, entry);
    }
    entry.n += 1;
    if (buckets.size > 20000) {
      for (const [k, v] of buckets) if (at - v.start >= WINDOW_MS) buckets.delete(k);
    }
    if (entry.n > max) {
      res.set('Retry-After', String(Math.ceil((entry.start + WINDOW_MS - at) / 1000)));
      return res.status(429).json({ error: 'slow_down' });
    }
    next();
  };
}

router.use(limit(120, 'all'));

/** A failed query answers 500 through the app's error handler instead of hanging. */
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

async function context(req, res) {
  const venueCode = clean(req.query.venue, 20);
  const adventure = await resolveAdventure({ venueCode: venueCode || null });
  if (!adventure) {
    res.status(404).json({ error: 'adventure_not_found' });
    return null;
  }
  if (!game.enabledFor(adventure)) {
    res.status(404).json({ error: 'game_not_offered' });
    return null;
  }
  const token = req.get('x-guest-token');
  const guest = token ? await db.get('SELECT * FROM guests WHERE id = ?', [token]) : null;
  if (!guest) {
    res.status(401).json({ error: 'no_guest' });
    return null;
  }
  return { adventure, guest };
}

/** What this guest may play, and under which name. */
router.get('/state', wrap(async (req, res) => {
  const ctx = await context(req, res);
  if (!ctx) return;
  const [player, unlocked, pack] = await Promise.all([
    game.ensurePlayer(ctx.guest.id),
    game.isUnlocked(ctx.guest.id, ctx.adventure),
    quest.sessionWithRealms(ctx.guest.id, ctx.adventure.id),
  ]);
  res.json({
    venue: ctx.adventure.venue_code || 'nh',
    name: player.name,
    unlocked,
    // realms open to this guest, in game order: spirit, water, earth, air, fire
    realms: await game.openRealms(ctx.guest.id, ctx.adventure, unlocked),
    monumentDone: Boolean(pack.row?.builder_game_at),
  });
}));

/** A new generated name. Guests never type one. */
router.post('/name', limit(20, 'name'), wrap(async (req, res) => {
  const ctx = await context(req, res);
  if (!ctx) return;
  res.json({ name: await game.rerollName(ctx.guest.id) });
}));

/**
 * A realm was freed. With a live quest, freeing any realm that is open to this
 * guest marks the Builder's Monument as played. Realm times are not scores.
 */
router.post('/realm', limit(30, 'realm'), wrap(async (req, res) => {
  const ctx = await context(req, res);
  if (!ctx) return;
  const realm = Number(req.body?.realm);
  const ms = Number(req.body?.ms);
  if (!Number.isInteger(realm) || realm < 0 || realm > 4) return res.status(400).json({ error: 'bad_realm' });
  if (!Number.isInteger(ms) || ms < game.MIN_PART_MS) return res.status(400).json({ error: 'bad_time' });

  let counted = false;
  let already = false;
  const unlocked = await game.isUnlocked(ctx.guest.id, ctx.adventure);
  const open = await game.openRealms(ctx.guest.id, ctx.adventure, unlocked);
  if (open[realm]) {
    const pack = await quest.requireLiveSession(ctx.guest.id, ctx.adventure.id);
    if (!pack.error) {
      const marked = await quest.markBuilderGame(pack.row);
      counted = true;
      already = marked.already;
      if (!marked.already) {
        await quest.track(marked.row, 'builder_game_completed', { station: 'builders', payload: { ms, realm: game.GAME_REALMS[realm] } }, req);
        await quest.track(marked.row, 'challenge_complete', { station: 'builders', payload: { type: 'game' } }, req);
      }
    }
  }
  res.json({ ok: true, counted, alreadyCompleted: already });
}));

/** Start Quest: the server notes the time so a finish can be checked against it. */
router.post('/run', limit(20, 'run'), wrap(async (req, res) => {
  const ctx = await context(req, res);
  if (!ctx) return;
  if (!(await game.isUnlocked(ctx.guest.id, ctx.adventure))) return res.status(403).json({ error: 'locked' });
  await game.ensurePlayer(ctx.guest.id);
  res.json({ runId: await game.startRun(ctx.guest.id, ctx.adventure.id) });
}));

router.get('/leaderboard', wrap(async (req, res) => {
  const ctx = await context(req, res);
  if (!ctx) return;
  const board = String(req.query.board || 'full');
  if (!game.BOARDS.includes(board)) return res.status(400).json({ error: 'bad_board' });
  res.json({
    board,
    entries: await game.topScores(ctx.adventure.id, board, req.query.limit, ctx.guest.id),
  });
}));

router.post('/submit', limit(10, 'submit'), wrap(async (req, res) => {
  const ctx = await context(req, res);
  if (!ctx) return;
  if (!(await game.isUnlocked(ctx.guest.id, ctx.adventure))) return res.status(403).json({ error: 'locked' });

  const player = await game.ensurePlayer(ctx.guest.id);
  const runId = clean(req.body?.runId, 80);
  const run = runId
    ? await db.get(
      'SELECT * FROM game_runs WHERE id = ? AND guest_id = ? AND adventure_id = ?',
      [runId, ctx.guest.id, ctx.adventure.id]
    )
    : null;

  const check = game.validateScore(req.body, { run, player });
  if (!check.ok) return res.status(400).json({ error: check.error });

  const saved = await game.saveScore(ctx.guest.id, ctx.adventure.id, check);
  await quest.track(null, 'game_score', {
    guestId: ctx.guest.id,
    adventureId: ctx.adventure.id,
    payload: { board: check.board, ms: check.ms, version: check.version, best: saved.best },
  }, req);

  res.json({
    ok: true,
    best: saved.best,
    bestMs: saved.bestMs,
    ...(saved.previousMs == null ? {} : { previousMs: saved.previousMs }),
    rank: saved.rank,
    name: player.name,
  });
}));

module.exports = router;
