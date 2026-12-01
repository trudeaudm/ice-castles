const fs = require('fs');
const path = require('path');
const express = require('express');
const { migrate } = require('./schema');
const { MAPS_DIR } = require('./parkMap');
const { installBundledMaps } = require('./installBundledMaps');
const { seedHistory } = require('./mapHistory');
const { recordingFile } = require('./recordings');
const publicRoutes = require('./routes/public');
const { router: adminRoutes } = require('./routes/admin');
const db = require('./db');
const {
  PUBLIC_DIR,
  computeBuildId,
  applyBuildToHtml,
  applyBuildToServiceWorker,
  readServiceWorkerSource,
} = require('./buildId');

const app = express();
const PORT = process.env.PORT || 3000;
const BUILD_ID = computeBuildId();
const RESERVED = new Set(['api', 'admin', 'assets', 'vendor', 'js', 's', 'healthz', 'maps', 'recordings']);
/* Public guest flag — not a secret. Default off until launch readiness.
   Set GUEST_REDUCED_MOTION=1 to honor prefers-reduced-motion in the guest app. */
const GUEST_REDUCED_MOTION = /^(1|true|yes|on)$/i.test(String(process.env.GUEST_REDUCED_MOTION || ''));

function sendGuestApp(res) {
  const filePath = path.join(PUBLIC_DIR, 'index.html');
  fs.readFile(filePath, 'utf8', (err, html) => {
    if (err) {
      console.error('[guest-app]', err);
      return res.status(500).end();
    }
    const flags = JSON.stringify({ reducedMotion: GUEST_REDUCED_MOTION });
    const inject = `<script>window.__CQ_FLAGS__=${flags};window.__CQ_BUILD__=${JSON.stringify(BUILD_ID)};</script>`;
    const versioned = applyBuildToHtml(html, BUILD_ID);
    const body = versioned.includes('</head>')
      ? versioned.replace('</head>', `${inject}\n</head>`)
      : `${inject}${versioned}`;
    res.set('Cache-Control', 'no-cache');
    res.type('html').send(body);
  });
}

app.set('trust proxy', 1);
app.use(express.json({ limit: '256kb' }));

app.use((req, res, next) => {
  if (req.path === '/' || req.path.endsWith('.html') || req.path === '/sw.js') {
    res.set('Cache-Control', 'no-cache');
  }
  next();
});

app.get('/api/version', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ build: BUILD_ID });
});

/* Fresh SW per deploy: new cache name + shell ?v= so phones drop the old shell. */
app.get('/sw.js', (_req, res) => {
  try {
    const source = applyBuildToServiceWorker(readServiceWorkerSource(), BUILD_ID);
    res.set('Cache-Control', 'no-cache');
    res.type('application/javascript').send(source);
  } catch (err) {
    console.error('[sw]', err);
    res.status(500).end();
  }
});

app.use('/api', publicRoutes);
app.use('/api/admin', adminRoutes);

app.get('/recordings/:id/:kind', (req, res) => {
  const file = recordingFile(req.params.id, req.params.kind);
  if (!file) return res.status(404).end();
  res.sendFile(file);
});

app.get('/healthz', async (_req, res) => {
  try {
    await db.get('SELECT 1 AS ok');
    res.json({ ok: true, engine: db.usingPostgres ? 'postgres' : 'sqlite' });
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err.message || err) });
  }
});

/**
 * Physical amenity codes still use /s/CODE.
 * If that marker is a Castle Quest station, send the guest to the permanent URL.
 */
async function redirectScan(req, res, preferredSlug) {
  const code = String(req.params.code).replace(/[^A-Za-z0-9-]/g, '').toUpperCase();
  const poi = await db.get(
    `SELECT p.id, p.scan_code, l.slug AS location_slug, l.venue_code
       FROM pois p
       LEFT JOIN adventures a ON a.id = p.adventure_id
       LEFT JOIN locations l ON l.id = a.location_id
      WHERE p.scan_code = ?`,
    [code]
  );
  if (poi) {
    const station = await db.get(
      `SELECT t.slug, l.venue_code
         FROM touchpoints t
         JOIN adventures a ON a.id = t.adventure_id
         JOIN locations l ON l.id = a.location_id
        WHERE t.poi_id = ? AND t.published = 1
        ORDER BY t.sort_order LIMIT 1`,
      [poi.id]
    );
    if (station) {
      const venue = station.venue_code || poi.venue_code || 'nh';
      return res.redirect(302, `/${venue}/${station.slug}`);
    }
  }
  // Amenity markers that are not Castle Quest stations. Prefer a query the
  // current guest router understands; older printed material may still use #/scan/.
  const slug = preferredSlug || poi?.location_slug || poi?.venue_code;
  const base = slug ? `/${slug}` : '';
  res.redirect(302, `${base}?scan=${encodeURIComponent(code)}`);
}

app.get('/s/:code', (req, res) => redirectScan(req, res, null));
app.get('/:locationSlug/s/:code', (req, res) => {
  if (RESERVED.has(String(req.params.locationSlug).toLowerCase())) return res.status(404).end();
  return redirectScan(req, res, req.params.locationSlug);
});

// Only a park's published picture is public. Its reference images and its map
// history sit in the same folder, and those are for the admin alone.
app.get('/maps/:location/:file', (req, res) => {
  const { location, file } = req.params;
  if (!/^[A-Za-z0-9-]{8,80}$/.test(location) || !/^published\.(webp|png)$/.test(file)) return res.status(404).end();
  return res.sendFile(path.resolve(MAPS_DIR, location, file), { maxAge: '1h' }, (err) => {
    if (err && !res.headersSent) res.status(404).end();
  });
});
app.use('/maps', (_req, res) => res.status(404).end());
app.use(express.static(PUBLIC_DIR, {
  maxAge: '1h',
  extensions: ['html'],
  setHeaders(res, filePath) {
    if (filePath.includes(`${path.sep}admin${path.sep}`)) {
      res.setHeader('Cache-Control', 'no-cache');
    }
  },
}));

app.get('/admin', (_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'admin', 'index.html')));
app.get('/admin/*', (_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'admin', 'index.html')));

app.get(['/', '/:venue', '/:venue/:station'], async (req, res, next) => {
  if (req.path.startsWith('/api/') || req.path.startsWith('/admin')) return next();
  if (/\.[a-z0-9]+$/i.test(req.path)) return next();

  const venue = req.params.venue;
  if (venue && RESERVED.has(venue.toLowerCase())) return next();

  if (venue) {
    const location = await db.get(
      'SELECT slug, venue_code FROM locations WHERE venue_code = ? OR slug = ?',
      [venue.toLowerCase(), venue]
    );
    if (location?.venue_code && venue !== location.venue_code) {
      const rest = req.params.station ? `/${req.params.station}` : '';
      return res.redirect(302, `/${location.venue_code}${rest}`);
    }
  }

  sendGuestApp(res);
});

app.use((err, _req, res, _next) => {
  console.error('[error]', err);
  res.status(500).json({ error: 'server_error' });
});

migrate()
  .then(() => installBundledMaps())
  .then(() => seedHistory().catch((err) => console.error('[map] could not start the map history:', err.message)))
  .then(() => {
    app.listen(PORT, () => {
      console.log(`[build] ${BUILD_ID}`);
      console.log(
        `Ice Castles guest app on http://localhost:${PORT}  (db: ${
          db.usingPostgres ? 'postgres' : 'sqlite'
        })`
      );
      console.log(`Admin dashboard: http://localhost:${PORT}/admin`);
    });
  })
  .catch((err) => {
    console.error('Migration failed:', err);
    process.exit(1);
  });
