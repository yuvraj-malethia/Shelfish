// Languages: Shelfish follows the system's language when it has it, the ...
// menu's Language row picks one (or "Same as Windows/Linux" again), the page reloads
// in it, a sentence not translated yet stays English, and the dock's labels
// stay on one line with longer words. A made-up Spanish file is used
// (SHELF_LOCALES_DIR), with the system said to be Spanish (SHELF_SYSTEM_LANG).
const fs = require('fs');
const os = require('os');
const path = require('path');
const SYSTEM = process.platform === 'linux' ? 'Linux' : 'Windows'; // the app names the system it runs on

const locales = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-locales-'));
process.on('exit', () => fs.rmSync(locales, { recursive: true, force: true }));
fs.copyFileSync(path.join(__dirname, '..', 'src', 'locales', 'en.json'), path.join(locales, 'en.json'));
// A few words only: everything else must fall back to English.
fs.writeFileSync(path.join(locales, 'es.json'), JSON.stringify({
  language: { name: 'Español', auto: 'Igual que {system} ({name})' },
  dock: { home: 'Inicio', reading: 'Libros', shelf: 'Estantería de cosas', log: 'Registro diario' },
  menu: { language: 'Idioma: {name}' },
}));
process.env.SHELF_LOCALES_DIR = locales;
process.env.SHELF_SYSTEM_LANG = 'es-ES';

const { start, wait } = require('./lib/kit');

start('language', { size: [1180, 800] }).then(async (k) => {
  const { js, step, click, pick, until, saved, savedSoon, check } = k;
  const dockText = () => js(`[...document.querySelectorAll('#dock button')].map((b) => b.textContent.trim()).join('|')`);
  // The page reloads after a pick: give it a moment, then wait for its words.
  const reloaded = async (text) => { await wait(1200); for (let i = 0; i < 3; i++) { try { return await until(`document.querySelector('#dock') && document.querySelector('#dock').textContent.includes(${JSON.stringify(text)}) && typeof state !== 'undefined' && state.languages`, 10000); } catch { await wait(500); } } return false; };
  const openMenu = async () => { await js(`closeMenu && closeMenu(); 1`); await click('#view [data-action="menu"]'); };
  // Each label's text is one line (the buttons have a fixed height, so a
  // wrapped label doesn't change their size: count the text's lines instead).
  const dockOneLine = () => js(`(() => {
    const d = $('#dock');
    const lines = [...d.querySelectorAll('button')].map((b) => {
      const text = b.querySelector('span').firstChild;
      const r = document.createRange(); r.selectNodeContents(text);
      return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size;
    });
    const box = d.getBoundingClientRect();
    return [lines.every((n) => n === 1) && box.right <= innerWidth && box.left >= 0, lines.join(',')];
  })()`);

  await step(null, 'with the system in Spanish, Shelfish opens in Spanish', async () => [(await dockText()).startsWith('Inicio|Libros'), await dockText()]);
  await step(null, 'the page says its language (lang="es")', async () => js(`document.documentElement.lang === 'es'`));
  await step(null, 'a sentence not translated yet stays English', async () => js(`t('common.save') === 'Save'`));
  await step(null, 'the dock keeps every label on one line, inside the window', dockOneLine);
  k.win.setContentSize(760, 600); await wait(400);
  await step(null, '...also in the smallest window (760 wide)', dockOneLine);
  k.win.setContentSize(1180, 800); await wait(400);

  const langs = () => js(`[...document.querySelectorAll('#settings [data-set="language"]')].map((b) => b.textContent.trim() + (b.classList.contains('on') ? '*' : '')).join('|')`);
  await step('set:language', 'Settings, Look and language lists the languages, the one in use chosen', async () => {
    await k.settingsPart('look');
    const list = await langs();
    return [list === `Igual que ${SYSTEM} (Español)*|English|Español`, list];
  });
  await step(null, 'picking English reloads the page in English and keeps the choice', async () => {
    await click('#settings [data-set="language"][data-lang="en"]');
    const ok = await reloaded('Home');
    return [ok && (await dockText()) === 'Home|Books|Shelf|Log' && await savedSoon((d) => d.settings.language === 'en'), await dockText()];
  });
  await step(null, 'in English, English is the one chosen', async () => {
    await k.settingsPart('look');
    const list = await langs();
    return [list === `Same as ${SYSTEM} (Español)|English*|Español`, list];
  });
  await step(null, `"Same as ${SYSTEM}" goes back to the system's language`, async () => {
    await click('#settings [data-set="language"][data-lang="auto"]');
    const ok = await reloaded('Inicio');
    return [ok && await savedSoon((d) => d.settings.language === 'auto'), await dockText()];
  });
  await step(null, 'a system language Shelfish doesn\'t have means English', async () => {
    process.env.SHELF_SYSTEM_LANG = 'fr-FR';
    await js(`shelf.setSetting('language', 'auto'); 1`);
    return [await reloaded('Home'), await dockText()];
  });
  await step(null, 'a language that doesn\'t exist is refused', async () => {
    await js(`shelf.setSetting('language', 'xx'); 1`);
    await wait(600);
    return [saved().settings.language === 'auto' && (await dockText()).startsWith('Home'), saved().settings.language];
  });
  check('with English only, Settings still shows the Language choice', await js(`(async () => { const keep = state.languages; state.languages = { ...keep, languages: keep.languages.filter((l) => l.id === 'en') }; await openSettings('look'); const n = document.querySelectorAll('#settings [data-set="language"]').length; $('#settings').close(); state.languages = keep; return n === 2; })()`));
  await k.finish();
});
