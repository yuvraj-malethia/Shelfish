// Writing to the developer, in plain sight (3.4.0, the same as the phone):
// Report a problem, Suggest an idea and Tell us what you think in the ... menu;
// Settings' Help only teaches; Report it right on an error (the draft filled in,
// one you were writing never replaced); the welcome's "Something wrong? Tell me"
// card, no "no tracking" promise, and the Google Drive card after a new
// shelf's question; the first week's line and hello on Home, with the phone's
// rules. Against a fake message service and a fake Google: nothing leaves the PC.
const http = require('http');
const { fakeGoogle } = require('./lib/fake-google');

const google = fakeGoogle();
process.env.SHELF_GOOGLE_FAKE = google.url; // gdrive.js reads it when it loads
process.env.SHELF_SYNC_EVERY = '100000000';

const got = [];
const service = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    res.writeHead(req.url === '/report' ? 200 : 404, { 'Content-Type': 'application/json' });
    if (req.url !== '/report') return res.end('{}');
    got.push(JSON.parse(raw));
    return res.end(JSON.stringify({ number: 40 + got.length, url: 'https://github.com/yuvraj-malethia/Shelfish/issues/1' }));
  });
}).listen(0, '127.0.0.1');

const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysBack = (n) => dayKey(new Date(Date.now() - n * 86400000));

service.once('listening', () => {
  process.env.SHELF_REPORT_URL = `http://127.0.0.1:${service.address().port}`;
  const { start } = require('./lib/kit');
  start('help-in-sight', {
    prepare(data) {
      data.settings.feedback = { since: dayKey(new Date()) };
      delete data.settings.firstWeek;
    },
  }).then(async (t) => {
    const { js, click, key, step, until, saved, savedSoon, wait, toasts, clearToasts, go, type } = t;
    const closeAll = () => t.closeDialogs();
    try {
      await until('state.messagesOn === true', 8000);

      // --- The menu ------------------------------------------------------------------
      await step('action:menu', 'the menu: Edit categories, Trash | Sync, Settings, About | Report a problem, Suggest an idea, Tell us what you think', async () => {
        await closeAll();
        await click('.page-head [data-action="menu"]');
        const keys = await js(`[...document.querySelectorAll('#menu [data-menu]')].map((b) => b.dataset.menu).join(',')`);
        const groups = await js(`document.querySelectorAll('#menu .menu-sep').length`);
        await key('Escape');
        return [keys === 'categories,trash,sync,settings,about,report,idea,feedback' && groups === 2, `${keys} / ${groups} lines`];
      });
      await step('menu:idea', 'Suggest an idea in the menu opens the idea window, ready to type', async () => {
        await t.viaMenu('idea');
        await until(`$('#report').open`);
        const ok = (await js(`$('#report').textContent`)).includes('Suggest an idea') && await js(`document.activeElement.id === 'rep-title'`);
        await closeAll();
        return ok;
      });
      await step('menu:feedback', 'Tell us what you think in the menu opens its window with the faces', async () => {
        await t.viaMenu('feedback');
        await until(`$('#report').open`);
        const ok = await js(`document.querySelectorAll('#report [data-report="face"]').length === 5`);
        await closeAll();
        return ok;
      });
      await step('set:part', 'Settings, Help only teaches: How Shelfish works and Keyboard shortcuts', async () => {
        await t.settingsPart('help');
        const rows = await js(`[...document.querySelectorAll('#settings .prefs-main [data-menu]')].map((b) => b.dataset.menu).join(',')`);
        await closeAll();
        return [rows === 'welcome,keys', rows];
      });

      // --- Report it, right on an error -------------------------------------------------
      await step(null, 'a failed backup in Settings has Report it; it opens the problem form with the error filled in', async () => {
        await t.settingsPart('backups');
        // The backup that ran at start cleared any old error: show one as a failed run would.
        await js(`shelf.backupStatus().then((s) => drawBackup({ ...s, error: 'The disk is full' }))`);
        await click('#set-backup [data-trouble]');
        await until(`$('#report').open && !!$('#rep-title')`);
        const title = await js(`$('#rep-title').value`);
        const body = await js(`$('#rep-body').value`);
        return [title === 'The daily backup did not work' && body.includes('The disk is full'), `${title} / ${body}`];
      });
      await step(null, 'nothing was sent by pressing Report it', async () => [got.length === 0, `${got.length} sent`]);
      await step(null, 'a message you were writing is never replaced by the next Report it', async () => {
        await js(`$('#rep-title').value = ''; $('#rep-title').dispatchEvent(new Event('input', { bubbles: true })); 1`);
        await click('#rep-title');
        await type('My own words');
        await closeAll();
        await t.settingsPart('backups');
        // The backup that ran at start cleared any old error: show one as a failed run would.
        await js(`shelf.backupStatus().then((s) => drawBackup({ ...s, error: 'The disk is full' }))`);
        await click('#set-backup [data-trouble]');
        await until(`$('#report').open && !!$('#rep-title')`);
        const title = await js(`$('#rep-title').value`);
        await closeAll();
        return [title === 'My own words', title];
      });

      // --- The welcome ------------------------------------------------------------------
      const cardsText = async () => js(`[...document.querySelectorAll('#welcome .welcome-card')].map((c) => c.textContent).join(' | ')`);
      await step('menu:welcome', 'How Shelfish works has the "Something wrong? Tell me" card, and no "no tracking" promise', async () => {
        await t.viaMenu('welcome');
        await until(`$('#welcome').open`);
        const text = await cardsText();
        await closeAll();
        return [text.includes('Something wrong? Tell me') && text.includes('Report a problem') && !/tracking/i.test(text) && text.includes('Settings, Backups'), text.slice(0, 200)];
      });
      // A brand-new shelf: after its question, the Google Drive card (once).
      const toLastCard = async () => {
        for (let i = 0; i < 20 && await js(`!!document.querySelector('#welcome [data-wel="next"]')`); i++) await click('#welcome [data-wel="next"]');
      };
      await step('wel:keep', 'a new shelf: after Keep the examples comes "Keep your shelf safe" with Not now and Sign in with Google', async () => {
        await js(`state.data.settings.welcome = true; openWelcome(true); 1`);
        await until(`$('#welcome').open && !!document.querySelector('#welcome [data-wel="next"]')`);
        await toLastCard();
        await click('#welcome [data-wel="keep"]');
        await until(`!!document.querySelector('#welcome [data-wel="safe-in"]')`);
        const text = await cardsText();
        return [text.includes('Keep your shelf safe') && text.includes('Shelfish only sees the files it makes') && await savedSoon((d) => d.settings.welcome === false), text.slice(0, 160)];
      });
      await t.shot('welcome-drive-card');
      await step('wel:safe-in', 'Sign in with Google (fake) then asks "Sync this PC?", saying who is signed in', async () => {
        await click('#welcome [data-wel="safe-in"]');
        await until(`!!document.querySelector('#welcome [data-wel="safe-sync"]')`, 10000);
        const text = await cardsText();
        return [text.includes('Sync this PC?') && text.includes('Signed in as'), text.slice(0, 160)];
      });
      await step('wel:safe-later', 'Not now there closes the welcome: only a daily copy goes to Drive', async () => {
        await clearToasts();
        await click('#welcome [data-wel="safe-later"]');
        await until(`!$('#welcome').open`);
        const said = await toasts();
        return [said.includes('A copy of your shelf goes to your Drive every day') && !(await js(`shelf.syncStatus().then((s) => s.on)`)), said];
      });
      await step('wel:safe-sync', 'Turn on Sync from that card turns sync on', async () => {
        await js(`welcome.safe = 'sync'; drawSafe(); $('#welcome').showModal(); 1`);
        await click('#welcome [data-wel="safe-sync"]');
        await until(`!$('#welcome').open`, 10000);
        const on = await js(`shelf.syncStatus().then((s) => s.on)`);
        await js(`shelf.syncSetOn(false)`);
        return on;
      });
      await step(null, 'signed in already: a new shelf skips the Drive card', async () => {
        await js(`state.data.settings.welcome = true; openWelcome(true); 1`);
        await until(`$('#welcome').open && !!document.querySelector('#welcome [data-wel="next"]')`);
        await toLastCard();
        await click('#welcome [data-wel="keep"]');
        await wait(800);
        return js(`!$('#welcome').open`);
      });
      await js(`shelf.googleDisconnect()`);
      await wait(400);

      // --- The first week on Home -------------------------------------------------------
      const home = async (since, firstWeek = {}) => {
        await closeAll();
        await js(`saveFeedback({ since: ${JSON.stringify(since)}, closedAt: '', answered: '', closes: 0, never: false }); state.data.settings.firstWeek = ${JSON.stringify(firstWeek)}; shelf.setSetting('firstWeek', ${JSON.stringify(firstWeek)}); 1`);
        await go('home');
        await wait(1500); // hints go first
      };
      const shown = () => js(`[...document.querySelectorAll('.fw-line, .fw-hello')].map((e) => e.className).join(',')`);
      await home(daysBack(0));
      await step(null, 'day 1: a thin line above the big card with Problem, Idea and Feedback', async () => {
        const where = await js(`(() => { const l = $('.fw-line'); return !!l && l.nextElementSibling === $('#view .hero') && l.querySelectorAll('[data-action="fw-write"]').length === 3; })()`);
        return [where && (await shown()) === 'fw-line', await shown()];
      });
      await t.shot('first-week-line');
      await step('action:fw-write', 'its Problem opens the problem form', async () => {
        await click('.fw-line [data-action="fw-write"][data-kind="problem"]');
        await until(`$('#report').open`);
        const ok = (await js(`$('#report').textContent`)).includes('Report a problem');
        await closeAll();
        return ok;
      });
      await step('action:fw-off', 'its x takes the line away for good, and says the menu has them', async () => {
        await clearToasts();
        await click('.fw-line [data-action="fw-off"]');
        const said = await toasts();
        await go('home'); await wait(1500);
        return [!(await shown()) && said.includes('any time, from the menu') && saved().settings.firstWeek.off === true, `${await shown()} / ${said}`];
      });
      await home(daysBack(2), { off: true });
      await step(null, 'day 3: the hello under the big card, once, even after the line was closed; no line beside it', async () => {
        const ok = await js(`(() => { const h = $('.fw-hello'); return !!h && h.previousElementSibling === $('#view .hero') && h.textContent.includes("Hi, I'm Yuvraj.") && h.textContent.includes('I make Shelfish.'); })()`);
        return [ok && (await shown()) === 'fw-hello' && await savedSoon((d) => d.settings.firstWeek.hello === dayKey(new Date())), await shown()];
      });
      await js(`$('.fw-hello').scrollIntoView({ block: 'center' }); 1`); await wait(300);
      await t.shot('first-week-hello');
      await js(`scrollTo(0, 0); 1`);
      await step('action:fw-done', 'Not now on the hello: gone, and nothing else that day', async () => {
        await click('.fw-hello [data-action="fw-done"]');
        await go('home'); await wait(1500);
        return [!(await shown()) && saved().settings.firstWeek.helloDone === true, await shown()];
      });
      await home(daysBack(4), { hello: daysBack(2), helloDone: true });
      await step(null, 'after the hello day: the line again', async () => [(await shown()) === 'fw-line', await shown()]);
      await home(daysBack(3), { wrote: true });
      await step(null, 'someone who already wrote never gets the hello', async () => [(await shown()) === 'fw-line', await shown()]);
      await home(daysBack(2));
      await step(null, 'the hello\'s Idea opens the idea form and puts the hello away', async () => {
        await click('.fw-hello [data-action="fw-write"][data-kind="idea"]');
        await until(`$('#report').open`);
        const ok = (await js(`$('#report').textContent`)).includes('Suggest an idea');
        await closeAll();
        return [ok && saved().settings.firstWeek.helloDone === true, ''];
      });
      await home(daysBack(2));
      await step(null, 'with no big card on Home, the line shows and the hello waits', async () => {
        // As on a fresh day 3 (drawing Home already noted today's hello).
        const which = await js(`(() => { const keep = state.data.settings.firstWeek; state.data.settings.firstWeek = {}; const r = [firstWeekWhich(false), firstWeekWhich(true)].join(','); state.data.settings.firstWeek = keep; return r; })()`);
        return [which === 'line,hello', which];
      });
      await step(null, 'the first-week answers sync like the other shared settings (the hello comes once per person)', async () => js(`shelf.setSetting('firstWeek', { off: true }).then(() => shelf.getData()).then((d) => !!d.settings.firstWeekAt)`));
      await home(daysBack(7));
      await step(null, 'after a week: no first-week card, the faces card instead', async () => [!(await shown()) && await js(`!!$('.fb-card')`), await shown()]);
      await home(daysBack(0));
      await step(null, 'a hint goes first: while one shows, no first-week card', async () => {
        await js(`state.data.settings.hints = []; hints.shown.clear(); go('home'); 1`);
        await wait(2000);
        const hint = await js(`!!document.querySelector('.tip-bubble')`);
        const card = await shown();
        await js(`document.querySelector('.tip-bubble button')?.click(); 1`);
        await wait(300);
        return [!hint || !card, `hint ${hint}, card ${card}`];
      });
      await step(null, 'the main process keeps only the four known first-week answers', async () => {
        await js(`shelf.setSetting('firstWeek', { off: 'yes', hello: 'not a day', helloDone: true, wrote: false, extra: 'x' })`);
        return savedSoon((d) => JSON.stringify(d.settings.firstWeek) === JSON.stringify({ off: false, helloDone: true, wrote: false, hello: '' }));
      });
      await t.shot('help-in-sight');
    } catch (err) {
      t.check('crashed', false, err.stack);
    }
    google.close();
    service.close();
    await t.finish();
  });
});
