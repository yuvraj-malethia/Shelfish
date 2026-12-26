// Development check: starts Shelf with a throwaway data folder (your real
// shelf is never touched), walks through every screen, saves screenshots in
// ./shots and prints any errors from the page. Run with: npm run shots
// Set SHELF_DATA_FROM to a shelf.json to start from a copy of it (tests upgrades).
const { app, nativeTheme } = require('electron');
const fs = require('fs');
const path = require('path');

const out = path.join(__dirname, '..', 'shots');
fs.mkdirSync(out, { recursive: true });
// Inside <Temp>/shelfish-tests like the tests' folders (tests/lib/temp.js); it goes
// at a later run once it is a day old (Windows locks it while Shelfish runs).
const temp = require('../tests/lib/temp');
const run = temp.newRun('shots-');
const dataDir = temp.folder(run, 'shelf-');
if (process.env.SHELF_DATA_FROM) fs.copyFileSync(process.env.SHELF_DATA_FROM, path.join(dataDir, 'shelf.json'));
app.setPath('userData', dataDir);
// An empty AppData too: with the real one, a new shelf copies your old Shelf
// Bookmark shelf in (main.js moveOldShelf), and a copy of it would sit in Temp.
app.setPath('appData', temp.folder(run, 'appdata-'));
process.env.SHELF_BACKUP_DIR = dataDir; // the automatic backup goes to the throwaway folder too
// Keep painting even when other windows cover this one, so screenshots aren't stale.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
require('../src/main.js');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

app.on('browser-window-created', (_event, win) => {
  win.webContents.on('console-message', (e) => {
    if (e.level === 'error' || e.level === 'warning') console.log(`[page ${e.level}] ${e.message}`);
  });
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    const shot = async (name) => {
      await wait(600);
      fs.writeFileSync(path.join(out, `${name}.png`), (await win.webContents.capturePage()).toPNG());
      console.log('shot', name);
    };
    try {
      nativeTheme.themeSource = 'light';
      await wait(7000); // previews load in the background
      console.log('data:', await js(`JSON.stringify({ items: state.data.items.length, cats: state.data.categories.map((c) => c.id + (c.home ? '' : '(shelf)')).join(' ') })`));
      await shot('01-home');

      // Some progress so every screen has something to show.
      await js(`(async () => {
        const by = (t) => state.data.items.find((i) => i.title === t).id;
        await updateItem(by('In Our Time'), { status: 'doing', progress: 'episode 12' });
        await updateItem(by('Project Gutenberg'), { status: 'doing', progress: 'Frankenstein ch 4' });
        await updateItem(by('99% Invisible'), { status: 'done', rating: 4, takeaway: 'Every boring object was designed by someone on purpose.' });
        await updateItem(by('same.energy'), { status: 'done', rating: 3 });
        await shelf.saveItem({ title: 'Vagabond', category: 'read', time: 'long', status: 'doing', progress: 'vol 3 ch 21', note: 'Manga about Musashi. People say the art is unreal.', tags: 'manga' });
        state.data = await shelf.getData();
        render();
      })()`);
      await shot('02-home-progress');
      await js('drawNext()');
      await shot('03-home-another');
      await js('window.scrollTo(0, 760)');
      await shot('04-home-rows');
      await js(`window.scrollTo(0, 0); state.time = 'quick'; drawNext()`);
      await shot('05-home-quick');
      await js(`go('shelf')`);
      await shot('06-shelf');
      const box = await js(`(() => { const r = document.querySelectorAll('#grid .tile')[1].getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 3) }; })()`);
      win.webContents.sendInputEvent({ type: 'mouseMove', x: box.x, y: box.y });
      await shot('06b-shelf-hover');
      win.webContents.sendInputEvent({ type: 'mouseMove', x: 5, y: 5 });
      await js(`state.filter = { category: 'design', status: 'all', query: '' }; render()`);
      await wait(2500);
      await shot('07-shelf-webdesign');
      await js(`state.filter = { category: 'all', status: 'all', query: '' }; go('log')`);
      await shot('08-log');
      await js(`go('home').then(() => openEditor(null, { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }))`);
      await wait(3500);
      await shot('09-editor-new');
      await js(`$('.sheet-body').scrollTop = 9999`);
      await shot('09b-editor-scrolled');
      await js(`$('#editor').close(); openEditor(state.data.items.find((i) => i.file === 'web-design-guide.pdf'))`);
      await shot('10-editor-pdf');
      // Same path as dropping a file on the window.
      const sample = path.join(__dirname, '..', 'build', 'art-src', 'watch-2.png');
      await js(`$('#editor').close(); shelf.addFile(${JSON.stringify(sample)}).then(addFromFile)`);
      await shot('10b-editor-dropped-file');
      await js(`saveEditor().then(() => go('shelf'))`);
      await shot('10c-shelf-with-file');
      await js(`openCategories()`);
      await shot('11-categories');
      await js(`$('#categories').close(); toggleMenu($('[data-action="menu"]'))`);
      await shot('12-menu');
      await js(`closeMenu(); $('#drop-hint').hidden = false`);
      await shot('13-drop');
      await js(`$('#drop-hint').hidden = true`);

      // Reading: paste a list, move forward, find a cover.
      await js(`go('reading')`);
      await shot('18-reading-empty');
      await js(`openBulk(); $('#bulk-text').value = 'Berserk - 120\\nVagabond ch 180 / 327\\nAtomic Habits p. 45 / 320\\nDune\\nOne Piece 1090';
        $('#bulk-text').dispatchEvent(new Event('input', { bubbles: true }))`);
      await shot('19-bulk');
      await js(`$('#bulk-save').click()`);
      await wait(30000); // covers arrive one by one (Open Library can take 10+ seconds each)
      await js(`(() => { const card = [...document.querySelectorAll('.book')].find((b) => b.textContent.includes('Vagabond')); card.querySelector('[data-dir="1"]').click(); })()`);
      await wait(800);
      console.log('Vagabond now at:', await js(`state.data.items.find((i) => i.title === 'Vagabond').at`),
        '| progress log entries:', await js(`state.data.log.filter((e) => e.type === 'progress').length`));
      await shot('20-reading');
      await js(`openEditor(state.data.items.find((i) => i.title === 'Berserk')); $('[data-ed="find-cover"]').click()`);
      await wait(3500);
      await js(`$('.sheet-body').scrollTop = 520`);
      await shot('21-editor-reading');
      await js(`$('#editor').close(); go('home').then(() => window.scrollTo(0, 760))`);
      await shot('22-home-keep-going');

      nativeTheme.themeSource = 'dark';
      await js(`go('home')`);
      await shot('14-dark-home');
      await js(`go('shelf')`);
      await shot('15-dark-shelf');
      await js(`go('log')`);
      await shot('16-dark-log');
      await js(`go('reading')`);
      await shot('16b-dark-reading');

      nativeTheme.themeSource = 'light';
      win.setSize(820, 780);
      await js(`go('home')`);
      await shot('17-narrow-home');
      console.log('files:', fs.readdirSync(path.join(dataDir, 'files')).join(', '));
    } catch (err) {
      console.error('check failed:', err);
    }
    app.quit();
  });
});
