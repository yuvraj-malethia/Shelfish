// The welcome: four short cards on what Shelfish does. Shown once on a brand-new
// shelf (settings.welcome), where the last card asks whether to keep the
// example links or start empty. "How Shelfish works" in the ... menu shows the
// cards again (without that question).

const WELCOME_CARDS = [
  ['shuffle', 'teal', 'One thing at a time',
    'Instead of scrolling, open Shelfish: Home deals you one thing you saved. Pick how long you have, then Open it, take Another, or mark it Done.'],
  ['plus', 'amber', 'Save anything',
    'Copy a link and press + (or N). Drop a PDF, paste a screenshot, or send things from your phone. The title and picture fill themselves in.'],
  ['book', 'plum', 'Books and manga',
    'Real covers, a ribbon that marks your page (tap it: +1), a page for quotes and characters, and a Library that looks like your own bookshelf.'],
  ['folder', 'blue', 'Your shelf stays yours',
    'Everything is kept on this PC, no account. A copy is saved every day, into your OneDrive when this PC has it; Settings can restore it.'],
];

// found: a backup from your other PC (OneDrive / Google Drive), offered first.
const welcome = { step: 0, firstRun: false, found: null };

async function openWelcome(firstRun = false) {
  Object.assign(welcome, { step: 0, firstRun, found: firstRun ? await shelf.backupFound() : null });
  drawWelcome();
  const dlg = $('#welcome');
  if (!dlg.open) dlg.showModal();
}

function drawFound() {
  const { day, count, cloud } = welcome.found;
  const when = new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  $('#welcome').innerHTML = `
    <div class="sheet welcome">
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
  const [iconName, color, title, text] = WELCOME_CARDS[welcome.step];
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
  $('#welcome').innerHTML = `
    <div class="sheet welcome">
      <div class="welcome-card">
        <span class="welcome-icon" style="--c: var(--${color})">${icon(iconName)}</span>
        <h2 class="cond">${esc(title)}</h2>
        <p>${esc(text)}</p>
      </div>
      <footer class="sheet-foot">
        ${welcome.step ? `<button type="button" class="pill-btn flat" data-wel="back">${icon('caret-left')}Back</button>` : ''}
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
    toast('Your shelf is empty and ready. Copy a link and press + to save your first thing.');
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
