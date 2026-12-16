// About Shelfish (... menu): the version, What's new, Check for updates,
// Report a problem and the error log. It also opens by itself once after an
// update, on What's new (settings.seenVersion = the version last shown).

// Newest first. Plain sentences, one per change people will notice.
// 3.0.0 is the first version for everyone, so it has nothing "new" to list.
const WHATS_NEW = {
  '3.2.0': [
    'A new look: softer, warmer colours in light mode, orange for what you pick, and a soft glow in the colour of where you are: the category on the Shelf, and on a book\'s page a colour from its cover. Dark mode glows too.',
    'From the next version on, Update now on Windows: the new version downloads, is checked against its fingerprint and installs by itself, then Shelfish opens again. No trip to GitHub.',
    'Reading is now called Books, and its first tab In progress, so each name means one thing.',
    'Empty screens show a faded picture of what will go there, and how to start: copy a link, then press + or Ctrl+V.',
    'Hints show once, ever: once you have seen one it never comes back, and How Shelfish works no longer brings them back.',
    'Ctrl+Alt+S works inside other programs too, so it can now be turned off in Keyboard shortcuts.',
    'Search in Books: find a book or manga as you type. In the Gallery it also finds pictures by chapter or caption ("ch 162").',
    'Deleted pictures, moments and characters go to the Trash, so you can put them back.',
    'Your shelf is copied before a new version first opens it (shelf.json.before-3.2.0 in the data folder), and a shelf saved by a newer Shelfish opens read-only so nothing in it is lost.',
    'Report a problem is right in the ... menu, in orange. If something goes wrong, Shelfish offers to report it. Every report is read.',
    'The ... menu is shorter, in three groups, and never taller than the window. Keyboard shortcuts have their own window.',
    'On the Shelf, the chosen category tab is always shown whole, with + New next to the last one.',
    'In the Library, moving books while only Books or only Manga are shown no longer mixes up the order of the others.',
    'Want new versions a few days early? Tick Get test versions early in About. Test versions can have bugs, and Report a problem helps fix them.',
    'Windows open smoothly and no longer blink when something inside them changes; the X and other flat buttons are full size again; the Backups window is called Backups.',
    'Small fixes: the picture viewer\'s arrow keys keep working, messages no longer cover the Select bar, finding a cover never moves your place back (ch 120 stayed 120), and a new shelf no longer says "No backup for Infinity days".',
  ],
  '3.1.5': [
    'A new category made with + New in the Add window now gets the item, even if you click Save right after typing its name.',
    'Edit categories no longer deletes a category whose name you cleared: it asks for a name instead.',
    'A manga chapter link you copied earlier is recognised as already on your shelf, so + stops offering it again.',
    'The first time Shelfish opens, it fills the screen. New shelves start in dark mode (change it in the ... menu).',
  ],
  '3.1.4': [
    'New versions are hard to miss: Shelfish checks every 6 hours, the message stays until you close it, and the ... button gets an orange dot.',
    "Smoother: pages no longer shift when a scrollbar appears, and How Shelfish works and About don't blink.",
    'Refresh link previews no longer makes the app stutter.',
    'On the Log, click "Add a line to remember it by" to write that line.',
    'The phone inbox (Telegram bot) is removed.',
  ],
  // 3.0.0 to 3.1.2 couldn't announce updates, so most people skip 3.1.2: list both.
  '3.1.3': [
    'Check for updates works now. Before, it always said "No release page is set up", so Shelfish never told you about a new version.',
    "Pasting a link into Title by mistake no longer hides the page's real title: it fills in by itself.",
  ],
  '3.1.2': [
    "Pasting a link into Title by mistake no longer hides the page's real title: it fills in by itself.",
  ],
};

const about = { version: '', state: '' };

async function openAbout() {
  const info = await shelf.aboutGet();
  Object.assign(about, { version: info.version, state: state.update ? updateLine(state.update) : '' });
  drawAbout();
  const dlg = $('#about');
  if (!dlg.open) dlg.showModal();
  shelf.aboutSeen();
}

// On Windows a release with its installer can be installed from here (Update
// now); otherwise, and always as a second way, Download opens the release page.
const canInstall = (r) => shelf.platform === 'win32' && Boolean(r && r.installer);

function updateLine(r) {
  const page = `<button type="button" class="link-btn" data-about="download" data-url="${esc(r.url)}">${canInstall(r) ? 'see the release page' : 'Download it'}</button>`;
  return canInstall(r)
    ? `${icon('download')}Shelfish ${esc(r.latest)} is out. <button type="button" class="link-btn" data-about="install">Update now</button> or ${page}`
    : `${icon('download')}Shelfish ${esc(r.latest)} is out. ${page}`;
}

// Update now: Shelfish downloads the installer, checks it, runs it and closes;
// the installer opens it again when it's done. Your shelf isn't touched.
async function installUpdate() {
  const show = (html) => { about.state = html; if ($('#about').open) showAboutState(); };
  show(`${icon('download')}Downloading the update...`);
  if (!$('#about').open) toast('Downloading the update. Shelfish closes and opens again by itself when it is ready.');
  const r = await shelf.installUpdate();
  if (r.error) {
    show(esc(r.error));
    if (!$('#about').open) toast(r.error);
    return;
  }
  show(`${icon('check-circle')}Installing. Shelfish closes and opens again by itself in a moment.`);
  if (!$('#about').open) toast('Installing the update. Shelfish closes and opens again by itself in a moment.');
}
shelf.onUpdateProgress(({ done, total }) => {
  if (!total || !$('#about').open) return;
  about.state = `${icon('download')}Downloading the update: ${Math.round((done / total) * 100)}%`;
  showAboutState();
});

// A test version (3.2.0-beta.1) shows the notes of the version it leads to.
function notesFor(version) {
  return WHATS_NEW[version] || WHATS_NEW[String(version).split('-')[0]] || [];
}

function drawAbout() {
  const notes = notesFor(about.version);
  const beta = state.data.settings.betaUpdates === true;
  $('#about').innerHTML = `
    <div class="sheet about${$('#about').open ? ' again' : ''}">
      <div class="welcome-card">
        <span class="welcome-icon" style="--c: var(--accent)">${icon('bookmark')}</span>
        <h2 class="cond">Shelfish ${esc(about.version)}</h2>
        ${notes.length ? `
          <h3 class="about-title">${icon('sparkle')}What's new in ${esc(about.version)}</h3>
          <ul class="about-notes">${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
        <div class="about-actions">
          <button type="button" class="pill-btn" data-about="update">${icon('refresh')}Check for updates</button>
          <button type="button" class="pill-btn" data-about="report">${icon('bug')}Report a problem</button>
          <button type="button" class="pill-btn" data-about="idea">${icon('bulb')}Suggest an idea</button>
          <button type="button" class="pill-btn flat" data-about="log">${icon('folder')}Error log</button>
        </div>
        <label class="about-beta" title="Test versions come out a few days before everyone gets them, so problems can be found first. They can have bugs. Your shelf is copied before any new version opens it.">
          <input type="checkbox" data-about="beta"${beta ? ' checked' : ''}>Get test versions early
        </label>
        <p class="about-state" aria-live="polite">${about.state}</p>
      </div>
      <footer class="sheet-foot">
        <span class="spacer"></span>
        <button type="button" class="pill-btn accent" data-about="close">Done</button>
      </footer>
    </div>`;
}

// A button's answer goes into the status line only, so the dialog doesn't
// redraw (it blinked) or change size (it jumped).
function showAboutState() {
  const line = $('#about .about-state');
  if (line) line.innerHTML = about.state;
  else drawAbout();
}

async function aboutClick(event) {
  const action = event.target.closest('[data-about]')?.dataset.about;
  if (!action) return;
  if (action === 'close') return $('#about').close();
  if (action === 'log') return shelf.openLog();
  if (action === 'beta') {
    const on = event.target.checked === true;
    state.data.settings.betaUpdates = on;
    await shelf.setSetting('betaUpdates', on);
    about.state = on
      ? `${icon('sparkle')}You'll be offered test versions too. They can have bugs: Report a problem helps fix them.`
      : `${icon('check-circle')}Only finished versions from now on. A test version you have stays until the finished one comes out.`;
    return showAboutState();
  }
  if (action === 'update') {
    about.state = `${icon('refresh')}Checking...`;
    showAboutState();
    const r = await shelf.checkUpdate();
    if (r.error) about.state = esc(r.error);
    else if (r.newer) {
      about.state = updateLine(r);
      state.update = r;
      document.body.classList.add('update-ready');
    }
    else about.state = `${icon('check-circle')}You have the newest version.`;
    return showAboutState();
  }
  if (action === 'install') return installUpdate();
  if (action === 'download') return shelf.openLink(event.target.closest('[data-url]').dataset.url);
  if (action === 'idea') {
    const url = await shelf.ideaUrl();
    about.state = `${icon('bulb')}GitHub opens an idea form: what you'd like, or what you don't like. Every note is read.`;
    showAboutState();
    return shelf.openLink(url);
  }
  if (action === 'report') {
    about.state = `${icon('clipboard')}${await startReport()}`;
    showAboutState();
  }
}

$('#about').addEventListener('click', aboutClick);

// Something broke (an error nobody caught, here or in main.js): say so once
// per start, with a way to report it. The details are in the error log.
let errorOffered = false;
function offerReport() {
  if (errorOffered) return;
  errorOffered = true;
  toast('Something went wrong in Shelfish. If it keeps happening, please report it so it can be fixed.', {
    label: 'Report it',
    run: async () => toast(await startReport()),
  });
}
// Not every console error is a bug: a lost network is normal, and the
// ResizeObserver note is harmless.
const HARMLESS = /ResizeObserver|Failed to fetch|NetworkError|AbortError|net::/i;
window.addEventListener('error', (event) => {
  if (!HARMLESS.test(String(event.message || ''))) offerReport();
});
window.addEventListener('unhandledrejection', (event) => {
  const why = event.reason;
  if (!HARMLESS.test(String((why && (why.name + ' ' + why.message)) || why))) offerReport();
});
shelf.onAppError(offerReport);

// Report a problem (the ... menu and About): copies the details (version,
// system, recent errors) and opens the problem form. Returns what to tell you.
async function startReport() {
  const { url } = await shelf.reportProblem();
  if (url) shelf.openLink(url);
  return url
    ? `The details (version, ${OS_NAME}, recent errors) are copied. GitHub opens a problem form: paste them there, with what you were doing. Every report is read.`
    : `The details (version, ${OS_NAME}, recent errors) are copied. Paste them into your message, with what you were doing.`;
}

// After an update: What's new, once.
async function showWhatsNew() {
  const info = await shelf.aboutGet();
  if (info.seen === info.version) return;
  // Nothing new to you: a new shelf, a version with no notes, or a shelf that
  // never ran an earlier Shelfish (moved over from Shelf Bookmark), so it isn't an update.
  if (state.data.settings.welcome || !notesFor(info.version).length || !info.seen) return shelf.aboutSeen();
  setTimeout(() => {
    if (!document.querySelector('dialog[open]')) openAbout();
  }, 1200);
}

// A newer version on the release page (main.js checks a minute after start,
// then every 6 hours). The message stays until it's closed, the ... button
// gets an orange dot, and the menu and About say "Update ready".
function updateReady(info) {
  const known = state.update && state.update.latest === info.latest;
  state.update = info;
  document.body.classList.add('update-ready');
  if (!known) {
    toast(`Shelfish ${info.latest} is out.`, canInstall(info)
      ? { label: 'Update now', run: installUpdate, stay: true }
      : { label: 'Download', run: () => shelf.openLink(info.url), stay: true });
  }
}
shelf.onUpdate(updateReady);

// Notes from main.js (e.g. why a file was shown in its folder).
shelf.onNotice((text) => toast(text));
