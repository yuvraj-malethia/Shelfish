// Report a problem inside Shelfish (renderer/report.js, main.js report:*),
// driven with real clicks and typing against a fake report service on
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
  const menu = async (entry) => {
    await t.closeDialogs();
    await click('.page-head [data-action="menu"]');
    await until(`!!document.querySelector('#menu [data-menu]')`);
    await click(`#menu [data-menu="${entry}"]`);
  };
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
    await step([], 'it says the report becomes a public GitHub issue, without the email or anything from the shelf', async () => {
      const text = await js(`$('#report').textContent`);
      return /public issue/.test(text) && /email is not shown/.test(text) && /Nothing from your shelf/.test(text);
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
    await step('report:send', 'Send: "Sent: report #12" and it says you\'ll get an answer by email', async () => {
      await click('#report [data-report="send"]');
      await until(`!!$('#report .report-done')`);
      const text = await js(`$('#report').textContent`);
      return [await stage() === 'sent' && text.includes('report #12') && text.includes('me@example.com'), text.slice(0, 200)];
    });
    await step([], 'what was sent: your words, version, system, email, the log you saw, and nothing from your shelf', async () => {
      const r = got[0] || {};
      const titles = saved().items.map((i) => i.title).filter((x) => x && x.length > 5);
      const json = JSON.stringify(r);
      const ok = r.app === 'shelfish' && r.version === version && r.title === 'Plus does nothing'
        && r.body === 'I press + on a manga and the chapter stays.' && r.email === 'me@example.com'
        && r.log.includes('boom at ~') && /^(Windows|Linux) /.test(r.system)
        && !titles.some((x) => json.includes(x)) && !json.includes(os.homedir());
      return [ok, json.slice(0, 300)];
    });
    await shot('report-sent');
    await step('report:follow', 'Follow it opens the issue on GitHub', async () => {
      t.calls.external.length = 0;
      await click('#report [data-report="follow"]');
      await wait(300);
      return [t.calls.external.includes('https://github.com/yuvraj-malethia/Shelfish/issues/12'), t.calls.external.join()];
    });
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
      await click('#report [data-report="send"]');
      await until(`!!$('#report .report-done.warn')`);
      const ok = await js(`!$('#report [data-report="retry"]') && !!$('#report [data-report="edit"]') && !!$('#report [data-report="github"]')`);
      return [ok && (await js(`$('#report').textContent`)).includes('switched off'), ok];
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
  } catch (err) {
    t.check('report: the test crashed', false, err.stack);
  }
  service.close();
  await t.finish();
}
