// The Trash (... menu): everything you delete waits here for 30 days (links,
// books, files, all of it), then goes for good. Restore puts a thing back
// exactly as it was; "Delete for good" asks first (main.js trash:empty).

// Deleting anywhere goes through here: to the Trash, with Undo right away.
async function trashItems(ids, message) {
  if (!ids.length) return;
  const gone = new Set(ids);
  state.data.trash = await shelf.deleteItems(ids);
  state.data.items = state.data.items.filter((item) => !gone.has(item.id));
  refresh();
  toast(message || `Moved ${ids.length} ${ids.length === 1 ? 'thing' : 'things'} to the Trash.`, {
    label: 'Undo',
    run: () => restoreItems(ids),
  });
}

// A picture, moment or character deleted on a Book page: it's in the Trash
// now (store.js trashPart); Undo puts that same one back.
// redraw: how to draw the page again (the Moments tab keeps what you're typing).
async function trashedPart(item, partId, message, redraw = render) {
  upsertItem(item);
  redraw();
  state.data.trash = await shelf.getTrash();
  toast(message, { label: 'Undo', run: () => restoreItems([partId]) });
}

async function restoreItems(ids) {
  const { items, trash } = await shelf.restoreItems(ids);
  state.data.trash = trash;
  for (const item of items) upsertItem(item);
  if (state.view === 'book') render(); // a picture or character back on this page
  else refresh();
  if ($('#trash').open) drawTrash();
  if ($('#import').open && imp.step === 'sort') redrawSort(); // links put back while sorting
  return items;
}

function openTrash() {
  drawTrash();
  const dlg = $('#trash');
  if (!dlg.open) dlg.showModal();
}

function drawTrash() {
  const list = state.data.trash || [];
  $('#trash').innerHTML = `
    <div class="sheet trash">
      <header class="sheet-head">
        <h2>Trash</h2>
        <button type="button" class="round-btn flat" data-trash="close" title="Close (Esc)">${icon('x')}</button>
      </header>
      <div class="sheet-body trash-body">
        ${list.length ? `
          <p class="set-state">${icon('info')}Deleted things wait here for 30 days, then go for good.</p>
          <div class="trash-list">${list.map(trashRow).join('')}</div>`
        : `<div class="empty-grid">
            <span class="empty-icon">${icon('trash')}</span>
            <h2 class="cond">The Trash is empty</h2>
          </div>`}
      </div>
      ${list.length ? `
        <footer class="sheet-foot">
          <button type="button" class="pill-btn flat danger" data-trash="empty">${icon('trash')}Empty the Trash</button>
          <span class="spacer"></span>
          <button type="button" class="pill-btn accent" data-trash="restore-all">${icon('undo')}Restore all ${list.length}</button>
        </footer>` : ''}
    </div>`;
}

function trashRow(item) {
  if (item.part) return partRow(item);
  const cat = categoryOf(item);
  const id = esc(item.id);
  const where = item.kind ? (item.kind === 'manga' ? 'Manga' : 'Book') : item.siteName || hostOf(item.url) || (item.file ? 'File' : cat.name);
  return `
    <div class="lrow trow" style="${colorVar(cat.color)}" data-id="${id}">
      <span class="lpic">${cover(item, 'fill')}</span>
      <span class="lmain"><b>${esc(item.title || hostOf(item.url) || 'Untitled')}</b><small>${esc(where)}, deleted ${esc(timeAgo(item.deletedAt))}</small></span>
      <span class="lmeta">
        <button type="button" class="pill-btn small" data-trash="restore" data-id="${id}" title="Put it back where it was">${icon('undo')}Restore</button>
        <button type="button" class="round-btn flat small" data-trash="forever" data-id="${id}" title="Delete for good">${icon('trash')}</button>
      </span>
    </div>`;
}

// A picture, moment or character: its photo (if any) and where it came from.
function partRow(entry) {
  const id = esc(entry.id);
  const pic = entry.entry.photo ? `<img src="${fileUrl(entry.entry.photo)}" alt="" loading="lazy">`
    : `<span class="cover plain">${icon(entry.part === 'character' ? 'users' : 'quote')}</span>`;
  const book = state.data.items.some((item) => item.id === entry.itemId);
  return `
    <div class="lrow trow part" data-id="${id}">
      <span class="lpic">${pic}</span>
      <span class="lmain"><b>${esc(entry.label)}</b><small>${book ? '' : 'Its book is not on your shelf, '}deleted ${esc(timeAgo(entry.deletedAt))}</small></span>
      <span class="lmeta">
        <button type="button" class="pill-btn small" data-trash="restore" data-id="${id}" title="Put it back in its book"${book ? '' : ' disabled'}>${icon('undo')}Restore</button>
        <button type="button" class="round-btn flat small" data-trash="forever" data-id="${id}" title="Delete for good">${icon('trash')}</button>
      </span>
    </div>`;
}

$('#trash').addEventListener('click', async (event) => {
  const el = event.target.closest('[data-trash]');
  if (!el) return;
  const what = el.dataset.trash;
  if (what === 'close') return $('#trash').close();
  if (what === 'restore') {
    const entry = (state.data.trash || []).find((x) => x.id === el.dataset.id);
    const [item] = await restoreItems([el.dataset.id]);
    if (!item) return entry && entry.part && toast('Put its book back first, then this.');
    return toast(`Put back: ${entry && entry.part ? entry.label : item.title || hostOf(item.url)}`);
  }
  if (what === 'restore-all') {
    const before = (state.data.trash || []).length;
    await restoreItems((state.data.trash || []).map((item) => item.id));
    const n = before - state.data.trash.length;
    return toast(`Put back ${n} ${n === 1 ? 'thing' : 'things'}.`);
  }
  if (what === 'forever' || what === 'empty') {
    const trash = await shelf.emptyTrash(what === 'forever' ? [el.dataset.id] : undefined);
    if (!trash) return; // you said Cancel
    state.data.trash = trash;
    drawTrash();
  }
});
