#!/usr/bin/env node
/**
 * Generate a Guardian recording with ElevenLabs, through the real admin route,
 * with ElevenLabs itself stood in for so no key or credits are needed.
 * Run: node scripts/test-elevenlabs.js
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ic-tts-'));
process.env.ADMIN_PASSWORD = 'the-server-password';
delete process.env.ELEVENLABS_API_KEY;
delete process.env.ELEVENLABS_VOICE_ID;

(async () => {
  const express = require('express');
  const { migrate } = require('../server/schema');
  const { installBundledMaps } = require('../server/installBundledMaps');
  const { router } = require('../server/routes/admin');
  const elevenlabs = require('../server/elevenlabs');

  assert.strictEqual(elevenlabs.speakable('**Summit** is _here_.\n\n\n\nHi [there](http://x)'), 'Summit is here.\n\nHi there');

  await migrate();
  await installBundledMaps();
  const app = express();
  app.use(express.json({ limit: '256kb' }));
  app.use('/api/admin', router);
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const realFetch = globalThis.fetch;

  const call = async (method, url, { token, body } = {}) => {
    const res = await realFetch(base + url, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };

  const owner = (await call('POST', '/api/admin/login', { body: { username: '', password: 'the-server-password' } })).body.token;
  const state = (await call('GET', '/api/admin/state', { token: owner })).body;
  const made = await call('POST', '/api/admin/touchpoints', {
    token: owner,
    body: { adventure_id: state.adventure.id, type: 'guardian', title: 'Test Guardian', body: 'Meet **me** here.', discover_body: '', published: false },
  });
  assert.strictEqual(made.status, 201);
  const id = made.body.id;

  // Not set up: the admin hides the button, and the route says why.
  assert.deepStrictEqual((await call('GET', '/api/admin/tts', { token: owner })).body, { configured: false });
  let res = await call('POST', `/api/admin/touchpoints/${id}/audio/meet/generate`, { token: owner, body: {} });
  assert.strictEqual(res.status, 503);
  assert.strictEqual(res.body.error, 'not_configured');

  process.env.ELEVENLABS_API_KEY = 'test-key';
  process.env.ELEVENLABS_VOICE_ID = 'voice123';
  assert.deepStrictEqual((await call('GET', '/api/admin/tts', { token: owner })).body, { configured: true });

  // Stand in for ElevenLabs: answer with a small MP3 (ID3 header) and record what was asked.
  const asked = [];
  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith(base)) return realFetch(url, options);
    asked.push({ url: String(url), options });
    if (JSON.parse(options.body).text.includes('FAIL')) {
      return new Response(JSON.stringify({ detail: { status: 'voice_not_found', message: 'A voice with that ID was not found.' } }), { status: 404 });
    }
    return new Response(Buffer.concat([Buffer.from('ID3'), Buffer.alloc(64, 1)]), { status: 200, headers: { 'Content-Type': 'audio/mpeg' } });
  };

  res = await call('POST', `/api/admin/touchpoints/${id}/audio/meet/generate`, { token: owner, body: {} });
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  assert.match(res.body.audio_url, new RegExp(`^/recordings/${id}/meet\\?v=`));
  assert.strictEqual(asked.length, 1);
  assert.ok(asked[0].url.startsWith('https://api.elevenlabs.io/v1/text-to-speech/voice123'));
  assert.strictEqual(asked[0].options.headers['xi-api-key'], 'test-key');
  const sent = JSON.parse(asked[0].options.body);
  assert.strictEqual(sent.text, 'Meet me here.');
  assert.strictEqual(sent.model_id, 'eleven_multilingual_v2');
  const file = path.join(process.env.DATA_DIR, 'recordings', `${id}-meet.mp3`);
  assert.ok(fs.existsSync(file), 'the MP3 is saved where Listen plays it from');

  // No Discover text yet.
  res = await call('POST', `/api/admin/touchpoints/${id}/audio/discover/generate`, { token: owner, body: {} });
  assert.strictEqual(res.status, 400);
  assert.strictEqual(res.body.error, 'no_text');

  // ElevenLabs refuses: its reason reaches the admin, and nothing is overwritten.
  await call('PATCH', `/api/admin/touchpoints/${id}`, { token: owner, body: { body: 'FAIL please' } });
  res = await call('POST', `/api/admin/touchpoints/${id}/audio/meet/generate`, { token: owner, body: {} });
  assert.strictEqual(res.status, 502);
  assert.match(res.body.message, /not found/);
  assert.ok(fs.existsSync(file), 'the earlier recording is kept');

  // French: reads the French the Montreal site shows for the saved English text.
  const { frenchFor } = require('../server/frenchCopy');
  const db = require('../server/db');
  const guardian = await db.get("SELECT id, body FROM touchpoints WHERE type = 'guardian' AND body IS NOT NULL LIMIT 1");
  const french = frenchFor(guardian.body);
  assert.ok(french && french !== guardian.body, 'the seeded Guardian stories have French');
  asked.length = 0;
  res = await call('POST', `/api/admin/touchpoints/${guardian.id}/audio/meet_fr/generate`, { token: owner, body: {} });
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  assert.match(res.body.audio_url_fr, new RegExp(`^/recordings/${guardian.id}/meet_fr\\?v=`));
  assert.strictEqual(JSON.parse(asked[0].options.body).text, elevenlabs.speakable(french));
  assert.ok(fs.existsSync(path.join(process.env.DATA_DIR, 'recordings', `${guardian.id}-meet_fr.mp3`)));
  assert.ok(!res.body.audio_url || res.body.audio_url !== res.body.audio_url_fr, 'English and French stay apart');

  // English with no French in the translation list: said plainly, nothing sent to ElevenLabs.
  await call('PATCH', `/api/admin/touchpoints/${id}`, { token: owner, body: { body: 'A brand new story nobody has translated.' } });
  asked.length = 0;
  res = await call('POST', `/api/admin/touchpoints/${id}/audio/meet_fr/generate`, { token: owner, body: {} });
  assert.strictEqual(res.status, 400);
  assert.strictEqual(res.body.error, 'no_french');
  assert.strictEqual(asked.length, 0);

  // Unknown kind.
  res = await call('POST', `/api/admin/touchpoints/${id}/audio/other/generate`, { token: owner, body: {} });
  assert.strictEqual(res.status, 404);

  globalThis.fetch = realFetch;
  server.close();
  console.log('elevenlabs: ok');
  process.exit(0);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
