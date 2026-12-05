// Accessibility: on every screen and dialog, everything you can click has a
// name a screen reader can say and can be reached with the keyboard; menus
// work with the keyboard; motion stops when Windows asks for less of it.
// Runs on the sample shelf, window off screen.
const { app } = require('electron');
const path = require('path');

app.setPath('userData', process.env.SHELF_TEST_DIR);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0; let fail = 0;
const check = (label, ok, extra = '') => { ok ? pass++ : fail++; console.log(ok ? 'PASS' : 'FAIL', label, extra); };

require(path.join(__dirname, '..', 'src', 'main.js'));

// In the page: clickable things with no name, or that the keyboard can't reach.
const AUDIT = `(() => {
  const shown = (el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
  const name = (el) => (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || el.querySelector('img[alt]')?.alt || el.value || el.placeholder || (el.labels && el.labels[0] && el.labels[0].textContent) || '').trim();
  const scope = document.querySelector('dialog[open]') || document;
  const bad = [];
  for (const el of scope.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [data-action], [role=button], [tabindex]')) {
    if (!shown(el) || el.closest('[aria-hidden=true]') || el.disabled) continue;
    const what = el.tagName.toLowerCase() + (el.dataset.action ? '[' + el.dataset.action + ']' : '') + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\\s+/)[0] : '');
    if (!name(el)) bad.push('no name: ' + what);
    const native = el.matches('button, a[href], input, select, textarea');
    if (!native && el.dataset.action && el.tabIndex < 0 && !el.closest('button')) bad.push('no keyboard: ' + what);
  }
  return [...new Set(bad)];
})()`;

let done = false;
app.on('browser-window-created', (_e, win) => {
  if (done) return;
  done = true;
  win.webContents.once('did-finish-load', async () => {
    const js = (code) => win.webContents.executeJavaScript(code);
    const audit = async (where) => {
      const bad = await js(AUDIT);
      check(`${where}: everything has a name and a key`, bad.length === 0, bad.slice(0, 12).join(' | '));
    };
    try {
      await wait(2500);
      await audit('Home');
      await js(`go('reading')`); await wait(300); await audit('Reading');
      await js(`state.readingTab = 'library'; setLibrary('libraryLook', 'years')`); await wait(300); await audit('Library by year');
      await js(`setLibrary('libraryLook', 'spines')`); await wait(300); await audit('Library spines');
      await js(`state.readingTab = 'gallery'; render()`); await wait(300); await audit('Gallery');
      await js(`openBook(state.data.items.find((i) => i.kind && i.notes.length).id)`); await wait(400); await audit('A book page');
      await js(`go('shelf')`); await wait(300); await audit('Shelf');
      await js(`setShelfView('explore', 'list')`); await wait(300); await audit('Shelf as a list');
      await js(`setShelfView('explore', 'grid'); go('log')`); await wait(300); await audit('Log');
      await js(`openEditor(state.data.items.find((i) => i.kind === 'book'))`); await wait(600); await audit('Edit a book');
      await js(`$('#editor').close(); openEditor(state.data.items.find((i) => !i.kind && i.url))`); await wait(600); await audit('Edit a link');
      await js(`$('#editor').close(); openSettings()`); await wait(600); await audit('Settings');
      await js(`$('#settings').close(); openCategories()`); await wait(400); await audit('Categories');
      await js(`$('#categories').close(); openAbout()`); await wait(400); await audit('About');
      await js(`$('#about').close(); 1`);

      // Dialogs say what they are.
      check('every dialog has a name', await js(`[...document.querySelectorAll('dialog')].every((d) => d.getAttribute('aria-label') || d.getAttribute('aria-labelledby'))`));
      // The dock says which screen you're on.
      check('the dock marks the current screen', await js(`!!document.querySelector('#dock [aria-current="page"]')`));
      // Switches say whether they're on.
      await js(`go('shelf')`); await wait(300);
      check('chips and switches say which one is on', await js(`[...document.querySelectorAll('.seg button')].every((b) => b.getAttribute('aria-pressed') === String(b.classList.contains('on')))`));

      // A menu opened from the keyboard: focus goes in, arrows move, Esc closes and returns.
      await js(`document.querySelector('#shelf-body [data-action="status-menu"]').focus(); 1`);
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' });
      win.webContents.sendInputEvent({ type: 'char', keyCode: '\r' });
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' });
      await wait(300);
      check('a menu opened with Enter takes the focus', await js(`!!document.activeElement.closest('.popover') && document.querySelector('.popover').getAttribute('role') === 'menu'`));
      const first = await js(`document.activeElement.textContent`);
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Down' });
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Down' });
      await wait(100);
      check('arrow keys move through it', (await js(`document.activeElement.textContent`)) !== first);
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
      await wait(150);
      check('Esc closes it and the focus goes back to its button', await js(`!document.querySelector('.popover') && document.activeElement.matches('[data-action="status-menu"]')`));

      // Less motion when Windows asks for it.
      win.webContents.debugger.attach('1.3');
      await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      check('animations stop with "Reduce motion"', await js(`parseFloat(getComputedStyle(document.querySelector('.card')).transitionDuration) < 0.02`));
      win.webContents.debugger.detach();
    } catch (err) {
      fail++;
      console.log('FAIL crashed', err.message);
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    win.close();
  });
});
