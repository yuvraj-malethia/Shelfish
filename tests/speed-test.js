// Speed on a big shelf: 5,000 things (4,400 links, 500 books, 100 manga) and
// 20,000 log entries, as after years of saving or a big import. Measures how
// long the app takes to open, draw each screen and search, and its memory.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const { makeItem } = require('../src/seed');

const dir = process.env.SHELF_TEST_DIR;
const file = path.join(dir, 'shelf.json');
// Fail above these (memory varies a little between PCs: 380-405 MB measured).
// GitHub's shared machines sometimes stall for seconds, so times there get 3x.
const SLOW = process.env.CI ? 3 : 1;
const LIMITS = { open: 5000 * SLOW, screen: 1500 * SLOW, search: 400 * SLOW, memoryMB: process.platform === 'linux' ? 900 : 500 };
// Windows reports each process's own (private) memory. Linux only gives the
// total, which counts the shared Electron libraries again in every process,
// so the same app shows ~770 MB there: it gets its own limit.
{
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  const cats = ['explore', 'listen', 'read', 'watch', 'learn', 'code'];
  const ago = (n) => new Date(Date.now() - n * 3600 * 1000).toISOString();
  const statuses = ['want', 'want', 'want', 'doing', 'done', 'ref'];
  for (let i = 0; i < 4400; i++) {
    d.items.push(makeItem({
      title: `Saved link number ${i} about ${['maps', 'music', 'history', 'space', 'cooking', 'design'][i % 6]}`,
      url: `https://example.com/page/${i}`, category: cats[i % cats.length], time: ['quick', 'medium', 'long'][i % 3],
      status: statuses[i % statuses.length], tags: [`tag${i % 40}`], createdAt: ago(i), fetchedAt: ago(i),
    }));
  }
  const cover = d.items.find((it) => it.kind === 'book' && it.image).image; // a sample cover file
  for (let i = 0; i < 600; i++) {
    const manga = i >= 500;
    d.items.push(makeItem({
      title: `${manga ? 'Manga' : 'Book'} ${i}`, author: `Author ${i % 90}`, category: 'read', time: 'long',
      kind: manga ? 'manga' : 'book', unit: manga ? 'chapter' : 'page', total: 300 + (i % 200), at: i % 3 ? 0 : 50,
      status: ['want', 'owned', 'done', 'done'][i % 4], doneAt: i % 4 >= 2 ? ago(i * 20) : null, rating: i % 6,
      image: cover, size: i % 5 ? null : { h: 20, w: 13, d: 2 + (i % 4) }, createdAt: ago(i), fetchedAt: ago(i),
    }));
  }
  for (let i = 0; i < 20000; i++) d.log.push({ at: ago(i % 4000), type: i % 3 ? 'open' : 'progress', itemId: d.items[i % d.items.length].id, value: i % 300, delta: 3, unit: 'page' });
  d.settings.backup = { ...d.settings.backup, folder: '' }; // no backup copy during the timing
  fs.writeFileSync(file, JSON.stringify(d));
}
app.setPath('userData', dir);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('js-flags', '--expose-gc'); // to measure memory after a clean-up
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };
const started = Date.now();

require(path.join(__dirname, '..', 'src', 'main.js'));

let done = false;
app.on('browser-window-created', (_e, win) => {
  if (done) return;
  done = true;
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    // Time one step in the page, after it has drawn (two animation frames).
    const time = (code) => js(`(async () => {
      const t = performance.now();
      ${code};
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return Math.round(performance.now() - t);
    })()`);
    try {
      await js(`new Promise((r) => { const go = () => (state.data && document.querySelector('main, #app, .view') ? r() : setTimeout(go, 20)); go(); })`);
      const open = Date.now() - started;
      check(`opens with 5,000 things in ${open} ms`, open < LIMITS.open, `(limit ${LIMITS.open})`);
      check('all of them are there', (await js(`state.data.items.length`)) > 5000);
      for (const [name, code] of [
        ['Home', `go('home')`],
        ['Another card', `drawNext()`],
        ['Reading', `go('reading'); state.readingTab = 'reading'; render()`],
        ['Library by year', `state.readingTab = 'library'; setLibrary('libraryLook', 'years')`],
        ['Library spines', `setLibrary('libraryLook', 'spines')`],
        ['Shelf, all', `go('shelf'); showCategory('all'); render()`],
        ['Shelf, one category', `showCategory('explore'); render()`],
        ['Log', `go('log')`],
      ]) {
        const ms = await time(code);
        check(`${name} draws in ${ms} ms`, ms < LIMITS.screen, `(limit ${LIMITS.screen})`);
      }
      await js(`go('shelf'); showCategory('all'); render(); 1`);
      const search = await time(`const box = document.querySelector('input[type="search"], #search, .search input'); box.value = 'space'; box.dispatchEvent(new Event('input', { bubbles: true }))`);
      check(`search answers in ${search} ms`, search < LIMITS.search, `(limit ${LIMITS.search})`);
      // ...and finds exactly the things not done with "space" in them (every sixth link of the 4,400).
      const found = await js(`document.querySelector('#match-count').textContent`);
      const want = await js(`state.data.items.filter((i) => visible(i) && (i.status === 'want' || i.status === 'doing') && /space/i.test(i.title)).length`);
      check('search finds the right ones', found === `${want} matches` && want > 400, `(${found})`);
      await js(`{ const box = document.querySelector('#search'); box.value = 'space history'; box.dispatchEvent(new Event('input', { bubbles: true })); } 1`);
      check('two words must both match', (await js(`document.querySelector('#match-count').textContent`)) === '0 matches');
      await js(`{ const box = document.querySelector('#search'); box.value = ''; box.dispatchEvent(new Event('input', { bubbles: true })); } 1`);
      const save = await time(`await updateItem(state.data.items[10].id, { status: 'done' })`);
      check(`marking one done saves in ${save} ms`, save < LIMITS.screen, `(limit ${LIMITS.screen})`);
      // Memory once things settle: after a clean-up, as it would be a moment later.
      await js(`gc(); new Promise((r) => setTimeout(r, 1500))`);
      const metrics = app.getAppMetrics();
      const each = metrics.map((m) => `${m.type} ${Math.round((m.memory.privateBytes || m.memory.workingSetSize) / 1024)} MB`).join(', ');
      const mb = Math.round(metrics.reduce((sum, m) => sum + (m.memory.privateBytes || m.memory.workingSetSize), 0) / 1024);
      check(`uses ${mb} MB of memory in all`, mb < LIMITS.memoryMB, `(limit ${LIMITS.memoryMB}: ${each})`);
      check('the file on disk is', true, `${Math.round(fs.statSync(file).size / 1024)} KB`);
    } catch (err) {
      fail++;
      console.log('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
  });
});
