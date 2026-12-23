// Import bookmarks (... menu): bring links in from a browser, then sort them.
//   1. Where from: each browser profile on this PC (Chrome, Edge, Brave,
//      Firefox...), or a bookmarks .html file exported from any browser.
//   2. Which folders: tick the browser's folders to bring in; links already
//      on the shelf are left out.
//   3. Sort: they land on the shelf marked toSort (the folder they came from),
//      then a folder at a time. Every link shows where it will go (the best
//      guess at first). Tick some, pick a category: those go there, the rest
//      wait for theirs. Nothing is saved until "Save N links" (with Undo).
//      Stop any time: Home and the Shelf offer "Sort N links" later, and
//      Home doesn't deal a link until it's sorted.

// skipped: ids left for later this time. While sorting a folder: plan = where
// each link will go (id -> category), chosen = the ones you placed yourself,
// ticked = the ones a category pick moves.
const imp = { step: 'source', browsers: [], entries: [], folders: [], queue: [], skipped: new Set(), from: '',
  folder: null, plan: new Map(), chosen: new Set(), ticked: new Set(), lastTick: null };

async function openImport() {
  countUse('import');
  Object.assign(imp, { step: 'source', entries: [], folders: [], queue: [], skipped: new Set(), from: '', folder: null });
  imp.browsers = await shelf.browserBookmarks();
  drawImport();
  const dlg = $('#import');
  if (!dlg.open) dlg.showModal();
}

// Straight to sorting what's left from an earlier import.
function openSorter() {
  const left = waitingToSort();
  if (!left.length) return;
  Object.assign(imp, { step: 'sort', queue: left.map((item) => item.id), skipped: new Set(), folder: null });
  drawImport();
  const dlg = $('#import');
  if (!dlg.open) dlg.showModal();
}

function waitingToSort() {
  return state.data.items.filter((item) => item.toSort && visible(item))
    .sort((a, b) => a.toSort.localeCompare(b.toSort) || b.createdAt.localeCompare(a.createdAt));
}

// The same link written a little differently is still the same link.
function sameLink(url) {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, '').toLowerCase()}${u.pathname.replace(/\/+$/, '')}${u.search}`;
  } catch {
    return String(url || '').toLowerCase();
  }
}

function drawImport() {
  const body = imp.step === 'source' ? importSource() : imp.step === 'pick' ? importPick() : importSort();
  $('#import').innerHTML = `
    <div class="sheet import" data-step="${imp.step}">
      <header class="sheet-head">
        <h2>${imp.step === 'sort' ? t('import.sortTitle') : t('import.title')}</h2>
        <button type="button" class="round-btn flat" data-imp="close" title="${t('common.closeEsc')}">${icon('x')}</button>
      </header>
      ${body}
    </div>`;
  if (imp.step === 'sort') $('#import [data-imp="row"], #import .imp-done ~ .sheet-foot button')?.focus();
}

// 1. Where from
function importSource() {
  const rows = imp.browsers.map((b) => `
    <button type="button" class="imp-source" data-imp="browser" data-id="${esc(b.id)}">
      ${icon('globe')}<b>${esc(b.name)}</b><span class="count-chip">${b.count}</span>${icon('caret-right', 'go')}</button>`).join('');
  return `
    <div class="sheet-body imp-body">
      ${rows || `<p class="set-state">${icon('globe')}${t('import.noBrowser')}</p>`}
      <button type="button" class="imp-source" data-imp="file">${icon('upload')}<b>${t('import.htmlFile')}</b>${icon('caret-right', 'go')}</button>
      <p class="set-state">${icon('info')}${t('import.browsersNote')}</p>
    </div>`;
}

async function importFrom(entries, from) {
  if (!entries) return; // the file dialog was cancelled
  const saved = new Set(state.data.items.map((item) => sameLink(item.url)).filter(Boolean));
  const seen = new Set();
  const folders = new Map();
  let already = 0;
  for (const e of entries) {
    const key = sameLink(e.url);
    if (saved.has(key)) already += 1;
    if (saved.has(key) || seen.has(key)) continue;
    seen.add(key);
    if (!folders.has(e.folder)) folders.set(e.folder, []);
    folders.get(e.folder).push(e);
  }
  Object.assign(imp, {
    step: 'pick', from, already,
    folders: [...folders].map(([name, list]) => ({ name, list, on: true })).sort((a, b) => b.list.length - a.list.length),
  });
  drawImport();
}

// 2. Which folders
function importPick() {
  const total = imp.folders.reduce((n, f) => n + (f.on ? f.list.length : 0), 0);
  const all = imp.folders.every((f) => f.on);
  return `
    <div class="sheet-body imp-body">
      <div class="imp-pick-head">
        <span class="tag">${icon('globe')}${esc(imp.from)}</span>
        ${imp.already ? `<span class="tag">${icon('check')}${t('import.already', { count: imp.already })}</span>` : ''}
        <span class="spacer"></span>
        ${imp.folders.length > 1 ? `<button type="button" class="pill-btn small flat" data-imp="all">${all ? t('common.none') : t('common.all')}</button>` : ''}
      </div>
      ${imp.folders.length ? `<div class="imp-folders">${imp.folders.map((f, i) => `
        <label class="imp-folder"><input type="checkbox" data-imp="folder" data-i="${i}" ${f.on ? 'checked' : ''}>
          ${icon('folder')}<b>${esc(f.name)}</b><span class="count-chip">${f.list.length}</span></label>`).join('')}</div>`
    : `<p class="set-state">${icon('check-circle')}${t('import.allThere')}</p>`}
    </div>
    <footer class="sheet-foot">
      <button type="button" class="pill-btn flat" data-imp="back">${icon('caret-left')}${t('common.back')}</button>
      <span class="spacer"></span>
      <button type="button" class="pill-btn accent" data-imp="bring" ${total ? '' : 'disabled'}>${t('import.bringIn', { count: total })}</button>
    </footer>`;
}

// A first guess for a bookmark's category: a category named like its folder,
// else the words of its title (as Add does), else Explore.
function guessCategory(entry) {
  const cats = visibleCategories();
  const folder = entry.folder.toLowerCase();
  const byFolder = cats.find((c) => folder === c.name.toLowerCase() || folder.includes(c.name.toLowerCase()));
  if (byFolder) return byFolder.id;
  const byTitle = guessFromTitle(entry.title);
  if (byTitle) return byTitle.id;
  return (cats.find((c) => c.id === 'explore') || cats[0] || { id: 'explore' }).id;
}

async function bringIn() {
  editor.wordIndex = null; // the words of what's on the shelf now
  const list = imp.folders.filter((f) => f.on).flatMap((f) => f.list)
    .map((e) => ({ ...e, title: e.title || hostOf(e.url), category: guessCategory(e) }));
  editor.wordIndex = null;
  const added = await shelf.addBookmarks(list);
  for (const item of added) upsertItem(item);
  refresh();
  toast(t('import.onShelf', { count: added.length }));
  Object.assign(imp, { step: 'sort', queue: added.map((item) => item.id), skipped: new Set(), folder: null });
  drawImport();
}

// 3. Sort: a folder at a time. Nothing is saved until "Save N links".
function leftToSort() {
  return imp.queue.map(findItem).filter((item) => item && item.toSort && !imp.skipped.has(item.id));
}

// The folder being sorted: every link left in it.
function currentGroup() {
  const left = leftToSort();
  const first = left[0];
  return first ? left.filter((x) => x.toSort === first.toSort) : [];
}

// A new folder starts with every link ticked and on its best guess. Links
// that left it (removed, saved) drop out of the plan.
function syncPlan(group) {
  const folder = group[0]?.toSort ?? null;
  const ids = new Set(group.map((x) => x.id));
  if (folder !== imp.folder) {
    Object.assign(imp, { folder, plan: new Map(group.map((x) => [x.id, x.category])), chosen: new Set(), ticked: new Set(ids), lastTick: null });
    return;
  }
  for (const x of group) if (!imp.plan.has(x.id)) {
    imp.plan.set(x.id, x.category);
    imp.ticked.add(x.id); // back from Undo
  }
  for (const id of [...imp.plan.keys()]) if (!ids.has(id)) imp.plan.delete(id);
  for (const set of [imp.chosen, imp.ticked]) for (const id of [...set]) if (!ids.has(id)) set.delete(id);
}

function importSort() {
  const left = leftToSort();
  const group = currentGroup();
  syncPlan(group);
  if (!group.length) {
    const later = waitingToSort().length;
    return `
      <div class="sheet-body imp-body imp-done">
        <span class="welcome-icon" style="--c: var(--accent)">${icon('check-circle')}</span>
        <h3 class="cond">${later ? t('import.doneForNow', { count: later }) : t('import.allSorted')}</h3>
      </div>
      <footer class="sheet-foot"><span class="spacer"></span><button type="button" class="pill-btn accent" data-imp="close">${t('common.done')}</button></footer>`;
  }
  const cats = visibleCategories();
  const ticked = imp.ticked.size;
  const all = ticked === group.length;
  const rows = group.map((x) => {
    const cat = categoryOf({ category: imp.plan.get(x.id) });
    const on = imp.ticked.has(x.id);
    return `
      <div class="imp-row ${on ? 'on' : ''}" data-imp="row" data-id="${esc(x.id)}" style="${colorVar(cat.color)}" role="checkbox" aria-checked="${on}" tabindex="0">
        <input type="checkbox" tabindex="-1" aria-hidden="true" ${on ? 'checked' : ''}>
        <span class="lpic">${cover(x, 'fill')}</span>
        <span class="lmain"><b>${esc(x.title || hostOf(x.url))}</b><small>${esc(x.siteName || hostOf(x.url))}</small></span>
        <button type="button" class="round-btn flat small" data-imp="open" data-id="${esc(x.id)}" title="${t('import.openInBrowser')}">${icon('external')}</button>
        <button type="button" class="imp-place ${imp.chosen.has(x.id) ? '' : 'guess'}" data-imp="place" data-id="${esc(x.id)}"
          title="${imp.chosen.has(x.id) ? t('import.whereItGoes') : t('import.bestGuess')}">${icon(cat.hidden ? 'eye-slash' : cat.icon)}<span>${esc(cat.name)}</span>${icon('caret-down', 'caret')}</button>
      </div>`;
  }).join('');
  return `
    <div class="sheet-body imp-body">
      <div class="imp-pick-head">
        <span class="tag">${icon('folder')}${esc(group[0].toSort)}</span>
        <span class="tag">${icon('list')}${t('import.toSort', { count: left.length })}</span>
        <span class="spacer"></span>
        <button type="button" class="pill-btn small flat" data-imp="tick-all">${icon('select-all')}${all ? t('import.tickNone') : t('import.tickAll')}</button>
      </div>
      <div class="imp-rows">${rows}</div>
      <div class="imp-pick-head">
        <span class="imp-ask">${ticked ? t('import.putTicked', { count: ticked }) : t('import.tickFirst')}</span>
      </div>
      <div class="seg wrap imp-cats" role="group" aria-label="${t('import.catLabel')}">
        ${cats.map((c, i) => `<button type="button" data-imp="cat" data-cat="${esc(c.id)}" style="${colorVar(c.color)}" ${ticked ? '' : 'disabled'} title="${i < 9 ? t('import.key', { n: i + 1 }) : ''}">${icon(c.hidden ? 'eye-slash' : c.icon)}${esc(c.name)}</button>`).join('')}
        <button type="button" class="seg-new" data-imp="new-cat" ${ticked ? '' : 'disabled'} title="${t('import.newCatTip')}">${icon('plus')}${t('common.new')}</button>
      </div>
    </div>
    <footer class="sheet-foot">
      <button type="button" class="pill-btn flat danger" data-imp="remove" ${ticked ? '' : 'disabled'} title="${t('import.trashTip')}">${icon('trash')}${t('import.delete', { n: ticked || '' })}</button>
      <span class="spacer"></span>
      <button type="button" class="pill-btn" data-imp="skip" title="${t('import.skipTip')}">${t('import.skip')}</button>
      <button type="button" class="pill-btn accent" data-imp="save" title="Ctrl+Enter">${icon('check')}${t('import.save', { count: group.length })}</button>
    </footer>`;
}

// Keeps the list where it was scrolled when a pick redraws it.
function redrawSort(focusId) {
  const scroll = $('#import .imp-rows')?.scrollTop || 0;
  drawImport();
  const list = $('#import .imp-rows');
  if (list) list.scrollTop = scroll;
  if (focusId) $(`#import [data-imp="row"][data-id="${CSS.escape(focusId)}"]`)?.focus({ preventScroll: true });
}

// Shift+click ticks every link between the last one and this one.
function tickRow(id, run) {
  const order = currentGroup().map((x) => x.id);
  const on = !imp.ticked.has(id);
  if (run && imp.lastTick && order.includes(imp.lastTick)) {
    const [a, b] = [order.indexOf(imp.lastTick), order.indexOf(id)].sort((x, y) => x - y);
    for (const one of order.slice(a, b + 1)) on ? imp.ticked.add(one) : imp.ticked.delete(one);
  } else if (on) imp.ticked.add(id);
  else imp.ticked.delete(id);
  imp.lastTick = id;
  redrawSort(id);
}

// The ticked links go to this category (not saved yet) and are unticked,
// so the next pick moves the next lot.
function placeTicked(category) {
  if (!imp.ticked.size) return;
  for (const id of imp.ticked) {
    imp.plan.set(id, category);
    imp.chosen.add(id);
  }
  imp.ticked.clear();
  redrawSort();
}

function placeOne(anchor, id) {
  const now = imp.plan.get(id);
  const choices = visibleCategories().map((c) => ({ value: c.id, label: c.name, icon: c.hidden ? 'eye-slash' : c.icon, on: c.id === now, style: colorVar(c.color) }));
  openPopover(anchor, choices, ({ value }) => {
    imp.plan.set(id, value);
    imp.chosen.add(id);
    redrawSort();
  });
}

// Saves the whole folder where the plan says, with Undo (they come back to sort).
async function saveFolder() {
  const group = currentGroup();
  if (!group.length) return;
  const folder = group[0].toSort;
  const before = group.map((x) => ({ id: x.id, category: x.category, toSort: folder }));
  const changed = await shelf.updateItems(group.map((x) => ({ id: x.id, category: imp.plan.get(x.id) || x.category, toSort: '' })));
  for (const x of changed) upsertItem(x);
  const counts = {};
  for (const x of changed) counts[x.category] = (counts[x.category] || 0) + 1;
  const where = Object.entries(counts).sort((a, b) => b[1] - a[1])
    .map(([id, n]) => t('import.savedTo', { count: n, category: categoryOf({ category: id }).name })).join(', ');
  refresh();
  drawImport();
  toast(t('import.saved', { where }), {
    label: t('common.undo'),
    run: async () => {
      for (const x of await shelf.updateItems(before)) upsertItem(x);
      refresh();
      if ($('#import').open && imp.step === 'sort') drawImport();
    },
  });
}

// It stays marked: "Sort N links" brings it back later.
function skipFolder() {
  for (const x of currentGroup()) imp.skipped.add(x.id);
  drawImport();
}

async function removeTicked() {
  const ids = [...imp.ticked];
  if (!ids.length) return;
  await trashItems(ids, t('import.moved', { count: ids.length }));
  redrawSort();
}

// "+ New": a name box in place of the chip; Enter makes the category and
// puts the ticked links in it.
function newCategoryForLink(button) {
  const box = document.createElement('input');
  box.className = 'new-cat-name';
  box.placeholder = t('common.categoryName');
  box.spellcheck = false;
  button.replaceWith(box);
  box.focus();
  box.addEventListener('keydown', async (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      return redrawSort();
    }
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const name = box.value.trim();
    if (!name) return redrawSort();
    const id = `cat-${Date.now().toString(36)}`;
    state.data.categories = await shelf.saveCategories([...state.data.categories,
      { id, name, color: COLORS[state.data.categories.length % COLORS.length], icon: 'cube', home: true }]);
    toast(t('import.newCat', { name }));
    placeTicked(id);
  });
}

$('#import').addEventListener('click', async (event) => {
  const el = event.target.closest('[data-imp]');
  if (!el || el.disabled) return;
  const what = el.dataset.imp;
  if (what === 'close') return $('#import').close();
  if (what === 'browser') return importFrom(await shelf.readBookmarks(el.dataset.id), el.querySelector('b').textContent);
  if (what === 'file') return importFrom(await shelf.bookmarksFile(), t('import.fileSource'));
  if (what === 'back') {
    imp.step = 'source';
    return drawImport();
  }
  if (what === 'all') {
    const on = !imp.folders.every((f) => f.on);
    for (const f of imp.folders) f.on = on;
    return drawImport();
  }
  if (what === 'bring') {
    el.disabled = true;
    return bringIn();
  }
  if (what === 'row') return tickRow(el.dataset.id, event.shiftKey);
  if (what === 'tick-all') {
    const group = currentGroup();
    imp.ticked = imp.ticked.size === group.length ? new Set() : new Set(group.map((x) => x.id));
    return redrawSort();
  }
  if (what === 'place') return placeOne(el, el.dataset.id);
  if (what === 'cat') return placeTicked(el.dataset.cat);
  if (what === 'new-cat') return newCategoryForLink(el);
  if (what === 'save') {
    el.disabled = true;
    return saveFolder();
  }
  if (what === 'skip') return skipFolder();
  if (what === 'remove') return removeTicked();
  if (what === 'open') return shelf.openLink(findItem(el.dataset.id)?.url || '');
});

$('#import').addEventListener('change', (event) => {
  const box = event.target.closest('[data-imp="folder"]');
  if (!box) return;
  imp.folders[Number(box.dataset.i)].on = box.checked;
  drawImport();
  $(`#import [data-imp="folder"][data-i="${box.dataset.i}"]`)?.focus();
});

// While sorting: 1-9 puts the ticked links in a category, Space ticks the
// link in focus, S skips the folder, Ctrl+Enter saves it.
$('#import').addEventListener('keydown', (event) => {
  if (imp.step !== 'sort' || event.target.closest('input') || event.target.closest('.popover') || event.altKey) return;
  if (event.key === 'Enter' && event.ctrlKey) {
    event.preventDefault();
    return $('#import [data-imp="save"]')?.click();
  }
  if (event.ctrlKey) return;
  const row = event.target.closest('[data-imp="row"]');
  if (row && (event.key === ' ' || event.key === 'Enter')) {
    event.preventDefault();
    return tickRow(row.dataset.id, event.shiftKey);
  }
  const n = Number(event.key);
  const cats = visibleCategories();
  if (n >= 1 && n <= 9 && cats[n - 1]) {
    event.preventDefault();
    placeTicked(cats[n - 1].id);
  } else if (event.key.toLowerCase() === 's') {
    event.preventDefault();
    skipFolder();
  }
});

// Closing in the middle leaves the rest marked, for "Sort N links" later
// (what was placed but not saved stays unsorted).
$('#import').addEventListener('close', () => {
  closePopover();
  imp.folder = null;
  refresh();
});
