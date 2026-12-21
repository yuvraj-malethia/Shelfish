// Report a problem, inside Shelfish: a title, what happened, an optional
// email and, if ticked, the error log shown right here. Send goes to
// Shelfish's report service (main.js report:send), which posts it as a
// GitHub issue. Nothing is sent before Send, and nothing from the shelf ever.
// When the service isn't set up, or can't be reached, GitHub's own form is the
// way (startReport in about.js: copies the details and opens the form).
const rep = { stage: 'form', title: '', body: '', email: '', withLog: false, log: '', result: null, why: '' };
const REP_MAX = { title: 120, body: 4000, email: 200 };

// The one way in: the ... menu, About, and the "Something went wrong" message.
async function reportProblem() {
  const info = await shelf.reportGet();
  if (!info.available) return toast(await startReport());
  rep.log = info.log;
  if (rep.stage === 'sent') Object.assign(rep, { stage: 'form', title: '', body: '', email: '', withLog: false, result: null });
  if (rep.stage === 'failed') rep.stage = 'form';
  drawReport();
  const dlg = $('#report');
  if (!dlg.open) dlg.showModal();
  if (rep.stage === 'form') $('#rep-title').focus();
}

const repEmailOk = () => !rep.email.trim() || /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(rep.email.trim());
const repReady = () => Boolean(rep.title.trim() && rep.body.trim() && repEmailOk());

function drawReport() {
  const head = `
    <header class="sheet-head"><h2>${t('report.title')}</h2>
      <button type="button" class="round-btn flat" data-report="close" title="${t('common.closeEsc')}">${icon('x')}</button></header>`;
  let inner;
  if (rep.stage === 'sent') {
    inner = `
      <div class="report-done">
        ${icon('check-circle', 'big')}
        <h3>${t('report.sent', { number: rep.result.number })}</h3>
        <p>${rep.result.email ? t('report.thanksEmail', { email: esc(rep.result.email) }) : t('report.thanks')}</p>
      </div>
      <footer class="sheet-foot">
        <button type="button" class="pill-btn" data-report="follow">${icon('external')}${t('report.follow')}</button>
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
      </div>
      <footer class="sheet-foot">
        <button type="button" class="pill-btn flat" data-report="github">${icon('globe')}${t('report.githubShort')}</button>
        <span class="spacer"></span>
        ${rep.why === 'off' ? '' : `<button type="button" class="pill-btn" data-report="edit">${t('report.edit')}</button>`}
        <button type="button" class="pill-btn accent" data-report="${rep.why === 'off' ? 'edit' : 'retry'}">${rep.why === 'off' ? t('report.edit') : `${icon('refresh')}${t('report.retry')}`}</button>
      </footer>`;
  } else {
    inner = `
      <div class="sheet-body report-body">
        <p class="report-intro">${t('report.intro')}</p>
        <label class="field"><span>${t('report.what')}</span>
          <input id="rep-title" maxlength="${REP_MAX.title}" value="${esc(rep.title)}" placeholder="${t('report.whatHint')}"></label>
        <label class="field"><span>${t('report.happened')}</span>
          <textarea id="rep-body" rows="5" maxlength="${REP_MAX.body}" placeholder="${t('report.happenedHint')}">${esc(rep.body)}</textarea></label>
        <span class="report-count" id="rep-count">${t('report.count', { n: rep.body.length, max: REP_MAX.body })}</span>
        <label class="field"><span>${t('report.email')}</span>
          <input id="rep-email" type="email" maxlength="${REP_MAX.email}" value="${esc(rep.email)}" placeholder="${t('report.emailHint')}"${repEmailOk() ? '' : ' class="invalid"'}></label>
        <p class="report-bad" id="rep-bad"${repEmailOk() ? ' hidden' : ''}>${t('report.badEmail')}</p>
        <label class="report-tick"><input type="checkbox" data-report="log"${rep.withLog ? ' checked' : ''}>${t('report.addLog')}</label>
        <pre class="report-log" id="rep-log"${rep.withLog ? '' : ' hidden'}>${esc(rep.log)}</pre>
        <p class="report-public">${icon('info')}<span>${t('report.public')}</span></p>
      </div>
      <footer class="sheet-foot">
        <button type="button" class="pill-btn flat" data-report="github">${icon('globe')}${t('report.github')}</button>
        <span class="spacer"></span>
        <button type="button" class="pill-btn" data-report="cancel">${t('common.cancel')}</button>
        <button type="button" class="pill-btn accent" data-report="send"${repReady() ? '' : ' disabled'}>${icon('upload')}${t('report.send')}</button>
      </footer>`;
  }
  $('#report').innerHTML = `<div class="sheet report${$('#report').open ? ' again' : ''}">${head}${inner}</div>`;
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
  if (action === 'follow') return shelf.openLink(rep.result.url);
  if (action === 'github') {
    $('#report').close();
    return toast(await startReport());
  }
  if (action === 'edit') {
    rep.stage = 'form';
    drawReport();
    return $('#rep-title').focus();
  }
  if (action === 'send' || action === 'retry') return sendReport();
});

async function sendReport() {
  if (!repReady()) return;
  const btn = $('#report [data-report="send"], #report [data-report="retry"]');
  if (btn) { btn.disabled = true; btn.innerHTML = t('report.sending'); }
  const result = await shelf.sendReport({ title: rep.title, body: rep.body, email: rep.email.trim(), withLog: rep.withLog });
  if (result.ok) {
    rep.stage = 'sent';
    rep.result = { number: result.number, url: result.url, email: rep.email.trim() };
  } else {
    rep.stage = 'failed';
    rep.why = ['offline', 'busy', 'limit', 'off', 'bad'].includes(result.why) ? result.why : 'busy';
  }
  drawReport();
}
