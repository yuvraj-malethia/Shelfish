// Settings: backups (a folder, ideally inside OneDrive or Google Drive for
// Desktop, which then upload it), the phone inbox (your Telegram bot), and,
// only for shelves already signed in, the old Google Drive sign-in that needs
// your own Google key.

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
        <section class="set-section" id="set-telegram"></section>
        <section class="set-section" id="set-drive" hidden></section>
      </div>
    </div>`;
  dlg.onclick = settingsClick;
  dlg.showModal();
  drawBackup(await shelf.backupStatus());
  drawTelegram(await shelf.telegramStatus());
  drawDrive(await shelf.driveStatus());
}

function lastCopy(iso) {
  return iso ? new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
}

// Only for a shelf already signed in with its own Google key; new shelves
// back up through a Google Drive for Desktop folder instead (drawBackup).
function drawDrive(status) {
  const box = $('#set-drive');
  if (!box) return;
  box.hidden = !status.connected;
  if (!status.connected) return;
  box.innerHTML = `
    <h3>${icon('google')}Google Drive</h3>
    ${status.connected && status.expired ? `
      <p class="set-state">${icon('google')}Google signs Shelfish out every 7 days while your Google app is in Testing. One click signs it back in with the key you saved.</p>
      <div class="set-row">
        <button type="button" class="pill-btn accent" data-set="gd-reconnect">${icon('google')}Sign in again</button>
        <button type="button" class="pill-btn flat" data-set="gd-disconnect">Disconnect</button>
      </div>`
    : status.connected ? `
      <p class="set-state ok">${icon('check-circle')}Backing up to <b>${esc(status.email || 'your Drive')}</b>, in the folder "Shelf Bookmark backups". A copy goes up every day Shelfish is open; the last 30 days are kept.</p>
      ${status.lastAt ? `<p class="set-state">${icon('cloud')}Last upload ${esc(lastCopy(status.lastAt))}</p>` : ''}
      <div class="set-row">
        <button type="button" class="pill-btn accent" data-set="gd-now">${icon('cloud')}Back up now</button>
        <button type="button" class="pill-btn flat" data-set="gd-disconnect">Disconnect</button>
      </div>`
    : `
      <p class="set-state">Shelfish uploads a copy of your shelf to your Drive every day, no Drive app needed. Google asks every app for its own free key first. You make it once, in about 10 minutes:</p>
      <details class="how">
        <summary>How to get the key</summary>
        <ol class="steps">
          <li>Open <b>console.cloud.google.com</b> and create a project named <b>Shelf</b>.</li>
          <li>Go to <b>APIs &amp; Services</b>, then <b>Library</b>, search <b>Google Drive API</b> and press <b>Enable</b>.</li>
          <li>Open <b>Google Auth Platform</b> (OAuth consent screen): app name <b>Shelf</b>, your email, audience <b>External</b>. Then in <b>Audience</b>, under <b>Test users</b>, add your own Gmail. (Leave it in Testing: publishing needs a website. Google then signs Shelf out every 7 days, and Shelf shows a one-click Sign in again.)</li>
          <li>In <b>Clients</b>, press <b>Create client</b>, choose <b>Desktop app</b>, and copy the <b>Client ID</b> and <b>Client secret</b> below.</li>
          <li>Press <b>Sign in with Google</b>. Your browser opens; pick your account and allow it. (Google may warn that the app is unverified: it's your own app, so choose Continue.)</li>
        </ol>
      </details>
      <div class="set-row"><input id="gd-id" spellcheck="false" placeholder="Client ID (ends in .apps.googleusercontent.com)" value="${esc(status.clientId || '')}"></div>
      <div class="set-row">
        <input id="gd-secret" type="password" spellcheck="false" placeholder="Client secret">
        <button type="button" class="pill-btn accent" data-set="gd-connect">${icon('google')}Sign in with Google</button>
      </div>`}
    ${status.error ? `<p class="ed-status warn">${esc(status.error)}</p>` : ''}`;
}

function drawTelegram(status) {
  const box = $('#set-telegram');
  if (!box) return;
  let body;
  if (!status.connected) {
    body = `
      <ol class="steps">
        <li>In Telegram, open <b>@BotFather</b> and send <b>/newbot</b>. Pick any name, e.g. "My Shelf".</li>
        <li>BotFather replies with a key (a long line like <code>123456:ABC-...</code>). Copy it.</li>
        <li>Paste it here and press Connect.</li>
      </ol>
      <div class="set-row">
        <input id="tg-token" type="password" spellcheck="false" placeholder="Paste the bot key">
        <button type="button" class="pill-btn accent" data-set="tg-connect">Connect</button>
      </div>`;
  } else if (status.paused) {
    // Copied from the original Shelf: the bot still answers there. Only one app
    // can listen to a bot at a time.
    body = `
      <p class="set-state">${icon('telegram')}Your bot <b>@${esc(status.bot)}</b> still belongs to the original Shelf. To get things from your phone here instead, disconnect it there first (Settings, Phone inbox), then press Use it here.</p>
      <div class="set-row">
        <button type="button" class="pill-btn accent" data-set="tg-resume">${icon('telegram')}Use it here</button>
        <button type="button" class="pill-btn flat" data-set="tg-disconnect">Forget it</button>
      </div>`;
  } else if (!status.paired) {
    body = `
      <p class="set-state">${icon('telegram')}Connected to <b>@${esc(status.bot)}</b>. One last step: open it in Telegram and send <b>/start</b>.</p>
      <div class="set-row"><button type="button" class="pill-btn flat" data-set="tg-disconnect">Disconnect</button></div>`;
  } else {
    body = `
      <p class="set-state ok">${icon('check-circle')}Ready. Share links, reels, photos or a few words to <b>@${esc(status.bot)}</b> and they show up on Home under "From your phone".</p>
      <div class="set-row"><button type="button" class="pill-btn flat" data-set="tg-disconnect">Disconnect</button></div>`;
  }
  box.innerHTML = `
    <h3>${icon('telegram')}Phone inbox</h3>
    ${body}
    ${status.error ? `<p class="ed-status warn">${esc(status.error)}</p>` : ''}`;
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
    : status.folder && (status.clouds || []).length
      ? `<p class="set-state">${icon('folder')}Only on this PC. Back up to ${esc(status.clouds.map((c) => c.name).join(' or '))} and it's safe even if this PC breaks.</p>`
      : status.folder
        ? `<p class="set-state">${icon('folder')}Only on this PC. With OneDrive or Google Drive for Desktop installed, Shelfish can back up there and it reaches the cloud by itself.</p>`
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
    if (action === 'tg-connect') {
      const token = $('#tg-token').value.trim();
      if (!token) return $('#tg-token').focus();
      drawTelegram(await shelf.telegramConnect(token));
    }
    if (action === 'tg-disconnect') drawTelegram(await shelf.telegramDisconnect());
    if (action === 'tg-resume') drawTelegram(await shelf.telegramResume());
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
    if (action === 'bk-restore') {
      const result = await shelf.backupRestore();
      if (result.error) toast(result.error);
      if (result.restored) {
        state.data = await shelf.getData();
        render();
        toast(`Restored ${result.count} things from ${result.day}.`);
      }
    }
    if (action === 'gd-connect') {
      $('#set-drive').querySelector('.ed-status')?.remove();
      button.innerHTML = `${icon('google')}Finish signing in in your browser...`;
      drawDrive(await shelf.driveConnect($('#gd-id').value, $('#gd-secret').value));
    }
    if (action === 'gd-reconnect') {
      button.innerHTML = `${icon('google')}Finish signing in in your browser...`;
      const status = await shelf.driveReconnect();
      drawDrive(status);
      if (!status.error) toast('Signed back in. Backups are going up again.');
    }
    if (action === 'gd-now') {
      const status = await shelf.driveNow();
      drawDrive(status);
      if (!status.error) toast('Uploaded to Google Drive.');
    }
    if (action === 'gd-disconnect') drawDrive(await shelf.driveDisconnect());
  } finally {
    if (button && button.isConnected) button.disabled = false;
  }
}

// Pairing happens in Telegram; update the dialog when it does.
shelf.onTelegramStatus((status) => {
  if ($('#settings').open) drawTelegram(status);
});
