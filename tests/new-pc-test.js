// A new PC or another Windows account, the cases behind "the welcome didn't
// show": a shelf an older version made there but nobody used must still get
// the welcome; a shelf someone uses (here: a copy of yours) never does.
// Also: the examples are neutral (no personal links or PDF) and "Remove the
// examples" in the menu takes only them away, with Undo.
// Runs in its own empty folders; the copy of your shelf from tests/run.js is
// only read once to check it would not get the welcome.
const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const copy = JSON.parse(fs.readFileSync(path.join(process.env.SHELF_TEST_DIR, 'shelf.json'), 'utf8'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-oldseed-'));
const appData = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-appdata-'));
const file = path.join(dir, 'shelf.json');

const seed = require(path.join(__dirname, '..', 'src', 'seed.js'));
const yourShelfWouldGetWelcome = seed.isUntouched({ items: copy.items || [], log: copy.log || [] });

// What 2.2.0 wrote on a new account: the old reel links and the web design
// toolbox, welcome false (that version had no welcome), nothing opened.
const old = seed.makeSeed();
old.items = [
  seed.makeItem({ title: 'Project Gutenberg', url: 'https://www.gutenberg.org/', category: 'read' }),
  seed.makeItem({ title: 'Godly', url: 'https://godly.design', category: 'design' }),
  seed.makeItem({ title: 'Web Design Reference Guide', file: seed.OLD_GUIDE_FILE }),
];
old.settings.welcome = false;
delete old.settings.welcomeSeen;
fs.writeFileSync(file, JSON.stringify(old));

app.setPath('appData', appData);
app.setPath('userData', dir);
process.env.SHELF_BACKUP_DIR = dir;
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };
const saved = () => JSON.parse(fs.readFileSync(file, 'utf8'));

require(path.join(__dirname, '..', 'src', 'main.js'));

let done = false;
app.on('browser-window-created', (_e, win) => {
  if (done) return;
  done = true;
  const errors = [];
  win.webContents.on('console-message', (e) => { if (e.level === 'error' && !/net::|Failed to load resource/.test(e.message)) errors.push(e.message); });
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    try {
      await wait(2500);
      check('your own shelf would never get the welcome', !yourShelfWouldGetWelcome);
      check('an unused shelf from an older version gets the welcome', await js(`$('#welcome').open`));
      // Through every card to the last one.
      await js(`for (let n = 0; n < 20 && document.querySelector('[data-wel="next"]'); n++) document.querySelector('[data-wel="next"]').click(); 1`);
      await js(`document.querySelector('[data-wel="keep"]').click()`);
      await wait(600);
      check('answering it is remembered (welcomeSeen)', saved().settings.welcomeSeen === true && saved().settings.welcome === false);

      // The examples a brand-new shelf gets now.
      const fresh = seed.makeSeed();
      const urls = fresh.items.map((item) => item.url).join(' ');
      check('new examples are all marked as examples', fresh.items.length > 5 && fresh.items.every((item) => item.example));
      check('no personal links, no PDF, no Web design category',
        !/godly|mobbin|taste|21st|npmjs|nodejs/i.test(urls) && !fresh.items.some((item) => item.file) && !fresh.categories.some((c) => c.id === 'design'));
      check('one example book, for Reading and the Library', fresh.items.filter((item) => item.kind === 'book').length === 1);

      // "Remove the examples" from the menu, with Undo; your own things stay.
      const mine = await js(`shelf.saveItem({ title: 'My own link', url: 'https://example.org/mine', category: 'explore' }).then((it) => { upsertItem(it); return it.id; })`);
      await js(`toggleMenu(document.querySelector('[data-action="menu"]'))`);
      check('the menu offers Remove the examples', await js(`!!document.querySelector('#menu [data-menu="examples"]')`));
      await js(`document.querySelector('#menu [data-menu="examples"]').click()`);
      await wait(600);
      check('the examples go, your own link stays', saved().items.length === 1 && saved().items[0].id === mine);
      await js(`document.querySelector('.toast button').click()`);
      await wait(600);
      check('Undo brings them back', saved().items.length === 4);
      await js(`toggleMenu(document.querySelector('[data-action="menu"]'))`);
      await js(`document.querySelector('#menu [data-menu="examples"]').click()`);
      await wait(600);
      await js(`toggleMenu(document.querySelector('[data-action="menu"]'))`);
      check('with no examples left, the menu stops offering it', await js(`!document.querySelector('#menu [data-menu="examples"]')`));
      await js(`closeMenu()`);

      // An empty shelf shows the ways to add something.
      await js(`state.data.items = []; go('home')`);
      await wait(400);
      check('an empty Home shows how to start', await js(`!!document.querySelector('.poster.empty .first-steps') && !!document.querySelector('.poster.empty [data-action="add-book"]')`));
      check('no script errors', errors.length === 0, errors.join(' | '));
    } catch (err) {
      fail++;
      console.log('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
  });
});
