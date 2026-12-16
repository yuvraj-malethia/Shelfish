// The welcome: short cards on what Shelfish does and how to use the parts no
// other app has (the ribbon, manga links that follow your chapter, Later, the
// Library). Shown once on a brand-new shelf (settings.welcome), where the last
// card asks whether to keep the example links or start empty. "How Shelfish
// works" in the ... menu shows the cards again (without that question).
// Each card: [icon, colour, title, the how-to, one short line each].

const WELCOME_CARDS = [
  ['shuffle', 'teal', 'One thing, not a feed', [
    'Home deals you one thing you saved, instead of a list to scroll.',
    'Pick how long you have: a few minutes, half an hour, an evening.',
    'Open it, take Another (Space), or mark it Done.',
  ]],
  ['plus', 'amber', 'Save from anywhere', [
    'Copy a link anywhere, then press N here: its title and picture fill in.',
    'Drop in a PDF, or paste a screenshot.',
    'Bring your browser bookmarks: ... menu, Import bookmarks. One pick sorts a whole folder.',
  ]],
  ['bookmark', 'rose', 'Your place, on a ribbon', [
    'Every book and manga wears a ribbon with your page or chapter.',
    'Finished a chapter? Tap the ribbon: +1. A wrong tap has Undo.',
    'Every step counts toward your week on the Log.',
  ]],
  ['link', 'plum', 'Manga that opens at your chapter', [
    'Reading online? Edit the manga and paste the link of the chapter you are on.',
    'Tap the ribbon when you finish a chapter: the link moves on to the next one.',
    'Read always opens where you are. Works on any site whose links hold the chapter number, like .../chapter-216/.',
  ]],
  ['hourglass', 'blue', 'Not today? Later', [
    'On Home, the hourglass (or L) puts a thing away until a day you pick.',
    'On that day Home deals it first, so nothing is lost and nothing nags.',
  ]],
  ['shelf', 'teal', 'A Library like your own bookshelf', [
    'Books, Library: every book you own, at its real size, in its own colour.',
    'View, Spines stands them on a shelf; drag them into your own order.',
    'Click a cover for its page: quotes, favourite chapters, who is who, panels.',
  ]],
  ['folder', 'amber', 'Your shelf stays yours', [
    'Everything is kept on this PC. No account, no tracking.',
    'A copy is saved every day into a folder you choose; Backups in the ... menu can restore it.',
    'Or sign in with Google in Backups: a daily copy goes to your own Drive.',
  ]],
];

// found: a backup from your other PC (OneDrive / Google Drive), offered first.
const welcome = { step: 0, firstRun: false, found: null };

async function openWelcome(firstRun = false) {
  Object.assign(welcome, { step: 0, firstRun, found: firstRun ? await shelf.backupFound() : null });
  welcome.google = firstRun && (await shelf.googleStatus()).available;
  drawWelcome();
  const dlg = $('#welcome');
  if (!dlg.open) dlg.showModal();
}

function drawFound() {
  const { day, count, cloud } = welcome.found;
  const when = new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  $('#welcome').innerHTML = `
    <div class="sheet welcome${$('#welcome').open ? ' again' : ''}">
      <div class="welcome-card">
        <span class="welcome-icon" style="--c: var(--blue)">${icon('cloud')}</span>
        <h2 class="cond">Welcome back</h2>
        <p>Your shelf is in your ${esc(cloud)}: ${count} thing${count === 1 ? '' : 's'}, backed up ${esc(when)}. Restore it here?</p>
      </div>
      <footer class="sheet-foot">
        <span class="spacer"></span>
        <button type="button" class="pill-btn" data-wel="fresh">Start fresh</button>
        <button type="button" class="pill-btn accent" data-wel="restore">${icon('undo')}Restore my shelf</button>
      </footer>
    </div>`;
}

function drawWelcome() {
  if (welcome.found) return drawFound();
  const last = welcome.step === WELCOME_CARDS.length - 1;
  const dots = WELCOME_CARDS.map((_, i) => `<i class="${i === welcome.step ? 'on' : ''}"></i>`).join('');
  let buttons;
  if (!last) {
    buttons = `<button type="button" class="pill-btn accent" data-wel="next">Next${icon('caret-right')}</button>`;
  } else if (welcome.firstRun) {
    // A new shelf comes with a few example links; most people want their own.
    buttons = `<button type="button" class="pill-btn" data-wel="keep" title="Keep the example links and book">Keep the examples</button>
      <button type="button" class="pill-btn accent" data-wel="empty">Start empty</button>`;
  } else {
    buttons = '<button type="button" class="pill-btn accent" data-wel="close">Done</button>';
  }
  // Every card is drawn in the same place and only the current one is shown,
  // so the dialog keeps one size and Next / Back never move. No fade when
  // going from card to card (it looked like a blink).
  const cards = WELCOME_CARDS.map(([iconName, color, title, lines], i) => `
      <div class="welcome-card${i === welcome.step ? '' : ' off'}"${i === welcome.step ? '' : ' aria-hidden="true"'}>
        <span class="welcome-icon" style="--c: var(--${color})">${icon(iconName)}</span>
        <h2 class="cond">${esc(title)}</h2>
        <ul class="welcome-steps">${lines.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>
      </div>`).join('');
  $('#welcome').innerHTML = `
    <div class="sheet welcome${$('#welcome').open ? ' again' : ''}">
      <div class="welcome-cards">${cards}</div>
      <footer class="sheet-foot">
        ${welcome.step ? `<button type="button" class="pill-btn flat" data-wel="back">${icon('caret-left')}Back</button>`
          : welcome.google ? `<button type="button" class="pill-btn flat" data-wel="drive" title="Used Shelfish before? Bring back the copy in your Google Drive">${icon('google')}Restore from Google Drive</button>` : ''}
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
    return drawWelcome();
  }
  if (action === 'drive') {
    // A new PC: sign in to Google, then the newest copy in Drive comes back.
    const button = event.target.closest('button');
    button.disabled = true;
    button.innerHTML = `${icon('google')}Finish signing in in your browser...`;
    const result = await shelf.googleRestore(true);
    if (!result.restored) {
      toast(result.error || 'Could not restore from Google Drive.');
      return drawWelcome();
    }
    state.data = await shelf.getData();
    $('#welcome').close();
    render();
    return toast(`Welcome back: ${result.count} things restored from ${result.day}. Backups keep going to your Google Drive.`);
  }
  if (action === 'restore') {
    const button = event.target.closest('button');
    button.disabled = true;
    const result = await shelf.restoreFound();
    if (!result.restored) {
      toast(result.error || 'Could not restore that backup.');
      welcome.found = null;
      return drawWelcome();
    }
    state.data = await shelf.getData();
    $('#welcome').close();
    render();
    return toast(`Welcome back: ${result.count} things restored from ${result.day}. Backups keep going to your ${result.cloud}.`);
  }
  if (action === 'empty') {
    state.data = (await shelf.startEmpty()).data;
    toast('Your shelf is empty and ready. Copy a link, then press + or Ctrl+V to save your first thing.');
  }
  if (action === 'empty' || action === 'keep') {
    state.data.settings.welcome = false;
    await shelf.setSetting('welcome', false);
  }
  $('#welcome').close();
  render();
}

document.addEventListener('DOMContentLoaded', () => {
  const dlg = $('#welcome');
  dlg.addEventListener('click', welcomeClick);
  // On a brand-new shelf the question must be answered: Esc doesn't skip it.
  dlg.addEventListener('cancel', (event) => {
    if (welcome.firstRun) event.preventDefault();
  });
});
