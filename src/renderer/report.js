// Messages from inside Shelfish: Report a problem, Suggest an idea and Tell us
// what you think share one window (#report). Send goes to Shelfish's message
// service (main.js report:send -> server/report/worker.mjs on Cloudflare),
// which files it in a private inbox only the developer can read. Nothing is
// sent before Send, and nothing from the shelf ever.
// When the service isn't set up, or can't be reached, GitHub's own forms are
// the way for problems and ideas (startReport in about.js, openIdeaForm here);
// Tell us what you think is then not offered at all.
// The Home card (feedbackCard) asks "How is Shelfish working for you?" once a
// shelf is a week old: a face sends at once; x brings it back a week later;
// from its second time it also offers "Don't ask again".
const blankMessage = (kind) => ({ kind, stage: 'form', title: '', body: '', email: '', withLog: false, rating: 0, result: null, why: '' });
const drafts = { problem: blankMessage('problem'), idea: blankMessage('idea'), feedback: blankMessage('feedback') };
let rep = drafts.problem;
let repLog = '';
const REP_MAX = { title: 120, body: 4000, email: 200 };
const FACES = ['', 'face-1', 'face-2', 'face-3', 'face-4', 'face-5'];
// The issue's title for a rating. English on purpose: only the developer reads the inbox.
const RATING_WORDS = ['', 'Not for me', 'Not great', 'It\'s OK', 'I like it', 'I love it']; // text-ok: for the developer
const FEEDBACK_WAIT = 7; // days before the Home card first shows, and after it is closed

async function openMessage(kind, { rating = 0 } = {}) {
  const info = await shelf.reportGet();
  state.messagesOn = info.available;
  if (!info.available) {
    if (kind === 'problem') return toast(await startReport());
    if (kind === 'idea') return openIdeaForm();
    return render(); // feedback: hidden while the service is off
  }
  repLog = info.log;
  rep = drafts[kind];
  if (rep.stage === 'sent') Object.assign(rep, blankMessage(kind));
  if (rep.stage === 'failed') rep.stage = 'form';
  if (rating) rep.rating = rating;
  drawReport();
  const dlg = $('#report');
  if (!dlg.open) dlg.showModal();
  if (rep.stage === 'form') focusMessage();
}

// When something fails: Report it, right there (the same as the phone).
// title and said are for the developer; the person sees both before anything
// is sent, and a message they were already writing is never replaced.
const TROUBLE = {
  google: 'Google sign-in did not work', // text-ok: for the developer
  sync: 'Sync did not work', // text-ok: for the developer
  driveBackup: 'The backup to Drive did not work', // text-ok: for the developer
  driveRestore: 'Restoring a copy from Drive did not work', // text-ok: for the developer
  backup: 'The daily backup did not work', // text-ok: for the developer
  restore: 'Restoring a backup did not work', // text-ok: for the developer
};
function reportTrouble(title, said) {
  const m = drafts.problem;
  if (m.stage === 'sent' || (!m.title.trim() && !m.body.trim())) {
    Object.assign(m, blankMessage('problem'), { title: title.slice(0, REP_MAX.title), body: said ? `The app said: ${said}`.slice(0, REP_MAX.body) : '' }); // text-ok: for the developer
  }
  return openMessage('problem');
}
// The button that goes next to an error in a window.
const reportItButton = (title, said) => `<button type="button" class="pill-btn small" data-trouble="${esc(title)}" data-said="${esc(said || '')}">${icon('bug')}${t('about.reportIt')}</button>`;
// The same as a message at the bottom.
const failedToast = (words, title, said) => toast(words, { label: t('about.reportIt'), run: () => reportTrouble(title, said), stay: true });
document.addEventListener('click', (event) => {
  const b = event.target.closest('[data-trouble]');
  if (b) reportTrouble(b.dataset.trouble, b.dataset.said);
});

// The ways in: the ... menu, About, "Something went wrong", and the Home card.
const reportProblem = () => openMessage('problem');
const suggestIdea = () => openMessage('idea');
const tellUsWhatYouThink = (rating) => openMessage('feedback', { rating });

function focusMessage() {
  if (rep.kind !== 'feedback') return $('#rep-title').focus();
  ($(`#report [data-report="face"][data-rate="${rep.rating}"]`) || $('#report [data-report="face"]')).focus();
}

// GitHub's idea form, when the service isn't there.
async function openIdeaForm() {
  shelf.openLink(await shelf.ideaUrl());
  toast(t('about.ideaOpens'));
}

const repEmailOk = () => !rep.email.trim() || /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(rep.email.trim());
function repReady() {
  if (!repEmailOk()) return false;
  if (rep.kind === 'feedback') return rep.rating > 0;
  if (rep.kind === 'idea') return Boolean(rep.title.trim());
  return Boolean(rep.title.trim() && rep.body.trim());
}

// i18n: report.title idea.title feedback.title
const messageTitle = (kind) => t({ problem: 'report.title', idea: 'idea.title', feedback: 'feedback.title' }[kind]);

// i18n: feedback.faces.*
function faceButtons(chosen, attr) {
  return [1, 2, 3, 4, 5].map((n) => {
    const name = t(`feedback.faces.${n}`);
    return `<button type="button" class="${chosen === n ? 'on' : ''}" ${attr} data-rate="${n}" title="${name}" aria-label="${name}" aria-pressed="${chosen === n}">${icon(FACES[n])}</button>`;
  }).join('');
}

function messageForm() {
  const count = `<span class="report-count" id="rep-count">${t('report.count', { n: rep.body.length, max: REP_MAX.body })}</span>`;
  const email = `
    <label class="field"><span>${t('report.email')}</span>
      <input id="rep-email" type="email" maxlength="${REP_MAX.email}" value="${esc(rep.email)}" placeholder="${t('report.emailHint')}"${repEmailOk() ? '' : ' class="invalid"'}></label>
    <p class="report-bad" id="rep-bad"${repEmailOk() ? ' hidden' : ''}>${t('report.badEmail')}</p>`;
  const privateNote = `<p class="report-public">${icon('lock')}<span>${t('report.private')}</span></p>`;
  if (rep.kind === 'feedback') {
    return `
      <p class="report-intro">${t('feedback.intro')}</p>
      <div class="field"><span>${t('feedback.how')}</span><div class="faces big">${faceButtons(rep.rating, 'data-report="face"')}</div></div>
      <label class="field"><span>${t('feedback.better')}</span>
        <textarea id="rep-body" rows="4" maxlength="${REP_MAX.body}" placeholder="${t('feedback.betterHint')}">${esc(rep.body)}</textarea></label>
      ${count}${email}${privateNote}`;
  }
  if (rep.kind === 'idea') {
    return `
      <p class="report-intro">${t('idea.intro')}</p>
      <label class="field"><span>${t('idea.what')}</span>
        <input id="rep-title" maxlength="${REP_MAX.title}" value="${esc(rep.title)}" placeholder="${t('idea.whatHint')}"></label>
      <label class="field"><span>${t('idea.more')}</span>
        <textarea id="rep-body" rows="5" maxlength="${REP_MAX.body}" placeholder="${t('idea.moreHint')}">${esc(rep.body)}</textarea></label>
      ${count}${email}${privateNote}`;
  }
  return `
    <p class="report-intro">${t('report.intro')}</p>
    <label class="field"><span>${t('report.what')}</span>
      <input id="rep-title" maxlength="${REP_MAX.title}" value="${esc(rep.title)}" placeholder="${t('report.whatHint')}"></label>
    <label class="field"><span>${t('report.happened')}</span>
      <textarea id="rep-body" rows="5" maxlength="${REP_MAX.body}" placeholder="${t('report.happenedHint')}">${esc(rep.body)}</textarea></label>
    ${count}${email}
    <label class="report-tick"><input type="checkbox" data-report="log"${rep.withLog ? ' checked' : ''}>${t('report.addLog')}</label>
    <pre class="report-log" id="rep-log"${rep.withLog ? '' : ' hidden'}>${esc(repLog)}</pre>
    ${privateNote}`;
}

function drawReport() {
  const github = rep.kind !== 'feedback'; // GitHub has a form for problems and ideas only
  const head = `
    <header class="sheet-head"><h2>${messageTitle(rep.kind)}</h2>
      <button type="button" class="round-btn flat" data-report="close" title="${t('common.closeEsc')}">${icon('x')}</button></header>`;
  let inner;
  if (rep.stage === 'sent') {
    inner = `
      <div class="report-done">
        ${icon('check-circle', 'big')}
        <h3>${t('report.sent')}</h3>
        <p>${rep.result.email ? t('report.thanksEmail', { email: esc(rep.result.email) }) : t('report.thanks')}</p>
      </div>
      <footer class="sheet-foot">
        <span class="spacer"></span>
        <button type="button" class="pill-btn accent" data-report="done">${t('common.done')}</button>
      </footer>`;
  } else if (rep.stage === 'failed') {
    // i18n: report.why.*
    inner = `
      <div class="report-done warn">
        ${icon('cloud', 'big')}
        <h3>${t('report.failed')}</h3>
        <p>${t(`report.why.${rep.why}`)}</p>
        ${github ? `<p class="report-public-gh">${t('report.githubPublic')}</p>` : ''}
      </div>
      <footer class="sheet-foot">
        ${github ? `<button type="button" class="pill-btn flat" data-report="github">${icon('globe')}${t('report.githubCopy')}</button>` : ''}
        <span class="spacer"></span>
        ${rep.why === 'off' ? '' : `<button type="button" class="pill-btn" data-report="edit">${t('report.edit')}</button>`}
        <button type="button" class="pill-btn accent" data-report="${rep.why === 'off' ? 'edit' : 'retry'}">${rep.why === 'off' ? t('report.edit') : `${icon('refresh')}${t('report.retry')}`}</button>
      </footer>`;
  } else {
    inner = `
      <div class="sheet-body report-body">${messageForm()}</div>
      <footer class="sheet-foot">
        <span class="spacer"></span>
        <button type="button" class="pill-btn" data-report="cancel">${t('common.cancel')}</button>
        <button type="button" class="pill-btn accent" data-report="send"${repReady() ? '' : ' disabled'}>${icon('upload')}${t('report.send')}</button>
      </footer>`;
  }
  const dlg = $('#report');
  dlg.setAttribute('aria-label', messageTitle(rep.kind));
  dlg.innerHTML = `<div class="sheet report${dlg.open ? ' again' : ''}" data-kind="${rep.kind}">${head}${inner}</div>`;
}

// Typing changes only what it must (the count, Send, the email note), so the
// window never redraws under the cursor.
$('#report').addEventListener('input', (event) => {
  const el = event.target;
  if (el.id === 'rep-title') rep.title = el.value;
  else if (el.id === 'rep-body') {
    rep.body = el.value;
    $('#rep-count').textContent = t('report.count', { n: rep.body.length, max: REP_MAX.body });
  } else if (el.id === 'rep-email') {
    rep.email = el.value;
    el.classList.toggle('invalid', !repEmailOk());
    $('#rep-bad').hidden = repEmailOk();
  } else return;
  const send = $('#report [data-report="send"]');
  if (send) send.disabled = !repReady();
});

$('#report').addEventListener('change', (event) => {
  if (event.target.dataset.report !== 'log') return;
  rep.withLog = event.target.checked;
  $('#rep-log').hidden = !rep.withLog;
});

$('#report').addEventListener('click', async (event) => {
  const btn = event.target.closest('button[data-report]');
  if (!btn) return;
  const action = btn.dataset.report;
  if (action === 'close' || action === 'cancel' || action === 'done') return $('#report').close();
  if (action === 'face') {
    rep.rating = Number(btn.dataset.rate);
    for (const b of document.querySelectorAll('#report [data-report="face"]')) {
      const on = b === btn;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    }
    const send = $('#report [data-report="send"]');
    if (send) send.disabled = !repReady();
    return;
  }
  if (action === 'github') {
    $('#report').close();
    return rep.kind === 'idea' ? openIdeaForm() : toast(await startReport());
  }
  if (action === 'edit') {
    rep.stage = 'form';
    drawReport();
    return focusMessage();
  }
  if (action === 'send' || action === 'retry') return sendReport();
});

// What goes to the inbox. The words around a rating or an idea without more
// text are for the developer, in English.
function messageToSend() {
  const email = rep.email.trim();
  if (rep.kind === 'feedback') {
    return { kind: 'feedback', title: `${RATING_WORDS[rep.rating]} (${rep.rating} of 5)`, body: rep.body.trim() || 'No words, only the rating.', email }; // text-ok: for the developer
  }
  if (rep.kind === 'idea') return { kind: 'idea', title: rep.title, body: rep.body.trim() || 'No more details.', email }; // text-ok: for the developer
  return { kind: 'problem', title: rep.title, body: rep.body, email, withLog: rep.withLog };
}

async function sendReport() {
  if (!repReady()) return;
  const btn = $('#report [data-report="send"], #report [data-report="retry"]');
  if (btn) { btn.disabled = true; btn.innerHTML = t('report.sending'); }
  const sent = rep;
  const result = await shelf.sendReport(messageToSend());
  if (result.ok) {
    sent.stage = 'sent';
    sent.result = { email: sent.email.trim() };
    if (sent.kind === 'feedback') saveFeedback({ answered: dayKey(new Date()) });
    if (!firstWeek().wrote) saveFirstWeek({ wrote: true }); // the hello never comes after this
  } else {
    sent.stage = 'failed';
    sent.why = ['offline', 'busy', 'limit', 'off', 'bad'].includes(result.why) ? result.why : 'busy';
  }
  if (rep === sent) drawReport();
}

// --- The Home card ------------------------------------------------------------------
// settings.feedback = { since, closedAt, answered, closes, never }: days as
// YYYY-MM-DD. `since` starts the first week's wait (a shelf that is new, or
// new to this version, isn't asked at once).
const feedbackSettings = () => state.data.settings.feedback || {};
const daysAgo = (key) => Math.round((new Date(dayKey(new Date())) - new Date(key)) / 86400000);

function saveFeedback(change) {
  const next = { ...feedbackSettings(), ...change };
  state.data.settings.feedback = next;
  shelf.setSetting('feedback', next);
}

function feedbackDue() {
  const f = feedbackSettings();
  if (!state.messagesOn || f.answered || f.never || !f.since) return false;
  if (daysAgo(f.since) < FEEDBACK_WAIT) return false;
  return !f.closedAt || daysAgo(f.closedAt) >= FEEDBACK_WAIT;
}

function feedbackCard() {
  if (state.fbCard === 'thanks') {
    return `<div class="fb-card thanks">
      <span class="fb-ic">${icon('check')}</span>
      <h3>${t('feedback.thanksCard')}</h3>
      <button type="button" class="pill-btn" data-action="fb-more">${icon('pencil')}${t('feedback.more')}</button>
      <button type="button" class="round-btn flat" data-action="fb-close" title="${t('common.close')}">${icon('x')}</button>
    </div>`;
  }
  if (!feedbackDue()) return '';
  const sending = state.fbCard === 'sending';
  return `<div class="fb-card${sending ? ' sending' : ''}" role="group" aria-label="${t('feedback.how')}">
    <span class="fb-ic">${icon('chat')}</span>
    <h3>${sending ? t('report.sending') : t('feedback.how')}</h3>
    <div class="faces">${faceButtons(0, `data-action="fb-face"${sending ? ' disabled' : ''}`)}</div>
    ${feedbackSettings().closes ? `<button type="button" class="pill-btn small flat" data-action="fb-never">${t('feedback.never')}</button>` : ''}
    <button type="button" class="round-btn flat" data-action="fb-close" title="${t('feedback.notNow')}">${icon('x')}</button>
  </div>`;
}

function redrawFeedbackCard() {
  const old = $('.fb-card');
  if (!old) return;
  const html = feedbackCard();
  if (html) old.outerHTML = html;
  else old.remove();
}

async function feedbackFace(rating) {
  state.fbCard = 'sending';
  redrawFeedbackCard();
  const result = await shelf.sendReport({ kind: 'feedback', title: `${RATING_WORDS[rating]} (${rating} of 5)`, body: 'Only the rating, from the card on Home.', email: '' }); // text-ok: for the developer
  if (result.ok) {
    saveFeedback({ answered: dayKey(new Date()) });
    if (!firstWeek().wrote) saveFirstWeek({ wrote: true });
    state.fbCard = 'thanks';
    state.fbRating = rating;
  } else {
    state.fbCard = null;
    // i18n: feedback.cardLimit feedback.cardFailed
    toast(t(result.why === 'limit' ? 'feedback.cardLimit' : 'feedback.cardFailed'));
  }
  redrawFeedbackCard();
}

function feedbackClose() {
  if (state.fbCard === 'thanks') state.fbCard = null;
  else saveFeedback({ closes: (feedbackSettings().closes || 0) + 1, closedAt: dayKey(new Date()) });
  redrawFeedbackCard();
}

function feedbackNever() {
  saveFeedback({ never: true });
  redrawFeedbackCard();
  toast(t('feedback.neverToast'));
}

function feedbackMore() {
  const rating = state.fbRating;
  state.fbCard = null;
  redrawFeedbackCard();
  tellUsWhatYouThink(rating);
}

// --- The first week on Home (the same rules as the phone) ---
// Days 1 and 2: a thin line above the big card (Problem, Idea, Feedback). Day 3,
// or the first day after it that you come back: a hello from the developer
// under the big card, once, and no line that day. Then the line again. After a
// week the faces card takes over. x on the line takes it away for good. The
// hello never comes once you have written. Never two at once, and hints go first.
// settings.firstWeek = { off, hello (the day it came), helloDone, wrote }, kept
// per device; the week counts from settings.feedback.since.
const HELLO_DAY = 2; // days after the first one
const firstWeek = () => state.data.settings.firstWeek || {};
function saveFirstWeek(change) {
  const next = { ...firstWeek(), ...change };
  state.data.settings.firstWeek = next;
  shelf.setSetting('firstWeek', next);
}
// hasCard: Home has a big card to show. With none, the line shows and the hello waits.
function firstWeekWhich(hasCard = Boolean($('#view .poster:not(.empty)'))) {
  if (!state.messagesOn || state.view !== 'home' || state.data.settings.welcome) return '';
  const { since, answered } = feedbackSettings();
  const day = since ? daysAgo(since) : -1;
  if (day < 0 || day >= FEEDBACK_WAIT) return '';
  const w = firstWeek();
  if (w.hello === dayKey(new Date())) return w.helloDone ? '' : 'hello';
  if (day >= HELLO_DAY && !w.hello && !w.wrote && !answered && hasCard) return 'hello';
  return w.off ? '' : 'line';
}
// i18n: firstWeek.problem firstWeek.idea firstWeek.feedback
const FW_THREE = [['problem', 'bug', 'firstWeek.problem'], ['idea', 'sparkle', 'firstWeek.idea'], ['feedback', 'chat', 'firstWeek.feedback']];
function firstWeekHtml(which) {
  const three = FW_THREE.map(([kind, ic, word]) => `<button type="button" class="pill-btn small" data-action="fw-write" data-kind="${kind}">${icon(ic)}${t(word)}</button>`).join('');
  if (which === 'line') {
    return `<div class="fw-line" role="group" aria-label="${t('firstWeek.write')}">${three}
      <button type="button" class="round-btn flat" data-action="fw-off" title="${t('common.close')}" aria-label="${t('common.close')}">${icon('x')}</button></div>`;
  }
  if (!firstWeek().hello) saveFirstWeek({ hello: dayKey(new Date()) });
  return `<section class="fw-hello" aria-label="${t('firstWeek.write')}">
    <span class="fw-ic">${icon('chat')}</span>
    <div class="fw-words">
      <h2 class="cond"><span>${t('firstWeek.hi')}</span> <span>${t('firstWeek.iMake')}</span></h2>
      <p>${t('firstWeek.brokenOrMissing')}</p>
      <div class="fw-three">${three}</div>
    </div>
    <button type="button" class="pill-btn flat" data-action="fw-done">${t('feedback.notNow')}</button>
  </section>`;
}
// Hints go first: while one of Home's may still come, the cards wait for it.
const homeHintsWaiting = () => hints.shown.size < 2 && HINTS.some((h) => h.views.includes('home') && !hintSeen(h.id) && !hints.shown.has(h.id));
// Home's own drawing: the line goes on top, the hello under the big card.
function firstWeekSlot(where, hasCard) {
  if (homeHintsWaiting()) return '';
  const which = firstWeekWhich(hasCard);
  return which && (which === 'line') === (where === 'top') ? firstWeekHtml(which) : '';
}
// After a hint (or none) has had its turn: the right card, or none.
function placeFirstWeek() {
  // Not the Android card (phone.js): it looks the same but isn't the first week's.
  const up = $('.fw-line, .fw-hello:not(.android)');
  const which = hints.el ? '' : firstWeekWhich();
  if (up && up.classList.contains(`fw-${which}`)) return;
  if (up) up.remove();
  if (!which) return;
  const hero = $('#view .home .hero');
  if (hero) hero.insertAdjacentHTML(which === 'line' ? 'beforebegin' : 'afterend', firstWeekHtml(which));
}
function firstWeekAction(action, el) {
  if (action === 'fw-write') {
    if (el.closest('.fw-hello')) saveFirstWeek({ helloDone: true });
    placeFirstWeek();
    return openMessage(el.dataset.kind);
  }
  if (action === 'fw-done') saveFirstWeek({ helloDone: true });
  else saveFirstWeek({ off: true });
  placeFirstWeek();
  return toast(t('firstWeek.anyTime'));
}

// At start: is the service there (the card and the menu's Tell us what you
// think need it)? And start the first week's wait on a shelf that has none.
async function messagesSetup() {
  state.messagesOn = (await shelf.reportGet()).available;
  if (!state.messagesOn) return;
  if (!feedbackSettings().since) saveFeedback({ since: dayKey(new Date()) });
  if (state.view === 'home' && feedbackDue() && !$('.fb-card')) render();
}
