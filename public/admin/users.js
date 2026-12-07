/* global window, document */

/**
 * The Users tab, for owners, and the account box everyone gets for changing
 * their own password.
 */
const AdminUsers = (() => {
  let deps = null;
  let users = [];

  const $ = (id) => document.getElementById(id);
  const ROLE_LABEL = { owner: 'Owner', publisher: 'Publisher', editor: 'Editor' };
  const ROLE_AS = { owner: 'an owner', publisher: 'a publisher', editor: 'an editor' };
  const ROLE_CAN = {
    owner: 'Changes anything, and adds and removes users.',
    publisher: 'Changes what guests see, and puts maps live.',
    editor: 'Draws maps of their own. Looks at everything else.',
  };
  const escapeHtml = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function explain(err) {
    const code = err?.body?.error || err?.message || '';
    if (code === 'bad_username') return 'A sign-in name is 2 to 32 letters, numbers, dots, dashes or underscores.';
    if (code === 'username_taken') return 'Someone already has that sign-in name.';
    if (code === 'bad_password_length') return 'A password is at least 8 characters.';
    if (code === 'bad_name') return 'Give them a name.';
    if (code === 'not_yourself') return 'You can’t take your own owner role away, switch yourself off or remove yourself. Another owner can.';
    if (code === 'not_a_user') return 'The owner password is changed on the server, not here.';
    return window.PublishGate?.explain(err) || '';
  }

  /* -------------------------------- users tab ------------------------------- */

  function render() {
    const body = $('userTable')?.querySelector('tbody');
    if (!body) return;
    const me = deps.me();
    $('recoveryNote').hidden = !me?.recovery;
    if (!users.length) {
      body.innerHTML = '<tr><td colspan="5" class="muted">No users yet. Add the first one below.</td></tr>';
      return;
    }
    body.innerHTML = users.map((user) => {
      const self = user.id === me?.id;
      const roles = Object.entries(ROLE_LABEL).map(([id, label]) => `<option value="${id}"${id === user.role ? ' selected' : ''}>${label}</option>`).join('');
      return `<tr data-user="${escapeHtml(user.id)}">
        <td class="name">${escapeHtml(user.name)}${self ? ' <span class="tag">You</span>' : ''}</td>
        <td class="mono">${escapeHtml(user.username)}</td>
        <td><select data-role${self ? ' disabled title="Another owner can change your role"' : ''}>${roles}</select><p class="userRole__can">${ROLE_CAN[user.role] || ''}</p></td>
        <td><label class="check"><input type="checkbox" data-active${user.active ? ' checked' : ''}${self ? ' disabled' : ''}><span>${user.active ? 'Yes' : 'Switched off'}</span></label></td>
        <td class="userActions">
          <button class="ghostButton" type="button" data-reset>Set password</button>
          ${self ? '' : '<button class="dangerButton" type="button" data-remove>Remove</button>'}
        </td>
      </tr>`;
    }).join('');
  }

  async function load() {
    try {
      users = (await deps.api('/users')).users;
      render();
    } catch (err) {
      deps.toast(explain(err) || 'Couldn’t load the users.', true);
    }
  }

  async function change(id, patch, saidDone) {
    try {
      await deps.api(`/users/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      deps.toast(saidDone);
    } catch (err) {
      deps.toast(explain(err) || 'Couldn’t change that user.', true);
    }
    await load();
  }

  function wireTable() {
    const table = $('userTable');
    if (!table) return;
    table.addEventListener('change', (event) => {
      const row = event.target.closest('[data-user]');
      const user = users.find((item) => item.id === row?.dataset.user);
      if (!user) return;
      if (event.target.matches('[data-role]')) {
        change(user.id, { role: event.target.value }, `${user.name} is now ${ROLE_AS[event.target.value]}.`);
      } else if (event.target.matches('[data-active]')) {
        change(user.id, { active: event.target.checked }, event.target.checked ? `${user.name} can sign in again.` : `${user.name} is switched off and signed out.`);
      }
    });
    table.addEventListener('click', async (event) => {
      const row = event.target.closest('[data-user]');
      const user = users.find((item) => item.id === row?.dataset.user);
      if (!user) return;
      if (event.target.closest('[data-reset]')) {
        const next = window.prompt(`New password for ${user.name} (at least 8 characters). They are signed out everywhere and sign in again with it.`);
        if (next == null) return;
        await change(user.id, { password: next }, `New password set for ${user.name}. Tell them yourself.`);
      } else if (event.target.closest('[data-remove]')) {
        if (!window.confirm(`Remove ${user.name}? They can no longer sign in. Their maps stay, under their name, for everyone to open and copy.`)) return;
        try {
          await deps.api(`/users/${user.id}`, { method: 'DELETE' });
          deps.toast(`${user.name} is removed.`);
        } catch (err) {
          deps.toast(explain(err) || 'Couldn’t remove that user.', true);
        }
        await load();
      }
    });
    $('resetProgress')?.addEventListener('click', async () => {
      if (!window.PublishGate) return;
      const asked = await window.PublishGate.ask({
        title: 'Reset everyone’s quest progress',
        text: 'Every party at every park starts over, right now. This can’t be undone from here.',
        action: 'Reset progress',
      });
      if (!asked) return;
      try {
        const done = await deps.api('/quest/reset', {
          method: 'POST',
          headers: window.PublishGate.header(asked.ticket),
          body: '{}',
        });
        deps.toast(done.reset === 1 ? '1 quest was reset. Everyone starts over.' : `${done.reset} quests were reset. Everyone starts over.`);
      } catch (err) {
        deps.toast(explain(err) || 'Couldn’t reset progress.', true);
      }
    });
    $('userForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.target;
      const payload = { name: form.elements.name.value, username: form.elements.username.value, role: form.elements.role.value, password: form.elements.password.value };
      try {
        const made = await deps.api('/users', { method: 'POST', body: JSON.stringify(payload) });
        deps.toast(`${made.user.name} can now sign in as “${made.user.username}”.`);
        form.reset();
        await load();
      } catch (err) {
        deps.toast(explain(err) || 'Couldn’t add that user.', true);
      }
    });
  }

  /* --------------------------------- account -------------------------------- */

  function showAccountError(text) {
    $('accountError').textContent = text || '';
    $('accountError').hidden = !text;
  }

  function openAccount() {
    const me = deps.me();
    if (!me) return;
    showAccountError('');
    ['accountCurrent', 'accountNext', 'accountAgain'].forEach((id) => { $(id).value = ''; });
    $('accountText').textContent = me.recovery
      ? 'You are signed in with the owner recovery password. It is set on the server (ADMIN_PASSWORD) and cannot be changed here.'
      : `Signed in as ${me.name} (${me.username}), ${ROLE_LABEL[me.role].toLowerCase()}. Changing your password keeps you signed in here.`;
    $('accountFields').hidden = Boolean(me.recovery);
    $('accountGo').hidden = Boolean(me.recovery);
    $('accountDialog').showModal();
  }

  function wireAccount() {
    if (!$('accountDialog')) return;
    $('accountButton').addEventListener('click', openAccount);
    $('accountCancel').addEventListener('click', () => $('accountDialog').close());
    $('accountForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const current = $('accountCurrent').value;
      const next = $('accountNext').value;
      if (next.length < 8) return showAccountError('A password is at least 8 characters.');
      if (next !== $('accountAgain').value) return showAccountError('Those two don’t match. Type the new password again.');
      try {
        await deps.api('/me/password', { method: 'PUT', body: JSON.stringify({ current, password: next }) });
        $('accountDialog').close();
        deps.toast('Your password is changed.');
      } catch (err) {
        showAccountError(explain(err) || 'Couldn’t change your password.');
      }
      return undefined;
    });
  }

  wireTable();
  wireAccount();

  return {
    attach(next) { deps = next; },
    open: load,
    /** Shows who is signed in, and the Users tab to owners. */
    showMe() {
      const me = deps.me();
      const button = $('accountButton');
      if (button) {
        button.hidden = !me;
        button.textContent = me ? (me.recovery ? 'Owner (recovery)' : `${me.name} · ${ROLE_LABEL[me.role]}`) : '';
      }
      if ($('usersTab')) $('usersTab').hidden = !me?.can?.users;
    },
  };
})();

window.AdminUsers = AdminUsers;
