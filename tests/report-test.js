// Messages from inside Shelfish (renderer/report.js, main.js report:*): Report
// a problem, Suggest an idea, Tell us what you think and the feedback card on
// Home, driven with real clicks and typing against a fake message service on
// 127.0.0.1. Nothing reaches GitHub or Cloudflare.
const fs = require('fs');
const os = require('os');
const http = require('http');
const path = require('path');

// The fake report service: answers the way server/report/worker.mjs does.
const got = [];
let mode = 'ok';
const service = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    const send = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
    if (req.method !== 'POST' || req.url !== '/report') return send(404, { error: 'not-found' });
    got.push(JSON.parse(raw));
    if (mode === 'busy') return send(502, { error: 'busy' });
    if (mode === 'limit') return send(429, { error: 'limit' });
    if (mode === 'off') return send(503, { error: 'off' });
    if (mode === 'down') return req.socket.destroy();
    if (mode === 'liar') return send(200, { number: 5, url: 'https://evil.example/phish' });
    return send(200, { number: 11 + got.length, url: `https://github.com/yuvraj-malethia/Shelfish/issues/${11 + got.length}` });
  });
}).listen(0, '127.0.0.1');

service.once('listening', () => {
  process.env.SHELF_REPORT_URL = `http://127.0.0.1:${service.address().port}`;
  const { start } = require('./lib/kit');
  start('report', {
    prepare: (data, { dir }) => {
      // An error line with the home folder in it: the report shows ~ instead.
      fs.mkdirSync(path.join(dir, 'logs'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'logs', 'shelfish.log'), `2026-12-21T10:00:00.000Z ERROR [window] boom at ${path.join(os.homedir(), 'AppData', 'x.js')}:1\n`);
      data.settings.seenVersion = require('../package.json').version;
    },
  }).then(run);
});

async function run(t) {
  const { js, click, key, type, step, until, saved, wait } = t;
  const menu = (entry) => t.viaMenu(entry);
  const isOpen = () => js(`$('#report').open`);
  const stage = () => js(`$('#report .report-done') ? ($('#report .report-done.warn') ? 'failed' : 'sent') : ($('#rep-title') ? 'form' : 'none')`);
  const sendDisabled = () => js(`$('#report [data-report="send"]').disabled`);
  const fill = async (title, body) => {
    await click('#rep-title'); await type(title);
    await click('#rep-body'); await type(body);
  };
  const version = require('../package.json').version;
  const shot = (name) => (process.env.SHELF_REPORT_SHOTS ? t.shot(name) : null); // pictures for checking by eye
  try {
    await step('menu:report', 'Report a problem in the ... menu opens the report window, ready to type', async () => {
      await menu('report');
      await until(`$('#report').open`);
      return [await isOpen() && await stage() === 'form' && await js(`document.activeElement.id === 'rep-title'`), await stage()];
    });
    await step([], 'it says only the developer reads it, the email is only for an answer, nothing from the shelf is sent', async () => {
      const text = await js(`$('#report').textContent`);
      return [/Only the Shelfish developer reads this/.test(text) && /only used to answer you/.test(text) && /Nothing from your shelf/.test(text) && !/public/i.test(text), text.slice(0, 300)];
    });
    await step([], 'Send stays off until there is a title and what happened', async () => {
      const a = await sendDisabled();
      await click('#rep-title'); await type('Plus does nothing');
      const b = await sendDisabled();
      await click('#rep-body'); await type('I press + on a manga and the chapter stays.');
      const c = await sendDisabled();
      return [a && b && !c, `${a} ${b} ${c}`];
    });
    await step([], 'the character count follows what you type', async () => js(`$('#rep-count').textContent.startsWith('43 / 4000')`));
    await step([], 'a wrong email is pointed out and stops Send; a right one is fine', async () => {
      await click('#rep-email'); await type('me@');
      const bad = await js(`!$('#rep-bad').hidden && $('#rep-email').classList.contains('invalid')`) && await sendDisabled();
      await type('example.com');
      const good = await js(`$('#rep-bad').hidden`) && !(await sendDisabled());
      return [bad && good, `${bad} ${good}`];
    });
    await step('report:log', 'ticking the error log shows exactly what will be sent, with ~ for your home folder', async () => {
      const hiddenFirst = await js(`$('#rep-log').hidden`);
      await click('#report [data-report="log"]');
      const text = await js(`$('#rep-log').hidden ? '' : $('#rep-log').textContent`);
      const home = os.homedir();
      return [hiddenFirst && text.includes(`Shelfish ${version}`) && text.includes('boom at ~') && !text.includes(home), text.slice(0, 200)];
    });
    await shot('report-form');
    await step('report:send', 'Send: "Sent. Thank you!" and it says the answer goes to your email; no link to a page you can\'t open', async () => {
      await click('#report [data-report="send"]');
      await until(`!!$('#report .report-done')`);
      const text = await js(`$('#report').textContent`);
      const noLink = await js(`!$('#report [data-report="follow"]') && !$('#report a')`);
      return [await stage() === 'sent' && text.includes('Sent. Thank you!') && text.includes('me@example.com') && noLink, text.slice(0, 200)];
    });
    await step([], 'what was sent: kind "problem", your words, version, system, email, the log you saw, and nothing from your shelf', async () => {
      const r = got[0] || {};
      const titles = saved().items.map((i) => i.title).filter((x) => x && x.length > 5);
      const json = JSON.stringify(r);
      const ok = r.app === 'shelfish' && r.kind === 'problem' && r.version === version && r.title === 'Plus does nothing'
        && r.body === 'I press + on a manga and the chapter stays.' && r.email === 'me@example.com'
        && r.log.includes('boom at ~') && /^(Windows|Linux) /.test(r.system)
        && !titles.some((x) => json.includes(x)) && !json.includes(os.homedir());
      return [ok, json.slice(0, 300)];
    });
    await shot('report-sent');
    await step('report:done', 'Done closes it; opening it again starts a fresh, empty report', async () => {
      await click('#report [data-report="done"]');
      const closed = !(await isOpen());
      await menu('report');
      await until(`$('#report').open`);
      const empty = await js(`$('#rep-title').value === '' && $('#rep-body').value === '' && !$('#report [data-report="log"]').checked`);
      return [closed && empty, `${closed} ${empty}`];
    });
    await step(['report:cancel', 'report:close'], 'Cancel and the x close it but keep what you wrote', async () => {
      await fill('Draft title', 'Draft words');
      await click('#report [data-report="cancel"]');
      const a = !(await isOpen());
      await menu('report');
      await until(`$('#report').open`);
      const kept = await js(`$('#rep-title').value === 'Draft title' && $('#rep-body').value === 'Draft words'`);
      await click('#report [data-report="close"]');
      const b = !(await isOpen());
      return [a && kept && b, `${a} ${kept} ${b}`];
    });
    await step([], 'Esc closes it too', async () => {
      await menu('report');
      await until(`$('#report').open`);
      await key('Escape');
      return !(await isOpen());
    });

    // --- When it can't be sent ---------------------------------------------------------
    for (const [m, words] of [['down', 'offline'], ['busy', 'busy right now'], ['limit', 'tomorrow']]) {
      await step(m === 'down' ? 'report:edit' : [], `can't send (${m}): "Couldn't send it" says why, and Edit brings back what you wrote`, async () => {
        mode = m;
        await menu('report');
        await until(`$('#report').open`);
        await click('#report [data-report="send"]');
        await until(`!!$('#report .report-done')`);
        const text = await js(`$('#report').textContent`);
        const failed = await stage() === 'failed' && text.includes("Couldn't send it") && text.includes(words);
        if (m === 'down') await shot('report-failed');
        await click('#report [data-report="edit"]');
        const back = await js(`$('#rep-title').value === 'Draft title' && $('#rep-body').value === 'Draft words'`);
        await click('#report [data-report="cancel"]');
        return [failed && back, `${failed} ${back} ${text.slice(0, 160)}`];
      });
    }
    await step('report:retry', 'Try again sends it once the service is back', async () => {
      mode = 'busy';
      await menu('report');
      await until(`$('#report').open`);
      await click('#report [data-report="send"]');
      await until(`!!$('#report .report-done.warn')`);
      mode = 'ok';
      await click('#report [data-report="retry"]');
      await until(`!!$('#report .report-done:not(.warn)')`);
      return [await stage() === 'sent' && got.at(-1).title === 'Draft title', await stage()];
    });
    await step([], 'switched off by the service: no Try again, only Edit or GitHub', async () => {
      await click('#report [data-report="done"]');
      mode = 'off';
      await menu('report');
      await until(`$('#report').open`);
      await fill('Off', 'Service off');
      // 3.5.0: the form itself has no GitHub button: GitHub only shows after sending fails.
      const formHasGitHub = await js(`!!$('#report [data-report="github"]')`);
      await click('#report [data-report="send"]');
      await until(`!!$('#report .report-done.warn')`);
      const ok = await js(`!$('#report [data-report="retry"]') && !!$('#report [data-report="edit"]') && !!$('#report [data-report="github"]')`);
      const warns = (await js(`$('#report').textContent`)).includes('GitHub is public');
      return [ok && !formHasGitHub && warns && (await js(`$('#report').textContent`)).includes('switched off'), { ok, formHasGitHub, warns }];
    });
    await step('report:github', 'Report on GitHub instead: copies the details and opens GitHub\'s form', async () => {
      t.calls.external.length = 0;
      t.calls.clipboardWrites.length = 0;
      await click('#report [data-report="github"]');
      await until(`!$('#report').open`);
      await wait(400);
      return [t.calls.external.some((u) => u.includes('github.com/yuvraj-malethia/Shelfish/issues')) && t.calls.clipboardWrites.some((x) => x.includes('Shelfish')), t.calls.external.join()];
    });
    await step([], 'a link that isn\'t GitHub is never offered as the report (a fake answer is treated as failed)', async () => {
      mode = 'liar';
      await menu('report');
      await until(`$('#report').open`);
      await click('#report [data-report="send"]');
      await until(`!!$('#report .report-done')`);
      const failed = await stage() === 'failed';
      await click('#report [data-report="cancel"]').catch(() => click('#report [data-report="close"]'));
      mode = 'ok';
      return failed;
    });

    // --- Other ways in -----------------------------------------------------------------
    await step('about:report', 'About\'s Report a problem opens the report window (About closes)', async () => {
      await t.closeDialogs();
      await js(`openAbout()`);
      await until(`$('#about').open`);
      await click('#about [data-about="report"]');
      await until(`$('#report').open`);
      return [!(await js(`$('#about').open`)) && await isOpen(), 'about still open?'];
    });
    await step([], '"Something went wrong" → Report it opens the report window', async () => {
      await t.closeDialogs();
      await t.clearToasts();
      await js(`errorOffered = false; offerReport(); 1`);
      await until(`document.querySelectorAll('.toast button').length > 0`);
      await click('.toast button', { text: 'Report it' });
      return until(`$('#report').open`);
    });
    await step([], 'the window fits a small window (760x600) and its buttons are not covered', async () => {
      t.win.setContentSize(760, 600);
      await wait(400);
      const fits = await js(`(() => { const r = $('#report .sheet').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; })()`);
      await click('#report [data-report="cancel"]');
      t.win.setContentSize(1280, 860);
      return fits;
    });

    // --- Suggest an idea -----------------------------------------------------------------
    await step('menu:idea', 'Settings, Help, Suggest an idea opens the idea window inside the app, ready to type', async () => {
      t.calls.external.length = 0;
      await t.viaMenu('idea');
      await until(`$('#report').open`);
      const text = await js(`$('#report').textContent`);
      const ok = text.includes('Suggest an idea') && await js(`document.activeElement.id === 'rep-title'`) && !t.calls.external.length;
      await t.closeDialogs();
      return [ok, text.slice(0, 120)];
    });
    await step('about:idea', 'About\'s Suggest an idea opens the idea window inside the app (About closes), ready to type', async () => {
      await t.closeDialogs();
      t.calls.external.length = 0;
      await js(`openAbout()`);
      await until(`$('#about').open`);
      await click('#about [data-about="idea"]');
      await until(`$('#report').open`);
      const text = await js(`$('#report').textContent`);
      return [!(await js(`$('#about').open`)) && text.includes('Suggest an idea') && await js(`document.activeElement.id === 'rep-title'`) && !t.calls.external.length && !(await js(`!!$('#report [data-report="log"]')`)), text.slice(0, 160)];
    });
    await step([], 'an idea needs only its title: Send is on once there is one; "Tell us more" may stay empty', async () => {
      const a = await sendDisabled();
      await click('#rep-title'); await type('Sort the Library by colour');
      const b = await sendDisabled();
      return [a && !b, `${a} ${b}`];
    });
    await step([], 'Send: it goes as kind "idea", with no error log, and says thank you', async () => {
      await click('#report [data-report="send"]');
      await until(`!!$('#report .report-done')`);
      const r = got.at(-1) || {};
      const ok = r.kind === 'idea' && r.title === 'Sort the Library by colour' && r.body === 'No more details.' && !r.log && await stage() === 'sent';
      await click('#report [data-report="done"]');
      return [ok, JSON.stringify(r).slice(0, 200)];
    });
    await step([], 'a problem draft and an idea draft are kept apart', async () => {
      await menu('report');
      await until(`$('#report').open`);
      await click('#rep-title'); await type('Problem draft');
      await click('#report [data-report="cancel"]');
      await js(`suggestIdea(); 1`);
      await until(`$('#report').open && !!$('#rep-title')`);
      const idea = await js(`$('#rep-title').value`);
      await click('#report [data-report="cancel"]');
      await menu('report');
      await until(`$('#report').open`);
      const problem = await js(`$('#rep-title').value`);
      await click('#report [data-report="cancel"]');
      return [idea === '' && problem.endsWith('Problem draft'), `${idea} | ${problem}`];
    });

    // --- Tell us what you think ------------------------------------------------------------
    await step('menu:feedback', 'Tell us what you think in the ... menu opens its window: five faces, Send off until one is picked', async () => {
      await menu('feedback');
      await until(`$('#report').open && !!$('#report .faces')`);
      const faces = await js(`[...document.querySelectorAll('#report [data-report="face"]')].length`);
      return [faces === 5 && await sendDisabled() && !(await js(`!!$('#report [data-report="github"]')`)), `${faces} faces`];
    });
    await step('report:face', 'picking a face marks it (and only it) and turns Send on; the words are optional', async () => {
      await click('#report [data-report="face"][data-rate="2"]');
      await click('#report [data-report="face"][data-rate="4"]');
      const on = await js(`[...document.querySelectorAll('#report [data-report="face"].on')].map((b) => b.dataset.rate).join()`);
      const pressed = await js(`$('#report [data-report="face"][data-rate="4"]').getAttribute('aria-pressed')`);
      return [on === '4' && pressed === 'true' && !(await sendDisabled()), on];
    });
    await shot('feedback-form');
    await step([], 'Send: kind "feedback", the rating as the title, your words, and Home won\'t ask again', async () => {
      await click('#rep-body'); await type('More covers please');
      await click('#report [data-report="send"]');
      await until(`!!$('#report .report-done')`);
      const r = got.at(-1) || {};
      const answered = (saved().settings.feedback || {}).answered;
      await click('#report [data-report="done"]');
      return [r.kind === 'feedback' && r.title === 'I like it (4 of 5)' && r.body === 'More covers please' && !r.log && /^\d{4}-\d{2}-\d{2}$/.test(answered || ''), JSON.stringify(r).slice(0, 200)];
    });
    await step([], 'feedback that can\'t be sent: says why, offers Try again, and no GitHub button (GitHub has no feedback form)', async () => {
      mode = 'busy';
      await menu('feedback');
      await until(`$('#report').open && !!$('#report .faces')`);
      await click('#report [data-report="face"][data-rate="3"]');
      await click('#report [data-report="send"]');
      await until(`!!$('#report .report-done.warn')`);
      const ok = await js(`!!$('#report [data-report="retry"]') && !$('#report [data-report="github"]')`);
      mode = 'ok';
      await click('#report [data-report="close"]');
      return ok;
    });

    // --- The card on Home ------------------------------------------------------------------
    const ago = (n) => js(`dayKey(new Date(Date.now() - ${n} * 86400000))`);
    const setFb = async (f) => { await js(`saveFeedback(${JSON.stringify({ since: '', closedAt: '', answered: '', closes: 0, never: false, ...f })}); state.fbCard = null; state.view = 'home'; render(); 1`); await wait(200); };
    const card = () => js(`(() => { const c = $('.fb-card'); return c ? (c.classList.contains('thanks') ? 'thanks' : 'ask') : 'none'; })()`);
    const fbSaved = () => saved().settings.feedback || {};
    await step([], 'Home card: not in the first week of a shelf', async () => {
      await t.closeDialogs();
      await setFb({ since: await ago(0) });
      const a = await card();
      await setFb({ since: await ago(6) });
      const b = await card();
      return [a === 'none' && b === 'none', `${a} ${b}`];
    });
    await step([], 'Home card: after a week it asks "How is Shelfish working for you?" with five faces, and no "Don\'t ask again" the first time', async () => {
      await setFb({ since: await ago(8) });
      const text = await js(`$('.fb-card') ? $('.fb-card').textContent : ''`);
      const faces = await js(`[...document.querySelectorAll('.fb-card [data-action="fb-face"]')].length`);
      const never = await js(`!!$('.fb-card [data-action="fb-never"]')`);
      return [await card() === 'ask' && text.includes('How is Shelfish working for you?') && faces === 5 && !never, `${faces} ${never}`];
    });
    await shot('feedback-card');
    await step('action:fb-close', 'Home card: x hides it and it stays away for a week', async () => {
      await click('.fb-card [data-action="fb-close"]');
      const gone = await card() === 'none';
      const f = fbSaved();
      await js(`render(); 1`);
      const still = await card() === 'none';
      await setFb({ since: await ago(30), closes: 1, closedAt: await ago(6) });
      const sixDays = await card() === 'none';
      return [gone && still && sixDays && f.closes === 1 && f.closedAt === await ago(0), JSON.stringify(f)];
    });
    await step([], 'Home card: a week after x it comes back, now with "Don\'t ask again"', async () => {
      await setFb({ since: await ago(30), closes: 1, closedAt: await ago(7) });
      return [await card() === 'ask' && await js(`!!$('.fb-card [data-action="fb-never"]')`), await card()];
    });
    await step([], 'Home card: closed again without "Don\'t ask again", it still comes back the next week', async () => {
      await click('.fb-card [data-action="fb-close"]');
      const f = fbSaved();
      await setFb({ ...f, closedAt: await ago(7) });
      return [f.closes === 2 && !f.never && await card() === 'ask', JSON.stringify(f)];
    });
    await step('action:fb-never', 'Home card: "Don\'t ask again" hides it for good and says where to find it', async () => {
      await t.clearToasts();
      await click('.fb-card [data-action="fb-never"]');
      await until(`document.querySelectorAll('.toast').length > 0`);
      const toastText = await js(`$('.toast').textContent`);
      await js(`render(); 1`);
      return [await card() === 'none' && fbSaved().never === true && toastText.includes('menu'), toastText];
    });
    await step([], 'Home card: a face that can\'t be sent keeps the card and says why', async () => {
      await setFb({ since: await ago(8) });
      await t.clearToasts();
      mode = 'down';
      await click('.fb-card [data-action="fb-face"][data-rate="5"]');
      await until(`document.querySelectorAll('.toast').length > 0`);
      mode = 'ok';
      return [await card() === 'ask' && !fbSaved().answered && (await js(`$('.toast').textContent`)).includes("Couldn't send it right now"), await card()];
    });
    await step('action:fb-face', 'Home card: one tap on a face sends the rating at once and thanks you', async () => {
      const before = got.length;
      await click('.fb-card [data-action="fb-face"][data-rate="5"]');
      await until(`!!$('.fb-card.thanks')`);
      const r = got.at(-1) || {};
      return [got.length === before + 1 && r.kind === 'feedback' && r.title === 'I love it (5 of 5)' && r.email === '' && fbSaved().answered === await ago(0), JSON.stringify(r).slice(0, 160)];
    });
    await shot('feedback-thanks');
    await step('action:fb-more', 'Home card: "Tell us more" opens Tell us what you think with that face already picked', async () => {
      await click('.fb-card [data-action="fb-more"]');
      await until(`$('#report').open && !!$('#report .faces')`);
      const on = await js(`[...document.querySelectorAll('#report [data-report="face"].on')].map((b) => b.dataset.rate).join()`);
      const ok = on === '5' && !(await sendDisabled()) && await card() === 'none';
      await click('#report [data-report="cancel"]');
      return [ok, on];
    });
    await step([], 'Home card: once answered it never shows again', async () => {
      await js(`state.fbCard = null; render(); 1`);
      await setFb({ since: await ago(60), answered: await ago(20) });
      return (await card()) === 'none';
    });

    // --- No message service ----------------------------------------------------------------
    await step([], 'without the message service: no Tell us what you think, no card, and Suggest an idea opens GitHub\'s form', async () => {
      process.env.SHELF_REPORT_URL = 'off';
      await js(`messagesSetup(); 1`);
      await wait(300);
      await setFb({ since: await ago(30) });
      const noCard = await card() === 'none';
      await click('.page-head [data-action="menu"]');
      await until(`!!document.querySelector('#menu [data-menu]')`);
      const noEntry = await js(`!$('#menu [data-menu="feedback"]') && !!$('#menu [data-menu="report"]')`);
      await key('Escape');
      t.calls.external.length = 0;
      await js(`openAbout()`);
      await until(`$('#about').open`);
      await click('#about [data-about="idea"]');
      await wait(400);
      const github = t.calls.external.some((u) => u.includes('template=idea.yml'));
      process.env.SHELF_REPORT_URL = `http://127.0.0.1:${service.address().port}`;
      return [noCard && noEntry && github && !(await isOpen()), `${noCard} ${noEntry} ${github}`];
    });
  } catch (err) {
    t.check('report: the test crashed', false, err.stack);
  }
  service.close();
  await t.finish();
}
