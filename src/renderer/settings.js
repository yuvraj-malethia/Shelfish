// Settings: backups (a folder, ideally inside OneDrive or Google Drive for
// Desktop, which then upload it), Google Drive (sign in with Google, no app
// needed).

async function openSettings() {
  const dlg = $('#settings');
  dlg.innerHTML = `
    <div class="sheet settings">
      <header class="sheet-head">
        <h2>${t('backups.title')}</h2>
        <button type="button" class="round-btn flat" data-set="close" title="${t('common.closeEsc')}">${icon('x')}</button>
      </header>
      <div class="sheet-body settings-body">
        <section class="set-section" id="set-backup"></section>
        <section class="set-section" id="set-google"></section>
      </div>
    </div>`;
  dlg.onclick = settingsClick;
  // Fill it first, then show it: opening empty and growing looked jumpy.
  const [google, backup] = await Promise.all([shelf.googleStatus(), shelf.backupStatus()]);
  googleNow = google;
  drawBackup(backup);
  drawGoogle(googleNow);
  if (!dlg.open) dlg.showModal();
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
      </div>`;
  } else {
    body = `
      <p class="set-state">${t('backups.ggOff')}</p>
      <div class="set-row"><button type="button" class="pill-btn accent" data-set="gg-connect">${icon('google')}${t('backups.signInGoogle')}</button></div>`;
  }
  box.innerHTML = `
    <h3>${icon('google')}${t('backups.googleDrive')}</h3>
    ${body}
    ${status.error && !status.expired ? `<p class="ed-status warn">${esc(status.error)}</p>` : ''}`;
}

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
    ${status.error ? `<p class="ed-status warn">${t('backups.failed', { error: esc(status.error) })}</p>` : ''}`;
}

async function settingsClick(event) {
  const dlg = $('#settings');
  const action = event.target.closest('[data-set]')?.dataset.set;
  if (!action) return;
  const button = event.target.closest('button');
  if (button) button.disabled = true;
  try {
    if (action === 'close') return dlg.close();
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
      if (status.connected && !status.error) toast(t('backups.signedIn', { email: status.email || t('backups.yourDrive') }));
    }
    if (action === 'gg-now') {
      const status = await shelf.googleNow();
      drawGoogle(status);
      if (!status.error) toast(t('backups.uploaded'));
    }
    if (action === 'gg-disconnect') {
      drawGoogle(await shelf.googleDisconnect());
      drawBackup(await shelf.backupStatus());
      toast(t('backups.signedOut'));
    }
    if (action === 'gg-restore') {
      const result = await shelf.googleRestore(false);
      if (result.error) toast(result.error);
      if (result.restored) {
        state.data = await shelf.getData();
        render();
        toast(t('backups.restored', { count: result.count, day: result.day }));
      }
    }
    if (action === 'bk-restore') {
      const result = await shelf.backupRestore();
      if (result.error) toast(result.error);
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

