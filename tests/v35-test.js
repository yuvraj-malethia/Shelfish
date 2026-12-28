// 3.5.0: Shelfish for Android (Home card + Settings, from the website's news
// file), About's Privacy policy / Open-source licences / Email, the Log's note
// slip near the end of the day, and Home's book cover in a narrow window.
// Real clicks on a copy of the shelf. The news file comes from a small server
// here (never the real website).
const http = require('http');
const { execFileSync } = require('child_process');
const path = require('path');
const { cleanNews } = require('../src/news');

// A made-up QR code (21x21 of 0s and 1s): only its shape is checked.
const QR = Array.from({ length: 21 }, (_, y) => Array.from({ length: 21 }, (_, x) => ((x * 7 + y * 3) % 5 < 2 ? '1' : '0')).join(''));
let news = { android: null };
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(news));
}).listen(0, '127.0.0.1');

const local = (daysAgo, h, m) => { const d = new Date(); d.setDate(d.getDate() - daysAgo); d.setHours(h, m, 0, 0); return d; };
const DAY = local(2, 0, 0);
const at = (h, m) => { const x = new Date(DAY); x.setHours(h, m, 0, 0); return x.toISOString(); };
const base = { notes: [], characters: [], tags: [], time: 'quick', createdAt: local(40, 9, 0).toISOString(), updatedAt: local(40, 9, 0).toISOString() };

server.on('listening', () => {
  process.env.SHELF_NEWS_URL = `http://127.0.0.1:${server.address().port}/news.json`;
  process.env.SHELF_NEWS_DELAY = '800';
  const { start } = require('./lib/kit');
  start('v35', {
    prepare(data) {
      data.items.unshift(
        { ...base, id: 'v35-book', title: 'Late Night Book', kind: 'book', unit: 'page', at: 40, total: 300, status: 'doing', category: 'learn', url: '' },
        { ...base, id: 'v35-link', title: 'Late Link', url: 'https://example.test/late', category: 'explore', status: 'want' },
      );
      data.items.find((i) => i.id === 'v35-book').notes = [{ id: 'v35-note', at: at(23, 20), kind: 'quote', text: 'A quote written late at night, long enough to need a few lines.', where: 'p. 40', photo: '' }];
      data.log.push(
        { at: at(23, 20), type: 'progress', itemId: 'v35-book', value: 40, delta: 12, unit: 'page' },
        { at: at(23, 20), type: 'note', itemId: 'v35-book' },
        { at: at(23, 50), type: 'open', itemId: 'v35-link' },
      );
      data.log.sort((a, b) => a.at.localeCompare(b.at));
      delete data.settings.androidCard;
      delete data.settings.news;
    },
  }).then(async (t) => {
    const { js, click, step, until, go, wait, settingsPart, saved, closeDialogs } = t;
    const card = () => js(`(() => { const c = document.querySelector('.fw-hello.android'); return c ? c.textContent.replace(/\\s+/g, ' ').trim() : ''; })()`);
    try {
      await step(null, 'news.js lets only a Google Play address for an app, a date and a square QR through', async () => {
        const good = cleanNews({ android: { url: 'https://play.google.com/store/apps/details?id=app.shelfish', freeUntil: '2027-07-01', qr: QR } });
        const bad = [
          cleanNews({ android: { url: 'https://evil.example/play.google.com/store/apps/details?id=x' } }),
          cleanNews({ android: { url: 'javascript:alert(1)' } }),
          cleanNews({ android: { url: 'https://play.google.com/store/apps/details?id=app.shelfish&x=<b>' } }),
        ];
        const badQr = cleanNews({ android: { url: 'https://play.google.com/store/apps/details?id=app.shelfish', freeUntil: 'soon', qr: ['012'] } }).android;
        return [good.android && good.android.qr.length === 21 && bad.every((b) => b.android === null) && badQr.qr === null && badQr.freeUntil === '', JSON.stringify(badQr)];
      });

      await go('home');
      await step(null, 'before launch: Home has the "coming soon" card with a visible x', async () => {
        await until(`!!document.querySelector('.fw-hello.android')`);
        const words = await card();
        const x = await js(`(() => { const b = document.querySelector('.fw-hello.android [data-action="android-close"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { w: r.width, h: r.height, shown: getComputedStyle(b).visibility === 'visible' && getComputedStyle(b).opacity === '1' }; })()`);
        return [/coming soon/i.test(words) && /free for life/i.test(words) && x && x.w >= 28 && x.shown, { words, x }];
      });

      await step('action:android-close', 'its x closes it, and it stays closed after a redraw', async () => {
        await click('.fw-hello.android [data-action="android-close"]');
        await until(`!document.querySelector('.fw-hello.android')`);
        await go('shelf');
        await go('home');
        await wait(300);
        const data = await saved();
        return [!(await card()) && data.settings.androidCard && data.settings.androidCard.soon === true, data.settings.androidCard];
      });

      await step('menu:phone', 'Settings, On your phone: coming soon, with the promise', async () => {
        await settingsPart('phone');
        const words = await js(`document.querySelector('#settings .phone-part')?.textContent.replace(/\\s+/g, ' ').trim() || ''`);
        await closeDialogs();
        return [/coming soon/i.test(words) && /first 6 months/.test(words) && !/Google Play/.test(words), words];
      });

      await step(null, 'launch day: the news file brings the Play address; the card comes back once, with the QR code', async () => {
        news = { android: { url: 'https://play.google.com/store/apps/details?id=app.shelfish', freeUntil: '2099-07-01', qr: QR } };
        await until(`!!(state.data.settings.news && state.data.settings.news.android)`, 8000);
        await go('shelf');
        await go('home');
        await until(`!!document.querySelector('.fw-hello.android')`);
        const words = await card();
        const qr = await js(`(() => { const q = document.querySelector('.fw-hello.android svg.qr'); if (!q) return null; const r = q.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; })()`);
        return [/on Android/.test(words) && /free for life/.test(words) && qr && qr.w === qr.h && qr.w >= 100, { words, qr }];
      });

      await step('action:android-open', 'Open in Google Play opens exactly that address in the browser', async () => {
        t.calls.external.length = 0;
        await click('.fw-hello.android [data-action="android-open"]');
        await wait(400);
        return [t.calls.external.length === 1 && t.calls.external[0] === 'https://play.google.com/store/apps/details?id=app.shelfish', t.calls.external];
      });

      await step(null, 'Settings shows the QR code and the button after launch', async () => {
        await settingsPart('phone');
        const ok = await js(`!!document.querySelector('#settings .phone-part svg.qr') && !!document.querySelector('#settings .phone-part [data-action="android-open"]')`);
        await closeDialogs();
        await wait(300);
        await click('.fw-hello.android [data-action="android-close"]');
        await until(`!document.querySelector('.fw-hello.android')`);
        const data = await saved();
        return [ok && data.settings.androidCard.launch === true, data.settings.androidCard];
      });

      // About: Privacy policy, Open-source licences, Email.
      await step('about:privacy', 'About, Privacy policy: the same text as the website, inside About', async () => {
        await js(`openAbout()`);
        await until(`$('#about').open && !!$('#about [data-about="privacy"]')`);
        await click('#about [data-about="privacy"]');
        await until(`!!$('#about .legal-text')`);
        const words = await js(`$('#about .legal-text').textContent`);
        return [/Anonymous counts/.test(words) && /shelfish\.contact@gmail\.com/.test(words) && !(await js(`!!$('#about .about-state')`)), words.length];
      });

      await step(null, 'a link inside the policy opens in the browser; the window never leaves Shelfish', async () => {
        t.calls.external.length = 0;
        const before = await js(`location.href`);
        await click('#about .legal-text a[href^="https://"]');
        await wait(400);
        return [t.calls.external.length === 1 && (await js(`location.href`)) === before, t.calls.external];
      });

      await step('about:back', 'Back returns to About', async () => {
        await click('#about [data-about="back"]');
        await until(`!!$('#about .about-state')`);
        return true;
      });

      await step('about:licences', 'Open-source licences: every part, and a licence opens when clicked', async () => {
        await click('#about [data-about="licences"]');
        await until(`!!$('#about .lic')`);
        const names = await js(`[...document.querySelectorAll('#about .lic b')].map((b) => b.textContent)`);
        await click('#about details.lic summary');
        const open = await js(`document.querySelector('#about details.lic').open && document.querySelector('#about details.lic pre').textContent.length > 200`);
        return [['Electron', 'Archivo', 'Outfit', 'Phosphor Icons', 'Chromium'].every((n) => names.includes(n)) && open, names];
      });

      await step('about:chromium', 'Chromium\'s licences: the file is shown in its folder (nothing opens)', async () => {
        t.calls.showItem.length = 0;
        t.calls.openPath.length = 0;
        await click('#about [data-about="chromium"]');
        await wait(400);
        return [t.calls.openPath.length === 0 && t.calls.showItem.every((p) => /LICENSES\.chromium\.html$/.test(p)), t.calls.showItem];
      });

      await step('about:email', 'Email copies the contact address and says so', async () => {
        t.calls.clipboardWrites.length = 0;
        await click('#about [data-about="email"]');
        await wait(400);
        const toast = await js(`[...document.querySelectorAll('.toast')].map((x) => x.textContent).join(' ')`);
        return [t.calls.clipboardWrites.at(-1) === 'shelfish.contact@gmail.com' && /Copied/.test(toast), toast];
      });

      await step('about:close', 'Done closes About', async () => {
        await click('#about [data-about="close"]');
        await until(`!$('#about').open`);
        return true;
      });

      await step(null, 'legal.js matches docs/privacy.html and the packages (npm run legal)', async () => {
        try {
          execFileSync(process.execPath.includes('electron') ? 'node' : process.execPath, [path.join(__dirname, '..', 'scripts', 'make-legal.js'), '--check'], { stdio: 'pipe' });
          return true;
        } catch (err) {
          return [false, String(err.stdout || err.message)];
        }
      });

      // The Log: a note near midnight is never covered and never cut off.
      await go('log');
      await step(null, 'a late note hangs to the left, readable, and nothing covers it', async () => {
        const key = `${DAY.getFullYear()}-${String(DAY.getMonth() + 1).padStart(2, '0')}-${String(DAY.getDate()).padStart(2, '0')}`;
        await click(`.heat-grid i[data-day="${key}"]`);
        await until(`!!document.querySelector('.dl-slip')`);
        await wait(300);
        const r = await js(`(() => {
          const slip = document.querySelector('.dl-slip');
          const s = slip.getBoundingClientRect();
          const box = slip.closest('.day-line, .dayline, .dl-scroll') || document.querySelector('#log-day');
          const b = box.getBoundingClientRect();
          const hit = [...document.querySelectorAll('.dl-thing, .dl-label')].filter((el) => !slip.contains(el) && !el.closest('.dl-peg')?.contains(slip)).some((el) => {
            const e = el.getBoundingClientRect();
            return e.right > s.left + 2 && e.left < s.right - 2 && e.bottom > s.top + 2 && e.top < s.bottom - 2;
          });
          return { left: slip.classList.contains('left'), inside: s.left >= b.left - 1 && s.right <= b.right + 1, hit, clipped: slip.scrollHeight > slip.clientHeight + 40 };
        })()`);
        return [r.inside && !r.hit, r];
      });

      // Home in a narrow window: the book cover keeps its shape.
      await step(null, 'a narrow window: the big card\'s book cover is whole, not zoomed', async () => {
        t.win.setContentSize(780, 820);
        await wait(500);
        await go('home');
        // The big card is dealt at random: deal until it's a book with a cover.
        for (let i = 0; i < 40 && !(await js(`!!document.querySelector('.poster-pic .cover.bookcover img')`)); i += 1) {
          await js(`drawNext()`);
          await wait(150);
        }
        await until(`(() => { const i = document.querySelector('.poster-pic .cover.bookcover img'); return !!i && i.complete && i.naturalWidth > 0; })()`);
        await wait(400);
        const r = await js(`(() => {
          const img = document.querySelector('.poster-pic .cover.bookcover img');
          const b = img.getBoundingClientRect();
          return { fit: getComputedStyle(img).objectFit, ratio: b.width / b.height, real: img.naturalWidth / img.naturalHeight, sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth };
        })()`);
        t.win.setContentSize(1280, 860);
        const sameShape = r.fit === 'contain' || Math.abs(r.ratio - r.real) < 0.05;
        return [sameShape && !r.sideways, r];
      });
    } finally {
      server.close();
      await t.finish();
    }
  });
});
