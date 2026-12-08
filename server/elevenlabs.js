/**
 * Guardian story voice from ElevenLabs.
 *
 * The key and the voice come from the same ElevenLabs account (a voice ID only
 * works with a key from the account that owns it). Both stay on the server:
 *   ELEVENLABS_API_KEY   the account's API key (text to speech is all it needs)
 *   ELEVENLABS_VOICE_ID  the voice to read the stories
 *   ELEVENLABS_MODEL_ID  optional, defaults to eleven_v4 (follows [delivery cues])
 *   ELEVENLABS_STABILITY optional, 0 to 1, default 0.35: lower is livelier
 */
const API = 'https://api.elevenlabs.io/v1/text-to-speech';
const DEFAULT_MODEL = 'eleven_v4';
const DEFAULT_STABILITY = 0.35;
const MAX_CHARS = 9000;

function settings() {
  const key = String(process.env.ELEVENLABS_API_KEY || '').trim();
  const voice = String(process.env.ELEVENLABS_VOICE_ID || '').trim();
  const model = String(process.env.ELEVENLABS_MODEL_ID || '').trim() || DEFAULT_MODEL;
  const raw = Number.parseFloat(process.env.ELEVENLABS_STABILITY);
  const stability = Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : DEFAULT_STABILITY;
  return { key, voice, model, stability };
}

function isConfigured() {
  const { key, voice } = settings();
  return Boolean(key && voice);
}

/** Story text as it should be read aloud: no markdown marks, tidy spacing. */
function speakable(text) {
  return String(text || '')
    .replace(/[*_`#>]+/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Read text in the configured voice. Resolves to an MP3 buffer.
 * Throws an Error whose `code` is not_configured, too_long, or tts_failed.
 */
async function synthesize(text, { language = 'en', fetchImpl = globalThis.fetch } = {}) {
  const { key, voice, model, stability } = settings();
  if (!key || !voice) throw Object.assign(new Error('ElevenLabs is not set up on the server.'), { code: 'not_configured' });
  const clean = speakable(text);
  if (!clean) throw Object.assign(new Error('There is no text to read.'), { code: 'no_text' });
  if (clean.length > MAX_CHARS) throw Object.assign(new Error('That story is too long for one recording.'), { code: 'too_long' });

  const res = await fetchImpl(`${API}/${encodeURIComponent(voice)}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: {
      'xi-api-key': key,
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg',
    },
    body: JSON.stringify({
      text: clean,
      model_id: model,
      language_code: language,
      voice_settings: { stability, similarity_boost: 0.75 },
    }),
  });

  if (!res.ok) {
    let detail = '';
    try {
      const body = await res.json();
      detail = body?.detail?.message || body?.detail?.status || (typeof body?.detail === 'string' ? body.detail : '');
    } catch { /* not JSON */ }
    throw Object.assign(new Error(detail || `ElevenLabs answered ${res.status}.`), {
      code: 'tts_failed',
      status: res.status,
    });
  }
  return Buffer.from(await res.arrayBuffer());
}

module.exports = { isConfigured, synthesize, speakable };
