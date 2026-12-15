// Settings: backups (a folder, ideally inside OneDrive or Google Drive for
// Desktop, which then upload it), Google Drive (sign in with Google, no app
// needed).

async function openSettings() {
  const dlg = $('#settings');
  dlg.innerHTML = `
    <div class="sheet settings">
      <header class="sheet-head">
        <h2>Settings</h2>
        <button type="button" class="round-btn flat" data-set="close" title="Close (Esc)">${icon('x')}</button>
      </header>
      <div class="sheet-body settings-body">
        <section class="set-section" id="set-backup"></section>
        <section class="set-section" id="set-google"></section>
        <section class="set-section" id="set-shortcut"></section>
      </div>
    </div>`;
  dlg.onclick = settingsClick;
  dlg.showModal();
  googleNow = await shelf.googleStatus();
  drawBackup(await shelf.backupStatus());
  drawGoogle(googleNow);
  drawShortcut(await shelf.shortcutStatus());
}

// Ctrl+Alt+S from any app. It works inside other programs too, so it can be
// turned off for someone who uses those keys there.
function drawShortcut(status) {
  const box = $('#set-shortcut');
  if (!box) return;
  const taken = status.on && !status.working;
  box.innerHTML = `
    <h3>${icon('keyboard')}${esc(status.keys)} from any app</h3>
    <p class="set-state">Copy a link in any program, then press ${esc(status.keys)}: Shelfish comes up with it, ready to save. Works while Shelfish is open.</p>
    <label class="about-beta"><input type="checkbox" data-set="qk-toggle"${status.on ? ' checked' : ''}>Use ${esc(status.keys)}</label>
    ${taken ? `<p class="ed-status warn">Another program is using ${esc(status.keys)} right now, so it doesn't reach Shelfish. Close that program, then turn this off and on again.</p>` : ''}`;
  box.querySelector('input').onchange = async (event) => {
    const on = event.target.checked;
    await shelf.setSetting('quickAddKey', on);
    state.data.settings.quickAddKey = on;
    drawShortcut(await shelf.shortcutStatus());
    render();
  };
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
      <p class="set-state">${icon('google')}Google signed Shelfish out of <b>${esc(status.email || 'your Drive')}</b> (it does that after a password change, or if you removed access).</p>
      <div class="set-row">
        <button type="button" class="pill-btn accent" data-set="gg-connect">${icon('google')}Sign in again</button>
        <button type="button" class="pill-btn flat" data-set="gg-disconnect">Sign out</button>
      </div>`;
  } else if (status.connected) {
    body = `
      <p class="set-state ok">${icon('check-circle')}Backing up to <b>${esc(status.email || 'your Drive')}</b>, in the folder "Shelfish backups". A copy goes up each day Shelfish is open; the last 30 days are kept.</p>
      ${when ? `<p class="set-state">${icon('cloud')}Last upload ${esc(when)}</p>` : ''}
      <div class="set-row">
        <button type="button" class="pill-btn accent" data-set="gg-now">${icon('refresh')}Back up now</button>
        <button type="button" class="pill-btn flat" data-set="gg-restore" title="Put your shelf back as it is in the newest copy in Drive">${icon('undo')}Restore</button>
        <button type="button" class="pill-btn flat" data-set="gg-disconnect">Sign out</button>
      </div>`;
  } else {
    body = `
      <p class="set-state">Sign in with Google and a copy of your shelf goes to your own Google Drive every day, no Drive app needed. Shelfish can only see the files it makes there.</p>
      <div class="set-row"><button type="button" class="pill-btn accent" data-set="gg-connect">${icon('google')}Sign in with Google</button></div>`;
  }
  box.innerHTML = `
    <h3>${icon('google')}Google Drive</h3>
    ${body}
    ${status.error && !status.expired ? `<p class="ed-status warn">${esc(status.error)}</p>` : ''}`;
}

function lastCopy(iso) {
  return iso ? new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
}

function drawBackup(status) {
  const box = $('#set-backup');
  if (!box) return;
  const when = lastCopy(status.lastAt);
  // One button per cloud folder this PC has that backups aren't in yet.
  const others = (status.clouds || []).filter((c) => c.name !== status.cloud);
  const cloudButtons = others.map((c) => `<button type="button" class="pill-btn ${status.cloud ? '' : 'accent'}" data-set="bk-cloud" data-cloud="${esc(c.id)}">${icon('cloud')}Back up to ${esc(c.name)}</button>`).join('');
  const where = status.cloud
    ? `<p class="set-state ok">${icon('cloud')}In your ${esc(status.cloud)}: it goes to the cloud by itself whenever you're online.</p>`
    : googleNow.connected
      ? `<p class="set-state">${icon('folder')}On this PC, and a copy goes to your Google Drive too (below).</p>`
    : status.folder && (status.clouds || []).length
      ? `<p class="set-state">${icon('folder')}Only on this PC. Back up to ${esc(status.clouds.map((c) => c.name).join(' or '))} and it's safe even if this PC breaks.</p>`
      : status.folder
        ? `<p class="set-state">${icon('folder')}Only on this PC. Sign in with Google below and a copy goes to your Drive too.</p>`
        : '';
  box.innerHTML = `
    <h3>${icon('cloud')}Backups</h3>
    ${status.folder ? `
      <p class="set-state ok">${icon('folder')}<span class="path">${esc(status.root)}</span></p>
      ${where}
      ${when ? `<p class="set-state">${icon('check-circle')}Last copy ${esc(when)}. A new one is made each day Shelfish is open; the last 30 days are kept.</p>` : ''}
      ${cloudButtons ? `<div class="set-row">${cloudButtons}</div>` : ''}
      <div class="set-row">
        <button type="button" class="pill-btn ${status.cloud ? 'accent' : ''}" data-set="bk-now">${icon('refresh')}Back up now</button>
        <button type="button" class="pill-btn" data-set="bk-open">${icon('folder')}Open folder</button>
        <button type="button" class="pill-btn flat" data-set="bk-choose">Change folder</button>
        <button type="button" class="pill-btn flat" data-set="bk-restore" title="Restore from a backup: put your shelf back as it was on a day you pick">${icon('undo')}Restore</button>
      </div>`
    : `
      ${cloudButtons ? `<div class="set-row">${cloudButtons}</div>` : ''}
      <p class="set-state">Pick a folder (a USB drive works too) and Shelfish saves a copy of your shelf there every day, even offline. Shelfish uses your Documents folder until you pick one.</p>
      <div class="set-row"><button type="button" class="pill-btn accent" data-set="bk-choose">${icon('folder')}Choose folder</button>
        <button type="button" class="pill-btn flat" data-set="bk-restore">${icon('undo')}Restore from a backup</button></div>`}
    ${status.error ? `<p class="ed-status warn">Last backup failed: ${esc(status.error)}</p>` : ''}`;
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
      if (status.cloud && !status.error) toast(`Backing up to ${status.cloud}. The first copy is there now.`);
    }
    if (action === 'bk-now') {
      drawBackup(await shelf.backupNow());
      toast('Backup saved.');
    }
    if (action === 'bk-open') await shelf.backupOpen();
    if (action === 'gg-connect') {
      button.innerHTML = `${icon('google')}Finish signing in in your browser...`;
      const status = await shelf.googleConnect();
      drawGoogle(status);
      drawBackup(await shelf.backupStatus());
      if (status.connected && !status.error) toast(`Signed in. Your first copy is in ${status.email || 'your Drive'}.`);
    }
    if (action === 'gg-now') {
      const status = await shelf.googleNow();
      drawGoogle(status);
      if (!status.error) toast('Uploaded to Google Drive.');
    }
    if (action === 'gg-disconnect') {
      drawGoogle(await shelf.googleDisconnect());
      drawBackup(await shelf.backupStatus());
      toast('Signed out of Google Drive. The copies already there stay in your Drive.');
    }
    if (action === 'gg-restore') {
      const result = await shelf.googleRestore(false);
      if (result.error) toast(result.error);
      if (result.restored) {
        state.data = await shelf.getData();
        render();
        toast(`Restored ${result.count} things from ${result.day}.`);
      }
    }
    if (action === 'bk-restore') {
      const result = await shelf.backupRestore();
      if (result.error) toast(result.error);
      if (result.restored) {
        state.data = await shelf.getData();
        render();
        toast(`Restored ${result.count} things from ${result.day}.`);
      }
    }
  } finally {
    if (button && button.isConnected) button.disabled = false;
  }
}

