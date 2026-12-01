/* global window, document */

/**
 * The publish gate.
 *
 * Anything that changes the map guests see asks here first. A publisher
 * types their own password again and the server hands back a ticket, good
 * once, for the request that does the work. The password is checked before
 * the map is baked, so a long bake is never thrown away on a typo.
 *
 * This is the asking, not the lock. The server checks who is signed in and
 * the ticket on every request that changes the guest map.
 */
const PublishGate = (() => {
  let deps = null;
  let done = null;
  let wants = null;
  let busy = false;

  const $ = (id) => document.getElementById(id);
  const HEADER = 'X-Publish-Ticket';
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  /** What to tell a person about a refusal from the server. */
  function explain(err) {
    const body = err?.body || {};
    const code = body.error || err?.message || '';
    if (code === 'bad_password' || code === 'bad_login') {
      const left = Number(body.left) || 0;
      return `That password isn’t right. ${count(left, 'try', 'tries')} left before a lock.`;
    }
    if (code === 'locked') {
      const minutes = Math.max(1, Math.ceil((Number(body.wait) || 60) / 60));
      return `Too many wrong tries. Locked for about ${count(minutes, 'minute', 'minutes')}.`;
    }
    if (code === 'not_publisher') return 'Only publishers and owners can put a map live.';
    if (code === 'ticket_needed') return 'That took too long. Enter your password again to publish.';
    if (code === 'not_owner') return 'Only owners can do that.';
    if (code === 'not_yours') return 'That map belongs to someone else. Make a copy to change it.';
    if (code === 'unauthorized') return 'Sign in again.';
    return '';
  }

  /** Whether an error is the gate turning someone away, as opposed to something breaking. */
  const refused = (err) => ['bad_password', 'locked', 'not_publisher', 'ticket_needed'].includes(err?.body?.error || err?.message || '');
  const canPublish = () => Boolean(deps?.me()?.can?.publish);

  function showError(text) {
    const node = $('gateError');
    node.textContent = text || '';
    node.hidden = !text;
  }

  function chosen() {
    const picked = {};
    (wants.options || []).forEach((option) => {
      picked[option.key] = Boolean($('gateOptions').querySelector(`[data-option="${option.key}"]`)?.checked);
    });
    return picked;
  }

  const passwordNeeded = () => (wants.needsPassword ? Boolean(wants.needsPassword(chosen())) : true);

  function layout() {
    const needs = passwordNeeded();
    const picked = chosen();
    const any = !(wants.options || []).length || Object.values(picked).some(Boolean);
    $('gateFields').hidden = !needs;
    $('gateLabel').textContent = deps.me()?.recovery ? 'The owner password' : 'Your password';
    const note = $('gateText');
    note.textContent = wants.text || '';
    note.hidden = !note.textContent;
    $('gateGo').textContent = wants.action || 'Publish';
    $('gateGo').disabled = busy || !any;
  }

  function close(result) {
    const finish = done;
    done = null;
    busy = false;
    if ($('gateDialog').open) $('gateDialog').close();
    $('gatePassword').value = '';
    finish?.(result);
  }

  function open(next) {
    if (done) close(null);
    wants = next;
    busy = false;
    showError('');
    $('gateTitle').textContent = wants.title || 'Publish to guests';
    const options = $('gateOptions');
    options.hidden = !(wants.options || []).length;
    options.innerHTML = (wants.options || []).map((option) => `
      <label class="pinOption${option.disabled ? ' is-off' : ''}">
        <input type="checkbox" data-option="${option.key}"${option.checked ? ' checked' : ''}${option.disabled ? ' disabled' : ''}>
        <span><strong></strong><em></em></span>
      </label>`).join('');
    (wants.options || []).forEach((option) => {
      const row = options.querySelector(`[data-option="${option.key}"]`).closest('.pinOption');
      row.querySelector('strong').textContent = option.label;
      row.querySelector('em').textContent = option.note || '';
    });
    layout();
    $('gateDialog').showModal();
    const first = passwordNeeded() ? $('gatePassword') : $('gateGo');
    setTimeout(() => first.focus(), 30);
    return new Promise((resolve) => { done = resolve; });
  }

  async function submit() {
    if (busy || !done) return;
    const options = chosen();
    if (!passwordNeeded()) return close({ ticket: null, options });
    const password = $('gatePassword').value;
    if (!password) return showError('Enter your password.');
    busy = true;
    showError('');
    layout();
    try {
      const issued = await deps.api('/publish-ticket', { method: 'POST', body: JSON.stringify({ password }) });
      close({ ticket: issued.ticket, options });
    } catch (err) {
      busy = false;
      if (err.message === 'unauthorized') return close(null);
      showError(explain(err) || 'Couldn’t check that password. Try again.');
      layout();
      $('gatePassword').select();
    }
  }

  function wire() {
    const dialog = $('gateDialog');
    if (!dialog) return;
    $('gateForm').addEventListener('submit', (event) => {
      event.preventDefault();
      submit();
    });
    $('gateCancel').addEventListener('click', () => close(null));
    // Escape, or anything else that closes the dialog, is a cancel.
    dialog.addEventListener('close', () => { if (done) close(null); });
    $('gateOptions').addEventListener('change', () => {
      showError('');
      layout();
    });
    $('gatePassword').addEventListener('input', () => showError(''));
  }

  wire();

  return {
    attach(next) { deps = next; },
    /**
     * Asks before something goes live. Resolves with `{ ticket, options }`
     * once the server has accepted the password, or null if the person backs
     * out. `options` are tick boxes shown above the password, and
     * `needsPassword(options)` says whether the ticked ones change what
     * guests see.
     */
    ask: open,
    canPublish,
    explain,
    refused,
    /** The header a request carries its ticket in. */
    header: (ticket) => (ticket ? { [HEADER]: ticket } : {}),
  };
})();

window.PublishGate = PublishGate;
