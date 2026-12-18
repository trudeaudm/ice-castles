/* global L, window */
/**
 * The park map.
 *
 * We use Leaflet with CRS.Simple, which means coordinates are plain map-image
 * pixels rather than lat/lng. A marker stored at x=1420 y=1060 sits on that
 * pixel of the artwork at every zoom level. Drop in new artwork with the same
 * aspect ratio and every pin stays where it belongs.
 *
 * Leaflet is used for what it is genuinely good at — pinch zoom, inertia,
 * bounds clamping — while every marker is a plain DOM element we style and
 * animate ourselves, so the pins never look like default map pins.
 */
const ParkMap = (() => {
  const CATEGORY_COLORS = {
    landmark: 'var(--cat-landmark)',
    sculpture: 'var(--cat-sculpture)',
    lantern: 'var(--cat-lantern)',
    'photo-op': 'var(--cat-photo-op)',
    ride: 'var(--cat-ride)',
    amenity: 'var(--cat-amenity)',
  };

  const colorFor = (category) => CATEGORY_COLORS[category] || 'var(--cat-landmark)';

  let map = null;
  let bounds = null;
  let markers = new Map(); // poiId -> L.Marker
  let onSelect = () => {};
  let selectedId = null;
  let dims = { width: 2000, height: 1400 };
  // True once the guest has zoomed the map themselves; the app's own framing clears it.
  let guestZoomed = false;

  /** Convert stored pixel coords to Leaflet's y-up CRS.Simple space. */
  const toLatLng = (x, y) => L.latLng(dims.height - y, x);

  function init(container, mapConfig, handlers = {}) {
    dims = { width: mapConfig.width, height: mapConfig.height };
    onSelect = handlers.onSelect || onSelect;

    map = L.map(container, {
      crs: L.CRS.Simple,
      minZoom: -3,
      // Past this the picture is only blown up: nothing more to see, and a great deal more to move.
      maxZoom: 1.25,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      wheelPxPerZoomLevel: 140,
      attributionControl: false,
      zoomControl: false,
      // Rubber-band drag past the edge feels broken on a park map; clamp hard.
      maxBoundsViscosity: 0.9,
      tap: true,
      bounceAtZoomLimits: false,
      zoomAnimation: true,
      fadeAnimation: false,
      // Pins ride along with a zoom. Left out, they vanish until it ends.
      markerZoomAnimation: true,
    });

    bounds = L.latLngBounds(toLatLng(0, dims.height), toLatLng(dims.width, 0));
    // A forest or water picture runs past the park by a border on every side.
    // Pins live in the park's own pixels, so the picture is laid wider and the
    // park stays exactly where it was.
    const border = Math.max(0, Number(mapConfig.border) || 0);
    const picture = border
      ? L.latLngBounds(toLatLng(-border, dims.height + border), toLatLng(dims.width + border, -border))
      : bounds;
    // Fog swirls over the park until its picture is in. A small preview shows first, softly, under
    // the full picture, so the park is there almost at once and sharpens when the rest arrives.
    const fog = fogOver();
    gliding = [];
    zooming = false;
    map.on('zoomstart', () => { zooming = true; });
    map.on('zoomend', () => {
      // The zoom is over: now each picture is laid out again at its new size, once, and is sharp.
      zooming = false;
      gliding.forEach((layer) => layer._map && layer._reset());
    });
    const preview = mapConfig.previewUrl
      ? glide(L.imageOverlay(mapConfig.previewUrl, picture, { interactive: false, className: 'mapPreview' })).addTo(map)
      : null;
    pictureWide = Infinity;
    const full = glide(L.imageOverlay(mapConfig.imageUrl, picture, { interactive: false, className: 'mapPicture' }), () => pictureWide).addTo(map);
    full.once('load', () => {
      const natural = full.getElement()?.naturalWidth || 0;
      if (natural > 0) pictureWide = Math.max(600, natural / (window.devicePixelRatio || 1));
      if (!zooming) full._reset();
    });
    preview?.once('load', () => fog.thin());
    const arrived = () => {
      fog.clear();
      showMotion();
      // The preview is no longer seen once the full picture covers it.
      if (preview) setTimeout(() => map && map.removeLayer(preview), 1200);
    };
    full.once('load', arrived);
    // A picture that never arrives still lets the fog lift, so the pins are never hidden for good.
    full.once('error', () => { fog.clear(); showMotion(); });
    setTimeout(() => fog.clear(), 30000);
    edges = border ? picture.pad(0.02) : bounds.pad(0.12);
    map.setMaxBounds(edges);
    // No zooming out until the park is a speck in an empty screen: the whole picture in view is
    // as far out as it goes. Worked out again whenever the screen changes size.
    const farthest = () => {
      const size = map.getSize();
      if (size.x < 40 || size.y < 40) return;
      const whole = Math.min(map.getBoundsZoom(picture, false), map.getBoundsZoom(bounds, false, L.point(20, 20)));
      const floor = Math.max(-3, Math.floor(whole * 4) / 4);
      if (floor !== map.getMinZoom()) map.setMinZoom(floor);
    };
    map.on('resize', farthest);
    map.whenReady(farthest);
    // Pinch, wheel, double tap and the zoom keys are the guest's own zooms.
    // Leaflet fires the same zoom events for the app's framing, so the input
    // is what tells them apart.
    let guestInput = false;
    const markInput = (event) => {
      if (event.type === 'touchstart' && event.touches && event.touches.length < 2) return;
      guestInput = true;
    };
    ['wheel', 'dblclick', 'keydown'].forEach((type) => container.addEventListener(type, markInput, { passive: true }));
    container.addEventListener('touchstart', markInput, { passive: true });
    map.on('zoomend', () => {
      if (guestInput) guestZoomed = true;
      guestInput = false;
    });
    if (mapConfig.motionUrl) addMotion(mapConfig.motionUrl, picture, border);
    fit();

    // Labels only appear once you're zoomed in enough for them not to collide.
    const syncZoomClass = () => {
      container.classList.toggle('zoomed-in', map.getZoom() > -1.2);
    };
    map.on('zoomend', syncZoomClass);
    syncZoomClass();

    // Pause decorative CSS animations while the map is moving so the main
    // thread isn't also running halo/aurora keyframes during pan/zoom.
    map.on('movestart zoomstart', () => {
      document.body.classList.add('map-moving');
      holdMotion();
    });
    map.on('moveend zoomend', () => {
      document.body.classList.remove('map-moving');
      holdMotion();
    });

    // A tap in a sleigh yard may be for the valet game hidden there.
    map.on('click', (e) => {
      if (window.Valet && window.Valet.tap(e.latlng.lng, dims.height - e.latlng.lat)) return;
      onSelect(null);
    });
    return map;
  }

  /* ---------------------------------- zoom ---------------------------------- */

  // The pictures laid over the map, and whether a zoom is under way.
  let gliding = [];
  let zooming = false;

  /**
   * A picture over the map that glides through a zoom. Left alone, Leaflet lays
   * a picture out again at a new size for every step of a pinch, and a picture
   * this big (and the moving layer over it) cannot be laid out sixty times a
   * second on a phone. So for as long as a zoom is under way the picture keeps
   * the size it had and is only stretched, which the phone's graphics chip does
   * for free; it is laid out properly once, when the zoom ends.
   */
  function glide(layer, limit = null) {
    const lay = layer._reset;
    let sizedFor = null;
    // How much the picture is stretched beyond the size it is laid out at.
    let stretch = 1;
    layer._reset = function reset() {
      const el = this._image;
      if (zooming && sizedFor !== null && el) {
        const scale = this._map.getZoomScale(this._map.getZoom(), sizedFor) * stretch;
        L.DomUtil.setTransform(el, this._map.latLngToLayerPoint(this._bounds.getNorthWest()), scale);
        return;
      }
      sizedFor = this._map.getZoom();
      stretch = 1;
      lay.call(this);
      // Zoomed in past what the picture holds, laying it out bigger only costs memory (a phone
      // can be asked for a sheet twenty thousand pixels tall): it stays at its full size and is
      // stretched the rest of the way.
      const most = limit ? limit() : Infinity;
      const wide = parseFloat(el.style.width) || 0;
      if (wide > most && most > 0) {
        stretch = wide / most;
        el.style.width = `${most}px`;
        el.style.height = `${(parseFloat(el.style.height) || 0) / stretch}px`;
        L.DomUtil.setTransform(el, this._map.latLngToLayerPoint(this._bounds.getNorthWest()), stretch);
      }
    };
    // The glide at the end of a pinch or a double tap starts from the size the picture has, not the map's zoom.
    layer._animateZoom = function animateZoom(e) {
      const scale = this._map.getZoomScale(e.zoom, sizedFor === null ? this._map.getZoom() : sizedFor) * stretch;
      const at = this._map._latLngBoundsToNewLayerBounds(this._bounds, e.zoom, e.center).min;
      L.DomUtil.setTransform(this._image, at, scale);
    };
    gliding.push(layer);
    return layer;
  }

  // The widest the picture is ever laid out, in CSS pixels: every pixel it has, one to a screen pixel.
  let pictureWide = Infinity;

  /* --------------------------------- motion --------------------------------- */

  // What moves in the picture: fires, riders, horses, flags. Drawn live over it.
  let motionSvg = null;
  // How far the map may be dragged: the picture and a little beyond it.
  let edges = null;
  // Motion waits for the picture: riders over an empty sky look lost.
  let pictureIn = false;
  function showMotion() {
    pictureIn = true;
    if (motionSvg) motionSvg.classList.add('is-shown');
  }

  /** Fog that swirls over the map while its picture loads, thins when the preview is in, and lifts when the picture is. */
  function fogOver() {
    // Its own layer, above the picture and below the pins, so the pins stay sharp over it.
    const pane = map.createPane('fog');
    pane.style.zIndex = 450;
    pane.style.pointerEvents = 'none';
    const fog = L.DomUtil.create('div', 'mapFog', pane);
    fog.setAttribute('aria-hidden', 'true');
    fog.innerHTML = '<i></i><i></i><i></i><i></i><i></i>';
    // Layers move with the map; the fog stays put over the screen.
    const pin = () => {
      const size = map.getSize();
      L.DomUtil.setPosition(fog, map.containerPointToLayerPoint([0, 0]));
      fog.style.width = size.x + 'px';
      fog.style.height = size.y + 'px';
    };
    pin();
    map.on('move zoomend resize viewreset', pin);
    let gone = false;
    return {
      thin() {
        if (!gone) fog.classList.add('is-thin');
      },
      clear() {
        if (gone) return;
        gone = true;
        fog.classList.add('is-clearing');
        setTimeout(() => {
          map.off('move zoomend resize viewreset', pin);
          fog.remove();
        }, 1600);
      },
    };
  }

  /** Guests who have asked for less motion, where the park allows it, get the picture standing still. */
  const calm = () => document.documentElement.classList.contains('cq-motion-flag')
    && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  /**
   * Motion runs only while the map is still and on screen. Dragging stays smooth, and a hidden
   * tab costs nothing. It starts again a moment after the map comes to rest, so a second drag
   * straight after the first never has to fight it.
   */
  let resume = 0;
  function holdMotion() {
    if (!motionSvg || !window.MapMotion) return;
    clearTimeout(resume);
    const still = calm() || document.hidden || document.body.classList.contains('map-moving');
    if (still) {
      window.MapMotion.hold(motionSvg, true);
      return;
    }
    resume = setTimeout(() => {
      const stillNow = calm() || document.hidden || document.body.classList.contains('map-moving');
      if (motionSvg) window.MapMotion.hold(motionSvg, stillNow);
    }, 220);
  }

  /** Only what is on screen, or near it, is kept moving: the rest of the park waits out of sight. */
  function inView() {
    if (!map || !motionSvg || !window.MapMotion?.cull) return;
    const seen = map.getBounds().pad(0.35);
    window.MapMotion.cull(motionSvg, [seen.getWest(), dims.height - seen.getNorth(), seen.getEast(), dims.height - seen.getSouth()]);
  }

  async function addMotion(url, picture, border) {
    if (!window.MapMotion) return;
    let list = null;
    try {
      const res = await fetch(url, { credentials: 'omit' });
      if (!res.ok) return;
      list = await res.json();
    } catch {
      return;
    }
    if (!map) return;
    const frame = { x0: -border, y0: -border, width: dims.width + border * 2, height: dims.height + border * 2 };
    const svg = window.MapMotion.build(list, frame);
    if (!svg) return;
    window.Valet?.setup({ map, container: map.getContainer(), motion: list, frame, picture, toLatLng, motionSvg: svg });
    motionSvg = svg;
    if (pictureIn) svg.classList.add('is-shown');
    // What moves is drawn fresh at any size, so it may be laid out twice as wide as the picture
    // before it too is only stretched: still crisp well zoomed in, never a sheet too big to hold.
    glide(L.svgOverlay(svg, picture, { interactive: false, className: 'mapMotion' }), () => Math.min(pictureWide * 2, 4096)).addTo(map);
    map.on('moveend zoomend', inView);
    inView();
    if (calm()) {
      // Shown as a still moment: everyone where they stand part way through.
      try { svg.setCurrentTime(1.6); } catch { /* not every engine can seek */ }
    }
    holdMotion();
  }
  document.addEventListener('visibilitychange', holdMotion);

  // Safari's own pinch (it ignores the viewport's no-zoom): the map's pinch is the only zoom here.
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((type) => {
    document.addEventListener(type, (event) => event.preventDefault(), { passive: false });
  });

  function fit() {
    if (!map || !bounds) return;
    guestZoomed = false;
    if (edges) map.setMaxBounds(edges);
    map.fitBounds(bounds, { padding: [10, 10], animate: false });
    // Leave room for the bottom nav so the park isn't hidden behind it.
    map.panBy([0, -28], { animate: false });
  }

  /**
   * Frame map-pixel points so every pin stays on screen and the view is as
   * tight as the map pane allows. Zoom snap is bypassed so a wide row of
   * pins can fill the width instead of stepping back to the whole park.
   */
  function fitToPoints(points, { animate = false, insetBottom = 0 } = {}) {
    if (!map) return;
    guestZoomed = false;
    const usable = (points || []).filter((p) => Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)));
    if (!usable.length) {
      fit();
      return;
    }

    map.invalidateSize({ animate: false });
    const size = map.getSize();
    if (size.x < 40 || size.y < 40) return;

    const latLngs = usable.map((p) => toLatLng(Number(p.x), Number(p.y)));
    let box = L.latLngBounds(latLngs);
    const ne = box.getNorthEast();
    const sw = box.getSouthWest();
    const spanX = Math.max(ne.lng - sw.lng, 1);
    const spanY = Math.max(ne.lat - sw.lat, 1);
    // Padding keeps the pin art (about 44px) inside the pane.
    const padX = 34;
    const padY = 36;
    const bottom = Math.max(0, insetBottom);
    const availW = Math.max(48, size.x - padX * 2);
    const availH = Math.max(48, size.y - padY * 2 - bottom);
    const scale = Math.min(availW / spanX, availH / spanY);
    let zoom = Math.log(scale) / Math.LN2;
    zoom = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), zoom));

    // A card over the bottom of the map needs room to lift the park clear of it: the map may
    // run past the bottom of the picture by the card's height while it is open.
    if (edges) {
      const room = bottom / Math.pow(2, zoom);
      map.setMaxBounds(room > 0 ? L.latLngBounds([edges.getSouth() - room, edges.getWest()], [edges.getNorth(), edges.getEast()]) : edges);
    }
    const prevSnap = map.options.zoomSnap;
    map.options.zoomSnap = 0;
    const viewCenterY = (size.y - bottom) / 2;
    const projected = map.project(box.getCenter(), zoom).add([0, size.y / 2 - viewCenterY]);
    map.setView(map.unproject(projected, zoom), zoom, { animate });
    map.options.zoomSnap = prevSnap;
  }

  const REALM_MARKERS = ['water', 'earth', 'fire', 'air', 'spirit'];

  /**
   * A saved marker wins. `park` stays the location pin even when a Guardian
   * is linked here. An empty marker still follows that Guardian, so older
   * stops keep their seal until someone picks a pin.
   */
  function pinRealm(poi, linkedRealm) {
    if (poi.marker === 'park') return null;
    if (REALM_MARKERS.includes(poi.marker)) return poi.marker;
    return REALM_MARKERS.includes(linkedRealm) ? linkedRealm : null;
  }

  const STATION_PIN = {
    threshold: '/assets/art/icon-threshold.svg?v=2',
    monument: '/assets/art/icon-builders.svg?v=2',
    heart: '/assets/art/icon-throne.svg?v=2',
  };

  // Facilities, sights and rides: their own pin art, chosen as the pin's marker.
  const AMENITY_PIN = Object.fromEntries(['tickets', 'restrooms', 'food', 'bar', 'gift', 'warming', 'firstaid', 'exit', 'parking', 'info', 'castle', 'photo', 'lantern', 'aviary', 'butterfly', 'deer', 'dragon', 'yeti', 'fairy', 'tundra', 'sleigh', 'tubing', 'slide', 'threshold', 'builders', 'throne']
    .map((id) => [id, `/assets/art/icon-${id}.svg?v=2`]));

  const hashOf = (text) => {
    let h = 2166136261;
    for (let i = 0; i < String(text).length; i += 1) h = Math.imul(h ^ String(text).charCodeAt(i), 16777619);
    return h >>> 0;
  };

  function buildIcon(poi, { visited, isTarget, isGlow, isDimmed, label, realm, mark }) {
    const el = document.createElement('div');
    el.className = 'pin';
    el.style.setProperty('--pin-color', colorFor(poi.category));
    if (visited) el.classList.add('is-visited');
    if (isTarget) el.classList.add('is-target');
    if (isGlow) el.classList.add('is-glow');
    // Met and finished: the seal stays bright and wears a check badge.
    if (isDimmed) el.classList.add('is-done');
    const shown = pinRealm(poi, realm);
    const stationArt = STATION_PIN[mark] || AMENITY_PIN[poi.marker];
    if (shown || stationArt) el.classList.add('is-realm');
    const art = shown
      ? `/assets/art/icon-realm-${shown}.svg?v=2`
      : stationArt || '/assets/art/pin-park.svg?v=2';
    if (shown) el.classList.add('is-seal');
    el.innerHTML = `
      <span class="pin__halo"></span>
      <span class="pin__shadow"></span>
      <img class="pin__art" src="${art}" alt="">
      <span class="pin__tick"><img src="/assets/art/icon-check.png" alt=""></span>
      ${isDimmed ? '<span class="pin__done" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3.6 8.4l3 3 5.8-6.4"/></svg></span>' : ''}
      <span class="pin__label"></span>`;
    el.querySelector('.pin__label').textContent = label;
    // Every pin bobs, each to its own beat, so they catch the eye without moving as one.
    el.style.setProperty('--bob-delay', `${-((hashOf(poi.id) % 2400) / 1000).toFixed(2)}s`);
    const size = (shown || stationArt) ? 44 : 36;
    // A medallion sits on its spot; the plain park pin points at it with its tip.
    const anchor = (shown || stationArt) ? [size / 2, size / 2] : [size / 2, size - 3];
    return L.divIcon({ html: el.outerHTML, className: '', iconSize: [size, size], iconAnchor: anchor });
  }

  /**
   * Re-render all markers.
   * journeyOnly + journeyIds: when journey mode is on, hide amenity/guide pins
   * that aren't part of an active trail so guests can focus the game loop.
   */
  function render(pois, {
    scanned, targets, hidden, journeyOnly = false, journeyIds = null,
    completed = null, glowing = null, realmByPoi = null, markByPoi = null,
  }) {
    if (!map) return;
    // Pins that have not changed stay exactly as they are: only what is new, moved or changed is
    // drawn again, so the map never blinks and a pin's bob never starts over.
    const kept = markers;
    markers = new Map();

    const journeySet = journeyIds instanceof Set ? journeyIds : null;
    const completedSet = completed instanceof Set ? completed : new Set();
    const glowingSet = glowing instanceof Set ? glowing : new Set();
    const realms = realmByPoi || {};
    const marks = markByPoi || {};

    pois
      .filter((p) => !hidden.has(p.category))
      .filter((p) => !journeyOnly || !journeySet || journeySet.has(p.id))
      .forEach((poi) => {
        const visited = scanned.has(poi.id);
        const isTarget = targets.has(poi.id);
        const isGlow = glowingSet.has(poi.id);
        const isDimmed = completedSet.has(poi.id);
        const look = [poi.x, poi.y, poi.name, poi.category, poi.marker, visited, isTarget, isGlow, isDimmed, realms[poi.id], marks[poi.id]].join('|');
        const old = kept.get(poi.id);
        if (old && old.look === look) {
          kept.delete(poi.id);
          markers.set(poi.id, old);
          return;
        }
        const marker = L.marker(toLatLng(poi.x, poi.y), {
          icon: buildIcon(poi, { visited, isTarget, isGlow, isDimmed, label: poi.name, realm: realms[poi.id], mark: marks[poi.id] }),
          keyboard: true,
          title: poi.name,
          riseOnHover: true,
          zIndexOffset: isGlow ? 500 : isTarget ? 400 : isDimmed ? 80 : visited ? 100 : 200,
        }).addTo(map);
        marker.look = look;

        marker.on('click', (event) => {
          L.DomEvent.stopPropagation(event);
          onSelect(poi.id);
        });
        markers.set(poi.id, marker);
      });
    kept.forEach((m) => map.removeLayer(m));

    if (selectedId) highlight(selectedId);
  }

  function highlight(poiId) {
    selectedId = poiId;
    markers.forEach((marker, id) => {
      const el = marker.getElement()?.querySelector('.pin');
      if (el) el.classList.toggle('is-selected', id === poiId);
    });
  }

  /** Centre a marker in the visible strip above the sheet. */
  function focusOn(poiId, pois, { zoom = 0.25, offsetY = 0.22 } = {}) {
    const poi = pois.find((p) => p.id === poiId);
    if (!poi || !map) return;
    guestZoomed = false;
    const target = toLatLng(poi.x, poi.y);
    const nextZoom = Math.max(map.getZoom(), zoom);
    const point = map.project(target, nextZoom).subtract([0, -map.getSize().y * offsetY]);
    map.flyTo(map.unproject(point, nextZoom), nextZoom, { duration: 0.8 });
    highlight(poiId);
  }

  /** A quick shimmer on a marker the moment its code is scanned. */
  function celebrate(poiId) {
    const el = markers.get(poiId)?.getElement()?.querySelector('.pin');
    if (!el) return;
    el.animate(
      [
        { transform: 'scale(1)' },
        { transform: 'scale(2.1)' },
        { transform: 'scale(1.4)' },
        { transform: 'scale(1.5)' },
      ],
      { duration: 900, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' }
    );
  }

  const invalidate = () => map && map.invalidateSize();
  const getMap = () => map;

  /**
   * The full-frame view is the whole park as large as the screen allows, as
   * fit() shows it. Keep the current view only when the guest zoomed in past
   * that themselves; anything at full frame or further out, or framed by the
   * app, goes back to full frame.
   */
  function fullFrameUnlessZoomedIn() {
    if (!map || !bounds) return;
    map.invalidateSize({ animate: false });
    const full = map.getBoundsZoom(bounds, false, L.point(20, 20));
    if (guestZoomed && map.getZoom() > full + 0.01) {
      if (edges) map.setMaxBounds(edges);
      return;
    }
    fit();
  }

  return { init, render, fit, fullFrameUnlessZoomedIn, fitToPoints, focusOn, highlight, celebrate, invalidate, getMap, colorFor, CATEGORY_COLORS };
})();

window.ParkMap = ParkMap;
