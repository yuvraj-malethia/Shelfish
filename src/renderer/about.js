// About Shelfish (... menu): the version, What's new, Check for updates,
// Report a problem and the error log. It also opens by itself once after an
// update, on What's new (settings.seenVersion = the version last shown).

// Newest first. Plain sentences, one per change people will notice.
// 3.0.0 is the first version for everyone, so it has nothing "new" to list.
const WHATS_NEW = {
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
  Object.assign(about, { version: info.version, state: '' });
  drawAbout();
  const dlg = $('#about');
  if (!dlg.open) dlg.showModal();
  shelf.aboutSeen();
}

function drawAbout() {
  const notes = WHATS_NEW[about.version] || [];
  const short = about.version.split('.').slice(0, 2).join('.');
  $('#about').innerHTML = `
    <div class="sheet about">
      <div class="welcome-card">
        <span class="welcome-icon" style="--c: var(--accent)">${icon('bookmark')}</span>
        <h2 class="cond">Shelfish ${esc(about.version)}</h2>
        ${notes.length ? `
          <h3 class="about-title">${icon('sparkle')}What's new in ${esc(short)}</h3>
          <ul class="about-notes">${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
        <div class="about-actions">
          <button type="button" class="pill-btn" data-about="update">${icon('refresh')}Check for updates</button>
          <button type="button" class="pill-btn" data-about="report">${icon('bug')}Report a problem</button>
          <button type="button" class="pill-btn" data-about="idea">${icon('bulb')}Suggest an idea</button>
          <button type="button" class="pill-btn flat" data-about="log">${icon('folder')}Error log</button>
        </div>
        ${about.state ? `<p class="about-state">${about.state}</p>` : ''}
      </div>
      <footer class="sheet-foot">
        <span class="spacer"></span>
        <button type="button" class="pill-btn accent" data-about="close">Done</button>
      </footer>
    </div>`;
}

async function aboutClick(event) {
  const action = event.target.closest('[data-about]')?.dataset.about;
  if (!action) return;
  if (action === 'close') return $('#about').close();
  if (action === 'log') return shelf.openLog();
  if (action === 'update') {
    about.state = `${icon('refresh')}Checking...`;
    drawAbout();
    const r = await shelf.checkUpdate();
    if (r.error) about.state = esc(r.error);
    else if (r.newer) about.state = `${icon('download')}Shelfish ${esc(r.latest)} is out. <button type="button" class="link-btn" data-about="download" data-url="${esc(r.url)}">Download it</button>`;
    else about.state = `${icon('check-circle')}You have the newest version.`;
    return drawAbout();
  }
  if (action === 'download') return shelf.openLink(event.target.closest('[data-url]').dataset.url);
  if (action === 'idea') {
    const url = await shelf.ideaUrl();
    about.state = `${icon('bulb')}GitHub opens an idea form: what you'd like, or what you don't like. Every note is read.`;
    drawAbout();
    return shelf.openLink(url);
  }
  if (action === 'report') {
    const { url } = await shelf.reportProblem();
    about.state = url
      ? `${icon('clipboard')}The details (version, ${OS_NAME}, recent errors) are copied. GitHub opens a problem form: paste them there, with what you were doing.`
      : `${icon('clipboard')}The details (version, ${OS_NAME}, recent errors) are copied. Paste them into your message, with what you were doing.`;
    drawAbout();
    if (url) shelf.openLink(url);
  }
}

$('#about').addEventListener('click', aboutClick);

// After an update: What's new, once.
async function showWhatsNew() {
  const info = await shelf.aboutGet();
  if (info.seen === info.version) return;
  // Nothing new to you: a new shelf, a version with no notes, or a shelf that
  // never ran an earlier Shelfish (moved over from Shelf Bookmark), so it isn't an update.
  if (state.data.settings.welcome || !WHATS_NEW[info.version] || !info.seen) return shelf.aboutSeen();
  setTimeout(() => {
    if (!document.querySelector('dialog[open]')) openAbout();
  }, 1200);
}

// A newer version on the release page (checked by main.js once a day).
shelf.onUpdate((info) => toast(`Shelfish ${info.latest} is out.`, { label: 'Download', run: () => shelf.openLink(info.url) }));

// Notes from main.js (e.g. why a file was shown in its folder).
shelf.onNotice((text) => toast(text));
