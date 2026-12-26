// Full app test 5 of 5: the Log, the ... menu and every window it opens:
// themes, hidden categories, examples, Edit categories, Import bookmarks,
// Refresh previews, Trash, Backups, Export / Import, data folder, welcome
// tour, keyboard shortcuts, Report a problem, About.
// Every file goes to a scratch folder; browsers, clouds and GitHub are fakes.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { start } = require('./lib/kit');

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'full-menu-'));
const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();

start('full-menu', {
  prepare(data) {
    data.items.unshift({ id: 'm-example', title: 'An example link', url: 'https://example.test/example', category: 'explore', status: 'want', time: 'quick', example: true, notes: [], characters: [], tags: [], createdAt: ago(2), updatedAt: ago(2) });
    data.items.unshift({ id: 'm-done', title: 'Finished this week', url: 'https://example.test/fin', category: 'learn', status: 'done', doneAt: ago(1), time: 'quick', notes: [], characters: [], tags: [], createdAt: ago(9), updatedAt: ago(1) });
    data.log.push({ type: 'done', id: 'm-done', at: ago(1) });
  },
}).then(async (t) => {
  const { js, click, key, type, step, until, saved, savedSoon, pick, toasts, clearToasts, go, wait } = t;
  const menu = async (entry) => {
    if (entry) return t.viaMenu(entry);
    await t.closeDialogs();
    await click('.page-head [data-action="menu"]');
    await until(`!!document.querySelector('#menu [data-menu], #menu [data-action]')`);
  };
  const open = (id) => js(`!!$('#${id}').open`);
  try {
    // --- Log ---------------------------------------------------------------------------
    await go('log');
    await step('action:goal-step', 'the goal\'s + and - change it and save it', async () => {
      const before = saved().settings.weeklyGoal || 3;
      const dir = before >= 7 ? -1 : 1;
      await click(`[data-action="goal-step"][data-dir="${dir}"]`);
      const ok = await savedSoon((d) => d.settings.weeklyGoal === before + dir);
      await click(`[data-action="goal-step"][data-dir="${-dir}"]`);
      return ok && (await savedSoon((d) => d.settings.weeklyGoal === before));
    });
    await step('action:takeaway', 'a done card\'s "Add a line" opens Edit at that line', async () => {
      await click('.done-card[data-id="m-done"] [data-action="takeaway"]');
      const ok = await until(`$('#editor').open && document.activeElement.name === 'takeaway'`);
      await t.closeDialogs();
      return ok;
    });
    await step('action:edit', 'a done card opens Edit', async () => {
      await click('.done-card[data-id="m-done"] h3, .done-card[data-id="m-done"]');
      const ok = await until(`$('#editor').open`);
      await t.closeDialogs();
      return ok;
    });
    await step('action:edit', 'a Log chip opens its thing', async () => {
      const has = await js(`!!document.querySelector('.chip-link[data-action="edit"]')`);
      if (!has) return [true, 'no chip on this Log (nothing listed by day)'];
      await click('.chip-link[data-action="edit"]');
      const ok = await until(`$('#editor').open`);
      await t.closeDialogs();
      return ok;
    });

    // --- The menu itself, on every screen ------------------------------------------------------
    for (const view of ['home', 'shelf', 'reading', 'log']) {
      await step('action:menu', `the ... menu opens on ${view} and fits the window`, async () => {
        await go(view);
        await click('.page-head [data-action="menu"]');
        const ok = await until(`(() => { const m = $('#menu'); if (!m || m.hidden) return false; const r = m.getBoundingClientRect(); return r.height > 50 && r.bottom <= innerHeight && r.top >= 0; })()`);
        await key('Escape');
        return ok;
      });
    }
    await step('action:menu', 'a click outside closes the menu', async () => {
      await click('.page-head [data-action="menu"]');
      await t.mouse(640, 400);
      return js(`!$('#menu') || $('#menu').hidden || !$('#menu').classList.contains('open') || getComputedStyle($('#menu')).display === 'none'`);
    });
    for (const theme of ['light', 'dark', 'system']) {
      await step('action:theme', `theme "${theme}" is saved (Settings, Look and language)`, async () => {
        await t.settingsPart('look');
        await click(`#settings [data-action="theme"][data-theme="${theme}"]`);
        const ok = await savedSoon((d) => d.settings.theme === theme);
        await key('Escape');
        return ok;
      });
    }
    await step('action:menu', 'the ... menu is short: only the rows used often', async () => {
      await menu();
      const keys = await js(`[...document.querySelectorAll('#menu [data-menu]')].map((b) => b.dataset.menu).join(',')`);
      await key('Escape');
      return [/^categories,trash,sync,settings,about,report,idea(,feedback)?$/.test(keys), keys];
    });
    await step('set:part', 'Settings: each part on the left shows its own things, and the window keeps one size', async () => {
      await t.settingsPart('look');
      const size = await js(`JSON.stringify([$('#settings .sheet').offsetWidth, $('#settings .sheet').offsetHeight])`);
      const want = { look: '[data-action="theme"]', sync: '#set-sync', backups: '#set-backup', data: '[data-menu="export"]', counts: '[data-menu="counts"]', help: '[data-menu="keys"]' };
      const bad = [];
      for (const [part, sel] of Object.entries(want)) {
        await click(`#settings [data-part="${part}"]`);
        await until(`!!document.querySelector('#settings [data-part="${part}"].on')`);
        if (!(await js(`!!document.querySelector('#settings .prefs-main ${sel}')`))) bad.push(`${part}: no ${sel}`);
        const now = await js(`JSON.stringify([$('#settings .sheet').offsetWidth, $('#settings .sheet').offsetHeight])`);
        if (now !== size) bad.push(`${part}: size ${now} not ${size}`);
      }
      await key('Escape');
      return [!bad.length, bad.join(' | ')];
    });
    await step(null, 'Look and language shows Language even with only English: Same as the system (English), English', async () => {
      await t.settingsPart('look');
      const list = await js(`[...document.querySelectorAll('#settings [data-set="language"]')].map((b) => b.textContent.trim() + (b.classList.contains('on') ? '*' : '')).join('|')`);
      await key('Escape');
      return [/^Same as (Windows|Linux) \(English\)\*\|English$/.test(list), list];
    });
    await step('action:show-hidden', 'Show hidden categories shows them, then hides them again', async () => {
      await go('shelf');
      const tab = '#shelf-tabs .flag[data-tab="private"]';
      const before = await js(`!!document.querySelector('${tab}')`);
      await click('.page-head [data-action="menu"]');
      await click('#menu [data-action="show-hidden"]');
      await wait(300);
      const shown = await js(`!!document.querySelector('${tab}')`);
      await click('.page-head [data-action="menu"]');
      await click('#menu [data-action="show-hidden"]');
      await wait(300);
      return [!before && shown && !(await js(`!!document.querySelector('${tab}')`)), `before ${before}, shown ${shown}`];
    });
    await step('menu:examples', 'Remove the examples removes only examples, with Undo', async () => {
      await clearToasts();
      const n = saved().items.length;
      const examples = saved().items.filter((i) => i.example).length;
      await menu('examples');
      // Starter links (the examples' own addresses) go too, so count from the toast.
      const gone = await savedSoon((d) => !d.items.some((i) => i.example) && d.items.length < n)
        && (await until(`[...document.querySelectorAll('.toast')].some((x) => /Removed \\d+ example/.test(x.textContent) && x.textContent.includes('Your own things stay'))`));
      await click('.toast button', { text: 'Undo' });
      return [gone && (await savedSoon((d) => d.items.some((i) => i.id === 'm-example') && d.items.length === n)), `${examples} examples, ${n} -> ${saved().items.length}`];
    });

    // --- Edit categories -----------------------------------------------------------------------
    await step('menu:categories', 'Edit categories opens', async () => {
      await menu('categories');
      return until(`!!document.querySelector('#categories[open] #cats-form')`);
    });
    const row = (i) => `#cat-rows li[data-i="${i}"]`;
    await step('cats:rename', 'renaming a category', async () => {
      await t.retype(`${row(0)} input:not([type=color])`, 'Explore more');
      return js(`categoryDraft[0].name === 'Explore more'`);
    });
    await step('cats:color', 'a colour swatch', async () => {
      const c = await js(`document.querySelectorAll('${row(0)} .swatch[data-color]')[3].dataset.color`);
      await click(`${row(0)} .swatch[data-color="${c}"]`);
      return js(`categoryDraft[0].color === '${c}'`);
    });
    await step('cats:custom-color', 'any colour', async () => {
      await js(`(() => { const c = document.querySelector('${row(1)} input[type=color]'); c.value = '#336699'; c.dispatchEvent(new Event('input', { bubbles: true })); c.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
      return js(`categoryDraft[1].color === '#336699'`);
    });
    await step('cats:icon', 'an icon', async () => {
      const ic = await js(`document.querySelectorAll('${row(0)} .icon-pick')[5].dataset.icon`);
      await click(`${row(0)} .icon-pick[data-icon="${ic}"]`);
      return js(`categoryDraft[0].icon === '${ic}'`);
    });
    await step('cats:icons', 'More icons: search finds the guitar once (the same picture is shown once), a group chip shows that group, Esc closes only the picker', async () => {
      await click(`${row(2)} [data-cat-ed="icons"]`);
      const opened = await until(`!!document.querySelector('.icon-picker') && document.activeElement === document.querySelector('.icon-picker input')`);
      const all = await js(`({ n: document.querySelectorAll('.icon-picker [data-ip-icon]').length, heads: document.querySelectorAll('.icon-picker .ip-head').length, count: document.querySelector('.icon-picker .ip-count').textContent, on: document.querySelector('.icon-picker .chip.on')?.dataset.ipGroup })`);
      await click('.icon-picker [data-ip-group="popular"]');
      const popular = await js(`document.querySelectorAll('.icon-picker [data-ip-icon]').length`);
      await click('.icon-picker input');
      await type('guitar');
      await until(`[...document.querySelectorAll('.icon-picker [data-ip-icon]')].some((b) => b.dataset.ipIcon === 'guitar')`);
      const found = await js(`[...document.querySelectorAll('.icon-picker [data-ip-icon]')].map((b) => b.dataset.ipIcon)`);
      await click('.icon-picker [data-ip-group="nature"]');
      const nature = await js(`({ n: document.querySelectorAll('.icon-picker [data-ip-icon]').length, q: document.querySelector('.icon-picker input').value, on: document.querySelector('.icon-picker .chip.on')?.dataset.ipGroup })`);
      await click('.icon-picker input');
      await type('zzqx');
      const none = await js(`!!document.querySelector('.icon-picker .ip-empty') && /0 icons/.test(document.querySelector('.icon-picker .ip-count').textContent)`);
      await key('Escape');
      const onlyPicker = !(await js(`!!document.querySelector('.icon-picker')`)) && (await open('categories'));
      return [opened && all.on === 'all' && all.n > 800 && all.heads >= 8 && new RegExp(`${all.n} icons`).test(all.count) && popular === 29 && found.includes('guitar') && !found.includes('ph-guitar') && found.length >= 1 && nature.n > 50 && nature.q === '' && nature.on === 'nature' && none && onlyPicker,
        JSON.stringify({ opened, all, popular, found: found.slice(0, 6), nature, none, onlyPicker })];
    });
    await step(null, 'More icons: picking one sets it on the row, and it shows there as chosen', async () => {
      await click(`${row(2)} [data-cat-ed="icons"]`);
      await until(`!!document.querySelector('.icon-picker')`);
      await type('acorn');
      await until(`!!document.querySelector('.icon-picker [data-ip-icon="ph-acorn"]')`);
      await click('.icon-picker [data-ip-icon="ph-acorn"]');
      const got = await js(`({ draft: categoryDraft[2].icon, gone: !document.querySelector('.icon-picker'), shown: !!document.querySelector('${row(2)} .icon-pick.on[data-icon="ph-acorn"] svg path'), badge: document.querySelector('${row(2)} .cat-badge svg').innerHTML.length > 20 })`);
      return [got.draft === 'ph-acorn' && got.gone && got.shown && got.badge, JSON.stringify(got)];
    });
    await step('cats:home', 'On Home / Shelf only', async () => {
      const before = await js(`categoryDraft[2].home !== false`);
      await click(`${row(2)} [data-cat-ed="home"]`);
      return js(`(categoryDraft[2].home !== false) === ${!before}`);
    });
    await step('cats:hidden', 'Visible / Hidden', async () => {
      await click(`${row(3)} [data-cat-ed="hidden"]`);
      return js(`categoryDraft[3].hidden === true`);
    });
    await step('cats:remove', 'a category in use can\'t be removed', async () => js(`document.querySelector('${row(0)} [data-cat-ed="remove"]').disabled`));
    await step('cats:add', 'New category adds a named row', async () => {
      await click('[data-cat-ed="add"]');
      await type('Chess');
      return js(`categoryDraft[categoryDraft.length - 1].name === 'Chess'`);
    });
    await step('cats:save', 'Save keeps every change', async () => {
      await click('#cats-form button[type=submit]');
      const ok = await savedSoon((d) => {
        const c = d.categories;
        return c[0].name === 'Explore more' && c[1].color === '#336699' && c[2].icon === 'ph-acorn' && c[3].hidden === true && c.some((x) => x.name === 'Chess');
      });
      return [ok && !(await open('categories')), JSON.stringify(saved().categories.map((c) => [c.name, c.color, c.hidden || false]))];
    });
    await step(null, 'a category with a new icon draws it (the category chips in Edit)', async () => {
      const id = saved().categories[2].id;
      await js(`openEditor(null, {}); 1`);
      const ok = await until(`[...document.querySelectorAll('#ed-cats [data-value="${id}"] svg')].some((s) => s.innerHTML === (() => { const d = document.createElement('div'); d.innerHTML = icon('ph-acorn'); return d.firstElementChild.innerHTML; })() && s.innerHTML.length > 20)`);
      await t.closeDialogs();
      return [ok, id];
    });
    await step('cats:remove', 'an empty category can be removed', async () => {
      await menu('categories');
      await until(`!!document.querySelector('#categories[open]')`);
      const i = await js(`categoryDraft.findIndex((c) => c.name === 'Chess')`);
      await click(`${row(i)} [data-cat-ed="remove"]`);
      await click('#cats-form button[type=submit]');
      return savedSoon((d) => !d.categories.some((c) => c.name === 'Chess'));
    });
    await step('cats:close', 'Cancel and the x close without saving', async () => {
      await menu('categories');
      await until(`!!document.querySelector('#categories[open]')`);
      await t.retype(`${row(0)} input:not([type=color])`, 'Not saved');
      await click('#categories [data-cat-ed="close"]', { text: 'Cancel' });
      const a = !(await open('categories'));
      await menu('categories');
      await until(`!!document.querySelector('#categories[open]')`);
      await click('#categories .sheet-head [data-cat-ed="close"]');
      return a && !(await open('categories')) && saved().categories[0].name === 'Explore more';
    });
    // Put the hidden one back, so the rest of the test sees every category.
    await js(`(async () => { const list = structuredClone(state.data.categories); list[3].hidden = false; state.data.categories = await shelf.saveCategories(list); render(); })()`);

    // --- Import bookmarks (a fake Chrome) -------------------------------------------------------
    await step('menu:bookmarks', 'Import bookmarks lists the (fake) Chrome', async () => {
      await menu('bookmarks');
      return until(`$('#import').open && !!document.querySelector('#import [data-imp="browser"]')`);
    });
    await step('imp:browser', 'choosing it shows its folders, all ticked', async () => {
      await click('#import [data-imp="browser"]');
      return until(`document.querySelectorAll('#import [data-imp="folder"]').length >= 1`);
    });
    await step('imp:back', 'Back returns to the list of browsers', async () => {
      await click('#import [data-imp="back"]');
      const ok = await until(`!!document.querySelector('#import [data-imp="browser"]')`);
      await click('#import [data-imp="browser"]');
      await until(`document.querySelectorAll('#import [data-imp="folder"]').length >= 1`);
      return ok;
    });
    await step('imp:all', 'All / None ticks every folder or none', async () => {
      const has = await js(`!!document.querySelector('#import [data-imp="all"]')`);
      if (!has) return [false, 'only one folder: no All button'];
      await click('#import [data-imp="all"]');
      const flipped = await js(`[...document.querySelectorAll('#import [data-imp="folder"]')].map((b) => b.checked).join()`);
      await click('#import [data-imp="all"]');
      const back = await js(`[...document.querySelectorAll('#import [data-imp="folder"]')].every((b) => b.checked)`);
      return [back, `after the first click: ${flipped}`];
    });
    await step('imp:folder', 'unticking a folder leaves its links out', async () => {
      const n = await js(`document.querySelectorAll('#import [data-imp="folder"]').length`);
      await click('#import [data-imp="folder"]', { index: 0 });
      const off = await js(`!document.querySelectorAll('#import [data-imp="folder"]')[0].checked`);
      await click('#import [data-imp="folder"]', { index: 0 });
      return [off && n >= 1, `${n} folders`];
    });
    await step('imp:bring', 'Bring in N links', async () => {
      const n = saved().items.length;
      await click('#import [data-imp="bring"]');
      return [await savedSoon((d) => d.items.length >= n + 3 && d.items.some((i) => i.url === 'https://example.test/bread' && i.toSort)), `${n} -> ${saved().items.length}`];
    });
    await step('imp:open', 'a link\'s open button opens it in the browser', async () => {
      await until(`!!document.querySelector('#import [data-imp="open"]')`);
      t.calls.external.length = 0;
      await click('#import [data-imp="open"]');
      return [t.calls.external.some((u) => u.startsWith('https://example.test/')), t.calls.external.join()];
    });
    await step(['imp:cat', 'imp:save'], 'a category for the ticked links, then Save', async () => {
      await until(`!!document.querySelector('#import [data-imp="cat"]')`);
      await click('#import [data-imp="cat"][data-cat="watch"]');
      await click('#import [data-imp="save"]');
      return savedSoon((d) => d.items.filter((i) => /example\.test\/(bread|soup|blog)/.test(i.url)).some((i) => !i.toSort && i.category === 'watch'));
    });
    await step('imp:close', 'the import window\'s close button closes it', async () => {
      await until(`!!document.querySelector('#import [data-imp="close"]')`);
      await click('#import [data-imp="close"]');
      return !(await open('import'));
    });
    await t.closeDialogs();

    // --- Refresh previews -----------------------------------------------------------------------
    await step('menu:refresh', 'Refresh link previews starts and says so', async () => {
      await clearToasts();
      await menu('refresh');
      return until(`[...document.querySelectorAll('.toast')].some((x) => x.textContent.includes('fresh previews'))`);
    });

    // --- Trash -------------------------------------------------------------------------------------
    const trashIds = ['m-example'];
    await js(`(async () => { await trashItems(['m-example'], 'gone'); })()`);
    const another = saved().items.find((i) => i.category === 'explore' && !i.kind && i.id !== 'm-example').id;
    await js(`(async () => { await trashItems([${JSON.stringify(another)}], 'gone'); })()`);
    trashIds.push(another);
    await step('menu:trash', 'the menu shows how many are in the Trash; Trash opens', async () => {
      await t.closeDialogs(); // Refresh ran from Settings, which stays open
      await click('.page-head [data-action="menu"]');
      const count = await js(`(document.querySelector('#menu [data-menu="trash"] .count-chip') || {}).textContent`);
      await click('#menu [data-menu="trash"]');
      return [(await until(`$('#trash').open`)) && Number(count) >= 2, `count ${count}`];
    });
    await step('trash:restore', 'Restore puts one back', async () => {
      await click(`#trash [data-trash="restore"][data-id="${another}"]`);
      return savedSoon((d) => d.items.some((i) => i.id === another) && !d.trash.some((i) => i.id === another));
    });
    await step('trash:forever', 'Delete for good asks first, then deletes it', async () => {
      t.answers.message = 0;
      t.calls.message.length = 0;
      await click(`#trash [data-trash="forever"][data-id="m-example"]`);
      const ok = await savedSoon((d) => !d.trash.some((i) => i.id === 'm-example') && !d.items.some((i) => i.id === 'm-example'));
      return [ok && t.calls.message.length === 1, `${t.calls.message.length} questions`];
    });
    await step('trash:forever', 'answering Cancel deletes nothing', async () => {
      await js(`(async () => { await trashItems([${JSON.stringify(another)}], 'gone'); openTrash(); })()`);
      await until(`$('#trash').open && !!document.querySelector('#trash [data-trash="forever"]')`);
      t.answers.message = 1;
      await click(`#trash [data-trash="forever"][data-id="${another}"]`);
      await wait(600);
      return saved().trash.some((i) => i.id === another);
    });
    await step('trash:restore-all', 'Restore all', async () => {
      await click('#trash [data-trash="restore-all"]');
      return savedSoon((d) => !d.trash.length && d.items.some((i) => i.id === another));
    });
    await step('trash:empty', 'Empty the Trash (after asking)', async () => {
      await js(`(async () => { await trashItems([${JSON.stringify(another)}], 'gone'); openTrash(); })()`);
      await until(`$('#trash').open && !!document.querySelector('#trash [data-trash="empty"]')`);
      t.answers.message = 0;
      await click('#trash [data-trash="empty"]');
      return savedSoon((d) => !d.trash.length && !d.items.some((i) => i.id === another));
    });
    await step('trash:close', 'the x closes the Trash', async () => {
      await js(`openTrash(); 1`);
      await until(`$('#trash').open`);
      await click('#trash [data-trash="close"]');
      return !(await open('trash'));
    });

    // --- Backups ----------------------------------------------------------------------------------
    const folder = path.join(scratch, 'backups-here');
    fs.mkdirSync(folder);
    await step('menu:settings', 'Settings opens; its Backups part shows the backup buttons', async () => {
      await menu('settings');
      await until(`$('#settings').open`);
      await click('#settings [data-part="backups"]');
      return until(`$('#settings').open && !!document.querySelector('#settings [data-set^="bk-"]')`);
    });
    await step('set:bk-choose', 'Change folder: backups go to the chosen folder', async () => {
      t.answers.open = [folder];
      await click('#settings [data-set="bk-choose"]');
      return savedSoon((d) => d.settings.backup.folder === folder);
    });
    await step('set:bk-now', 'Back up now writes today\'s copy there', async () => {
      await click('#settings [data-set="bk-now"]');
      const day = new Date().toISOString().slice(0, 10);
      const ok = await until(`true`).then(() => new Promise((r) => {
        const t0 = Date.now();
        const look = () => {
          const found = fs.existsSync(folder) && fs.readdirSync(folder, { recursive: true }).some((f) => String(f).endsWith('shelf.json'));
          if (found || Date.now() - t0 > 6000) r(found); else setTimeout(look, 200);
        };
        look();
      }));
      return [ok, `${day}: ${fs.existsSync(folder) ? fs.readdirSync(folder, { recursive: true }).slice(0, 4).join(', ') : 'no folder'}`];
    });
    await step('set:bk-open', 'Open folder opens it', async () => {
      t.calls.openPath.length = 0;
      await click('#settings [data-set="bk-open"]');
      await wait(300);
      return [t.calls.openPath.length === 1, t.calls.openPath.join()];
    });
    await step('set:bk-restore', 'Restore, then no file chosen: nothing changes', async () => {
      t.answers.open = [];
      const n = saved().items.length;
      await click('#settings [data-set="bk-restore"]');
      await wait(600);
      return saved().items.length === n && (await open('settings'));
    });
    await step('set:close', 'the x closes Backups', async () => {
      await click('#settings [data-set="close"]');
      return !(await open('settings'));
    });

    // --- Export, Import a file, Show data file ---------------------------------------------------------
    const exported = path.join(scratch, 'my-export.json');
    await step('menu:export', 'Export shelf writes a file, without the Trash or secrets', async () => {
      t.answers.save = exported;
      await menu('export');
      const ok = await until(`[...document.querySelectorAll('.toast')].some((x) => x.textContent.includes('Exported'))`);
      const data = fs.existsSync(exported) ? JSON.parse(fs.readFileSync(exported, 'utf8')) : null;
      return [ok && data && data.items.length === saved().items.length && !('trash' in data) && !data.settings.google?.refresh && !data.settings.telegram?.token, data ? `${data.items.length} of ${saved().items.length} items, trash ${'trash' in data}, toast ${ok}` : 'no file'];
    });
    await step('menu:import', 'Import a file: the same file adds nothing', async () => {
      t.answers.open = [exported];
      const n = saved().items.length;
      await clearToasts();
      await menu('import');
      const ok = await until(`[...document.querySelectorAll('.toast')].some((x) => x.textContent.includes('Nothing new'))`);
      return ok && saved().items.length === n;
    });
    await step('menu:import', 'Import a file with a new item adds it', async () => {
      const data = JSON.parse(fs.readFileSync(exported, 'utf8'));
      data.items = [{ ...data.items[0], id: 'imported-new', title: 'From another PC', url: 'https://example.test/other-pc' }];
      const other = path.join(scratch, 'other.json');
      fs.writeFileSync(other, JSON.stringify(data));
      t.answers.open = [other];
      await menu('import');
      return savedSoon((d) => d.items.some((i) => i.title === 'From another PC'));
    });
    await step('menu:folder', 'Show data file shows shelf.json in its folder', async () => {
      t.calls.showItem.length = 0;
      await menu('folder');
      await wait(300);
      return [t.calls.showItem.some((p) => p.endsWith('shelf.json')), t.calls.showItem.join()];
    });

    // --- Help: welcome, keys, report, about -------------------------------------------------------------
    await step('menu:welcome', 'How Shelfish works opens the tour', async () => {
      await menu('welcome');
      return until(`$('#welcome').open`);
    });
    await step(['wel:next', 'wel:back'], 'Next goes through every card, Back goes back', async () => {
      await click('#welcome [data-wel="next"]');
      const two = await js(`welcome.step`);
      await click('#welcome [data-wel="back"]');
      const one = await js(`welcome.step`);
      let guard = 0;
      while ((await js(`!!document.querySelector('#welcome [data-wel="next"]')`)) && guard++ < 20) await click('#welcome [data-wel="next"]');
      return [two === 1 && one === 0 && guard < 20, `${guard} cards after the first`];
    });
    await step('wel:close', 'Done closes it', async () => {
      await click('#welcome [data-wel="close"]');
      return !(await open('welcome'));
    });
    await step('wel:fresh', 'Welcome back: Start fresh goes to the tour instead of restoring', async () => {
      await js(`(async () => { await openWelcome(); welcome.found = { day: '2026-12-01', count: 12, cloud: 'OneDrive', file: 'x' }; drawWelcome(); })()`);
      await until(`$('#welcome').open && $('#welcome').textContent.includes('Welcome back')`);
      const n = saved().items.length;
      await click('#welcome [data-wel="fresh"]');
      const ok = await until(`!$('#welcome').textContent.includes('Welcome back') && !!document.querySelector('#welcome [data-wel="next"]')`);
      await key('Escape');
      await t.closeDialogs();
      return ok && saved().items.length === n;
    });
    await step(['menu:keys', 'keys:close'], 'Keyboard shortcuts opens; its x closes it', async () => {
      await menu('keys');
      const ok = await until(`$('#keys').open && $('#keys').textContent.includes('Ctrl+Alt+S')`);
      await click('#keys [data-keys="close"]');
      return ok && !(await open('keys'));
    });
    await step('menu:report', 'Report a problem copies the details and opens the form', async () => {
      t.calls.external.length = 0;
      t.calls.clipboardWrites.length = 0;
      await menu('report');
      await until(`document.querySelectorAll('.toast').length > 0`);
      return [t.calls.external.some((u) => u.includes('github.com/yuvraj-malethia/Shelfish/issues')) && t.calls.clipboardWrites.some((x) => x.includes('Shelfish')), t.calls.external.join()];
    });
    await step('menu:about', 'About opens with the version', async () => {
      await menu('about');
      return until(`$('#about').open && $('#about').textContent.includes(${JSON.stringify(require('../package.json').version)})`);
    });
    await step('about:update', 'Check for updates answers (the fake GitHub has nothing newer)', async () => {
      await click('#about [data-about="update"]');
      return [await until(`/newest|latest|up to date/i.test($('#about .about-state').textContent)`, 6000), await js(`$('#about .about-state').textContent`)];
    });
    await step('about:report', 'About\'s Report a problem', async () => {
      t.calls.external.length = 0;
      await click('#about [data-about="report"]');
      await wait(500);
      return t.calls.external.some((u) => u.includes('/issues'));
    });
    await step('about:idea', 'Suggest an idea opens the idea form', async () => {
      t.calls.external.length = 0;
      await click('#about [data-about="idea"]');
      await wait(500);
      return [t.calls.external.some((u) => u.includes('idea')), t.calls.external.join()];
    });
    await step('about:log', 'Error log opens the log', async () => {
      t.calls.openPath.length = 0;
      t.calls.showItem.length = 0;
      await click('#about [data-about="log"]');
      await wait(500);
      return t.calls.openPath.length + t.calls.showItem.length === 1;
    });
    await step('about:beta', 'Get test versions early: on, then off, saved', async () => {
      await click('#about [data-about="beta"]');
      const on = await savedSoon((d) => d.settings.betaUpdates === true);
      await click('#about [data-about="beta"]');
      return on && (await savedSoon((d) => d.settings.betaUpdates === false));
    });
    await step('about:close', 'Done closes About', async () => {
      await click('#about [data-about="close"]');
      return !(await open('about'));
    });
    await t.shot('full-menu');
  } catch (err) {
    t.check('full-menu crashed', false, err.stack);
  }
  fs.rmSync(scratch, { recursive: true, force: true });
  await t.finish();
});
