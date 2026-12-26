// The welcome: short cards on what Shelfish does and how to use the parts no
// other app has (the ribbon, manga links that follow your chapter, Later, the
// Library). Shown once on a brand-new shelf (settings.welcome), where the last
// card asks whether to keep the example links or start empty. "How Shelfish
// works" in the ... menu shows the cards again (without that question).
// Each card: [icon, colour, its name in en.json, how many lines].

// The words of each card live in en.json as welcome.<id>.title, .l1, .l2 ...
// i18n: welcome.feed.title welcome.feed.l1 welcome.feed.l2 welcome.feed.l3
// i18n: welcome.save.title welcome.save.l1 welcome.save.l2 welcome.save.l3
// i18n: welcome.ribbon.title welcome.ribbon.l1 welcome.ribbon.l2 welcome.ribbon.l3
// i18n: welcome.manga.title welcome.manga.l1 welcome.manga.l2 welcome.manga.l3
// i18n: welcome.later.title welcome.later.l1 welcome.later.l2
// i18n: welcome.library.title welcome.library.l1 welcome.library.l2 welcome.library.l3
// i18n: welcome.tellme.title welcome.tellme.l1 welcome.tellme.l2 welcome.tellme.l3
// i18n: welcome.yours.title welcome.yours.l1 welcome.yours.l2 welcome.yours.l3
// i18n: welcome.safe.l1 welcome.safe.l2 welcome.safe.l3
const WELCOME_CARDS = [
  ['shuffle', 'teal', 'feed', 3],
  ['plus', 'amber', 'save', 3],
  ['bookmark', 'rose', 'ribbon', 3],
  ['link', 'plum', 'manga', 3],
  ['hourglass', 'blue', 'later', 2],
  ['shelf', 'teal', 'library', 3],
  ['chat', 'plum', 'tellme', 3],
  ['folder', 'amber', 'yours', 3],
];

// found: a backup from your other PC (OneDrive / Google Drive), offered first.
// locked: the copy in Google Drive needs its password (or recovery code) first.
// safe: after a new shelf's question, the Google Drive card ('ask'), then
// "Sync this PC?" ('sync') once signed in. Not now is always fine.
const welcome = { step: 0, firstRun: false, found: null, locked: false, byCode: false, safe: null };

async function openWelcome(firstRun = false) {
  Object.assign(welcome, { step: 0, firstRun, found: firstRun ? await shelf.backupFound() : null, locked: false, byCode: false, safe: null });
  welcome.google = firstRun && (await shelf.googleStatus()).available;
  drawWelcome();
  const dlg = $('#welcome');
  if (!dlg.open) dlg.showModal();
}

function drawFound() {
  const { day, count, cloud } = welcome.found;
  const when = new Date(`${day}T12:00:00`).toLocaleDateString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  $('#welcome').innerHTML = `
    <div class="sheet welcome${$('#welcome').open ? ' again' : ''}">
      <div class="welcome-card">
        <span class="welcome-icon" style="--c: var(--blue)">${icon('cloud')}</span>
        <h2 class="cond">${t('welcome.back')}</h2>
        <p>${count === 1 ? t('welcome.foundOne', { cloud: esc(cloud), count, when: esc(when) }) : t('welcome.found', { cloud: esc(cloud), count, when: esc(when) })}</p>
      </div>
      <footer class="sheet-foot">
        <span class="spacer"></span>
        <button type="button" class="pill-btn" data-wel="fresh">${t('welcome.fresh')}</button>
        <button type="button" class="pill-btn accent" data-wel="restore">${icon('undo')}${t('welcome.restoreMine')}</button>
      </footer>
    </div>`;
}

// The copy in Google Drive is locked: its password (or the recovery code)
// right here, then it comes back. Start fresh goes back to the tour.
function drawLocked() {
  const what = welcome.byCode ? t('backups.codePlaceholder') : t('backups.lockPassword');
  $('#welcome').innerHTML = `
    <div class="sheet welcome${$('#welcome').open ? ' again' : ''}">
      <form class="welcome-card lock-form" data-lock="welcome">
        <span class="welcome-icon" style="--c: var(--blue)">${icon('lock')}</span>
        <h2 class="cond">${t('welcome.lockedTitle')}</h2>
        <p>${t('welcome.lockedWhy')}</p>
        <div class="welcome-unlock">
          <input type="${welcome.byCode ? 'text' : 'password'}" name="pw1" autocomplete="${welcome.byCode ? 'off' : 'current-password'}" spellcheck="false" placeholder="${what}" aria-label="${what}">
          <button type="button" class="pill-btn small flat" data-wel="by-code">${welcome.byCode ? t('backups.usePassword') : t('backups.useCode')}</button>
        </div>
        <p class="lock-msg" role="alert"></p>
      </form>
      <footer class="sheet-foot">
        <span class="spacer"></span>
        <button type="button" class="pill-btn" data-wel="fresh">${t('welcome.fresh')}</button>
        <button type="button" class="pill-btn accent" data-wel="unlock">${icon('lock-open')}${t('welcome.unlockRestore')}</button>
      </footer>
    </div>`;
  $('#welcome [name=pw1]').focus();
}

// The password from the locked card: unlocks this PC, then restores.
async function welcomeUnlock() {
  const form = $('#welcome form.lock-form');
  const secret = form.elements.pw1.value;
  const say = (text) => { form.querySelector('.lock-msg').textContent = text; };
  if (!secret.trim()) return form.elements.pw1.focus();
  const button = $('#welcome [data-wel="unlock"]');
  button.disabled = true;
  say(t('backups.unlocking'));
  const status = await shelf.googleUnlock(secret);
  if (!status.ok) {
    button.disabled = false;
    say(status.error || t('backups.wrong'));
    return form.elements.pw1.select();
  }
  const result = await shelf.googleRestore(true);
  if (!result.restored) {
    button.disabled = false;
    return say(result.error || t('welcome.driveFailed'));
  }
  welcome.locked = false;
  state.data = await shelf.getData();
  $('#welcome').close();
  render();
  toast(t('welcome.backFromDrive', { count: result.count, day: result.day }));
}

// The last step of a new shelf: a copy in your own Google Drive, if you want
// one (the same card as the phone). Closing Google's page or no internet: the
// card stays with what went wrong, so you can try again.
function drawSafe(note = '') {
  const again = $('#welcome').open ? ' again' : '';
  if (welcome.safe === 'sync') {
    $('#welcome').innerHTML = `
      <div class="sheet welcome${again}">
        <div class="welcome-card">
          <span class="welcome-icon" style="--c: var(--teal)">${icon('devices')}</span>
          <h2 class="cond">${t('welcome.safe.syncAsk')}</h2>
          <p>${welcome.email ? `${t('welcome.safe.signedInAs', { email: esc(welcome.email) })} ` : ''}${t('welcome.safe.turnOnSyncHere')}</p>
        </div>
        <footer class="sheet-foot">
          <span class="spacer"></span>
          <button type="button" class="pill-btn" data-wel="safe-later">${t('status.owned')}</button>
          <button type="button" class="pill-btn accent" data-wel="safe-sync">${icon('devices')}${t('welcome.safe.turnOnSync')}</button>
        </footer>
      </div>`;
    return $('#welcome [data-wel="safe-sync"]').focus();
  }
  $('#welcome').innerHTML = `
    <div class="sheet welcome${again}">
      <div class="welcome-card">
        <span class="welcome-icon" style="--c: var(--accent)">${icon('google')}</span>
        <h2 class="cond">${t('welcome.safe.title')}</h2>
        <ul class="welcome-steps">${['l1', 'l2', 'l3'].map((l) => `<li>${t(`welcome.safe.${l}`)}</li>`).join('')}</ul>
        ${note}
      </div>
      <footer class="sheet-foot">
        <span class="spacer"></span>
        <button type="button" class="pill-btn" data-wel="safe-later">${t('status.owned')}</button>
        <button type="button" class="pill-btn accent" data-wel="safe-in">${icon('google')}${t('backups.signInGoogle')}</button>
      </footer>
    </div>`;
  $('#welcome [data-wel="safe-in"]').focus();
}

async function safeSignIn(button) {
  button.disabled = true;
  button.innerHTML = `${icon('google')}${t('backups.finishSignIn')}`;
  const status = await shelf.googleConnect();
  if (!status.connected || status.error) {
    const said = status.error || '';
    const report = said && said !== t('google.cancelled') ? reportItButton(TROUBLE.google, said) : '';
    return drawSafe(`<div class="ed-status warn trouble"><p>${esc(said || t('google.notFinished'))}</p>${report}</div>`);
  }
  welcome.email = status.email || '';
  if ((await shelf.syncStatus()).on) return finishSafe(); // already syncing (another device turned it on)
  welcome.safe = 'sync';
  return drawSafe();
}

function finishSafe(words) {
  welcome.safe = null;
  $('#welcome').close();
  render();
  if (welcome.after) toast(welcome.after);
  welcome.after = '';
  if (words) toast(words);
}

function drawWelcome() {
  if (welcome.safe) return drawSafe();
  if (welcome.found) return drawFound();
  if (welcome.locked) return drawLocked();
  const last = welcome.step === WELCOME_CARDS.length - 1;
  const dots = WELCOME_CARDS.map((_, i) => `<i class="${i === welcome.step ? 'on' : ''}"></i>`).join('');
  let buttons;
  if (!last) {
    buttons = `<button type="button" class="pill-btn accent" data-wel="next">${t('common.next')}${icon('caret-right')}</button>`;
  } else if (welcome.firstRun) {
    // A new shelf comes with a few example links; most people want their own.
    buttons = `<button type="button" class="pill-btn" data-wel="keep" title="${t('welcome.keepTip')}">${t('welcome.keep')}</button>
      <button type="button" class="pill-btn accent" data-wel="empty">${t('welcome.empty')}</button>`;
  } else {
    buttons = `<button type="button" class="pill-btn accent" data-wel="close">${t('common.done')}</button>`;
  }
  // Every card is drawn in the same place and only the current one is shown,
  // so the dialog keeps one size and Next / Back never move. No fade when
  // going from card to card (it looked like a blink).
  const cards = WELCOME_CARDS.map(([iconName, color, id, count], i) => `
      <div class="welcome-card${i === welcome.step ? '' : ' off'}"${i === welcome.step ? '' : ' aria-hidden="true"'}>
        <span class="welcome-icon" style="--c: var(--${color})">${icon(iconName)}</span>
        <h2 class="cond">${esc(t(`welcome.${id}.title`))}</h2>
        <ul class="welcome-steps">${Array.from({ length: count }, (_, n) => `<li>${esc(t(`welcome.${id}.l${n + 1}`))}</li>`).join('')}</ul>
      </div>`).join('');
  $('#welcome').innerHTML = `
    <div class="sheet welcome${$('#welcome').open ? ' again' : ''}">
      <div class="welcome-cards">${cards}</div>
      <footer class="sheet-foot">
        ${welcome.step ? `<button type="button" class="pill-btn flat" data-wel="back">${icon('caret-left')}${t('common.back')}</button>`
          : welcome.google ? `<button type="button" class="pill-btn flat" data-wel="drive" title="${t('welcome.driveTip')}">${icon('google')}${t('welcome.drive')}</button>` : ''}
        <span class="welcome-dots">${dots}</span>
        <span class="spacer"></span>
        ${buttons}
      </footer>
    </div>`;
}

async function welcomeClick(event) {
  const action = event.target.closest('[data-wel]')?.dataset.wel;
  if (!action) return;
  if (action === 'next') welcome.step += 1;
  if (action === 'back') welcome.step -= 1;
  if (action === 'next' || action === 'back') return drawWelcome();
  if (action === 'fresh') {
    welcome.found = null; // the tour, then Start empty / Keep the examples
    welcome.locked = false;
    return drawWelcome();
  }
  if (action === 'by-code') {
    welcome.byCode = !welcome.byCode;
    return drawLocked();
  }
  if (action === 'unlock') return welcomeUnlock();
  if (action === 'safe-in') return safeSignIn(event.target.closest('button'));
  if (action === 'safe-later') return finishSafe(welcome.safe === 'sync' ? t('welcome.safe.copyGoesToDrive') : t('welcome.safe.anyTime'));
  if (action === 'safe-sync') {
    event.target.closest('button').disabled = true;
    const status = await shelf.syncSetOn(true);
    if (status.error) return finishSafe(t('sync.failed', { error: status.error }));
    return finishSafe(t('sync.turnedOn'));
  }
  if (action === 'drive') {
    // A new PC: sign in to Google, then the newest copy in Drive comes back.
    const button = event.target.closest('button');
    button.disabled = true;
    button.innerHTML = `${icon('google')}${t('backups.finishSignIn')}`;
    const result = await shelf.googleRestore(true);
    if (result.locked) {
      welcome.locked = true; // asks for the password right here
      return drawWelcome();
    }
    if (!result.restored) {
      failedToast(result.error || t('welcome.driveFailed'), TROUBLE.driveRestore, result.error || '');
      return drawWelcome();
    }
    state.data = await shelf.getData();
    $('#welcome').close();
    render();
    return toast(t('welcome.backFromDrive', { count: result.count, day: result.day }));
  }
  if (action === 'restore') {
    const button = event.target.closest('button');
    button.disabled = true;
    const result = await shelf.restoreFound();
    if (!result.restored) {
      failedToast(result.error || t('welcome.restoreFailed'), TROUBLE.restore, result.error || '');
      welcome.found = null;
      return drawWelcome();
    }
    state.data = await shelf.getData();
    $('#welcome').close();
    render();
    return toast(t('welcome.backFromCloud', { count: result.count, day: result.day, cloud: result.cloud }));
  }
  if (action === 'empty') state.data = (await shelf.startEmpty()).data;
  // The "how to add" tip waits until the window closes: a toast inside it
  // would vanish when the Drive card is drawn.
  welcome.after = action === 'empty' ? t('welcome.emptyReady') : '';
  if (action === 'empty' || action === 'keep') {
    state.data.settings.welcome = false;
    await shelf.setSetting('welcome', false);
    // Then, once: a copy in your own Google Drive (only where Google sign-in
    // is built in, and not when this PC is signed in already).
    const google = welcome.google && (await shelf.googleStatus());
    if (google && !google.connected) {
      welcome.firstRun = false; // from here Esc may close it: Not now is fine
      welcome.safe = 'ask';
      return drawSafe();
    }
  }
  $('#welcome').close();
  render();
  if (welcome.after) toast(welcome.after);
  welcome.after = '';
}

document.addEventListener('DOMContentLoaded', () => {
  const dlg = $('#welcome');
  dlg.addEventListener('click', welcomeClick);
  // Enter in the password box = Unlock and restore.
  dlg.addEventListener('submit', (event) => {
    if (!event.target.matches('form.lock-form[data-lock="welcome"]')) return;
    event.preventDefault();
    welcomeUnlock();
  });
  // On a brand-new shelf the question must be answered: Esc doesn't skip it.
  dlg.addEventListener('cancel', (event) => {
    if (welcome.firstRun) event.preventDefault();
  });
});
