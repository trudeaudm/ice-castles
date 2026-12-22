/* global window, document, L, fetch, sessionStorage */

const KEY = 'ic.admin.v1';
const el = (id) => document.getElementById(id);

const CATEGORIES = ['landmark', 'sculpture', 'lantern', 'photo-op', 'ride', 'amenity'];
const REALM_MARKERS = ['water', 'earth', 'fire', 'air', 'spirit'];
const AMENITY_MARKERS = ['tickets', 'restrooms', 'food', 'bar', 'gift', 'warming', 'firstaid', 'exit', 'parking', 'info', 'castle', 'photo', 'lantern', 'aviary', 'butterfly', 'deer', 'dragon', 'yeti', 'fairy', 'tundra', 'sleigh', 'tubing', 'slide', 'threshold', 'builders', 'throne'];
const MARKER_LABELS = {
  park: 'Park pin', water: 'Water', earth: 'Earth', fire: 'Fire', air: 'Air', spirit: 'Spirit',
  tickets: 'Entrance & tickets', restrooms: 'Restrooms', food: 'Food', bar: 'Bar', gift: 'Gift shop',
  warming: 'Warming hut', firstaid: 'First aid', exit: 'Exit',
  parking: 'Parking', info: 'Information', castle: 'Ice castle', photo: 'Photo spot', lantern: 'Lanterns',
  aviary: 'Bird aviary', butterfly: 'Butterflies', deer: 'Deer', dragon: 'Dragon', yeti: 'Yeti', fairy: 'Fairy village',
  tundra: 'Polar bear', sleigh: 'Sleigh rides', tubing: 'Tubing hill', slide: 'Ice slide',
  threshold: 'The Threshold', builders: 'Builder’s Monument', throne: 'Winter Keeper Throne',
};
/** Quest stations show their own pin to guests, whatever marker is chosen. */
const STATION_ART = {
  threshold: '/assets/art/icon-threshold.svg?v=2',
  monument: '/assets/art/icon-builders.svg?v=2',
  heart: '/assets/art/icon-throne.svg?v=2',
};
const CATEGORY_LABELS = {
  landmark: 'Landmark', sculpture: 'Ice sculpture', lantern: 'Lantern display',
  'photo-op': 'Photo spot', ride: 'Ride', amenity: 'Facilities',
};
const GLYPHS = ['crystal', 'lantern', 'flame', 'wing', 'rune', 'star', 'paw',
  'feather', 'key', 'antler', 'dragon', 'bird', 'bear', 'horse', 'tree'];
const GLYPH_CHARS = {
  crystal: '❄️', lantern: '🏮', flame: '🔥', wing: '🦋', rune: 'ᚦ', star: '✦',
  paw: '🐾', feather: '🪶', key: '🗝️', antler: '🦌', dragon: '🐉', bird: '🕊️',
  bear: '🐻‍❄️', horse: '🐴', tree: '🌲',
};

const colorFor = (category) => `var(--cat-${CATEGORIES.includes(category) ? category : 'landmark'})`;
const escapeHtml = (value) =>
  String(value == null ? '' : value).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let token = sessionStorage.getItem(KEY) || '';
// Who is signed in: { name, username, role, recovery, can: { publish, users } }.
let me = null;

// Whether this person may change what guests see: markers, trails, the journey, settings.
// An editor may not. They look, and draw maps of their own.
const canChangeGuests = () => Boolean(me?.can?.publish);
// When the server last turned a change away because this person may not make it.
let refusedAt = 0;
const REFUSED = 'Only publishers and owners can change what guests see.';
let state = { settings: {}, pois: [], hunts: [], touchpoints: [], tree: [], adventure: null };
let stats = { perPoi: [], perHunt: [], guests: 0, scans: 0 };
// True once the server says it holds an ElevenLabs key and voice.
let ttsReady = false;
let selectedId = null;
let map = null;
let markers = new Map();
let mapOverlay = null;

const adventureId = () => state.adventure?.id || null;
const locationSlug = () => state.adventure?.venue_code || state.adventure?.location_slug || 'nh';

const CHALLENGE_TYPES = [
  { id: 'scan', label: 'QR scan' },
  { id: 'acknowledge', label: 'Acknowledge' },
  { id: 'code_entry', label: 'Code entry' },
  { id: 'multiple_choice', label: 'Multiple choice' },
  { id: 'reflection', label: 'Reflection' },
  { id: 'image_select', label: 'Image select' },
  { id: 'sequence', label: 'Sequence' },
  { id: 'multi_sequence', label: 'Any-of sequences' },
  { id: 'button_lantern', label: 'Spirit buttons + lanterns' },
  { id: 'shape_match', label: 'Shape match' },
  { id: 'quiz', label: 'Quiz (no score)' },
];

/* -------------------------------------------------------------------------- */
/* plumbing                                                                   */
/* -------------------------------------------------------------------------- */

async function api(path, options = {}) {
  const res = await fetch(`/api/admin${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });
  if (res.status === 401) {
    signOut();
    throw new Error('unauthorized');
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    if (res.status === 403 && body.error === 'not_publisher' && path !== '/publish-ticket') {
      // This person's role may have changed since they signed in. Catch the page up.
      refusedAt = Date.now();
      refreshRole();
    }
    // The status and the whole answer go with the error: a refused password says how many tries are left.
    throw Object.assign(new Error(body.error || `http_${res.status}`), { status: res.status, body });
  }
  return res.json();
}

let toastTimer = null;
function toast(message, bad = false) {
  // A change the server just refused for want of a role says so, whatever the caller thought went wrong.
  if (bad && Date.now() - refusedAt < 2000) message = REFUSED;
  const node = el('toast');
  node.textContent = message;
  node.classList.toggle('is-bad', bad);
  node.classList.add('is-on');
  clearTimeout(toastTimer);
  // A longer message stays long enough to read.
  toastTimer = setTimeout(() => node.classList.remove('is-on'), Math.max(2800, String(message).length * 60));
}

let saveTimer = null;
function flashSaved(text = 'Saved') {
  const node = el('saveState');
  node.textContent = text;
  node.classList.add('is-on');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => node.classList.remove('is-on'), 1600);
}

/* -------------------------------------------------------------------------- */
/* auth                                                                       */
/* -------------------------------------------------------------------------- */

el('loginForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const error = el('loginError');
  error.hidden = true;
  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: el('username').value, password: el('password').value }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || 'bad'), { body: data });
    token = data.token;
    me = data.user;
    sessionStorage.setItem(KEY, token);
    el('password').value = '';
    await start();
  } catch (err) {
    const minutes = Math.max(1, Math.ceil((Number(err.body?.wait) || 60) / 60));
    error.textContent = err.body?.error === 'locked'
      ? `Too many wrong tries. Try again in about ${minutes} minute${minutes === 1 ? '' : 's'}.`
      : 'That name and password didn’t work.';
    error.hidden = false;
  }
});

function signOut() {
  sessionStorage.removeItem(KEY);
  token = '';
  me = null;
  // The next person to sign in must not find this one's map still open in the editors.
  window.ParkDraw?.reset?.();
  window.ParkSkin?.reload?.();
  el('shell').hidden = true;
  el('gate').hidden = false;
}
/**
 * Shows the page as this person may use it. An editor sees everything guests
 * see, with every way of changing it locked or put away.
 */
function applyRole() {
  const viewer = !canChangeGuests();
  document.body.classList.toggle('is-viewOnly', viewer);
  // The forms that stay on the page lock and unlock with the role. Lists drawn afresh lock as they are drawn.
  ['poiForm', 'settingsForm'].forEach((id) => {
    el(id)?.querySelectorAll('input, select, textarea').forEach((field) => { field.disabled = viewer; });
  });
  window.AdminUsers?.showMe();
}

/** Locks every field under `root` for someone who may only look. */
function lockForViewer(root) {
  if (!root || canChangeGuests()) return;
  root.querySelectorAll('input, select, textarea').forEach((field) => { field.disabled = true; });
}

/** The server refused a change: this person's role may have changed. */
async function refreshRole() {
  try {
    me = await api('/me');
  } catch {
    return;
  }
  applyRole();
  if (map) renderMarkers();
  renderHunts();
  renderTouchpoints();
  renderTable();
}

el('signOut').addEventListener('click', () => {
  // The server forgets the session too, so the token is no use to anyone who finds it.
  const leaving = token;
  if (leaving) fetch('/api/admin/logout', { method: 'POST', headers: { Authorization: `Bearer ${leaving}` } }).catch(() => {});
  signOut();
});
el('gridToggle').addEventListener('click', toggleGrid);

/* -------------------------------------------------------------------------- */
/* tabs                                                                      */
/* -------------------------------------------------------------------------- */

el('tabs').addEventListener('click', (event) => {
  const tab = event.target.closest('.tab');
  if (!tab) return;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('is-active', t === tab));
  document.querySelectorAll('.view').forEach((view) => {
    view.classList.toggle('is-active', view.dataset.view === tab.dataset.tab);
  });
  if (tab.dataset.tab === 'map' && map) setTimeout(() => map.invalidateSize(), 60);
  if (tab.dataset.tab === 'draw' && window.ParkDraw) window.ParkDraw.open();
  if (tab.dataset.tab === 'skin' && window.ParkSkin) window.ParkSkin.open();
  if (tab.dataset.tab === 'history' && window.MapHistory) window.MapHistory.open();
  if (tab.dataset.tab === 'users' && window.AdminUsers) window.AdminUsers.open();
  if (tab.dataset.tab === 'signs') renderSigns();
  if (tab.dataset.tab === 'journey') renderTouchpoints();
  if (tab.dataset.tab === 'settings') loadStats();
});

/* -------------------------------------------------------------------------- */
/* map                                                                        */
/* -------------------------------------------------------------------------- */

const mapDims = () => ({
  width: Number(state.settings.map_width) || 2000,
  height: Number(state.settings.map_height) || 1400,
});

const toLatLng = (x, y) => L.latLng(mapDims().height - y, x);

// A forest or water map picture runs past the park's pixels by a border on
// every side, carried in the picture's address. Pins stay in the park's pixels.
function mapBorder() {
  const found = /[?&]border=(\d{1,4})(?:&|$)/.exec(String(state.settings.map_image_url || ''));
  return found ? Math.min(600, Number(found[1])) : 0;
}

/** Where the map picture lies, and how far the map may be dragged. */
function layMapPicture() {
  const { width, height } = mapDims();
  const border = mapBorder();
  const bounds = L.latLngBounds(toLatLng(0, height), toLatLng(width, 0));
  const picture = border
    ? L.latLngBounds(toLatLng(-border, height + border), toLatLng(width + border, -border))
    : bounds;
  mapOverlay = L.imageOverlay(state.settings.map_image_url || '/assets/park-map.webp', picture).addTo(map);
  map.setMaxBounds(picture.pad(0.25));
  map.fitBounds(bounds);
}
const fromLatLng = (latlng) => ({ x: Math.round(latlng.lng), y: Math.round(mapDims().height - latlng.lat) });


/* ---- reference grid (authoring aid, never shipped to guests) ------------- */

let gridLayer = null;
let gridOn = localStorage.getItem('ic_grid') !== '0';

const gridCell = () => Number(state.settings.grid_cell) || 100;

/** "F7" for the cell a pixel coordinate falls in. */
const cellRef = (x, y) =>
  typeof ParkGrid === 'undefined' ? '—' : ParkGrid.cellFor(x, y, gridCell());

function updateGridButton() {
  const button = document.getElementById('gridToggle');
  if (!button) return;
  button.classList.toggle('is-active', gridOn);
  button.textContent = gridOn ? 'Grid on' : 'Grid off';
  button.setAttribute('aria-pressed', String(gridOn));
}

function toggleGrid() {
  gridOn = !gridOn;
  localStorage.setItem('ic_grid', gridOn ? '1' : '0');
  if (gridLayer && map) {
    if (gridOn) gridLayer.addTo(map);
    else map.removeLayer(gridLayer);
  }
  updateGridButton();
}

function rebuildGrid() {
  if (!map || typeof ParkGrid === 'undefined') return;
  if (gridLayer) map.removeLayer(gridLayer);
  const { width, height } = mapDims();
  gridLayer = ParkGrid.createGridLayer(L, { width, height, cell: gridCell() });
  if (gridOn) gridLayer.addTo(map);
}

function initMap() {
  const { width, height } = mapDims();
  map = L.map('adminMap', {
    crs: L.CRS.Simple,
    minZoom: -3,
    maxZoom: 2,
    zoomSnap: 0.25,
    attributionControl: false,
  });
  layMapPicture();

  // Core handlers first. If the grid block below throws (e.g. ParkGrid missing
  // because a stale cached shell omitted grid.js), marker placement still works.
  map.on('click', async (event) => {
    // Someone who may only look clicks the map to look, not to add.
    if (!canChangeGuests()) return;
    const { x, y } = fromLatLng(event.latlng);
    if (!adventureId()) return toast('Pick an adventure first.', true);
    try {
      const poi = await api('/pois', {
        method: 'POST',
        body: JSON.stringify({ name: 'New marker', x, y, published: false, adventure_id: adventureId() }),
      });
      state.pois.push(poi);
      renderMarkers();
      renderTable();
      select(poi.id);
      toast('Marker added. Give it a name and turn it on.');
    } catch {
      toast('Couldn’t add that marker.', true);
    }
  });

  // Reference grid. Working layer only — never part of what a guest loads.
  // Positions can be spoken out loud ("the golem is in E3") while the real
  // artwork is still being drawn from overhead photos.
  if (typeof ParkGrid === 'undefined') {
    console.warn('Reference grid unavailable; continuing without it.');
  } else {
    gridLayer = ParkGrid.createGridLayer(L, { width, height, cell: gridCell() });
    if (gridOn) gridLayer.addTo(map);
  }
  updateGridButton();
}

function markerSrc(id) {
  if (REALM_MARKERS.includes(id)) return `/assets/art/icon-realm-${id}.svg?v=3`;
  if (AMENITY_MARKERS.includes(id)) return `/assets/art/icon-${id}.svg?v=2`;
  if (String(id).startsWith('station:')) return STATION_ART[id.slice(8)] || '/assets/art/pin-park.svg?v=2';
  return '/assets/art/pin-park.svg?v=2';
}

/** The pin guests see: a quest station's own pin, a saved choice, otherwise the linked Guardian’s seal. */
function effectiveMarker(poi) {
  const station = (state.touchpoints || []).find((tp) => tp.poi_id === poi.id && STATION_ART[tp.type]);
  if (station && !REALM_MARKERS.includes(poi.marker)) return `station:${station.type}`;
  if (poi.marker === 'park' || REALM_MARKERS.includes(poi.marker) || AMENITY_MARKERS.includes(poi.marker)) return poi.marker;
  const linked = (state.touchpoints || []).find((tp) => tp.poi_id === poi.id && REALM_MARKERS.includes(tp.element));
  return linked ? linked.element : 'park';
}

function syncMarkerPreview() {
  const form = el('poiForm');
  const img = el('markerPreview');
  if (!form || !img || !form.marker) return;
  const id = form.marker.value || 'park';
  img.src = markerSrc(id);
  img.alt = MARKER_LABELS[id] || 'Park pin';
}

function markerIcon(poi) {
  const node = document.createElement('div');
  const kind = effectiveMarker(poi);
  const realm = REALM_MARKERS.includes(kind) || AMENITY_MARKERS.includes(kind) || kind.startsWith('station:');
  node.className = `apin${realm ? ' is-realm' : ''}${poi.published ? '' : ' is-draft'}${poi.id === selectedId ? ' is-selected' : ''}`;
  node.style.setProperty('--pin-color', colorFor(poi.category));
  node.innerHTML = `<img class="apin__art" alt=""><span class="apin__name"></span>`;
  node.querySelector('.apin__art').src = markerSrc(kind);
  node.querySelector('.apin__name').textContent = poi.name;
  const size = realm ? 44 : 36;
  // The plain park pin points at its spot with its tip, as it does for guests.
  return L.divIcon({ html: node.outerHTML, className: '', iconSize: [size, size], iconAnchor: realm ? [size / 2, size / 2] : [size / 2, size - 3] });
}

function renderMarkers() {
  markers.forEach((marker) => map.removeLayer(marker));
  markers = new Map();

  state.pois.forEach((poi) => {
    const marker = L.marker(toLatLng(poi.x, poi.y), {
      icon: markerIcon(poi),
      // Guests see a marker move the moment it is dropped, so only someone who may change what guests see can drag one.
      draggable: canChangeGuests(),
      autoPan: true,
      bubblingMouseEvents: false,
    }).addTo(map);

    marker.on('click', (event) => {
      if (event.originalEvent) L.DomEvent.stopPropagation(event.originalEvent);
      select(poi.id);
    });

    marker.on('dragend', async () => {
      const { x, y } = fromLatLng(marker.getLatLng());
      const was = { x: poi.x, y: poi.y };
      poi.x = x;
      poi.y = y;
      try {
        await api(`/pois/${poi.id}/position`, { method: 'PATCH', body: JSON.stringify({ x, y }) });
        flashSaved('Position saved');
        if (poi.id === selectedId) fillForm(poi);
        renderTable();
      } catch {
        // The move did not happen, so the marker goes back to where guests still see it.
        poi.x = was.x;
        poi.y = was.y;
        if (markers.get(poi.id) === marker) marker.setLatLng(toLatLng(was.x, was.y));
        toast('Couldn’t save that position.', true);
      }
    });

    markers.set(poi.id, marker);
  });
}

function select(poiId) {
  selectedId = poiId;
  const poi = state.pois.find((p) => p.id === poiId);
  markers.forEach((marker, id) => {
    const node = marker.getElement()?.querySelector('.apin');
    if (node) node.classList.toggle('is-selected', id === poiId);
  });
  if (!poi) {
    el('poiForm').hidden = true;
    el('inspectorEmpty').hidden = false;
    return;
  }
  el('inspectorEmpty').hidden = true;
  el('poiForm').hidden = false;
  fillForm(poi);
}

function fillForm(poi) {
  const form = el('poiForm');
  form.name.value = poi.name || '';
  form.category.value = CATEGORIES.includes(poi.category) ? poi.category : 'landmark';
  form.zone.value = poi.zone || '';
  form.blurb.value = poi.blurb || '';
  form.description.value = poi.description || '';
  form.fun_fact.value = poi.fun_fact || '';
  form.image_url.value = poi.image_url || '';
  form.x.value = Math.round(poi.x);
  form.y.value = Math.round(poi.y);
  form.published.checked = poi.published === 1 || poi.published === true;
  const shown = effectiveMarker(poi);
  form.marker.value = shown.startsWith('station:') ? (poi.marker || 'park') : shown;
  syncMarkerPreview();
  el('poiCode').textContent = poi.scan_code || '------';
  const qrSvg = `/api/admin/qr/${poi.id}.svg?token=${encodeURIComponent(token)}`;
  const qrPng = `/api/admin/qr/${poi.id}.png?token=${encodeURIComponent(token)}`;
  el('qrLink').href = qrSvg;
  el('qrPngLink').href = qrPng;
  el('qrPngLink').download = `${poi.scan_code || 'marker'}-qr.png`;
  el('qrPngCopy').dataset.copyQr = qrPng;
  lockForViewer(form);
}

el('poiForm').marker.addEventListener('change', syncMarkerPreview);

el('poiForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  const payload = {
    name: form.name.value,
    category: form.category.value,
    zone: form.zone.value,
    blurb: form.blurb.value,
    description: form.description.value,
    fun_fact: form.fun_fact.value,
    image_url: form.image_url.value,
    x: Number(form.x.value),
    y: Number(form.y.value),
    published: form.published.checked,
    marker: form.marker.value,
  };
  try {
    const updated = await api(`/pois/${selectedId}`, { method: 'PATCH', body: JSON.stringify(payload) });
    const index = state.pois.findIndex((p) => p.id === updated.id);
    if (index >= 0) state.pois[index] = updated;
    renderMarkers();
    renderTable();
    select(updated.id);
    flashSaved();
    toast('Marker saved.');
  } catch {
    toast('Couldn’t save that marker.', true);
  }
});

el('deletePoi').addEventListener('click', async () => {
  const poi = state.pois.find((p) => p.id === selectedId);
  if (!poi) return;
  if (!confirm(`Delete "${poi.name}"? Any trail stop using it is removed too.`)) return;
  try {
    await api(`/pois/${poi.id}`, { method: 'DELETE' });
    state.pois = state.pois.filter((p) => p.id !== poi.id);
    state.hunts.forEach((hunt) => { hunt.stops = hunt.stops.filter((s) => s.poi_id !== poi.id); });
    selectedId = null;
    renderMarkers();
    renderTable();
    renderHunts();
    select(null);
    toast('Marker deleted.');
  } catch {
    toast('Couldn’t delete that marker.', true);
  }
});

/* -------------------------------------------------------------------------- */
/* markers table                                                              */
/* -------------------------------------------------------------------------- */

const scanCountFor = (poiId) => stats.perPoi.find((row) => row.id === poiId)?.scans ?? 0;

function renderTable() {
  const body = el('poiTable').querySelector('tbody');
  if (!state.pois.length) {
    body.innerHTML = `<tr><td colspan="8" class="muted" style="padding:26px;text-align:center">
      No markers yet. Add one here, or click straight onto the map.</td></tr>`;
    return;
  }
  body.innerHTML = state.pois.map((poi) => `
    <tr>
      <td class="name"><img class="markerThumb" src="${markerSrc(effectiveMarker(poi))}" alt="">${escapeHtml(poi.name)}</td>
      <td><span class="gemTag" style="--pin-color:${colorFor(poi.category)}">${escapeHtml(CATEGORY_LABELS[poi.category] || poi.category)}</span></td>
      <td class="muted">${escapeHtml(poi.zone || '—')}</td>
      <td class="mono muted"><span class="cellRef">${cellRef(poi.x, poi.y)}</span><br><span style="opacity:.6">${Math.round(poi.x)}, ${Math.round(poi.y)}</span></td>
      <td class="mono" style="color:var(--lantern)">${escapeHtml(poi.scan_code || '—')}</td>
      <td><span class="pill ${poi.published ? 'pill--on' : 'pill--off'}">${poi.published ? 'Live' : 'Draft'}</span></td>
      <td class="mono muted">${scanCountFor(poi.id)}</td>
      <td><div class="rowActions">
        <button class="iconButton" data-edit="${escapeHtml(poi.id)}" type="button">${canChangeGuests() ? 'Edit on map' : 'Show on map'}</button>
        <button class="iconButton guestEdit" data-roll="${escapeHtml(poi.id)}" type="button">Roll code</button>
      </div></td>
    </tr>`).join('');
}

el('poiTable').addEventListener('click', async (event) => {
  const edit = event.target.closest('[data-edit]');
  if (edit) {
    document.querySelector('.tab[data-tab="map"]').click();
    select(edit.dataset.edit);
    const poi = state.pois.find((p) => p.id === edit.dataset.edit);
    if (poi) map.setView(toLatLng(poi.x, poi.y), Math.max(map.getZoom(), 0));
    return;
  }
  const roll = event.target.closest('[data-roll]');
  if (roll) {
    if (!confirm('Roll this code? Any sign already printed with the old code stops working.')) return;
    try {
      const data = await api(`/pois/${roll.dataset.roll}/rotate-code`, { method: 'POST' });
      const poi = state.pois.find((p) => p.id === roll.dataset.roll);
      if (poi) poi.scan_code = data.scan_code;
      renderTable();
      if (selectedId === roll.dataset.roll) fillForm(poi);
      toast(`New code: ${data.scan_code}. Reprint the sign.`);
    } catch {
      toast('Couldn’t roll that code.', true);
    }
  }
});

/* Ready-made pins: the list a park can add from, and adding one. */
let standardPins = [];

function fillStandardPins() {
  document.querySelectorAll('.stdPin__select').forEach((select) => {
    select.textContent = '';
    const first = document.createElement('option');
    first.value = '';
    first.textContent = 'Choose a pin…';
    select.appendChild(first);
    const groups = new Map();
    standardPins.forEach((pin) => {
      if (!groups.has(pin.group)) {
        const group = document.createElement('optgroup');
        group.label = pin.group;
        groups.set(pin.group, group);
        select.appendChild(group);
      }
      const option = document.createElement('option');
      option.value = pin.key;
      option.textContent = pin.on_map ? `${pin.name} (on the map)` : pin.name;
      groups.get(pin.group).appendChild(option);
    });
  });
}

async function loadStandardPins() {
  if (!adventureId()) return;
  try {
    standardPins = await api(`/standard-pins?adventure_id=${encodeURIComponent(adventureId())}`);
  } catch {
    standardPins = [];
  }
  fillStandardPins();
}

document.querySelectorAll('.stdPin').forEach((box) => {
  box.querySelector('.stdPin__add').addEventListener('click', async () => {
    const key = box.querySelector('.stdPin__select').value;
    if (!key) return toast('Choose a pin from the list first.', true);
    if (!adventureId()) return toast('Pick an adventure first.', true);
    const pin = standardPins.find((entry) => entry.key === key);
    if (pin?.on_map && !window.confirm(`${pin.name} is on this map already. Add another?`)) return;
    // Where the map is looking, so it lands in view; the middle of the map if the map is not up yet.
    const { width, height } = mapDims();
    const seen = map && document.querySelector('.tab.is-active')?.dataset.tab === 'map' ? fromLatLng(map.getCenter()) : null;
    const at = seen && seen.x >= 0 && seen.x <= width && seen.y >= 0 && seen.y <= height ? seen : { x: width / 2, y: height / 2 };
    try {
      const added = await api('/standard-pins', {
        method: 'POST',
        body: JSON.stringify({ adventure_id: adventureId(), key, x: Math.round(at.x), y: Math.round(at.y) }),
      });
      state.pois.push(added.poi);
      if (added.station?.linked) {
        const tp = (state.touchpoints || []).find((entry) => entry.id === added.station.id);
        if (tp) tp.poi_id = added.poi.id;
      }
      renderMarkers();
      renderTable();
      document.querySelector('.tab[data-tab="map"]').click();
      select(added.poi.id);
      map.setView(toLatLng(added.poi.x, added.poi.y), Math.max(map.getZoom(), -1));
      const quest = added.station && !added.station.linked
        ? ' Its quest station is on another pin for now: choose this pin in that station’s settings to move it.'
        : '';
      toast(`${added.poi.name} added as a draft. Drag it into place, then tick Visible to guests.${quest}`);
      loadStandardPins();
    } catch {
      toast('Couldn’t add that pin.', true);
    }
  });
});

el('addPoiButton').addEventListener('click', async () => {
  const { width, height } = mapDims();
  if (!adventureId()) return toast('Pick an adventure first.', true);
  try {
    const poi = await api('/pois', {
      method: 'POST',
      body: JSON.stringify({
        name: 'New marker',
        x: Math.round(width / 2),
        y: Math.round(height / 2),
        published: false,
        adventure_id: adventureId(),
      }),
    });
    state.pois.push(poi);
    renderMarkers();
    renderTable();
    document.querySelector('.tab[data-tab="map"]').click();
    select(poi.id);
    map.setView(toLatLng(poi.x, poi.y), 0);
    toast('Marker added at the centre — drag it where it belongs.');
  } catch {
    toast('Couldn’t add that marker.', true);
  }
});

/* -------------------------------------------------------------------------- */
/* trails                                                                     */
/* -------------------------------------------------------------------------- */

function renderHunts() {
  const list = el('huntList');
  if (!state.hunts.length) {
    list.innerHTML = `<p class="pane__note">No trails yet. A trail needs at least two stops to feel like a hunt.</p>`;
    return;
  }

  list.innerHTML = state.hunts.map((hunt) => {
    const used = new Set(hunt.stops.map((s) => s.poi_id));
    const available = state.pois.filter((p) => !used.has(p.id));

    const stops = hunt.stops.map((stop) => {
      const poi = state.pois.find((p) => p.id === stop.poi_id);
      const type = stop.challenge_type || 'scan';
      return `
        <div class="stopRow" data-stop="${escapeHtml(stop.id)}">
          <span class="stopRow__glyph">${GLYPH_CHARS[stop.token_glyph] || '❄️'}</span>
          <div class="stopRow__body">
            <p class="stopRow__name">${escapeHtml(poi ? poi.name : 'Missing marker')}</p>
            <p class="stopRow__hint">${escapeHtml(stop.token_name)} · ${escapeHtml(type)}</p>
          </div>
          <button class="iconButton guestEdit" data-edit-stop="${escapeHtml(stop.id)}" type="button">Edit</button>
          <button class="iconButton guestEdit" data-del-stop="${escapeHtml(stop.id)}" type="button">Remove</button>
        </div>`;
    }).join('');

    return `
      <article class="huntCard" data-hunt="${escapeHtml(hunt.id)}">
        <div class="huntCard__head">
          <div>
            <h3 class="huntCard__title">${escapeHtml(hunt.title)}</h3>
            <p class="huntCard__meta">${hunt.stops.length} stop${hunt.stops.length === 1 ? '' : 's'} ·
              ${hunt.active ? 'live' : 'paused'} · reward code ${escapeHtml(hunt.reward_code || '—')}</p>
          </div>
          <div class="huntCard__actions">
            <button class="iconButton guestEdit" data-toggle-hunt="${escapeHtml(hunt.id)}" type="button">${hunt.active ? 'Pause' : 'Go live'}</button>
            <button class="dangerButton guestEdit" data-del-hunt="${escapeHtml(hunt.id)}" type="button">Delete</button>
          </div>
        </div>

        <div class="huntGrid">
          <form class="form" data-hunt-form="${escapeHtml(hunt.id)}">
            <label>Title<input name="title" value="${escapeHtml(hunt.title)}" maxlength="120"></label>
            <label>Tagline<input name="tagline" value="${escapeHtml(hunt.tagline || '')}" maxlength="200"></label>
            <label>How it works<textarea name="description" rows="3" maxlength="2000">${escapeHtml(hunt.description || '')}</textarea></label>
            <label>Reward name<input name="reward_title" value="${escapeHtml(hunt.reward_title || '')}" maxlength="120"></label>
            <label>How to claim it<textarea name="reward_body" rows="2" maxlength="1000">${escapeHtml(hunt.reward_body || '')}</textarea></label>
            <label>Redeem code shown to guests<input name="reward_code" value="${escapeHtml(hunt.reward_code || '')}" maxlength="40"></label>
            <div class="form__foot guestEdit"><button class="primaryButton" type="submit">Save trail</button></div>
          </form>

          <div>
            <p class="subLabel">Stops in order</p>
            ${stops || '<p class="pane__note">No stops yet.</p>'}
            <div class="addStop guestEdit">
              <select data-add-stop-select="${escapeHtml(hunt.id)}">
                <option value="">Add a stop…</option>
                ${available.map((poi) => `<option value="${escapeHtml(poi.id)}">${escapeHtml(poi.name)}</option>`).join('')}
              </select>
              <button class="primaryButton" data-add-stop="${escapeHtml(hunt.id)}" type="button">Add</button>
            </div>
          </div>
        </div>
      </article>`;
  }).join('');
  lockForViewer(list);
}

el('addHuntButton').addEventListener('click', async () => {
  if (!adventureId()) return toast('Pick an adventure first.', true);
  try {
    const hunt = await api('/hunts', {
      method: 'POST',
      body: JSON.stringify({
        title: 'New trail',
        tagline: 'Find them all.',
        reward_title: 'Reward unlocked',
        reward_body: 'Show this screen at the Gift Shop to receive your Winter Keeper medallion.',
        active: false,
        adventure_id: adventureId(),
      }),
    });
    hunt.stops = [];
    state.hunts.push(hunt);
    renderHunts();
    toast('Trail created. Add stops, then set it live.');
  } catch {
    toast('Couldn’t create that trail.', true);
  }
});

el('huntList').addEventListener('submit', async (event) => {
  const form = event.target.closest('[data-hunt-form]');
  if (!form) return;
  event.preventDefault();
  const huntId = form.dataset.huntForm;
  try {
    const updated = await api(`/hunts/${huntId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        title: form.title.value,
        tagline: form.tagline.value,
        description: form.description.value,
        reward_title: form.reward_title.value,
        reward_body: form.reward_body.value,
        reward_code: form.reward_code.value,
      }),
    });
    const index = state.hunts.findIndex((h) => h.id === huntId);
    updated.stops = state.hunts[index].stops;
    state.hunts[index] = updated;
    renderHunts();
    flashSaved();
    toast('Trail saved.');
  } catch {
    toast('Couldn’t save that trail.', true);
  }
});

el('huntList').addEventListener('click', async (event) => {
  const target = event.target;

  const toggle = target.closest('[data-toggle-hunt]');
  if (toggle) {
    const hunt = state.hunts.find((h) => h.id === toggle.dataset.toggleHunt);
    const updated = await api(`/hunts/${hunt.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ active: !hunt.active }),
    }).catch(() => null);
    if (!updated) return toast('Couldn’t change that.', true);
    updated.stops = hunt.stops;
    state.hunts[state.hunts.indexOf(hunt)] = updated;
    renderHunts();
    toast(updated.active ? 'Trail is live for guests.' : 'Trail paused — guests keep what they collected.');
    return;
  }

  const delHunt = target.closest('[data-del-hunt]');
  if (delHunt) {
    const hunt = state.hunts.find((h) => h.id === delHunt.dataset.delHunt);
    if (!confirm(`Delete "${hunt.title}"? Guest progress on it is deleted too.`)) return;
    await api(`/hunts/${hunt.id}`, { method: 'DELETE' }).catch(() => null);
    state.hunts = state.hunts.filter((h) => h.id !== hunt.id);
    renderHunts();
    toast('Trail deleted.');
    return;
  }

  const add = target.closest('[data-add-stop]');
  if (add) {
    const huntId = add.dataset.addStop;
    const select = el('huntList').querySelector(`[data-add-stop-select="${huntId}"]`);
    const poiId = select.value;
    if (!poiId) return toast('Pick a marker first.');
    const poi = state.pois.find((p) => p.id === poiId);
    try {
      const stop = await api(`/hunts/${huntId}/stops`, {
        method: 'POST',
        body: JSON.stringify({
          poi_id: poiId,
          token_name: `${poi.name} token`,
          token_glyph: 'crystal',
          hint: '',
        }),
      });
      state.hunts.find((h) => h.id === huntId).stops.push(stop);
      renderHunts();
      toast('Stop added.');
    } catch {
      toast('Couldn’t add that stop.', true);
    }
    return;
  }

  const delStop = target.closest('[data-del-stop]');
  if (delStop) {
    await api(`/stops/${delStop.dataset.delStop}`, { method: 'DELETE' }).catch(() => null);
    state.hunts.forEach((hunt) => {
      hunt.stops = hunt.stops.filter((s) => s.id !== delStop.dataset.delStop);
    });
    renderHunts();
    toast('Stop removed.');
    return;
  }

  const editStop = target.closest('[data-edit-stop]');
  if (editStop) openStopEditor(editStop.dataset.editStop);
});

/** Inline editor for a stop: token, glyph, hint, and challenge activation. */
function openStopEditor(stopId) {
  const hunt = state.hunts.find((h) => h.stops.some((s) => s.id === stopId));
  const stop = hunt.stops.find((s) => s.id === stopId);
  const row = el('huntList').querySelector(`[data-stop="${stopId}"]`);
  let config = {};
  try { config = stop.challenge_config ? JSON.parse(stop.challenge_config) : {}; } catch { config = {}; }
  const type = stop.challenge_type || 'scan';

  row.innerHTML = `
    <div style="flex:1;display:grid;gap:8px">
      <input data-field="token_name" value="${escapeHtml(stop.token_name)}" placeholder="Token name" maxlength="80">
      <input data-field="hint" value="${escapeHtml(stop.hint || '')}" placeholder="Hint guests see before they find it" maxlength="400">
      <select data-field="token_glyph">
        ${GLYPHS.map((g) => `<option value="${g}"${g === stop.token_glyph ? ' selected' : ''}>${GLYPH_CHARS[g]} ${g}</option>`).join('')}
      </select>
      <label style="display:grid;gap:4px;font-size:12px;color:var(--frost-500)">
        Activation
        <select data-field="challenge_type">
          ${CHALLENGE_TYPES.map((t) => `<option value="${t.id}"${t.id === type ? ' selected' : ''}>${t.label}</option>`).join('')}
        </select>
      </label>
      <textarea data-field="challenge_config" rows="4" placeholder='Config JSON — e.g. {"code":"SPARK"} or {"question":"...","choices":["A","B"],"correctIndex":0}'>${escapeHtml(stop.challenge_config || (Object.keys(config).length ? JSON.stringify(config, null, 2) : ''))}</textarea>
      <div style="display:flex;gap:7px">
        <button class="primaryButton" data-save-stop="${escapeHtml(stopId)}" type="button">Save stop</button>
        <button class="iconButton" data-cancel-stop type="button">Cancel</button>
      </div>
    </div>`;

  row.querySelector('[data-cancel-stop]').addEventListener('click', renderHunts);
  row.querySelector('[data-save-stop]').addEventListener('click', async () => {
    const payload = {};
    row.querySelectorAll('[data-field]').forEach((input) => { payload[input.dataset.field] = input.value; });
    if (payload.challenge_config) {
      try {
        payload.challenge_config = JSON.parse(payload.challenge_config);
      } catch {
        return toast('Challenge config must be valid JSON.', true);
      }
    } else {
      payload.challenge_config = null;
    }
    try {
      const updated = await api(`/stops/${stopId}`, { method: 'PATCH', body: JSON.stringify(payload) });
      Object.assign(stop, updated);
      renderHunts();
      flashSaved();
      toast('Stop saved.');
    } catch {
      toast('Couldn’t save that stop.', true);
    }
  });
}

/* -------------------------------------------------------------------------- */
/* journey touchpoints                                                        */
/* -------------------------------------------------------------------------- */

const TOUCH_TYPES = [
  { id: 'threshold', label: 'Threshold' },
  { id: 'guardian', label: 'Guardian' },
  { id: 'monument', label: 'Builder’s Monument' },
  { id: 'heart', label: 'Winter Keeper Throne' },
];

const RECORDING_COLUMNS = {
  meet: 'audio_url',
  discover: 'discover_audio_url',
  meet_fr: 'audio_url_fr',
  discover_fr: 'discover_audio_url_fr',
};
const recordingUrl = (tp, kind) => tp?.[RECORDING_COLUMNS[kind]] || '';
const recordingLabel = (kind) => `${kind.startsWith('meet') ? 'Meet' : 'Discover'}${kind.endsWith('_fr') ? ' (French)' : ''}`;

/** Every recording a Guardian or the Builder’s Monument takes here: English, and French too at a French park. */
function recordingFields(tp) {
  const kinds = locationSlug() === 'mtl' ? ['meet', 'meet_fr', 'discover', 'discover_fr'] : ['meet', 'discover'];
  return kinds.map((kind) => recordingField(tp, kind, `${recordingLabel(kind)} recording`, recordingUrl(tp, kind))).join('');
}

function recordingField(tp, kind, label, url) {
  return `<div class="recordingField" data-audio-status="${kind}">
    <label>${label}
      <input type="file" accept="audio/mpeg,audio/mp4,audio/wav,audio/webm,audio/ogg,.mp3,.m4a,.wav" data-audio-file="${kind}">
    </label>
    <p class="fieldHint">${kind.endsWith('_fr')
      ? 'MP3 or M4A. Guests on the French site hear this when they tap Écouter. Without it they hear the English one.'
      : 'MP3 or M4A. Guests hear this when they tap Listen.'}</p>
    ${ttsReady ? `<button class="ghostButton guestEdit" type="button" data-tts="${kind}" data-touch="${escapeHtml(tp.id)}">Generate with ElevenLabs</button>
    <p class="fieldHint">${kind.endsWith('_fr')
      ? `Reads the French guests see for the saved ${kind.startsWith('meet') ? 'Meet' : 'Discover'} text, in the ElevenLabs voice, and replaces this recording.`
      : `Reads the saved ${kind === 'meet' ? 'Meet' : 'Discover'} text in the ElevenLabs voice and replaces this recording.`}</p>
    <details class="voiceScript" data-script="${kind}" data-touch="${escapeHtml(tp.id)}">
      <summary>Delivery script</summary>
      <textarea rows="9" spellcheck="false" data-script-text aria-label="${recordingLabel(kind)} delivery script"></textarea>
      <p class="fieldHint">How the voice performs this story: the story’s words with cues in square brackets, like [excited], [softer, full of wonder] or [short pause]. Ellipses (…) add a breath. Change the cues freely, but keep the words exactly as the story says them. The next Generate uses this script.</p>
      <p class="fieldHint" data-script-note></p>
      <button class="textButton guestEdit" type="button" data-script-reset>Go back to the built-in script</button>
    </details>` : ''}
    ${url ? `<audio controls preload="none" src="${escapeHtml(url)}"></audio>
      <button class="ghostButton guestEdit" type="button" data-clear-audio="${kind}" data-touch="${escapeHtml(tp.id)}">Remove recording</button>` : ''}
  </div>`;
}

function paintRecording(form, kind, url, touchId) {
  const slot = form.querySelector(`[data-audio-status="${kind}"]`);
  if (!slot) return;
  slot.querySelectorAll('audio, [data-clear-audio]').forEach((node) => node.remove());
  slot.querySelectorAll('[data-tts]').forEach((node) => { node.disabled = false; node.textContent = 'Generate with ElevenLabs'; });
  const input = slot.querySelector('[data-audio-file]');
  if (input) input.value = '';
  if (!url) return;
  slot.insertAdjacentHTML('beforeend', `<audio controls preload="none" src="${escapeHtml(url)}"></audio>
    <button class="ghostButton guestEdit" type="button" data-clear-audio="${kind}" data-touch="${escapeHtml(touchId)}">Remove recording</button>`);
}

function renderTouchpoints() {
  const list = el('touchList');
  if (!list) return;
  const rows = state.touchpoints || [];
  if (!rows.length) {
    list.innerHTML = `<p class="pane__note">No journey pages yet. Add a Threshold to greet guests on arrival.</p>`;
    return;
  }
  list.innerHTML = rows.map((tp) => {
    const poi = state.pois.find((p) => p.id === tp.poi_id);
    return `<article class="huntCard" data-touch="${escapeHtml(tp.id)}">
      <div class="huntCard__head">
        <div>
          <h3 class="huntCard__title">${escapeHtml(tp.title)}</h3>
          <p class="huntCard__meta">${escapeHtml(tp.type)} · ${escapeHtml(tp.slug)}${poi ? ` · ${escapeHtml(poi.name)}` : ''}</p>
        </div>
        ${tp.slug_locked ? '' : `<button class="dangerButton guestEdit" data-del-touch="${escapeHtml(tp.id)}" type="button">Delete</button>`}
      </div>
      <form class="form" data-touch-form="${escapeHtml(tp.id)}">
        <div class="form__row">
          <label>Type
            <select name="type">
              ${TOUCH_TYPES.map((t) => `<option value="${t.id}"${t.id === tp.type ? ' selected' : ''}>${t.label}</option>`).join('')}
            </select>
          </label>
          <label>Element<input name="element" value="${escapeHtml(tp.element || '')}" maxlength="40" placeholder="water"></label>
        </div>
        <label>Sign URL
          <input name="slug" value="${escapeHtml(tp.slug)}" maxlength="60" placeholder="cascade"${tp.slug_locked ? ' readonly' : ''}>
        </label>
        <p class="fieldHint">${tp.slug_locked
          ? `Banners use /${escapeHtml(locationSlug())}/${escapeHtml(tp.slug)}. Renaming this station does not change the printed code.`
          : 'Set this before you publish. Publishing freezes the URL for the season’s banners.'}</p>
        <label>Title<input name="title" value="${escapeHtml(tp.title)}" maxlength="120"></label>
        <label>Subtitle<input name="subtitle" value="${escapeHtml(tp.subtitle || '')}" maxlength="200"></label>
        <label>Meet / story<textarea name="body" rows="4" maxlength="8000">${escapeHtml(tp.body || '')}</textarea></label>
        <label>Discover<textarea name="discover_body" rows="3" maxlength="8000">${escapeHtml(tp.discover_body || '')}</textarea></label>
        ${tp.type === 'guardian' || tp.type === 'monument' ? recordingFields(tp) : ''}
        <div class="form__row">
          <label>Challenge
            <select name="challenge_type">
              <option value="">None</option>
              ${CHALLENGE_TYPES.map((t) => `<option value="${t.id}"${t.id === (tp.challenge_type || '') ? ' selected' : ''}>${t.label}</option>`).join('')}
            </select>
          </label>
        </div>
        <label>Challenge config (JSON)
          <textarea name="config" rows="5">${escapeHtml(tp.config || '')}</textarea>
        </label>
        <label>Linked marker
          <select name="poi_id">
            <option value="">None</option>
            ${state.pois.map((p) => `<option value="${escapeHtml(p.id)}"${p.id === tp.poi_id ? ' selected' : ''}>${escapeHtml(p.name)}</option>`).join('')}
          </select>
        </label>
        <label class="check"><input type="checkbox" name="published"${tp.published ? ' checked' : ''}${tp.slug_locked ? ' disabled' : ''}><span>${tp.slug_locked ? 'On the printed banner' : 'Visible to guests'}</span></label>
        <div class="form__foot guestEdit"><button class="primaryButton" type="submit">Save</button></div>
      </form>
    </article>`;
  }).join('');
  lockForViewer(list);
}

el('addTouchButton')?.addEventListener('click', async () => {
  if (!adventureId()) return toast('Pick an adventure first.', true);
  try {
    const tp = await api('/touchpoints', {
      method: 'POST',
      body: JSON.stringify({
        adventure_id: adventureId(),
        type: 'guardian',
        title: 'New touchpoint',
        subtitle: '',
        body: '',
        published: false,
      }),
    });
    state.touchpoints = state.touchpoints || [];
    state.touchpoints.push(tp);
    renderTouchpoints();
    toast('Touchpoint added.');
  } catch {
    toast('Couldn’t add that touchpoint.', true);
  }
});

el('touchList')?.addEventListener('submit', async (event) => {
  const form = event.target.closest('[data-touch-form]');
  if (!form) return;
  event.preventDefault();
  const id = form.dataset.touchForm;
  try {
    const updated = await api(`/touchpoints/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        type: form.type.value,
        slug: form.slug.value,
        element: form.element.value,
        title: form.title.value,
        subtitle: form.subtitle.value,
        body: form.body.value,
        discover_body: form.discover_body.value,
        challenge_type: form.challenge_type.value || null,
        config: form.config.value.trim() ? JSON.parse(form.config.value) : null,
        poi_id: form.poi_id.value || null,
        published: form.published.checked,
      }),
    });
    const idx = state.touchpoints.findIndex((t) => t.id === id);
    if (idx >= 0) state.touchpoints[idx] = updated;
    renderTouchpoints();
    flashSaved();
    toast('Journey page saved.');
  } catch {
    toast('Couldn’t save that page.', true);
  }
});

el('touchList')?.addEventListener('change', async (event) => {
  const input = event.target.closest('[data-audio-file]');
  const file = input?.files?.[0];
  if (!input || !file) return;
  const form = input.closest('[data-touch-form]');
  const id = form?.dataset.touchForm;
  const kind = input.dataset.audioFile;
  try {
    const updated = await api(`/touchpoints/${id}/audio/${kind}`, {
      method: 'PUT',
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
      body: file,
    });
    const idx = state.touchpoints.findIndex((t) => t.id === id);
    if (idx >= 0) state.touchpoints[idx] = updated;
    paintRecording(form, kind, recordingUrl(updated, kind), id);
    toast('Recording saved.');
  } catch {
    input.value = '';
    toast('Couldn’t save that recording. Use an MP3 or M4A.', true);
  }
});

async function loadTts() {
  try {
    const { configured } = await api('/tts');
    if (Boolean(configured) === ttsReady) return;
    ttsReady = Boolean(configured);
    renderTouchpoints();
  } catch { /* the upload still works without it */ }
}

const SCRIPT_NOTES = {
  custom: 'Your own script, kept from the last Generate.',
  written: 'The built-in script for this story.',
  auto: 'No built-in script matches this text yet, so the voice gets a warm opening cue and a short pause between paragraphs.',
};

/** Fill a recording's delivery-script box with what the voice would read now. */
async function loadScript(box, force = false) {
  if (box.dataset.loaded && !force) return;
  const area = box.querySelector('[data-script-text]');
  const note = box.querySelector('[data-script-note]');
  try {
    const got = await api(`/touchpoints/${box.dataset.touch}/audio/${box.dataset.script}/script`);
    area.value = got.script || '';
    box.dataset.standard = got.standard || '';
    box.dataset.loaded = '1';
    note.textContent = got.stale
      ? 'Your own script no longer matches the story (the text was edited), so this is the built-in direction again.'
      : SCRIPT_NOTES[got.source] || '';
  } catch (err) {
    note.textContent = TTS_ERRORS[err?.body?.error] || 'Couldn’t load the script.';
  }
}

document.addEventListener('toggle', (event) => {
  const box = event.target;
  if (box instanceof HTMLDetailsElement && box.matches('details[data-script]') && box.open) loadScript(box);
}, true);

const TTS_ERRORS = {
  not_configured: 'ElevenLabs isn’t set up on the server yet.',
  no_text: 'There is no saved text to read. Write it and save first.',
  no_french: 'This text has no French translation yet, so there is nothing French to read.',
  script_words: 'The delivery script has to say exactly the story’s words. Change only the [cues] and pauses, or go back to the built-in script.',
  too_long: 'That text is too long for one recording.',
};

async function generateRecording(button) {
  const id = button.dataset.touch;
  const kind = button.dataset.tts;
  const form = button.closest('[data-touch-form]');
  const tp = (state.touchpoints || []).find((t) => t.id === id);
  if (!form || !tp) return;
  const field = kind.startsWith('meet') ? 'body' : 'discover_body';
  if ((form[field]?.value || '') !== (tp[field] || '')) {
    toast('Save the page first, so the recording matches the text.', true);
    return;
  }
  const label = recordingLabel(kind);
  if (recordingUrl(tp, kind)
    && !window.confirm(`Replace the current ${label} recording with a new ElevenLabs reading?`)) return;
  button.disabled = true;
  button.textContent = 'Generating…';
  try {
    const box = form.querySelector(`details[data-script="${kind}"]`);
    const script = box?.dataset.loaded ? box.querySelector('[data-script-text]').value : undefined;
    const updated = await api(`/touchpoints/${id}/audio/${kind}/generate`, {
      method: 'POST',
      body: JSON.stringify(script === undefined ? {} : { script }),
    });
    if (box?.dataset.loaded) loadScript(box, true);
    const idx = state.touchpoints.findIndex((t) => t.id === id);
    if (idx >= 0) state.touchpoints[idx] = updated;
    paintRecording(form, kind, recordingUrl(updated, kind), id);
    toast(`${label} recording generated.`);
  } catch (err) {
    button.disabled = false;
    button.textContent = 'Generate with ElevenLabs';
    const code = err?.body?.error;
    toast(TTS_ERRORS[code] || `ElevenLabs couldn’t make that recording.${err?.body?.message ? ` ${err.body.message}` : ''}`, true);
  }
}

el('touchList')?.addEventListener('click', async (event) => {
  const reset = event.target.closest('[data-script-reset]');
  if (reset) {
    const box = reset.closest('details[data-script]');
    if (box?.dataset.loaded) {
      box.querySelector('[data-script-text]').value = box.dataset.standard || '';
      box.querySelector('[data-script-note]').textContent = 'Back to the built-in script. Generate to use it.';
    }
    return;
  }
  const tts = event.target.closest('[data-tts]');
  if (tts) {
    generateRecording(tts);
    return;
  }
  const clear = event.target.closest('[data-clear-audio]');
  if (clear) {
    const id = clear.dataset.touch;
    const kind = clear.dataset.clearAudio;
    try {
      const updated = await api(`/touchpoints/${id}/audio/${kind}`, { method: 'DELETE' });
      const idx = state.touchpoints.findIndex((t) => t.id === id);
      if (idx >= 0) state.touchpoints[idx] = updated;
      paintRecording(clear.closest('form'), kind, '', id);
      toast('Recording removed.');
    } catch {
      toast('Couldn’t remove that recording.', true);
    }
    return;
  }
  const del = event.target.closest('[data-del-touch]');
  if (!del) return;
  if (!confirm('Delete this journey page?')) return;
  try {
    await api(`/touchpoints/${del.dataset.delTouch}`, { method: 'DELETE' });
  } catch {
    toast('That station is on a printed banner.', true);
    return;
  }
  state.touchpoints = state.touchpoints.filter((t) => t.id !== del.dataset.delTouch);
  renderTouchpoints();
  toast('Deleted.');
});

/* -------------------------------------------------------------------------- */
/* signs                                                                      */
/* -------------------------------------------------------------------------- */

function qrAuth(path) {
  return `/api/admin${path}?token=${encodeURIComponent(token)}`;
}

async function copyQrPng(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('fetch');
    const blob = await res.blob();
    if (!navigator.clipboard?.write || !window.ClipboardItem) throw new Error('clipboard');
    await navigator.clipboard.write([new ClipboardItem({ [blob.type || 'image/png']: blob })]);
    toast('QR copied as PNG.');
  } catch {
    toast('Couldn’t copy that QR.', true);
  }
}

function renderSigns() {
  const venue = locationSlug();
  const base = String(state.publicBaseUrl || location.origin).replace(/\/$/, '');
  const stations = (state.touchpoints || []).filter((t) => t.published);
  el('baseUrlSample').textContent = `${base}/${venue}/cascade`;
  let localHost = false;
  try {
    const host = new URL(base).hostname;
    localHost = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  } catch { /* leave the warning hidden */ }
  if (el('signHostWarning')) el('signHostWarning').hidden = !localHost;
  const stationCards = stations.map((tp) => {
    const svg = qrAuth(`/station-qr/${tp.id}.svg`);
    const png = qrAuth(`/station-qr/${tp.id}.png`);
    return `
    <div class="signCard">
      <div class="signCard__qr">
        <img src="${escapeHtml(svg)}" alt="QR for ${escapeHtml(tp.title)}">
      </div>
      <p class="signCard__name">${escapeHtml(tp.title)}</p>
      <p class="signCard__code">${escapeHtml(base)}/${escapeHtml(venue)}/${escapeHtml(tp.slug)}</p>
      <div class="signCard__actions">
        <a class="ghostButton" href="${escapeHtml(svg)}" download="${escapeHtml(tp.slug)}-qr.svg">SVG for banner</a>
        <a class="ghostButton" href="${escapeHtml(png)}" download="${escapeHtml(tp.slug)}-qr.png">PNG</a>
        <button class="ghostButton" type="button" data-copy-qr="${escapeHtml(png)}">Copy PNG</button>
      </div>
    </div>`;
  }).join('');
  el('signGrid').innerHTML = stationCards || `<p class="pane__note">No published quest stations yet.</p>`;
}

el('signGrid')?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-copy-qr]');
  if (!button) return;
  copyQrPng(button.dataset.copyQr);
});

el('qrPngCopy')?.addEventListener('click', () => {
  const url = el('qrPngCopy').dataset.copyQr;
  if (url) copyQrPng(url);
});

el('printSheet').addEventListener('click', () => {
  const q = adventureId() ? `adventure_id=${encodeURIComponent(adventureId())}&` : '';
  window.open(`/api/admin/station-sheet?${q}token=${encodeURIComponent(token)}`, '_blank', 'noopener');
});

/* -------------------------------------------------------------------------- */
/* settings + stats                                                           */
/* -------------------------------------------------------------------------- */

function fillSettings() {
  const form = el('settingsForm');
  Object.entries(state.settings).forEach(([key, value]) => {
    if (form.elements[key]) form.elements[key].value = value ?? '';
  });
  lockForViewer(form);
}

el('settingsForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!adventureId()) return toast('Pick an adventure first.', true);
  const form = event.target;
  const payload = { adventure_id: adventureId() };
  [...form.elements].forEach((input) => {
    if (input.name) payload[input.name] = input.value;
  });
  const save = (ticket) => api('/settings', {
    method: 'PUT',
    headers: window.PublishGate ? window.PublishGate.header(ticket) : {},
    body: JSON.stringify(payload),
  });
  try {
    try {
      state.settings = await save(null);
    } catch (err) {
      // The server only turns a save away when the map artwork fields changed.
      if (!window.PublishGate?.refused(err)) throw err;
      if (!window.PublishGate.canPublish()) {
        fillSettings();
        return toast('Only publishers can change the map artwork. Nothing was saved, and the settings are back as they were.', true);
      }
      const asked = await window.PublishGate.ask({
        title: 'Change the guest map',
        text: 'The map artwork settings changed. That changes what guests see, so it needs your password.',
        action: 'Save settings',
      });
      if (!asked) {
        fillSettings();
        return toast('Nothing was saved. The settings are back as they were.');
      }
      state.settings = await save(asked.ticket);
    }
    rebuildGrid();
    flashSaved();
    toast('Settings saved. Reload the map tab if artwork changed.');
  } catch (err) {
    toast((window.PublishGate?.refused(err) && window.PublishGate.explain(err)) || 'Couldn’t save settings.', true);
  }
});

async function loadStats() {
  try {
    const q = adventureId() ? `?adventure_id=${encodeURIComponent(adventureId())}` : '';
    stats = await api(`/stats${q}`);
    const busiest = stats.perPoi[0];
    el('statRow').innerHTML = `
      <div class="stat"><span class="stat__n">${stats.guests}</span><span class="stat__l">Guests</span></div>
      <div class="stat"><span class="stat__n">${stats.scans}</span><span class="stat__l">Total scans</span></div>
      <div class="stat"><span class="stat__n">${stats.perHunt.reduce((sum, h) => sum + h.completions, 0)}</span><span class="stat__l">Rewards earned</span></div>
      <div class="stat"><span class="stat__n" style="font-size:16px;line-height:1.3">${escapeHtml(busiest?.name || '—')}</span><span class="stat__l">Most scanned</span></div>`;
    renderTable();
  } catch { /* stats are a nice-to-have */ }
}

function fillAdventureSelects() {
  const locations = state.tree || [];
  const locSelect = el('locationSelect');
  const advSelect = el('adventureSelect');
  if (!locSelect || !advSelect) return;

  const currentLocId = state.adventure?.location_id || locations[0]?.id;
  locSelect.innerHTML = locations.map((loc) =>
    `<option value="${escapeHtml(loc.id)}"${loc.id === currentLocId ? ' selected' : ''}>${escapeHtml(loc.name)} (${escapeHtml(loc.venue_code || loc.slug)})</option>`
  ).join('');

  const location = locations.find((l) => l.id === (locSelect.value || currentLocId)) || locations[0];
  const adventures = location?.adventures || [];
  const currentAdvId = state.adventure?.id || adventures.find((a) => a.is_active)?.id || adventures[0]?.id;
  advSelect.innerHTML = adventures.map((adv) =>
    `<option value="${escapeHtml(adv.id)}"${adv.id === currentAdvId ? ' selected' : ''}>${escapeHtml(String(adv.year))} — ${escapeHtml(adv.name)}${adv.is_active ? ' ●' : ''}</option>`
  ).join('');

  const link = el('guestAppLink');
  if (link) link.href = `/${locationSlug()}`;
}

async function loadAdventure(id) {
  if (!id) return;
  const data = await api(`/state?adventure_id=${encodeURIComponent(id)}`);
  state = {
    ...state,
    ...data,
    tree: data.tree || state.tree,
    adventure: data.adventure,
  };
  if (state.adventure?.id) sessionStorage.setItem('ic.admin.adventure', state.adventure.id);
  selectedId = null;
  fillAdventureSelects();
  fillSettings();
  renderHunts();
  renderTable();
  renderTouchpoints();
  renderSigns();
  loadStandardPins();
  if (map) {
    map.eachLayer((layer) => {
      if (layer instanceof L.ImageOverlay) map.removeLayer(layer);
    });
    layMapPicture();
    rebuildGrid();
    renderMarkers();
    select(null);
    setTimeout(() => map.invalidateSize(), 60);
  }
  loadStats();
  const activeTab = document.querySelector('.tab.is-active')?.dataset.tab;
  if (activeTab === 'draw' && window.ParkDraw) window.ParkDraw.open();
  if (activeTab === 'skin' && window.ParkSkin) window.ParkSkin.open();
  if (activeTab === 'history' && window.MapHistory) window.MapHistory.open();
}

el('locationSelect').addEventListener('change', async () => {
  const loc = (state.tree || []).find((l) => l.id === el('locationSelect').value);
  const next = loc?.adventures?.find((a) => a.is_active) || loc?.adventures?.[0];
  if (next) await loadAdventure(next.id);
  else fillAdventureSelects();
});

el('adventureSelect').addEventListener('change', async () => {
  await loadAdventure(el('adventureSelect').value);
});

el('activateAdventure').addEventListener('click', async () => {
  if (!adventureId()) return;
  try {
    state.adventure = await api(`/adventures/${adventureId()}/activate`, { method: 'POST' });
    const tree = await api('/tree');
    state.tree = tree.locations;
    fillAdventureSelects();
    toast('This adventure is now live for its short URL.');
  } catch {
    toast('Couldn’t activate that adventure.', true);
  }
});

el('newAdventure').addEventListener('click', async () => {
  const locId = el('locationSelect')?.value || state.adventure?.location_id;
  if (!locId) return toast('Create a location first.', true);
  const year = Number(prompt('Year for the new adventure?', String(new Date().getFullYear() + 1)));
  if (!Number.isFinite(year)) return;
  try {
    const adventure = await api(`/locations/${locId}/adventures`, {
      method: 'POST',
      body: JSON.stringify({
        year,
        name: `${year} Adventure`,
        is_active: false,
        map_image_url: state.settings.map_image_url,
        map_width: state.settings.map_width,
        map_height: state.settings.map_height,
        welcome_headline: state.settings.welcome_headline,
        welcome_body: state.settings.welcome_body,
        hours_note: state.settings.hours_note,
        safety_note: state.settings.safety_note,
      }),
    });
    const tree = await api('/tree');
    state.tree = tree.locations;
    await loadAdventure(adventure.id);
    toast(`Created ${year} adventure. Build the map, then Set active when ready.`);
  } catch {
    toast('Couldn’t create that year (it may already exist).', true);
  }
});

/* -------------------------------------------------------------------------- */
/* boot                                                                       */
/* -------------------------------------------------------------------------- */

async function start() {
  // A page reloaded with a session still has to learn who it belongs to.
  if (!me) me = await api('/me');
  // Before anything is drawn, so markers and forms come out locked or not as they should.
  applyRole();
  const preferred = sessionStorage.getItem('ic.admin.adventure') || '';
  const q = preferred ? `?adventure_id=${encodeURIComponent(preferred)}` : '';
  const data = await api(`/state${q}`);
  state = { settings: {}, pois: [], hunts: [], touchpoints: [], tree: [], adventure: null, ...data };
  if (state.adventure?.id) sessionStorage.setItem('ic.admin.adventure', state.adventure.id);

  el('gate').hidden = true;
  el('shell').hidden = false;

  fillAdventureSelects();
  if (!map) initMap();
  renderMarkers();
  renderTable();
  renderHunts();
  renderTouchpoints();
  fillSettings();
  loadStats();
  loadTts();
  loadStandardPins();
  setTimeout(() => map && map.invalidateSize(), 80);
}

if (window.PublishGate) window.PublishGate.attach({ api, toast, me: () => me });
if (window.AdminUsers) window.AdminUsers.attach({ api, toast, me: () => me });

if (window.MapHistory) {
  window.MapHistory.attach({
    api,
    me: () => me,
    getToken: () => token,
    locationId: () => el('locationSelect')?.value || state.adventure?.location_id || null,
    toast,
    onAuthFail: signOut,
    // An old picture went back live: the Map tab and the settings show it.
    onRestored: async () => {
      if (adventureId()) await loadAdventure(adventureId());
    },
  });
}

if (window.ParkDraw) {
  window.ParkDraw.attach({
    api,
    me: () => me,
    getToken: () => token,
    locationId: () => el('locationSelect')?.value || state.adventure?.location_id || null,
    toast,
    flashSaved,
    onAuthFail: signOut,
    onPublished: async () => {
      if (adventureId()) await loadAdventure(adventureId());
    },
  });
}

if (window.ParkSkin) {
  window.ParkSkin.attach({
    api,
    getToken: () => token,
    me: () => me,
    toast,
    flashSaved,
    locationId: () => el('locationSelect')?.value || state.adventure?.location_id || null,
    // The park's venue code picks its starting setting: forest for nh, water for mtl.
    venue: () => {
      const id = el('locationSelect')?.value || state.adventure?.location_id;
      return (state.tree || []).find((loc) => loc.id === id)?.venue_code || state.adventure?.venue_code || '';
    },
    pins: () => state.pois.map((poi) => {
      const kind = effectiveMarker(poi);
      return {
        x: poi.x,
        y: poi.y,
        name: poi.name,
        src: markerSrc(kind),
        realm: REALM_MARKERS.includes(kind),
        published: poi.published === 1 || poi.published === true,
      };
    }),
    onPublished: async () => {
      if (adventureId()) await loadAdventure(adventureId());
    },
  });
}

if (token) {
  start().catch(() => signOut());
} else {
  el('gate').hidden = false;
}
