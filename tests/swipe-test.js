// Touchpad swipes and the Left/Right arrow keys move between page flags
// (Shelf categories, Books tabs): one swipe = one tab, at once; its glide
// never adds a second; up/down scrolling and typing are left alone.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const dir = process.env.SHELF_TEST_DIR;
const file = path.join(dir, 'shelf.json');
{ const d = JSON.parse(fs.readFileSync(file, 'utf8')); d.settings.welcome = false; fs.writeFileSync(file, JSON.stringify(d)); }
app.setPath('userData', dir);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };
require(path.join(__dirname, '..', 'src', 'main.js'));
app.on('browser-window-created', (_e, win) => {
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    const errors = [];
    win.webContents.on('console-message', (e) => { if (e.level === 'error') errors.push(e.message); });
    const wheel = (dx, dy = 0) => win.webContents.sendInputEvent({ type: 'mouseWheel', x: 640, y: 500, deltaX: -dx, deltaY: -dy, canScroll: true, hasPreciseScrollingDeltas: true });
    // A swipe with its glide: `n` events of `dx`, then a long fading tail.
    const swipeBy = async (dx, n = 10) => {
      for (let i = 0; i < n; i++) { wheel(dx); await wait(16); }
      for (let v = Math.abs(dx); v > 1; v *= 0.85) { wheel(Math.sign(dx) * v); await wait(16); }
      await wait(260);
    };
    const key = async (k) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode: k }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: k }); await wait(250); };
    const open = () => js(`document.querySelector('#view .flag.on')?.dataset.tab`);
    try {
      await wait(1500);
      win.setSize(1280, 820);
      for (const [view, label] of [['shelf', 'Shelf'], ['reading', 'Books']]) {
        await js(`go('${view}'); 1`);
        await wait(500);
        const tabs = await js(`[...document.querySelectorAll('#view .flags .flag[data-tab]')].map(f => f.dataset.tab)`);
        await js(`document.querySelector('#view .flag[data-tab="${tabs[0]}"]').click(); document.activeElement.blur(); 1`);
        await wait(300);

        // Fast: the tab changes during the swipe, not after it.
        const t0 = Date.now();
        wheel(30); await wait(16); wheel(30);
        let ms = -1;
        for (let i = 0; i < 30; i++) { if ((await open()) === tabs[1]) { ms = Date.now() - t0; break; } await wait(5); }
        check(`${label}: a swipe opens the next tab at once`, ms >= 0 && ms < 200, `${ms} ms`);
        for (let v = 30; v > 1; v *= 0.85) { wheel(v); await wait(16); } // its glide
        await wait(260);
        check(`${label}: the glide after it doesn't open another`, (await open()) === tabs[1], await open());

        // Swipe, and swipe again while its glide is still going (fingers down
        // again = a short pause): both work, no waiting.
        await swipeBy(-30);
        check(`${label}: a swipe left goes back one`, (await open()) === tabs[0], await open());
        for (let i = 0; i < 4; i++) { wheel(30); await wait(16); }
        for (let v = 30; v > 12; v *= 0.85) { wheel(v); await wait(16); } // glide, cut short
        await wait(150); // fingers down again
        const t1 = Date.now();
        for (let i = 0; i < 4; i++) { wheel(30); await wait(16); }
        check(`${label}: a second swipe right after the first works at once`, (await open()) === (tabs[2] || tabs[1]), `${await open()} after ${Date.now() - t1} ms`);
        for (let v = 30; v > 1; v *= 0.85) { wheel(v); await wait(16); }
        await wait(200);
        // A big tab keeping the window busy while the glide goes on: still one step.
        await js(`document.querySelector('#view .flag[data-tab="${tabs[0]}"]').click(); 1`);
        await wait(300);
        await js(`window.__real = window.__real || stepFlag; window.stepFlag = (d) => { const r = window.__real(d); const end = performance.now() + 300; while (performance.now() < end) {} return r; }; 1`);
        for (let i = 0; i < 4; i++) { wheel(30); await wait(16); }
        for (let v = 30; v > 1; v *= 0.9) { wheel(v); await wait(16); }
        await wait(400);
        await js(`window.stepFlag = window.__real; 1`);
        check(`${label}: a busy moment during the glide never adds a second step`, (await open()) === tabs[1], await open());
        await js(`document.querySelector('#view .flag[data-tab="${tabs[0]}"]').click(); 1`);
        await wait(300);
        await swipeBy(-30);
        check(`${label}: past the first tab nothing happens`, (await open()) === tabs[0], await open());
        await swipeBy(40, 20);
        check(`${label}: a long, strong swipe still moves only one`, (await open()) === tabs[1], await open());

        await key('Right');
        check(`${label}: the Right arrow opens the next tab`, (await open()) === (tabs[2] || tabs[1]), await open());
        await key('Left'); await key('Left');
        check(`${label}: the Left arrow goes back`, (await open()) === tabs[0], await open());

        const before = await js('window.scrollY');
        for (let i = 0; i < 8; i++) { wheel(2, 60); await wait(16); }
        await wait(300);
        check(`${label}: up and down still scroll, the tab stays`, (await open()) === tabs[0] && (await js('window.scrollY')) > before, `${before} -> ${await js('window.scrollY')}`);
        await js('window.scrollTo(0, 0); 1');
      }
      // A card whose picture is a small logo: once seen, a redrawn tab draws it
      // as a logo at once (it used to flash big, then shrink: a flicker).
      await js(`go('shelf'); 1`); await wait(400);
      const logoId = await js(`(() => {
        const c = document.createElement('canvas'); c.width = c.height = 64;
        const g = c.getContext('2d'); g.fillStyle = '#3a7'; g.fillRect(0, 0, 64, 64);
        const it = state.data.items.find((x) => !x.kind && x.status !== 'done');
        it.image = c.toDataURL('image/png');
        document.querySelector('#view .flag[data-tab="all"]').click();
        return it.id;
      })()`);
      await wait(800);
      check('a small logo picture is drawn as a logo', await js(`!!document.querySelector('.card [data-cover="${logoId}"]')?.parentElement.classList.contains('is-logo')`));
      const sameFrame = await js(`(() => {
        document.querySelector('#view .flag[data-tab="all"]').click();
        const img = document.querySelector('.card [data-cover="${logoId}"]');
        return img ? img.parentElement.classList.contains('is-logo') && !img.hasAttribute('loading') : 'no card';
      })()`);
      check('drawn again: already a logo the moment it appears, no flash', sameFrame === true, String(sameFrame));

      // A real Windows touchpad, recorded: 46 swipes left and right, many
      // straight after each other (only 17-70 ms apart). Replayed at its own
      // timing (long breaks cut to 1 s): every swipe is one step, no more.
      const rec = require('fs').readFileSync(require('path').join(__dirname, 'fixtures', 'touchpad-swipes.txt'), 'utf8').trim();
      await js(`go('shelf'); 1`); await wait(400);
      const counted = await js(`(async () => {
        const rows = ${JSON.stringify(rec)}.split('\\n').map((l) => l.split(' ').map(Number));
        let n = 0; const real = window.stepFlag;
        window.stepFlag = () => { n += 1; return true; };
        const target = document.querySelector('#view .tabsheet') || document.querySelector('#view');
        let clock = performance.now(); let prev = rows[0][0];
        for (const [t, dx, dy] of rows) {
          clock += Math.min(1000, t - prev); prev = t;
          while (performance.now() < clock) await new Promise((r) => setTimeout(r, Math.max(0, clock - performance.now() - 2)));
          target.dispatchEvent(new WheelEvent('wheel', { deltaX: dx, deltaY: dy, bubbles: true, cancelable: true }));
        }
        window.stepFlag = real;
        return n;
      })()`);
      check('a recorded real touchpad: 46 swipes give 43 to 46 steps (one each)', counted >= 43 && counted <= 46, counted);

      // Typing: the arrows move the caret, never the tab.
      await js(`go('shelf'); 1`); await wait(400);
      const tab = await open();
      await js(`const s = document.querySelector('#search'); s.focus(); s.value = 'abc'; 1`);
      await key('Left');
      check('typing in the search box: Left moves the caret, the tab stays', (await open()) === tab && (await js(`document.querySelector('#search').selectionStart`)) === 2);
      check('no script errors', !errors.length, errors.join(' | '));
    } catch (err) { check('test ran', false, err.stack); }
    console.log(`${pass} passed, ${fail} failed`);
    app.exit(fail ? 1 : 0);
  });
});
