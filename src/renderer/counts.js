// Anonymous counts (3.4.0), the page side: the letter shown once per device,
// and the window in the ... menu (#counts) with its four states (on, off, file
// changed, file deleted), What was sent and Read the code. The counting itself
// is in counting.js, run by the main process (src/counts.js); this page only
// shows it, switches it and says which part was opened (countUse).
const counts = { view: 'main', back: 'main', status: null, code: null };

// Home, Books, Add... opened: one more for today (main ignores it when off).
function countUse(part) {
  shelf.countUse(part).catch(() => {});
}

// i18n: counts.parts.home counts.parts.books counts.parts.library counts.parts.gallery counts.parts.shelf counts.parts.log counts.parts.book counts.parts.add counts.parts.edit counts.parts.search counts.parts.import counts.parts.backups
const partName = (part) => t(`counts.parts.${part}`);

async function openCounts(view = 'main') {
  counts.status = await shelf.countsStatus();
  counts.back = view === 'letter' ? 'letter' : 'main';
  await showCountsView(view);
  const dlg = $('#counts');
  if (!dlg.open) dlg.showModal();
  ($('#counts [data-counts="ok"]') || $('#counts [data-counts="switch"]:not(:disabled)') || $('#counts [data-counts="close"]'))?.focus();
}

// The letter, once per device: after the welcome on a new shelf, or a few
// seconds after start on a shelf already in use (after What's new). It counts
// as read once it is closed (OK, Turn it off, Esc), and nothing is ever sent
// before that (main checks introSeen). Closing the app with it open shows it
// again next time.
async function countsLetterSoon() {
  const st = await shelf.countsStatus();
  if (!st.letter) return;
  const timer = setInterval(() => {
    if (document.querySelector('dialog[open]') || state.data.settings.welcome) return;
    clearInterval(timer);
    $('#counts').addEventListener('close', () => shelf.countsIntroSeen(), { once: true });
    openCounts('letter');
  }, 3000);
}

async function showCountsView(view) {
  counts.view = view;
  if (view === 'code') counts.code = await shelf.countsCode();
  drawCounts();
}

function drawCounts() {
  const dlg = $('#counts');
  const again = dlg.open ? ' again' : '';
  const views = { letter: countsLetter, main: countsMain, sent: countsSent, code: countsCode };
  dlg.innerHTML = `<div class="sheet counts ${counts.view}${again}">${views[counts.view]()}</div>`;
}

const countsHead = (title) => `<header class="sheet-head"><h2>${title}</h2>
  <button type="button" class="round-btn flat" data-counts="close" title="${t('common.closeEsc')}">${icon('x')}</button></header>`;

function countsLetter() {
  return `<div class="counts-letter">
      <p>${t('counts.letter.p1')}</p>
      <p>${t('counts.letter.p2')}</p>
      <p>${t('counts.letter.p3')}</p>
      <p class="sign">${t('counts.letter.sign')}</p>
    </div>
    <footer class="sheet-foot">
      <span class="spacer"></span>
      <button type="button" class="pill-btn flat" data-counts="off">${t('counts.turnOff')}</button>
      <button type="button" class="pill-btn" data-counts="code">${icon('code')}${t('counts.readCode')}</button>
      <button type="button" class="pill-btn accent" data-counts="ok">${t('common.ok')}</button>
    </footer>`;
}

// i18n: counts.state.on counts.state.off counts.state.changed counts.state.deleted counts.state.test
// i18n: counts.sends.id counts.sends.version counts.sends.parts counts.sends.size
// i18n: counts.never.things counts.never.you counts.never.typed
function countsMain() {
  const st = counts.status;
  const s = st.state;
  const icons = { on: 'tally', off: 'tally', changed: 'warning', deleted: 'trash', test: 'tally' };
  const when = st.lastSent ? t('counts.lastSent', { when: sentWhen(st.lastSent) }) : t('counts.notYet');
  const canSwitch = s === 'on' || s === 'off';
  const row = `<div class="counts-state ${s}">${icon(icons[s])}<span>${t(`counts.state.${s}`)}${s === 'on' ? ` ${when}` : ''}</span>
    <button type="button" class="switch ${s === 'on' ? 'on' : ''}" role="switch" aria-checked="${s === 'on'}" aria-label="${t('counts.switch')}" data-counts="switch" ${canSwitch ? '' : 'disabled'}></button></div>`;
  const sent = `<button type="button" class="pill-btn" data-counts="sent">${icon('eye')}${s === 'off' ? t('counts.seeSentLast') : t('counts.seeSent')}</button>`;
  const code = `<button type="button" class="pill-btn" data-counts="code">${icon('code')}${s === 'changed' ? t('counts.readAsIs') : t('counts.readCode')}</button>`;
  const show = `<button type="button" class="pill-btn flat" data-counts="show">${icon('folder-open')}${t('counts.showFile')}</button>`;
  const restore = `<button type="button" class="pill-btn" data-counts="restore">${icon('undo')}${s === 'changed' ? t('counts.restoreNow') : t('counts.putBack')}</button>`;
  const github = `<button type="button" class="pill-btn" data-counts="github">${icon('external')}${t('counts.onGithub')}</button>`;
  const body = {
    on: `<div class="counts-lists">
        <div class="counts-list yes"><b>${t('counts.sentTitle')}</b><ul>${['id', 'version', 'parts', 'size'].map((k) => `<li>${t(`counts.sends.${k}`)}</li>`).join('')}</ul></div>
        <div class="counts-list no"><b>${t('counts.neverTitle')}</b><ul>${['things', 'you', 'typed'].map((k) => `<li>${t(`counts.never.${k}`)}</li>`).join('')}</ul></div>
      </div>
      <p class="counts-proof">${t('counts.proof')}</p>
      <div class="counts-acts">${sent}${code}${show}</div>
      <p class="counts-small">${t('counts.small.on')}</p>`,
    off: `<p class="counts-small">${t('counts.small.off')}</p><div class="counts-acts">${sent}${code}${show}</div>`,
    changed: `<p class="counts-small">${t('counts.small.changed')}</p><div class="counts-acts">${restore}${code}${show}</div>`,
    deleted: `<p class="counts-small">${t('counts.small.deleted')}</p><div class="counts-acts">${restore}${github}</div>`,
    test: '',
  }[s];
  return `${countsHead(t('counts.title'))}
    <div class="sheet-body counts-body">
      <p class="counts-why">${t('counts.why')}</p>
      ${row}
      ${body}
    </div>
    <footer class="sheet-foot"><span class="spacer"></span><button type="button" class="pill-btn accent" data-counts="close">${t('common.done')}</button></footer>`;
}

const SYSTEM_NAMES = { windows: 'Windows', linux: 'Linux', android: 'Android', mac: 'macOS' }; // text-ok: names of systems
const sentWhen = (iso) => new Date(iso).toLocaleString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// i18n: counts.size.none counts.size.few counts.size.some counts.size.many
const SIZE_WORDS = { 0: 'none', '1-10': 'few', '11-100': 'some', '100+': 'many' };
function countsSent() {
  const st = counts.status;
  let body = `<p class="counts-small">${t('counts.nothingSent')}</p>`;
  if (st.lastBody) {
    let m = {};
    try { m = JSON.parse(st.lastBody); } catch { /* shown as it is below */ }
    const used = Object.entries(m.used || {}).map(([part, n]) => t('counts.usedPart', { part: partName(part), count: n })).join(', ') || t('counts.usedNone');
    const rows = [
      [t('counts.when'), esc(sentWhen(st.lastSent))],
      [t('counts.yourNumber'), `${esc(m.id || '')} <span class="muted">${t('counts.numberNote')}</span>`],
      [t('counts.version'), esc(t('counts.versionOn', { version: m.version || '', system: SYSTEM_NAMES[m.system] || m.system || '' }))],
      [t('counts.shelfSize'), esc(SIZE_WORDS[m.shelf] ? t(`counts.size.${SIZE_WORDS[m.shelf]}`) : String(m.shelf || ''))],
      [t('counts.used'), esc(used)],
    ];
    body = `<dl class="counts-sent">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
      <pre class="counts-code">${esc(JSON.stringify(m, null, 2))}</pre>
      <p class="counts-small">${t('counts.sentTo', { host: esc(new URL(st.address).host) })}</p>`;
  }
  return `${countsHead(t('counts.sentHead'))}
    <div class="sheet-body counts-body">${body}</div>
    <footer class="sheet-foot"><button type="button" class="pill-btn flat" data-counts="back">${icon('caret-left')}${t('common.back')}</button><span class="spacer"></span>
      <button type="button" class="pill-btn accent" data-counts="close">${t('common.done')}</button></footer>`;
}

function countsCode() {
  const c = counts.code;
  const note = !c.here ? `<p class="counts-note">${icon('trash')}${t('counts.codeDeleted')}</p>`
    : !c.official ? `<p class="counts-note warn">${icon('warning')}${t('counts.codeChanged')}</p>` : '';
  return `${countsHead(t('counts.codeHead'))}
    <div class="sheet-body counts-body">
      <p class="counts-small">${t('counts.codeIntro')}</p>
      ${note}
      <pre class="counts-code tall">${esc(c.text)}</pre>
    </div>
    <footer class="sheet-foot"><button type="button" class="pill-btn flat" data-counts="back">${icon('caret-left')}${t('common.back')}</button>
      <span class="spacer"></span>
      <button type="button" class="pill-btn" data-counts="github">${icon('external')}${t('counts.openGithub')}</button>
      <button type="button" class="pill-btn" data-counts="copy">${icon('copy')}${t('counts.copy')}</button>
      <button type="button" class="pill-btn accent" data-counts="close">${t('common.done')}</button></footer>`;
}

async function countsClick(event) {
  const btn = event.target.closest('[data-counts]');
  if (!btn || btn.disabled) return;
  const action = btn.dataset.counts;
  const dlg = $('#counts');
  if (action === 'close' || action === 'ok') return dlg.close();
  if (action === 'off') {
    counts.status = await shelf.countsSetOn(false);
    dlg.close();
    return toast(t('counts.offToast'), { label: t('common.undo'), run: async () => { counts.status = await shelf.countsSetOn(true); } });
  }
  if (action === 'switch') {
    counts.status = await shelf.countsSetOn(counts.status.state !== 'on');
    drawCounts();
    return $('#counts [data-counts="switch"]')?.focus();
  }
  if (action === 'code' || action === 'sent') return showCountsView(action);
  if (action === 'back') return showCountsView(counts.back);
  if (action === 'show') return shelf.countsShow();
  if (action === 'github') return shelf.openLink(await shelf.countsGithub());
  if (action === 'copy') {
    // Said on the button itself: a message at the bottom would cover the buttons.
    await shelf.countsCopy();
    btn.innerHTML = `${icon('check')}${t('counts.copied')}`;
    return setTimeout(() => { if (btn.isConnected) btn.innerHTML = `${icon('copy')}${t('counts.copy')}`; }, 2500);
  }
  if (action === 'restore') {
    counts.status = await shelf.countsRestore();
    drawCounts();
    return toast(t('counts.restored'));
  }
}

document.addEventListener('click', (event) => {
  if (event.target.closest('#counts')) countsClick(event);
});
