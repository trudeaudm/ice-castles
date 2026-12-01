/**
 * What the public may fetch from a park's map folder.
 *
 * Only a park's published picture, and the motion that goes with its live
 * build. Its reference images and its map history sit in the same folder,
 * and those are for the admin alone.
 */
const path = require('path');
const express = require('express');
const { MAPS_DIR } = require('../parkMap');
const { liveMotion } = require('../mapMotion');

const router = express.Router();
const LOCATION = /^[A-Za-z0-9-]{8,80}$/;

router.get('/:location/:file', (req, res) => {
  const { location, file } = req.params;
  if (!LOCATION.test(location) || !/^published\.(webp|png)$/.test(file)) return res.status(404).end();
  return res.sendFile(path.resolve(MAPS_DIR, location, file), { maxAge: '1h' }, (err) => {
    if (err && !res.headersSent) res.status(404).end();
  });
});

// What moves in a park's live map. A build's motion never changes, so it may be kept for long.
// It is data, never a page: nothing in it may run.
router.get('/:location/motion/:build.json', async (req, res, next) => {
  try {
    const { location, build } = req.params;
    if (!LOCATION.test(location) || !/^b[a-z0-9]{6,24}$/.test(build)) return res.status(404).end();
    const motion = await liveMotion(location, build);
    if (!motion) return res.status(404).end();
    res.set({
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Content-Security-Policy': "default-src 'none'",
      'X-Content-Type-Options': 'nosniff',
    });
    return res.type('application/json').send(motion);
  } catch (err) {
    return next(err);
  }
});

router.use((_req, res) => res.status(404).end());

module.exports = router;
