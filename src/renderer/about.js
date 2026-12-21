// About Shelfish (... menu): the version, What's new, Check for updates,
// Report a problem and the error log. It also opens by itself once after an
// update, on What's new (settings.seenVersion = the version last shown).

// What's new: en.json "whatsNew", version -> lines, newest first. Plain
// sentences, one per change people will notice. 3.0.0 is the first version for
// everyone, so it has nothing "new" to list; 3.0.0 to 3.1.2 couldn't announce
// updates, so 3.1.3 lists 3.1.2's line too.
const WHATS_NEW = textGroup('whatsNew'); // i18n: whatsNew.*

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
  const page = `<button type="button" class="link-btn" data-about="download" data-url="${esc(r.url)}">${canInstall(r) ? t('about.seePage') : t('about.downloadIt')}</button>`;
  return canInstall(r)
    ? `${icon('download')}${t('about.isOut', { version: esc(r.latest) })} <button type="button" class="link-btn" data-about="install">${t('about.updateNow')}</button> ${t('common.or')} ${page}`
    : `${icon('download')}${t('about.isOut', { version: esc(r.latest) })} ${page}`;
}

// Update now: Shelfish downloads the installer, checks it, runs it and closes;
// the installer opens it again when it's done. Your shelf isn't touched.
async function installUpdate() {
  const show = (html) => { about.state = html; if ($('#about').open) showAboutState(); };
  show(`${icon('download')}${t('about.downloading')}`);
  if (!$('#about').open) toast(t('about.downloadingToast'));
  const r = await shelf.installUpdate();
  if (r.error) {
    show(esc(r.error));
    if (!$('#about').open) toast(r.error);
    return;
  }
  show(`${icon('check-circle')}${t('about.installing')}`);
  if (!$('#about').open) toast(t('about.installingToast'));
}
shelf.onUpdateProgress(({ done, total }) => {
  if (!total || !$('#about').open) return;
  about.state = `${icon('download')}${t('about.progress', { percent: Math.round((done / total) * 100) })}`;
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
        <h2 class="cond">${t('about.title', { version: esc(about.version) })}</h2>
        ${notes.length ? `
          <h3 class="about-title">${icon('sparkle')}${t('about.whatsNew', { version: esc(about.version) })}</h3>
          <ul class="about-notes">${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
        <div class="about-actions">
          <button type="button" class="pill-btn" data-about="update">${icon('refresh')}${t('about.check')}</button>
          <button type="button" class="pill-btn" data-about="report">${icon('bug')}${t('about.report')}</button>
          <button type="button" class="pill-btn" data-about="idea">${icon('bulb')}${t('about.idea')}</button>
          <button type="button" class="pill-btn flat" data-about="log">${icon('folder')}${t('about.log')}</button>
        </div>
        <label class="about-beta" title="${t('about.betaTip')}">
          <input type="checkbox" data-about="beta"${beta ? ' checked' : ''}>${t('about.beta')}
        </label>
        <p class="about-state" aria-live="polite">${about.state}</p>
      </div>
      <footer class="sheet-foot">
        <span class="spacer"></span>
        <button type="button" class="pill-btn accent" data-about="close">${t('common.done')}</button>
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
      ? `${icon('sparkle')}${t('about.betaOn')}`
      : `${icon('check-circle')}${t('about.betaOff')}`;
    return showAboutState();
  }
  if (action === 'update') {
    about.state = `${icon('refresh')}${t('about.checking')}`;
    showAboutState();
    const r = await shelf.checkUpdate();
    if (r.error) about.state = esc(r.error);
    else if (r.newer) {
      about.state = updateLine(r);
      state.update = r;
      document.body.classList.add('update-ready');
    }
    else about.state = `${icon('check-circle')}${t('about.newest')}`;
    return showAboutState();
  }
  if (action === 'install') return installUpdate();
  if (action === 'download') return shelf.openLink(event.target.closest('[data-url]').dataset.url);
  if (action === 'idea') {
    // With the message service: its own window. Without it: GitHub's form.
    if ((await shelf.reportGet()).available) {
      $('#about').close();
      return suggestIdea();
    }
    const url = await shelf.ideaUrl();
    about.state = `${icon('bulb')}${t('about.ideaOpens')}`;
    showAboutState();
    return shelf.openLink(url);
  }
  if (action === 'report') {
    // With the report service: its own window. Without it: GitHub's form.
    if ((await shelf.reportGet()).available) {
      $('#about').close();
      return reportProblem();
    }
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
  toast(t('about.wentWrong'), {
    label: t('about.reportIt'),
    run: () => reportProblem(),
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

// Report a problem on GitHub: copies the details (version, system, recent
// errors) and opens GitHub's problem form. Returns what to tell you. Used when
// the in-app report (report.js) isn't set up, can't be reached, or you pick
// "Report on GitHub instead".
async function startReport() {
  const { url } = await shelf.reportProblem();
  if (url) shelf.openLink(url);
  return url
    ? t('about.copiedForm', { system: OS_NAME })
    : t('about.copied', { system: OS_NAME });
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
    toast(t('about.isOut', { version: info.latest }), canInstall(info)
      ? { label: t('about.updateNow'), run: installUpdate, stay: true }
      : { label: t('about.download'), run: () => shelf.openLink(info.url), stay: true });
  }
}
shelf.onUpdate(updateReady);

// Notes from main.js (e.g. why a file was shown in its folder).
shelf.onNotice((text) => toast(text));
