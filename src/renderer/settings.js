// Settings: backups (a folder, ideally inside OneDrive or Google Drive for
// Desktop, which then upload it), Google Drive (sign in with Google, no app
// needed), and Sync (one shelf on every device, through that Google Drive).

// Two windows share this code: Backups (this PC's copies and Google Drive's),
// and Sync (its own menu row, so it is easy to find; Google Drive under it,
// since sync goes through it).
// Settings: one window, its parts down the left (3.4.0; it replaced the long
// ... menu). Sync and Backups keep their own sections; the other parts are
// rows that run what the menu used to run (data-menu, handled in app.js).
// openSettings() with no part still opens Backups: older callers and the
// tests mean Backups; the menu's Settings row opens the part used last.
// i18n: settings.parts.look settings.parts.sync settings.parts.phone settings.parts.backups settings.parts.data settings.parts.counts settings.parts.help
const SETTINGS_PARTS = [['look', 'palette'], ['sync', 'devices'], ['phone', 'phone'], ['backups', 'vault'], ['data', 'folder'], ['counts', 'tally'], ['help', 'bulb']];
let settingsPart = 'look';

async function openSettings(view = 'backups') {
  if (!SETTINGS_PARTS.some(([id]) => id === view)) view = 'backups';
  settingsPart = view;
  countUse('backups'); // Sync counts as Backups (the counted parts are fixed)
  const dlg = $('#settings');
  const sections = { sync: ['set-sync', 'set-google'], backups: ['set-backup', 'set-google'] }[view];
  const [google, backup, sync] = await Promise.all([shelf.googleStatus(), shelf.backupStatus(), shelf.syncStatus()]);
  state.syncOn = Boolean(sync && sync.on);
  dlg.innerHTML = `
    <div class="sheet settings prefs" data-view="${view}">
      <header class="sheet-head">
        <h2>${t('page.settings')}</h2>
        <button type="button" class="round-btn flat" data-set="close" title="${t('common.closeEsc')}">${icon('x')}</button>
      </header>
      <div class="prefs-body">
        <nav class="prefs-nav" aria-label="${t('page.settings')}">${SETTINGS_PARTS.map(([id, ic]) => `
          <button type="button" class="${id === view ? 'on' : ''}" data-set="part" data-part="${id}"${id === view ? ' aria-current="page"' : ''}>${icon(ic)}<span>${t(`settings.parts.${id}`)}</span>${id === 'sync' ? `<span class="count-chip ${state.syncOn ? 'on' : ''}">${state.syncOn ? t('menu.syncOn') : t('menu.syncOff')}</span>` : ''}</button>`).join('')}
        </nav>
        <div class="sheet-body settings-body prefs-main">
          ${sections ? sections.map((id) => `<section class="set-section" id="${id}"></section>`).join('') : settingsPartHtml(view)}
        </div>
      </div>
    </div>`;
  dlg.onclick = settingsClick;
  dlg.onsubmit = lockSubmit;
  googleNow = google;
  drawBackup(backup);
  drawGoogle(googleNow);
  drawSync(sync);
  if (!dlg.open) dlg.showModal();
  $(`#settings [data-part="${view}"]`)?.focus();
  // Whether Drive is locked is asked after opening (it needs the internet).
  if (googleNow.connected && sections) {
    shelf.googleLockCheck().then((status) => {
      if (dlg.open && status.lock !== googleNow.lock) drawGoogle(status);
    });
  }
}

// The parts that are only rows of buttons.
const settingsRow = (key, ic, label, cls = '') => `<button type="button" class="pill-btn set-wide ${cls}" data-menu="${key}">${icon(ic)}${label}</button>`;
function settingsPartHtml(view) {
  const block = (ic, title, rows) => `<section class="set-section"><h3>${icon(ic)}${title}</h3><div class="set-rows">${rows}</div></section>`;
  if (view === 'look') {
    const theme = state.data.settings.theme;
    const l = state.languages || { languages: [{ id: 'en', name: t('language.name') }], choice: 'auto', system: 'en' };
    const own = (id) => (l.languages.find((x) => x.id === id) || {}).name || id;
    const langs = [{ value: 'auto', label: t('language.auto', { system: OS_NAME, name: own(l.system) }) }, ...l.languages.map((x) => ({ value: x.id, label: x.name }))];
    return `
      <section class="set-section"><h3>${icon('sun')}${t('settings.theme')}</h3>
        <div class="seg theme-seg">${THEMES.map(([value, ic, label]) =>
          `<button type="button" class="${theme === value ? 'on' : ''}" data-action="theme" data-theme="${value}" title="${value === 'system' ? t('theme.follow', { system: OS_NAME }) : label}">${icon(ic)}${label}</button>`).join('')}</div>
      </section>
      <section class="set-section"><h3>${icon('globe')}${t('settings.language')}</h3>
        <div class="set-choice" role="radiogroup" aria-label="${t('settings.language')}">${langs.map((x) => `
          <button type="button" role="radio" aria-checked="${l.choice === x.value}" class="${l.choice === x.value ? 'on' : ''}" data-set="language" data-lang="${esc(x.value)}"><span class="dot"></span>${esc(x.label)}</button>`).join('')}
        </div>
      </section>`;
  }
  if (view === 'data') {
    const examples = state.data.items.some((item) => item.example);
    return block('upload', t('settings.bringIn'), settingsRow('bookmarks', 'bookmark', t('menu.bookmarks')) + settingsRow('import', 'upload', t('menu.import')))
      + block('download', t('settings.takeOut'), settingsRow('export', 'download', t('menu.export')) + settingsRow('folder', 'folder', t('menu.folder')))
      + block('refresh', t('settings.pictures'), settingsRow('refresh', 'refresh', t('menu.refresh')))
      + (examples ? block('trash', t('settings.examples'), settingsRow('examples', 'trash', t('menu.examples'))) : '');
  }
  if (view === 'phone') return phonePartHtml();
  if (view === 'counts') {
    return `<section class="set-section"><h3>${icon('tally')}${t('menu.counts')}</h3>
      <p class="set-state">${t('settings.countsAbout')}</p>
      <div class="set-rows">${settingsRow('counts', 'tally', t('settings.countsOpen'))}</div></section>`;
  }
  // help: Report, Suggest and Tell us are in the ... menu, About too.
  return block('bulb', t('settings.learn'), settingsRow('welcome', 'bulb', t('menu.welcome')) + settingsRow('keys', 'keyboard', t('menu.keys')));
}

// The password lock (gdrive.js, sync/lock.js): which form is open, and the
// recovery code while it's shown (only until "I saved it").
let lockForm = ''; // '' | 'new' | 'change'
let lockCode = '';
let lockByCode = false; // unlocking with the recovery code instead of the password

function lockBlock(status) {
  const form = (kind) => `
    <form class="lock-form" data-lock="${kind}">
      <input type="password" name="pw1" autocomplete="new-password" placeholder="${t('backups.lockPassword')}" aria-label="${t('backups.lockPassword')}">
      <input type="password" name="pw2" autocomplete="new-password" placeholder="${t('backups.lockRepeat')}" aria-label="${t('backups.lockRepeat')}">
      <div class="set-row">
        <button type="submit" class="pill-btn accent">${icon('lock')}${kind === 'new' ? t('backups.lockGo') : t('backups.lockSave')}</button>
        <button type="button" class="pill-btn flat" data-set="lock-cancel">${t('common.cancel')}</button>
      </div>
      <p class="lock-msg" role="alert"></p>
    </form>`;
  // i18n: backups.lockProgress backups.unlockProgress
  if (status.work) { // every file in Drive being locked or unlocked: how far, and that it keeps going
    const words = { done: status.work.done, total: status.work.total };
    return `
      <p class="set-state busy">${icon('lock')}<span>${t(status.work.kind === 'lock' ? 'backups.lockProgress' : 'backups.unlockProgress', words)}</span></p>
      <div class="lock-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${words.total}" aria-valuenow="${words.done}"><span style="width:${words.total ? Math.round((words.done / words.total) * 100) : 0}%"></span></div>
      <p class="set-note">${t('backups.lockKeepsGoing')}</p>`;
  }
  if (lockCode) {
    return `
      <div class="lock-code">
        <p class="set-state ok">${icon('key')}<b>${t('backups.codeTitle')}</b></p>
        <code class="recovery">${esc(lockCode)}</code>
        <p class="set-note">${t('backups.codeWhy')}</p>
        <div class="set-row">
          <button type="button" class="pill-btn" data-set="lock-copy">${icon('copy')}${t('backups.copy')}</button>
          <button type="button" class="pill-btn accent" data-set="lock-saved">${icon('check')}${t('backups.codeSaved')}</button>
        </div>
      </div>`;
  }
  if (status.lock === 'needed') {
    const what = lockByCode ? t('backups.codePlaceholder') : t('backups.lockPassword');
    return `
      <p class="set-state warn">${icon('lock')}${t('backups.lockNeeded')}</p>
      <form class="lock-form" data-lock="unlock">
        <input type="${lockByCode ? 'text' : 'password'}" name="pw1" autocomplete="${lockByCode ? 'off' : 'current-password'}" spellcheck="false" placeholder="${what}" aria-label="${what}">
        <div class="set-row">
          <button type="submit" class="pill-btn accent">${icon('lock-open')}${t('backups.unlock')}</button>
          <button type="button" class="pill-btn flat" data-set="lock-by-code">${lockByCode ? t('backups.usePassword') : t('backups.useCode')}</button>
        </div>
        <p class="lock-msg" role="alert"></p>
      </form>`;
  }
  if (status.lock === 'here') {
    return `
      <p class="set-state ok">${icon('lock')}${t('backups.lockOn')}</p>
      ${lockForm === 'change'
        ? `<p class="set-note">${t('backups.lockForgot')}</p>${form('change')}`
        : `<div class="set-row">
            <button type="button" class="pill-btn" data-set="lock-change">${icon('key')}${t('backups.lockChange')}</button>
            <button type="button" class="pill-btn flat" data-set="lock-off">${t('backups.lockRemove')}</button>
          </div>`}`;
  }
  return `
    <p class="set-state">${icon('lock-open')}${t('backups.lockOffLine')}</p>
    ${lockForm === 'new'
      ? `<p class="set-note">${t('backups.lockWhy')}</p>${form('new')}`
      : `<div class="set-row"><button type="button" class="pill-btn" data-set="lock-start">${icon('lock')}${t('backups.lockStart')}</button></div>`}`;
}

// Enter or the button in a lock form: lock, change the password, or unlock.
async function lockSubmit(event) {
  const form = event.target.closest('form.lock-form');
  if (!form) return;
  event.preventDefault();
  const kind = form.dataset.lock;
  const pw1 = form.elements.pw1.value;
  const say = (text) => { form.querySelector('.lock-msg').textContent = text; };
  if (kind !== 'unlock' && pw1.length < 8) return say(t('backups.lockShort'));
  if (kind !== 'unlock' && pw1 !== form.elements.pw2.value) return say(t('backups.lockSame'));
  if (kind === 'unlock' && !pw1.trim()) return form.elements.pw1.focus();
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  say(kind === 'unlock' ? t('backups.unlocking') : t('backups.lockWorking'));
  const status = kind === 'new' ? await shelf.googleLockOn(pw1)
    : kind === 'change' ? await shelf.googleLockChange(pw1)
      : await shelf.googleUnlock(pw1);
  if (status.error || (kind === 'unlock' && !status.ok)) {
    button.disabled = false;
    say(status.error || t('backups.wrong'));
    form.elements.pw1.select();
    return;
  }
  lockForm = '';
  lockByCode = false;
  if (status.recovery) lockCode = status.recovery;
  drawGoogle(status);
  // Backups was closed while it worked: the recovery code is shown only once,
  // so it waits in Backups and a toast stays until you go and save it.
  if (lockCode && !$('#settings').open) {
    toast(t('backups.codeWaiting'), { label: t('backups.codeShow'), run: () => openSettings(), stay: true });
  }
  if (status.notAll) toast(t('backups.lockNotAll'), { stay: true });
  if (kind === 'unlock') toast(t('backups.unlocked'));
  if (kind === 'change') toast(t('backups.passwordChanged'));
  drawSync(await shelf.syncStatus());
  $('#set-google .lock-code [data-set="lock-copy"]')?.focus();
}

let googleNow = { connected: false };

// Google Drive without the Drive app: Google's own sign-in page opens in the
// browser, and Shelfish then only sees the files it makes in your Drive.
function drawGoogle(status) {
  googleNow = status;
  const box = $('#set-google');
  if (!box) return;
  box.hidden = !status.available;
  if (!status.available) return;
  const when = lastCopy(status.lastAt);
  let body;
  if (status.connected && status.expired) {
    body = `
      <p class="set-state">${icon('google')}${t('backups.ggExpired', { email: esc(status.email || t('backups.yourDrive')) })}</p>
      <div class="set-row">
        <button type="button" class="pill-btn accent" data-set="gg-connect">${icon('google')}${t('backups.signInAgain')}</button>
        <button type="button" class="pill-btn flat" data-set="gg-disconnect">${t('backups.signOut')}</button>
      </div>`;
  } else if (status.connected) {
    body = `
      <p class="set-state ok">${icon('check-circle')}${t('backups.ggOn', { email: esc(status.email || t('backups.yourDrive')) })}</p>
      ${when ? `<p class="set-state">${icon('cloud')}${t('backups.lastUpload', { when: esc(when) })}</p>` : ''}
      <div class="set-row">
        <button type="button" class="pill-btn accent" data-set="gg-now">${icon('refresh')}${t('backups.backUpNow')}</button>
        <button type="button" class="pill-btn flat" data-set="gg-restore" title="${t('backups.ggRestoreTip')}">${icon('undo')}${t('common.restore')}</button>
        <button type="button" class="pill-btn flat" data-set="gg-disconnect">${t('backups.signOut')}</button>
      </div>
      <div class="lock-box">${lockBlock(status)}</div>`;
  } else {
    body = `
      <p class="set-state">${t('backups.ggOff')}</p>
      <div class="set-row"><button type="button" class="pill-btn accent" data-set="gg-connect">${icon('google')}${t('backups.signInGoogle')}</button></div>`;
  }
  box.innerHTML = `
    <h3>${icon('google')}${t('backups.googleDrive')}</h3>
    ${body}
    ${status.error && !status.expired && status.lock !== 'needed' ? `<div class="ed-status warn trouble"><p>${esc(status.error)}</p>${status.error === t('google.cancelled') ? '' : reportItButton(status.connected ? TROUBLE.driveBackup : TROUBLE.google, status.error)}</div>` : ''}`;
}

// Sync: the switch, when it last synced, and what went wrong if anything.
// i18n: sync.error.offline sync.error.newer sync.error.stopped sync.error.locked
function drawSync(status) {
  const box = $('#set-sync');
  if (!box) return;
  box.hidden = !googleNow.available;
  if (!googleNow.available) return;
  const signedIn = googleNow.connected && !googleNow.expired;
  const on = status.on && signedIn;
  const when = lastCopy(status.lastAt);
  const known = ['offline', 'newer', 'stopped', 'locked'].includes(status.error);
  const state = !signedIn ? t('sync.needsGoogle')
    : on ? (status.busy ? t('sync.syncing') : when ? t('sync.onSince', { when: esc(when) }) : t('sync.onFirst'))
      : t('sync.off');
  box.innerHTML = `
    <h3>${icon('devices')}${t('sync.title')}</h3>
    <div class="set-state sync-state ${on ? 'ok' : ''}">${icon(on ? 'check-circle' : 'devices')}<span>${state}</span>
      <button type="button" class="switch ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-label="${t('sync.switch')}" data-set="sync-switch" ${signedIn ? '' : 'disabled'}></button></div>
    <div class="sync-load">${on ? loadBar(syncLoad) : ''}</div>
    ${on ? `<div class="set-row"><button type="button" class="pill-btn" data-set="sync-now" ${status.busy ? 'disabled' : ''}>${icon('refresh')}${t('sync.now')}</button></div>` : ''}
    ${status.error && signedIn ? `<div class="ed-status warn trouble"><p>${known ? t(`sync.error.${status.error}`) : t('sync.failed', { error: esc(status.error) })}</p>${known ? '' : reportItButton(TROUBLE.sync, status.error)}</div>` : ''}
    <p class="set-note">${t('sync.what')}</p>`;
}

// How much of the pictures is up or down while syncing: "3.2 of 12 MB" (gdrive.js tells).
let syncLoad = null;
const inMB = (bytes) => { const mb = bytes / 1048576; return (mb < 10 ? Math.round(mb * 10) / 10 : Math.round(mb)).toLocaleString(dateLocale()); };
function loadBar(load) {
  if (!load) return '';
  const total = Math.max(load.total, 104858); // never "0 of 0 MB"
  const part = Math.min(100, Math.round((load.done / total) * 100));
  return `<div class="lock-bar" role="progressbar" aria-label="${t('sync.picturesMoving')}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${part}"><span style="width:${part}%"></span></div><p class="set-note">${t('sync.ofMB', { done: inMB(load.done), total: inMB(total) })}</p>`;
}
shelf.onSyncLoad((load) => {
  syncLoad = load;
  const box = $('#set-sync .sync-load');
  if (box && $('#settings').open) box.innerHTML = loadBar(load); // only the bar changes, nothing else moves
});

function lastCopy(iso) {
  return iso ? new Date(iso).toLocaleString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
}

function drawBackup(status) {
  const box = $('#set-backup');
  if (!box) return;
  const when = lastCopy(status.lastAt);
  // One button per cloud folder this PC has that backups aren't in yet.
  const others = (status.clouds || []).filter((c) => c.name !== status.cloud);
  const cloudButtons = others.map((c) => `<button type="button" class="pill-btn ${status.cloud ? '' : 'accent'}" data-set="bk-cloud" data-cloud="${esc(c.id)}">${icon('cloud')}${t('backups.backUpTo', { cloud: esc(c.name) })}</button>`).join('');
  const where = status.cloud
    ? `<p class="set-state ok">${icon('cloud')}${t('backups.inCloud', { cloud: esc(status.cloud) })}</p>`
    : googleNow.connected
      ? `<p class="set-state">${icon('folder')}${t('backups.pcAndDrive')}</p>`
    : status.folder && (status.clouds || []).length
      ? `<p class="set-state">${icon('folder')}${t('backups.onlyPcClouds', { clouds: esc(status.clouds.map((c) => c.name).join(` ${t('common.or')} `)) })}</p>`
      : status.folder
        ? `<p class="set-state">${icon('folder')}${t('backups.onlyPcGoogle')}</p>`
        : '';
  box.innerHTML = `
    <h3>${icon('cloud')}${t('backups.folder')}</h3>
    ${status.folder ? `
      <p class="set-state ok">${icon('folder')}<span class="path">${esc(status.root)}</span></p>
      ${where}
      ${when ? `<p class="set-state">${icon('check-circle')}${t('backups.lastCopy', { when: esc(when) })}</p>` : ''}
      ${cloudButtons ? `<div class="set-row">${cloudButtons}</div>` : ''}
      <div class="set-row">
        <button type="button" class="pill-btn ${status.cloud ? 'accent' : ''}" data-set="bk-now">${icon('refresh')}${t('backups.backUpNow')}</button>
        <button type="button" class="pill-btn" data-set="bk-open">${icon('folder')}${t('backups.openFolder')}</button>
        <button type="button" class="pill-btn flat" data-set="bk-choose">${t('backups.changeFolder')}</button>
        <button type="button" class="pill-btn flat" data-set="bk-restore" title="${t('backups.restoreTip')}">${icon('undo')}${t('common.restore')}</button>
      </div>`
    : `
      ${cloudButtons ? `<div class="set-row">${cloudButtons}</div>` : ''}
      <p class="set-state">${t('backups.pickFolder')}</p>
      <div class="set-row"><button type="button" class="pill-btn accent" data-set="bk-choose">${icon('folder')}${t('backups.chooseFolder')}</button>
        <button type="button" class="pill-btn flat" data-set="bk-restore">${icon('undo')}${t('backups.restoreFrom')}</button></div>`}
    ${status.error ? `<div class="ed-status warn trouble"><p>${t('backups.failed', { error: esc(status.error) })}</p>${reportItButton(TROUBLE.backup, status.error)}</div>` : ''}`;
}

async function settingsClick(event) {
  const dlg = $('#settings');
  // Theme: the page's own click handler skips dialogs, so it's done here.
  const theme = event.target.closest('[data-action="theme"]');
  if (theme) {
    state.data.settings.theme = theme.dataset.theme;
    for (const btn of theme.parentElement.children) btn.classList.toggle('on', btn === theme);
    return shelf.setTheme(theme.dataset.theme);
  }
  const action = event.target.closest('[data-set]')?.dataset.set;
  if (!action) return;
  const button = event.target.closest('button');
  if (button) button.disabled = true;
  try {
    if (action === 'close') return dlg.close();
    if (action === 'part') return openSettings(button.dataset.part);
    if (action === 'language') {
      const value = button.dataset.lang;
      const l = state.languages;
      if (!l || value === l.choice) return;
      return shelf.setSetting('language', value); // Shelfish loads the page again in that language
    }
    if (action === 'bk-choose') drawBackup(await shelf.backupChoose());
    if (action === 'bk-cloud') {
      const status = await shelf.backupCloud(button.dataset.cloud);
      drawBackup(status);
      if (status.cloud && !status.error) toast(t('backups.cloudOn', { cloud: status.cloud }));
    }
    if (action === 'bk-now') {
      drawBackup(await shelf.backupNow());
      toast(t('backups.saved'));
    }
    if (action === 'bk-open') await shelf.backupOpen();
    if (action === 'gg-connect') {
      button.innerHTML = `${icon('google')}${t('backups.finishSignIn')}`;
      const status = await shelf.googleConnect();
      drawGoogle(status);
      drawBackup(await shelf.backupStatus());
      drawSync(await shelf.syncStatus());
      if (status.connected && !status.error) toast(t('backups.signedIn', { email: status.email || t('backups.yourDrive') }));
    }
    if (action === 'gg-now') {
      const status = await shelf.googleNow();
      drawGoogle(status);
      if (!status.error) toast(t('backups.uploaded'));
    }
    if (action === 'lock-start' || action === 'lock-change') {
      lockForm = action === 'lock-start' ? 'new' : 'change';
      drawGoogle(googleNow);
      return $('#set-google .lock-form input')?.focus();
    }
    if (action === 'lock-cancel') {
      lockForm = '';
      return drawGoogle(googleNow);
    }
    if (action === 'lock-by-code') {
      lockByCode = !lockByCode;
      drawGoogle(googleNow);
      return $('#set-google .lock-form input')?.focus();
    }
    if (action === 'lock-copy') {
      // Said on the button itself, like the counting window's Copy.
      await shelf.googleCopyCode(lockCode);
      button.innerHTML = `${icon('check')}${t('backups.copied')}`;
      return setTimeout(() => { if (button.isConnected) button.innerHTML = `${icon('copy')}${t('backups.copy')}`; }, 2500);
    }
    if (action === 'lock-saved') {
      lockCode = '';
      return drawGoogle(googleNow);
    }
    if (action === 'lock-off') {
      const status = await shelf.googleLockOff();
      drawGoogle(status);
      if (status.error) toast(status.error);
      else if (status.lock === 'off') toast(t('backups.lockRemoved'));
      return drawSync(await shelf.syncStatus());
    }
    if (action === 'sync-switch') {
      const turningOn = !button.classList.contains('on');
      button.classList.toggle('on', turningOn); // at once; the status follows
      const status = await shelf.syncSetOn(turningOn);
      drawSync(status);
      if (turningOn && !status.error) toast(t('sync.turnedOn'));
      $('#set-sync [data-set="sync-switch"]')?.focus();
    }
    if (action === 'sync-now') {
      const status = await shelf.syncNow();
      drawSync(status);
      if (!status.error) toast(t('sync.done'));
    }
    if (action === 'gg-disconnect') {
      drawGoogle(await shelf.googleDisconnect());
      drawBackup(await shelf.backupStatus());
      drawSync(await shelf.syncStatus());
      toast(t('backups.signedOut'));
    }
    if (action === 'gg-restore') {
      const result = await shelf.googleRestore(false);
      if (result.error) failedToast(result.error, TROUBLE.driveRestore, result.error);
      if (result.restored) {
        state.data = await shelf.getData();
        render();
        toast(t('backups.restored', { count: result.count, day: result.day }));
      }
    }
    if (action === 'bk-restore') {
      const result = await shelf.backupRestore();
      if (result.error) failedToast(result.error, TROUBLE.restore, result.error);
      if (result.restored) {
        state.data = await shelf.getData();
        render();
        toast(t('backups.restored', { count: result.count, day: result.day }));
      }
    }
  } finally {
    if (button && button.isConnected) button.disabled = false;
  }
}


// The sync's state changes while the window is open (syncing, done, offline).
shelf.onSyncStatus((status) => {
  state.syncOn = Boolean(status.on);
  if ($('#settings').open && $('#set-sync')) drawSync(status);
});
shelf.syncStatus().then((status) => { state.syncOn = Boolean(status.on); }).catch(() => {});

function openSync() {
  return openSettings('sync');
}

// How far locking or unlocking every file in Drive has got (gdrive.js tells).
shelf.onGoogleWork((work) => {
  googleNow = { ...googleNow, work };
  if ($('#settings').open && $('#set-google .lock-box')) {
    if (work) $('#set-google .lock-box').innerHTML = lockBlock(googleNow);
    else shelf.googleStatus().then((status) => { if ($('#settings').open) drawGoogle(status); });
  }
});
