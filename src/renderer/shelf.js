// The Shelf screen: everything you saved, in a drawer per category.
//   - Category page flags across the top (All, or one category).
//   - In All, each drawer shows its first 6 cards and "See all N".
//   - Each drawer can be a grid of cards or a compact list; the choice is
//     remembered per category (settings.shelfViews).
//   - Search filters as you type and highlights the words it matched
//     (#tag searches tags only). Press / anywhere to jump to it.
//   - The status filter shows what's left to do (Not done = Want to and In
//     progress) unless you ask for finished things or References. Each
//     category keeps its own choice until the app closes; one holding only
//     References opens on Reference. A tab's number is what it opens on.
//   - Drag cards to arrange a category (saved as item.shelfOrder).
//   - "+ Add" on a drawer adds straight into that category.

const STATUS_FILTERS = [
  ['active', 'Not done'],
  ['want', 'Want to'],
  ['doing', 'In progress'],
  ['ref', 'Reference'],
  ['done', 'Done'],
  ['all', 'All'],
];
const DRAWER_LIMIT = 6;

function renderShelf(root) {
  if (state.filter.category !== 'all' && !visibleCategories().some((c) => c.id === state.filter.category)) showCategory('all');
  root.innerHTML = `
    <section class="shelf">
      ${pageHead('Shelf', `
        <label class="search-box">${icon('search')}
          <input id="search" type="search" placeholder="Search, or #tag" value="${esc(state.filter.query)}" spellcheck="false" autocomplete="off">
          <kbd>/</kbd>
        </label>`)}
      <div class="tabbar" id="shelf-tabs"></div>
      <div class="tabsheet">
        <div class="sheet-tools">
          <div class="seg" id="status-seg"></div>
          <span class="spacer"></span>
          <span class="muted" id="match-count"></span>
          <button class="pill-btn small" data-action="sort-links" id="sort-links" hidden title="Give each imported link its category">${icon('bookmark')}<span></span></button>
          <button class="pill-btn small" data-action="categories" title="Rename, recolour, hide or reorder categories">${icon('tags')}Edit categories</button>
        </div>
        <div id="shelf-body"></div>
      </div>
    </section>`;
  fillShelf();
}

// Redraws everything below the search box, so typing keeps its focus.
function fillShelf() {
  const body = $('#shelf-body');
  if (!body) return;
  const { category, status } = state.filter;
  const query = state.filter.query.trim();
  const cats = visibleCategories();
  const pool = state.data.items.filter((item) => visible(item) && matchesStatus(item, status) && matchesQuery(item));
  // One pass over everything for all the tab numbers (each category on its own default filter).
  const defaults = Object.fromEntries(['all', ...cats.map((c) => c.id)].map((id) => [id, defaultStatus(id)]));
  const counts = Object.fromEntries(Object.keys(defaults).map((id) => [id, 0]));
  for (const item of state.data.items) {
    if (!visible(item) || !matchesQuery(item)) continue;
    if (matchesStatus(item, defaults.all)) counts.all += 1;
    if (item.category in counts && matchesStatus(item, defaults[item.category])) counts[item.category] += 1;
  }
  const count = (id) => counts[id];

  const tabs = [['all', 'All', 'squares-four', count('all')],
    ...cats.map((c) => [c.id, c.name, c.hidden ? 'eye-slash' : c.icon, count(c.id), colorVar(c.color)])];
  const scroll = $('#shelf-tabs .flags')?.scrollLeft || 0;
  $('#shelf-tabs').innerHTML = flags(tabs, category, 'cat-filter',
    `<button class="flag new" data-action="new-category" title="Add a category, e.g. Bansuri or Rubik's cube">${icon('plus')}<span>New</span></button>`);
  $('#shelf-tabs .flags').scrollLeft = scroll;
  for (const tab of document.querySelectorAll('#shelf-tabs .flag[data-tab]:not([data-tab="all"])')) {
    tab.draggable = true;
    tab.title = 'Drag to move this category';
  }
  // Bring the chosen tab into view by scrolling the tab row only. scrollIntoView
  // also scrolled the page up to the tabs on every redraw (each preview that
  // arrived pulled you back to the top).
  const row = $('#shelf-tabs .flags');
  const on = row.querySelector('.flag.on');
  if (on) {
    const left = on.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft;
    if (left < row.scrollLeft) row.scrollLeft = left;
    else if (left + on.offsetWidth > row.scrollLeft + row.clientWidth) row.scrollLeft = left + on.offsetWidth - row.clientWidth;
  }
  markOverflow();
  $('#status-seg').innerHTML = STATUS_FILTERS.map(([value, label]) =>
    `<button class="${status === value ? 'on' : ''}" data-action="status-filter" data-status="${value}">${label}</button>`).join('');
  const toSort = waitingToSort().length;
  $('#sort-links').hidden = !toSort;
  $('#sort-links span').textContent = `Sort ${toSort} ${toSort === 1 ? 'link' : 'links'}`;
  $('#match-count').textContent = query ? `${pool.length} ${pool.length === 1 ? 'match' : 'matches'}` : '';

  const shown = category === 'all' ? cats : cats.filter((c) => c.id === category);
  const drawers = shown.map((c) => drawer(c, pool.filter((item) => item.category === c.id).sort(status === 'done' ? byDoneDate : byShelfOrder), category === 'all'))
    .filter(Boolean);
  body.innerHTML = drawers.length ? drawers.join('') : emptyShelf();
  // Opening a single category shows its drawer even when it's empty, with its Add button.
  if (!drawers.length && category !== 'all') body.innerHTML = drawer(shown[0], [], false, true) + emptyShelf();
  // ...and says why it's empty (nothing finished yet, only References...).
  else if (category !== 'all' && !pool.some((item) => item.category === category)) body.innerHTML += emptyShelf();
}

// One category's drawer: label, count, view switch, + Add, then its cards.
function drawer(cat, items, limited, forceEmpty = false) {
  const searching = state.filter.query.trim();
  if (!items.length && !forceEmpty && (searching || limited)) return '';
  const view = shelfView(cat.id);
  const visibleItems = limited && !searching ? items.slice(0, DRAWER_LIMIT) : items;
  const more = items.length - visibleItems.length;
  // Arranging only makes sense for the whole, unfiltered category.
  const reorder = !searching && state.filter.status !== 'done';
  return `
    <section class="drawer" style="${colorVar(cat.color)}">
      <div class="drawer-head">
        <button class="drawer-label" data-action="cat-filter" data-tab="${esc(cat.id)}" title="Open ${esc(cat.name)}">
          ${icon(cat.hidden ? 'eye-slash' : cat.icon)}<b class="cond">${esc(cat.name)}</b></button>
        <span class="muted">${items.length}</span>
        <span class="spacer"></span>
        <div class="seg small view-seg" title="Show as cards or as a list">
          <button class="${view === 'grid' ? 'on' : ''}" data-action="shelf-view" data-cat="${esc(cat.id)}" data-view="grid" title="Cards">${icon('grid')}</button>
          <button class="${view === 'list' ? 'on' : ''}" data-action="shelf-view" data-cat="${esc(cat.id)}" data-view="list" title="List">${icon('rows')}</button>
        </div>
        <button class="pill-btn small" data-action="add-in" data-cat="${esc(cat.id)}" title="Add something to ${esc(cat.name)}">${icon('plus')}Add</button>
      </div>
      ${visibleItems.length ? `
        <div class="${view === 'list' ? 'as-list' : 'as-grid'}" ${reorder ? `data-reorder="shelfOrder" data-cat="${esc(cat.id)}"` : ''}>
          ${visibleItems.map((item) => (view === 'list' ? listRow(item) : card(item))).join('')}
        </div>` : ''}
      ${more > 0 ? `<button class="see-all" data-action="cat-filter" data-tab="${esc(cat.id)}">See all ${items.length} in ${esc(cat.name)}${icon('caret-right')}</button>` : ''}
    </section>`;
}

// A colour card that can be dragged, with the search words highlighted.
function card(item) {
  return highlight(tile(item).replace('<article class="card', '<article draggable="true" class="card'));
}

// The compact list: colour strip, small picture, full title, where it's from,
// status and the quick actions.
function listRow(item) {
  const cat = categoryOf(item);
  const id = esc(item.id);
  const site = item.siteName || hostOf(item.url) || (item.file ? 'File' : '');
  const place = item.kind && item.at ? `<span class="tag place">${esc(UNIT_SHORT[item.unit] || '')} ${item.at}</span>`
    : item.status === 'doing' && item.progress ? `<span class="tag place">${esc(item.progress)}</span>` : '';
  return highlight(`
    <article class="lrow ${item.status}" style="${colorVar(cat.color)}" data-action="${item.kind ? 'book' : 'edit'}" data-id="${id}" draggable="true" tabindex="0">
      <span class="lpic">${cover(item, 'fill')}</span>
      <span class="lmain"><b>${esc(item.title || hostOf(item.url) || 'Untitled')}</b>${site ? `<small>${esc(site)}</small>` : ''}</span>
      <span class="lmeta">${place}${laterTag(item)}${item.status === 'done' && item.rating ? stars(item.rating) : ''}${statusChip(item)}</span>
      ${quickActions(item)}
    </article>`);
}

// Wraps the searched words in <mark> inside titles and site names.
function highlight(html) {
  const query = state.filter.query.trim().toLowerCase();
  if (!query || query.startsWith('#')) return html;
  const words = query.split(/\s+/).filter((w) => w.length > 1).map((w) => esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!words.length) return html;
  const re = new RegExp(`(${words.join('|')})`, 'gi');
  return html.replace(/(<(h3|b|small)[^>]*>)([^<]*)(<\/\2>)/g, (m, open, tag, text, close) => open + text.replace(re, '<mark>$1</mark>') + close);
}

function shelfView(categoryId) {
  return (state.data.settings.shelfViews || {})[categoryId] === 'list' ? 'list' : 'grid';
}

function setShelfView(categoryId, view) {
  state.data.settings.shelfViews = { ...(state.data.settings.shelfViews || {}), [categoryId]: view };
  shelf.setSetting('shelfViews', state.data.settings.shelfViews);
  fillShelf();
}

// Switches the Shelf to a category (or 'all') with that category's own filter.
function showCategory(id) {
  state.filter.category = id;
  state.filter.status = state.filter.statusBy[id] || defaultStatus(id);
}

// Not done, unless everything in the category is a Reference (e.g. coding docs).
function defaultStatus(id) {
  const items = state.data.items.filter((item) => id === 'all' || item.category === id);
  return items.length && items.every((item) => item.status === 'ref' || item.status === 'done') && items.some((item) => item.status === 'ref')
    ? 'ref' : 'active';
}

function matchesStatus(item, status) {
  if (status === 'all') return true;
  if (status === 'active') return item.status === 'want' || item.status === 'doing'; // References are kept, not to do
  return item.status === status;
}

function matchesQuery(item) {
  const query = state.filter.query.trim().toLowerCase();
  if (!query) return true;
  if (query.startsWith('#')) {
    const tag = query.slice(1);
    return item.tags.some((t) => t.startsWith(tag));
  }
  const haystack = searchText(item);
  return query.split(/\s+/).every((word) => haystack.includes(word));
}

// The words search looks in, kept per item until it changes (a saved item
// arrives as a new object, so it gets its words worked out again).
const searchTexts = new WeakMap();
function searchText(item) {
  let text = searchTexts.get(item);
  if (text === undefined) {
    text = [item.title, item.note, item.url, item.siteName, item.takeaway, item.progress, item.fileName, item.author, item.tags.join(' ')]
      .join(' ').toLowerCase();
    searchTexts.set(item, text);
  }
  return text;
}

// Cards you dragged keep their place; new ones (0) come first. Otherwise
// things in progress first, then newest first.
function byShelfOrder(a, b) {
  const order = (a.shelfOrder || 0) - (b.shelfOrder || 0);
  if (order) return order;
  if ((a.status === 'doing') !== (b.status === 'doing')) return a.status === 'doing' ? -1 : 1;
  return b.createdAt.localeCompare(a.createdAt);
}

// A drawer shows only its first few cards: dragging among them moves them to
// the front of the whole category, the rest keep their order after them.
function mergeShelfOrder(categoryId, ids) {
  const rest = state.data.items
    .filter((item) => item.category === categoryId && !ids.includes(item.id))
    .sort(byShelfOrder)
    .map((item) => item.id);
  return [...ids, ...rest];
}

function byDoneDate(a, b) {
  return (b.doneAt || '').localeCompare(a.doneAt || '');
}

function emptyShelf() {
  const searching = state.filter.query.trim();
  const { category, status } = state.filter;
  // Nothing to do, but References (e.g. coding docs) or finished things: say so and offer them.
  const here = (wanted) => (status === 'active' && !searching
    ? state.data.items.filter((item) => item.status === wanted && visible(item) && (category === 'all' || item.category === category)).length : 0);
  const refs = here('ref');
  const done = refs ? 0 : here('done');
  const title = searching ? 'Nothing matches that' : status === 'done' ? 'Nothing finished here yet'
    : refs ? 'Nothing to do here' : done ? 'All done here' : 'Nothing here yet';
  const offer = (value, n, word) => `<button class="pill-btn primary" data-action="status-filter" data-status="${value}">${icon(STATUS_ICONS[value])}Show ${n} ${word}</button>`;
  return `
    <div class="empty-grid">
      <span class="empty-icon">${icon(searching ? 'search' : 'bookmark')}</span>
      <h2 class="cond">${title}</h2>
      ${searching
        ? `<button class="pill-btn" data-action="clear-search">${icon('x')}Clear search</button>`
        : refs ? offer('ref', refs, refs === 1 ? 'reference' : 'references')
        : done ? offer('done', done, 'done')
        : `<button class="pill-btn primary" data-action="${category === 'all' ? 'add' : 'add-in'}" data-cat="${esc(category)}">${icon('plus')}Add something</button>`}
      ${!searching && !state.data.items.length ? firstSteps() : ''}
    </div>`;
}

// --- Status and Move menus (from a card's chip and its quick actions) ----------------
function openStatusMenu(anchor, id) {
  const item = findItem(id);
  const choices = Object.entries(STATUS_LABELS).filter(([value]) => value !== 'owned' || item.kind).map(([value, label]) => ({ value, label, icon: STATUS_ICONS[value], on: item.status === value }));
  openPopover(anchor, choices, async ({ value }) => {
    if (value === item.status) return;
    if (value === 'done') return markDone(id);
    const before = item.status;
    await updateItem(id, { status: value });
    await syncLog();
    refresh();
    toast(`${STATUS_LABELS[value]}: ${item.title}`, { label: 'Undo', run: async () => { await updateItem(id, { status: before }); refresh(); } });
  });
}

function openMoveMenu(anchor, id) {
  const item = findItem(id);
  const choices = visibleCategories().map((c) => ({ value: c.id, label: c.name, icon: c.icon, on: item.category === c.id, style: colorVar(c.color) }));
  openPopover(anchor, choices, async ({ value, label }) => {
    if (value === item.category) return;
    const before = item.category;
    await updateItem(id, { category: value });
    refresh();
    toast(`Moved to ${label}.`, { label: 'Undo', run: async () => { await updateItem(id, { category: before }); refresh(); } });
  });
}

// --- Drag a category tab to move it (the same order as Edit categories) ------------
// Hidden categories that aren't showing keep their place among the others.
let draggedTab = null;

document.addEventListener('dragstart', (event) => {
  const tab = event.target.closest?.('#shelf-tabs .flag[draggable="true"]');
  if (!tab) return;
  draggedTab = tab;
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('application/x-shelf-tab', tab.dataset.tab);
  requestAnimationFrame(() => tab.classList.add('dragging'));
});

document.addEventListener('dragover', (event) => {
  if (!draggedTab) return;
  const over = event.target.closest?.('#shelf-tabs .flag[draggable="true"]');
  if (!over || over === draggedTab) return;
  event.preventDefault();
  const box = over.getBoundingClientRect();
  over.parentElement.insertBefore(draggedTab, event.clientX > box.left + box.width / 2 ? over.nextSibling : over);
});

document.addEventListener('dragend', async () => {
  if (!draggedTab) return;
  draggedTab.classList.remove('dragging');
  draggedTab = null;
  const shown = [...document.querySelectorAll('#shelf-tabs .flag[draggable="true"]')].map((tab) => tab.dataset.tab);
  const queue = [...shown];
  const moved = state.data.categories.map((c) => {
    if (!shown.includes(c.id)) return c;
    const next = queue.shift(); // the next tab, in the order you left them
    return state.data.categories.find((x) => x.id === next);
  });
  if (moved.every((c, i) => c === state.data.categories[i])) return;
  state.data.categories = await shelf.saveCategories(moved);
  fillShelf();
});
