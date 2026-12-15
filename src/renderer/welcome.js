// The welcome: short cards on what Shelfish does and how to use the parts no
// other app has (the ribbon, manga links that follow your chapter, Later, the
// Library). Shown once on a brand-new shelf (settings.welcome), where the last
// card asks whether to keep the example links or start empty. "How Shelfish
// works" in the ... menu shows the cards again (without that question).
// Each card: [picture, title, one line]. The pictures are the real app on a
// made-up shelf with an orange ring round the thing to press, in dark and
// light (src/renderer/welcome/, made by npm run welcome-shots).

const WELCOME_CARDS = [
  ['save', 'Save anything', 'Copy a link, then press + or Ctrl+V. Its title and picture fill in.'],
  ['home', 'One thing, not a feed', 'Pick how long you have. Open it, take Another, or mark it Done.'],
  ['ribbon', 'Tap the ribbon: +1', 'Your page or chapter, one tap at a time. A wrong tap has Undo.'],
  ['manga', 'Manga at your chapter', "Save the link of the chapter you're on: Play always opens where you are."],
  ['later', 'Not today? Later', 'The hourglass puts it away until a day you pick.'],
  ['library', 'Every book, on a shelf', 'Your books at their real size and colour, in your own order.'],
  ['folder', 'Your shelf stays yours', 'Kept on this PC, no account. A copy every day in OneDrive, Google Drive or a folder.'],
];

function welcomePicture(name) {
  const file = name === 'folder' ? 'backup' : name;
  return `<picture class="welcome-pic">
      <source srcset="welcome/${file}-dark.jpg" media="(prefers-color-scheme: dark)">
      <img src="welcome/${file}-light.jpg" alt="" width="640" height="400">
    </picture>`;
}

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
  const cards = WELCOME_CARDS.map(([pic, title, line], i) => `
      <div class="welcome-card pictured${i === welcome.step ? '' : ' off'}"${i === welcome.step ? '' : ' aria-hidden="true"'}>
        ${welcomePicture(pic)}
        <h2 class="cond">${esc(title)}</h2>
        <p>${esc(line)}</p>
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
