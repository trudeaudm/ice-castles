/* global window, document, fetch, URL, createImageBitmap */

/**
 * The History tab: every map that has gone live, and a way back to any of them.
 *
 * A build is one publish: the baked picture, the drawing it came from, who
 * published it and from which map. A publisher can put any build's picture
 * back in front of guests, which takes their password like any publish.
 * Anyone can open any build's drawing as a new map of their own, so going
 * back never overwrites anybody's work.
 */
const MapHistory = (() => {
  let deps = null;
  let loadedFor = null;
  let history = null;
  let loading = 0;
  let viewerUrl = null;
  // Small previews already fetched, by build id.
  const thumbs = new Map();

  const $ = (id) => document.getElementById(id);
  const THUMB_SIDE = 480;

  const escapeHtml = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function when(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  }

  const size = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

  /** A picture from the admin API. It needs the sign-in, so it cannot be a plain <img> address. */
  async function fetchBlob(path) {
    const res = await fetch(`/api/admin${path}`, { headers: { Authorization: `Bearer ${deps.getToken()}` } });
    if (res.status === 401) {
      deps.onAuthFail?.();
      throw new Error('unauthorized');
    }
    if (!res.ok) throw new Error(`http_${res.status}`);
    return res.blob();
  }

  /** Shrinks a map picture to a preview small enough to list. */
  async function shrink(blob) {
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, THUMB_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const encode = (type) => new Promise((resolve) => canvas.toBlob(resolve, type, 0.82));
    let small = await encode('image/webp');
    // A browser that cannot write WebP hands back a PNG, which is too heavy for a preview.
    if (!small || small.type !== 'image/webp') small = await encode('image/jpeg');
    if (!small) throw new Error('thumb');
    return small;
  }

  /** Keeps a preview with a build. Called by the editors with the picture they just published. */
  async function addThumb(locationId, buildId, picture) {
    if (!deps || !locationId || !buildId || !picture) return;
    const small = await shrink(picture);
    const old = thumbs.get(buildId);
    if (old) URL.revokeObjectURL(old);
    thumbs.set(buildId, URL.createObjectURL(small));
    await fetch(`/api/admin/locations/${locationId}/map/history/${buildId}/thumb`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${deps.getToken()}`, 'Content-Type': small.type },
      body: small,
    });
  }

  /** Fills in one row's preview, making it from the full picture if the build has none yet. */
  async function showThumb(locationId, build, img) {
    try {
      if (!thumbs.has(build.id)) {
        if (build.has_thumb) {
          thumbs.set(build.id, URL.createObjectURL(await fetchBlob(`/locations/${locationId}/map/history/${build.id}/thumb`)));
        } else if (build.has_image) {
          await addThumb(locationId, build.id, await fetchBlob(`/locations/${locationId}/map/history/${build.id}/image`));
        }
      }
      const url = thumbs.get(build.id);
      if (url && img.isConnected) {
        img.src = url;
        img.hidden = false;
        img.closest('.build__thumb')?.classList.add('has-picture');
      }
    } catch {
      /* A row without a preview still works. */
    }
  }

  /** The line at the top: what guests see right now, and how it got there. */
  function renderLive() {
    const card = $('liveCard');
    if (!card) return;
    const live = history?.live;
    card.hidden = !live;
    if (!live) return;
    const from = live.map_name ? ` from “${live.map_name}”` : '';
    const by = live.published_by ? ` by ${live.published_by}` : '';
    const back = live.at !== live.published_at ? ` It was put back live ${when(live.at)}${live.by ? ` by ${live.by}` : ''}.` : '';
    $('liveText').textContent = `Guests see the map published ${when(live.published_at)}${by}${from}.${back}`;
  }

  function rowMarkup(build, live) {
    const isLive = build.id === live?.build;
    const can = Boolean(window.PublishGate?.canPublish());
    const facts = [
      `${build.features} ${build.features === 1 ? 'piece' : 'pieces'}`,
      `${build.width} × ${build.height}`,
      build.has_image ? size(build.image_bytes) : '',
    ].filter(Boolean).join(' · ');
    const who = [build.by_name ? `Published by ${build.by_name}` : 'Published', build.map_name ? `from “${build.map_name}”` : ''].filter(Boolean).join(' ');
    return `
      <article class="build${isLive ? ' is-live' : ''}" data-build="${build.id}">
        <button class="build__thumb" type="button" data-view-build="${build.id}"${build.has_image ? '' : ' disabled'} title="See this picture full size">
          <img alt="" hidden>
          <span>Picture</span>
        </button>
        <div class="build__body">
          <div class="build__head">
            <strong>${escapeHtml(when(build.created_at))}</strong>
            ${isLive ? '<span class="tag tag--live">Live now</span>' : ''}
            <span class="tag">${build.skinned ? 'Skinned' : 'Plain drawing'}</span>
            ${build.moves ? '<span class="tag">Moving</span>' : ''}
          </div>
          <p class="build__who">${escapeHtml(who)}</p>
          <p class="build__facts">${escapeHtml(facts)}</p>
          ${build.note ? `<p class="build__note">${escapeHtml(build.note)}</p>` : ''}
        </div>
        <div class="build__actions">
          ${build.has_image ? `<button class="ghostButton" type="button" data-view-build="${build.id}">View picture</button>` : ''}
          <button class="ghostButton" type="button" data-open-build="${build.id}">Open as a new map</button>
          ${isLive || !build.has_image ? '' : `<button class="primaryButton" type="button" data-live-build="${build.id}"${can ? '' : ' disabled title="Only publishers and owners can put a map live"'}>Put back live…</button>`}
        </div>
      </article>`;
  }

  function render() {
    const list = $('buildList');
    if (!list) return;
    renderLive();
    if (!history) {
      list.innerHTML = '<p class="buildList__empty">Loading…</p>';
      return;
    }
    if (!history.builds.length) {
      list.innerHTML = '<p class="buildList__empty">Nothing has been published from this park yet. The first map published will show up here.</p>';
      return;
    }
    list.innerHTML = `
      ${history.builds.map((build) => rowMarkup(build, history.live)).join('')}
      <p class="buildList__foot">The newest ${history.keeps} published maps are kept. The one guests are looking at is never dropped.</p>`;
    const id = loadedFor;
    history.builds.forEach((build) => {
      const img = list.querySelector(`[data-build="${build.id}"] .build__thumb img`);
      if (img && (build.has_thumb || build.has_image || thumbs.has(build.id))) showThumb(id, build, img);
    });
  }

  async function load() {
    const id = deps.locationId();
    if (!id) return;
    const turn = ++loading;
    if (id !== loadedFor) {
      history = null;
      loadedFor = id;
      render();
    }
    try {
      const fresh = await deps.api(`/locations/${id}/map/history`);
      if (turn !== loading) return;
      history = fresh;
      render();
    } catch (err) {
      if (turn !== loading) return;
      deps.toast(err.message === 'unauthorized' ? 'Sign in again.' : 'Couldn’t load the map history.', true);
    }
  }

  async function open() {
    if (!deps) return;
    await load();
  }

  async function view(buildId) {
    const build = history?.builds.find((item) => item.id === buildId);
    if (!build?.has_image) return;
    try {
      const blob = await fetchBlob(`/locations/${loadedFor}/map/history/${build.id}/image`);
      if (viewerUrl) URL.revokeObjectURL(viewerUrl);
      viewerUrl = URL.createObjectURL(blob);
      $('buildViewerImage').src = viewerUrl;
      $('buildViewerTitle').textContent = `Published ${when(build.created_at)}`;
      const save = $('buildViewerSave');
      save.href = viewerUrl;
      save.download = `park-map-${build.created_at.slice(0, 16).replace(/[T:]/g, '-')}${blob.type === 'image/png' ? '.png' : '.webp'}`;
      if (!$('buildViewer').open) $('buildViewer').showModal();
    } catch (err) {
      deps.toast(err.message === 'unauthorized' ? 'Sign in again.' : 'Couldn’t load that picture.', true);
    }
  }

  /** What guests see changed: the other tabs show it too. */
  async function noteLive(result) {
    window.ParkDraw?.setLive?.(result.live);
    window.ParkSkin?.reload?.();
    await deps.onRestored?.();
  }

  /** Puts a kept build's picture back in front of guests. A publish like any other. */
  async function putLive(buildId) {
    const build = history?.builds.find((item) => item.id === buildId);
    const id = loadedFor;
    if (!build || !id) return;
    const date = when(build.created_at);
    const asked = await window.PublishGate.ask({
      title: `Put the map from ${date} back live`,
      text: `Every season at this park shows this picture straight away${build.by_name ? `. ${build.by_name} published it` : ''}${build.map_name ? ` from “${build.map_name}”` : ''}. Nobody’s map changes.`,
      action: 'Put live',
    });
    if (!asked) return;
    try {
      const result = await deps.api(`/locations/${id}/map/history/${build.id}/live`, {
        method: 'POST',
        headers: window.PublishGate.header(asked.ticket),
      });
      if (id === loadedFor && result.history) {
        history = result.history;
        render();
      }
      await noteLive(result);
      deps.toast(`Guests now see the map from ${date}.`);
    } catch (err) {
      const turnedAway = window.PublishGate.refused(err) ? window.PublishGate.explain(err) : '';
      deps.toast(err.message === 'unauthorized' ? 'Sign in again.' : turnedAway || 'Couldn’t put that map live.', true);
      load();
    }
  }

  /** Opens the drawing a build was baked from as a new map of this person's own. */
  async function openAsMap(buildId) {
    const build = history?.builds.find((item) => item.id === buildId);
    const id = loadedFor;
    if (!build || !id) return;
    const date = new Date(build.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const name = window.prompt('This drawing opens as a new map of your own, with the look it was published with. Nothing else changes. Name for the map:', `${build.map_name || 'Map'} as published ${date}`.slice(0, 60));
    if (name == null) return;
    try {
      const made = await deps.api(`/locations/${id}/map/history/${build.id}/open`, { method: 'POST', body: JSON.stringify({ name }) });
      // The Draw tab opens it, and the Skin tab follows the Draw tab.
      await window.ParkDraw?.ready?.();
      await window.ParkDraw?.reload?.(made.map.id);
      window.ParkSkin?.reload?.();
      deps.toast(`“${made.map.name}” is now a map of yours, open in the Draw tab.`);
    } catch (err) {
      deps.toast(err.message === 'unauthorized' ? 'Sign in again.' : 'Couldn’t open that drawing.', true);
    }
  }

  function wire() {
    const list = $('buildList');
    if (!list) return;
    list.addEventListener('click', (event) => {
      const viewButton = event.target.closest('[data-view-build]');
      if (viewButton && !viewButton.disabled) return view(viewButton.dataset.viewBuild);
      const liveButton = event.target.closest('[data-live-build]');
      if (liveButton && !liveButton.disabled) return putLive(liveButton.dataset.liveBuild);
      const openButton = event.target.closest('[data-open-build]');
      if (openButton) return openAsMap(openButton.dataset.openBuild);
      return undefined;
    });
    $('historyRefresh').addEventListener('click', () => { open(); });
    $('buildViewerClose').addEventListener('click', () => $('buildViewer').close());
    $('buildViewer').addEventListener('click', (event) => {
      if (event.target === $('buildViewer')) $('buildViewer').close();
    });
  }

  wire();

  return {
    attach(next) { deps = next; },
    open,
    addThumb,
  };
})();

window.MapHistory = MapHistory;
