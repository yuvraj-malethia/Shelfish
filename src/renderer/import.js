// Import bookmarks (... menu): bring links in from a browser, then sort them.
//   1. Where from: each browser profile on this PC (Chrome, Edge, Brave,
//      Firefox...), or a bookmarks .html file exported from any browser.
//   2. Which folders: tick the browser's folders to bring in; links already
//      on the shelf are left out.
//   3. Sort: they land on the shelf marked toSort (the folder they came from),
//      then a folder at a time: one pick puts the whole folder in a category
//      (the best guess is marked), or make a new one. "One by one" sorts a
//      mixed folder link by link. Stop any time: Home and the Shelf offer
//      "Sort N links" later, and Home doesn't deal a link until it's sorted.

// skipped: ids left for later this time; single: folders being sorted one by one.
const imp = { step: 'source', browsers: [], entries: [], folders: [], queue: [], skipped: new Set(), single: new Set(), from: '' };

async function openImport() {
  Object.assign(imp, { step: 'source', entries: [], folders: [], queue: [], skipped: new Set(), single: new Set(), from: '' });
  imp.browsers = await shelf.browserBookmarks();
  drawImport();
  const dlg = $('#import');
  if (!dlg.open) dlg.showModal();
}

// Straight to sorting what's left from an earlier import.
function openSorter() {
  const left = waitingToSort();
  if (!left.length) return;
  Object.assign(imp, { step: 'sort', queue: left.map((item) => item.id), skipped: new Set(), single: new Set() });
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
        <h2>${imp.step === 'sort' ? 'Sort your links' : 'Import bookmarks'}</h2>
        <button type="button" class="round-btn flat" data-imp="close" title="Close (Esc)">${icon('x')}</button>
      </header>
      ${body}
    </div>`;
  if (imp.step === 'sort') $('#import .imp-cats button.on, #import .imp-cats button')?.focus();
}

// 1. Where from
function importSource() {
  const rows = imp.browsers.map((b) => `
    <button type="button" class="imp-source" data-imp="browser" data-id="${esc(b.id)}">
      ${icon('globe')}<b>${esc(b.name)}</b><span class="count-chip">${b.count}</span>${icon('caret-right', 'go')}</button>`).join('');
  return `
    <div class="sheet-body imp-body">
      ${rows || `<p class="set-state">${icon('globe')}No browser with bookmarks found on this PC.</p>`}
      <button type="button" class="imp-source" data-imp="file">${icon('upload')}<b>A bookmarks file (.html)</b>${icon('caret-right', 'go')}</button>
      <p class="set-state">${icon('info')}Only browsers on this PC with bookmarks are listed: Chrome, Edge, Brave, Vivaldi, Opera, Yandex, Firefox, Zen, LibreWolf, Waterfox. Any other browser can save its bookmarks as an .html file.</p>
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
        ${imp.already ? `<span class="tag">${icon('check')}${imp.already} already on your shelf, left out</span>` : ''}
        <span class="spacer"></span>
        ${imp.folders.length > 1 ? `<button type="button" class="pill-btn small flat" data-imp="all">${all ? 'None' : 'All'}</button>` : ''}
      </div>
      ${imp.folders.length ? `<div class="imp-folders">${imp.folders.map((f, i) => `
        <label class="imp-folder"><input type="checkbox" data-imp="folder" data-i="${i}" ${f.on ? 'checked' : ''}>
          ${icon('folder')}<b>${esc(f.name)}</b><span class="count-chip">${f.list.length}</span></label>`).join('')}</div>`
    : `<p class="set-state">${icon('check-circle')}Everything here is already on your shelf.</p>`}
    </div>
    <footer class="sheet-foot">
      <button type="button" class="pill-btn flat" data-imp="back">${icon('caret-left')}Back</button>
      <span class="spacer"></span>
      <button type="button" class="pill-btn accent" data-imp="bring" ${total ? '' : 'disabled'}>Bring in ${total} ${total === 1 ? 'link' : 'links'}</button>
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
  toast(`${added.length} ${added.length === 1 ? 'link is' : 'links are'} on your shelf. Now give each folder its place.`);
  Object.assign(imp, { step: 'sort', queue: added.map((item) => item.id), skipped: new Set(), single: new Set() });
  drawImport();
}

// 3. Sort: a folder at a time (or one by one)
function leftToSort() {
  return imp.queue.map(findItem).filter((item) => item && item.toSort && !imp.skipped.has(item.id));
}

function currentToSort() {
  return leftToSort()[0];
}

// What one pick sorts now: the rest of the folder, or just this link.
function currentGroup() {
  const left = leftToSort();
  const item = left[0];
  if (!item) return [];
  const folder = left.filter((x) => x.toSort === item.toSort);
  return folder.length > 1 && !imp.single.has(item.toSort) ? folder : [item];
}

function importSort() {
  const left = leftToSort();
  const group = currentGroup();
  const item = group[0];
  if (!item) {
    const later = waitingToSort().length;
    return `
      <div class="sheet-body imp-body imp-done">
        <span class="welcome-icon" style="--c: var(--accent)">${icon('check-circle')}</span>
        <h3 class="cond">${later ? `Done for now. ${later} left to sort later` : 'All sorted'}</h3>
      </div>
      <footer class="sheet-foot"><span class="spacer"></span><button type="button" class="pill-btn accent" data-imp="close">Done</button></footer>`;
  }
  const whole = group.length > 1;
  const folderLeft = left.filter((x) => x.toSort === item.toSort).length;
  // The guess: the category most of the group was guessed into.
  const votes = {};
  for (const x of group) votes[x.category] = (votes[x.category] || 0) + 1;
  const guess = Object.keys(votes).sort((p, q) => votes[q] - votes[p])[0];
  const cats = visibleCategories();
  const top = whole ? `
      <div class="imp-group">
        <div class="imp-group-head">${icon('folder')}<b>${esc(item.toSort)}</b><span class="count-chip">${group.length} links</span></div>
        <ul class="imp-titles">${group.slice(0, 4).map((x) => `<li>${esc(x.title || hostOf(x.url))}</li>`).join('')}${group.length > 4 ? `<li class="muted">and ${group.length - 4} more</li>` : ''}</ul>
      </div>` : `
      <div class="imp-link" style="${colorVar(categoryOf(item).color)}">
        <span class="lpic">${cover(item, 'fill')}</span>
        <span class="lmain"><b>${esc(item.title || hostOf(item.url))}</b><small>${esc(item.siteName || hostOf(item.url))}</small></span>
        <button type="button" class="round-btn sm flat" data-imp="open" title="Open it in your browser">${icon('play')}</button>
      </div>`;
  return `
    <div class="sheet-body imp-body">
      <div class="imp-pick-head">
        <span class="imp-ask">${whole ? 'Where does this folder go?' : 'Where does this link go?'}</span>
        <span class="spacer"></span>
        ${whole ? '' : `<span class="tag">${icon('folder')}${esc(item.toSort)}</span>`}
        <span class="tag">${icon('list')}${left.length} to sort</span>
      </div>
      ${top}
      <div class="seg wrap imp-cats" role="group" aria-label="Category">
        ${cats.map((c, i) => `<button type="button" data-imp="cat" data-cat="${esc(c.id)}" class="${guess === c.id ? 'on' : ''}" style="${colorVar(c.color)}" title="${i < 9 ? `Key ${i + 1}` : ''}">${icon(c.hidden ? 'eye-slash' : c.icon)}${esc(c.name)}</button>`).join('')}
        <button type="button" class="seg-new" data-imp="new-cat" title="Make a new category for ${whole ? 'this folder' : 'it'}">${icon('plus')}New</button>
      </div>
    </div>
    <footer class="sheet-foot">
      ${whole ? `<button type="button" class="pill-btn flat" data-imp="one-by-one" title="This folder holds different things: give each link its own place">${icon('list')}One by one</button>`
        : `<button type="button" class="pill-btn flat" data-imp="remove" title="Take it off your shelf">${icon('trash')}Remove</button>
           ${folderLeft > 1 ? `<button type="button" class="pill-btn flat" data-imp="by-folder" title="Put the ${folderLeft} left in ${esc(item.toSort)} in one place">${icon('folder')}The whole folder</button>` : ''}`}
      <span class="spacer"></span>
      <button type="button" class="pill-btn" data-imp="skip" title="Leave ${whole ? 'this folder' : 'it'} for later (S)">Skip</button>
    </footer>`;
}

async function sortInto(category) {
  const ids = currentGroup().map((x) => x.id);
  if (!ids.length) return;
  const changed = await shelf.sortItems(ids, category);
  for (const x of changed) upsertItem(x);
  refresh();
  drawImport();
}

// It stays marked: "Sort N links" brings it back later.
function skipOne() {
  for (const x of currentGroup()) imp.skipped.add(x.id);
  drawImport();
}

async function removeOne() {
  const item = currentToSort();
  if (!item) return;
  await shelf.deleteItem(item.id);
  state.data.items = state.data.items.filter((x) => x.id !== item.id);
  imp.queue = imp.queue.filter((id) => id !== item.id);
  refresh();
  drawImport();
  toast('Removed.', {
    label: 'Undo',
    run: async () => {
      upsertItem(await shelf.saveItem(item));
      refresh();
    },
  });
}

// "+ New": a name box in place of the chip; Enter makes the category and
// sorts the link into it.
function newCategoryForLink(button) {
  const box = document.createElement('input');
  box.className = 'new-cat-name';
  box.placeholder = 'Category name';
  box.spellcheck = false;
  button.replaceWith(box);
  box.focus();
  box.addEventListener('keydown', async (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      return drawImport();
    }
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const name = box.value.trim();
    if (!name) return drawImport();
    const id = `cat-${Date.now().toString(36)}`;
    state.data.categories = await shelf.saveCategories([...state.data.categories,
      { id, name, color: COLORS[state.data.categories.length % COLORS.length], icon: 'cube', home: true }]);
    toast(`New category: ${name}. Its icon and colour can be changed in Edit categories.`);
    sortInto(id);
  });
}

$('#import').addEventListener('click', async (event) => {
  const el = event.target.closest('[data-imp]');
  if (!el || el.disabled) return;
  const what = el.dataset.imp;
  if (what === 'close') return $('#import').close();
  if (what === 'browser') return importFrom(await shelf.readBookmarks(el.dataset.id), el.querySelector('b').textContent);
  if (what === 'file') return importFrom(await shelf.bookmarksFile(), 'Bookmarks file');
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
  if (what === 'cat') return sortInto(el.dataset.cat);
  if (what === 'new-cat') return newCategoryForLink(el);
  if (what === 'one-by-one') {
    imp.single.add(currentToSort().toSort);
    return drawImport();
  }
  if (what === 'by-folder') {
    imp.single.delete(currentToSort().toSort);
    return drawImport();
  }
  if (what === 'skip') return skipOne();
  if (what === 'remove') return removeOne();
  if (what === 'open') return shelf.openLink(currentToSort()?.url || '');
});

$('#import').addEventListener('change', (event) => {
  const box = event.target.closest('[data-imp="folder"]');
  if (!box) return;
  imp.folders[Number(box.dataset.i)].on = box.checked;
  drawImport();
  $(`#import [data-imp="folder"][data-i="${box.dataset.i}"]`)?.focus();
});

// While sorting: 1-9 picks a category, S skips (the folder, or the link).
$('#import').addEventListener('keydown', (event) => {
  if (imp.step !== 'sort' || event.target.closest('input') || event.ctrlKey || event.altKey) return;
  const n = Number(event.key);
  const cats = visibleCategories();
  if (n >= 1 && n <= 9 && cats[n - 1]) {
    event.preventDefault();
    sortInto(cats[n - 1].id);
  } else if (event.key.toLowerCase() === 's') {
    event.preventDefault();
    skipOne();
  }
});

// Closing in the middle leaves the rest marked, for "Sort N links" later.
$('#import').addEventListener('close', () => refresh());
