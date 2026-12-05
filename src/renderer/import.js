// Import bookmarks (... menu): bring links in from a browser, then sort them.
//   1. Where from: each browser profile on this PC (Chrome, Edge, Brave...),
//      or a bookmarks .html file exported from any browser (Firefox, Safari).
//   2. Which folders: tick the browser's folders to bring in; links already
//      on the shelf are left out.
//   3. Sort: they land on the shelf marked toSort (the folder they came from),
//      then one at a time: pick its category (the best guess is marked), or
//      make a new one. "The other N from <folder>" sorts a whole folder at
//      once. Stop any time: Home and the Shelf offer "Sort N links" later,
//      and Home doesn't deal a link until it's sorted.

const imp = { step: 'source', browsers: [], entries: [], folders: [], queue: [], at: 0, folderToo: false, from: '' };

async function openImport() {
  Object.assign(imp, { step: 'source', entries: [], folders: [], queue: [], at: 0, folderToo: false, from: '' });
  imp.browsers = await shelf.browserBookmarks();
  drawImport();
  const dlg = $('#import');
  if (!dlg.open) dlg.showModal();
}

// Straight to sorting what's left from an earlier import.
function openSorter() {
  const left = waitingToSort();
  if (!left.length) return;
  Object.assign(imp, { step: 'sort', queue: left.map((item) => item.id), at: 0, folderToo: false });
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
      ${rows || `<p class="set-state">${icon('globe')}No Chrome, Edge, Brave, Vivaldi or Opera bookmarks on this PC.</p>`}
      <button type="button" class="imp-source" data-imp="file">${icon('upload')}<b>A bookmarks file (.html)</b>${icon('caret-right', 'go')}</button>
      <p class="set-state">${icon('info')}Firefox: Bookmarks, Manage bookmarks, Import and Backup, Export Bookmarks to HTML. Safari: File, Export Bookmarks.</p>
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
  toast(`${added.length} ${added.length === 1 ? 'link is' : 'links are'} on your shelf. Now give each one its place.`);
  Object.assign(imp, { step: 'sort', queue: added.map((item) => item.id), at: 0, folderToo: false });
  drawImport();
}

// 3. Sort, one at a time
function importSort() {
  const left = imp.queue.slice(imp.at).map(findItem).filter((item) => item && item.toSort);
  const item = left[0];
  if (!item) {
    const later = waitingToSort().length;
    return `
      <div class="sheet-body imp-body imp-done">
        <span class="welcome-icon" style="--c: var(--accent)">${icon('check-circle')}</span>
        <h3 class="cond">${later ? `Done for now. ${later} left to sort later` : 'All sorted'}</h3>
      </div>
      <footer class="sheet-foot"><span class="spacer"></span><button type="button" class="pill-btn accent" data-imp="close">Done</button></footer>`;
  }
  const sameFolder = left.filter((x) => x.toSort === item.toSort).length - 1;
  const cats = visibleCategories();
  return `
    <div class="sheet-body imp-body">
      <div class="imp-link" style="${colorVar(categoryOf(item).color)}">
        <span class="lpic">${cover(item, 'fill')}</span>
        <span class="lmain"><b>${esc(item.title || hostOf(item.url))}</b><small>${esc(item.siteName || hostOf(item.url))}</small></span>
        <button type="button" class="round-btn sm flat" data-imp="open" title="Open it in your browser">${icon('play')}</button>
      </div>
      <div class="imp-pick-head">
        <span class="tag">${icon('folder')}From ${esc(item.toSort)}</span>
        <span class="tag">${icon('list')}${imp.queue.length - left.length + 1} of ${imp.queue.length}</span>
      </div>
      <div class="seg wrap imp-cats" role="group" aria-label="Category">
        ${cats.map((c, i) => `<button type="button" data-imp="cat" data-cat="${esc(c.id)}" class="${item.category === c.id ? 'on' : ''}" style="${colorVar(c.color)}" title="${i < 9 ? `Key ${i + 1}` : ''}">${icon(c.hidden ? 'eye-slash' : c.icon)}${esc(c.name)}</button>`).join('')}
        <button type="button" class="seg-new" data-imp="new-cat" title="Make a new category for it">${icon('plus')}New</button>
      </div>
      ${sameFolder > 0 ? `<button type="button" class="pill-btn small imp-folder-too ${imp.folderToo ? 'on' : ''}" data-imp="folder-too" aria-pressed="${imp.folderToo}">
        ${icon(imp.folderToo ? 'check-circle' : 'circle')}The other ${sameFolder} from ${esc(item.toSort)} too</button>` : ''}
    </div>
    <footer class="sheet-foot">
      <button type="button" class="pill-btn flat" data-imp="remove" title="Take it off your shelf">${icon('trash')}Remove</button>
      <span class="spacer"></span>
      <button type="button" class="pill-btn" data-imp="skip" title="Leave it for later">Skip</button>
    </footer>`;
}

function currentToSort() {
  return imp.queue.slice(imp.at).map(findItem).find((item) => item && item.toSort);
}

async function sortInto(category) {
  const item = currentToSort();
  if (!item) return;
  const ids = imp.folderToo
    ? imp.queue.slice(imp.at).map(findItem).filter((x) => x && x.toSort === item.toSort).map((x) => x.id)
    : [item.id];
  const changed = await shelf.sortItems(ids, category);
  for (const x of changed) upsertItem(x);
  imp.folderToo = false;
  refresh();
  drawImport();
}

function skipOne() {
  const item = currentToSort();
  if (!item) return;
  imp.at = imp.queue.indexOf(item.id, imp.at) + 1; // it stays marked: "Sort N links" brings it back later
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
  if (what === 'folder-too') {
    imp.folderToo = !imp.folderToo;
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

// While sorting: 1-9 picks a category, S skips.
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
