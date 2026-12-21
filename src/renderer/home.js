// The Home screen: one thing from the shelf dealt like a card from a deck
// (tonight's pick, shown as a framed poster), then rows to browse. Things you
// saved long ago and never opened come up more often. Categories switched off
// for Home (Web design), hidden categories and References stay out of it.

// Days a week you'd like to pick something instead of scrolling (1-7, set on the Log).
function weeklyGoal() {
  const n = Math.round(Number(state.data.settings.weeklyGoal));
  return n >= 1 && n <= 7 ? n : 3;
}
const TIME_TILES = [
  ['quick', t('time.quick')],
  ['medium', t('time.medium')],
  ['long', t('time.long')],
  ['any', t('time.any')],
];
let drawing = false;

function findItem(id) {
  return state.data.items.find((item) => item.id === id);
}

// References are bookmarks to keep, not things to do, so Home never deals
// them, nor books set to Not now (they live in the Library until you start one).
// Up next books wait for the ones you're reading: while a book or manga is in
// progress, Home doesn't deal them (Keep going has your books then). Things
// put off with Later stay away until their day, and then come, even from a
// category that's off Home (you asked for them back).
function homeItems() {
  const reading = readingSomething();
  return state.data.items.filter((item) => !['done', 'ref', 'owned'].includes(item.status) && !item.toSort && (onHome(item) || (isDue(item) && visible(item)))
    && !(reading && item.kind && item.status === 'want') && !isParked(item));
}

function readingSomething() {
  return state.data.items.some((item) => item.kind && item.status === 'doing' && visible(item));
}

function fitsTime(item) {
  if (state.time === 'any' || state.time === 'long') return true;
  if (state.time === 'medium') return item.time !== 'long';
  return item.time === 'quick';
}

// Older and never-opened things weigh more, so they surface instead of sinking.
function weight(item) {
  let w = 1 + Math.min(daysSince(item.openedAt || item.createdAt) / 7, 4);
  if (!item.openedAt) w += 2;
  if (item.status === 'doing') w += 1.5;
  if (state.time !== 'any' && item.time === state.time) w *= 2;
  return w;
}

function pickNext() {
  const pool = homeItems().filter(fitsTime);
  if (!pool.length) return null;
  const fresh = pool.filter((item) => !state.recent.includes(item.id));
  const choices = fresh.length ? fresh : pool.filter((item) => item.id !== state.current);
  const list = choices.length ? choices : pool;
  // What you saved for today (or a day already past) comes first, oldest day first.
  const due = list.filter(isDue).sort((a, b) => a.later.localeCompare(b.later));
  if (due.length) return due[0];
  let roll = Math.random() * list.reduce((sum, item) => sum + weight(item), 0);
  for (const item of list) {
    roll -= weight(item);
    if (roll <= 0) return item;
  }
  return list[list.length - 1];
}

function setCurrent(item) {
  state.current = item ? item.id : null;
  if (item) state.recent = [item.id, ...state.recent.filter((id) => id !== item.id)].slice(0, 3);
}

// Slides the current card away and deals the next one.
function drawNext() {
  if (drawing) return;
  const next = pickNext();
  const card = $('#draw-card');
  if (!card || !next) {
    setCurrent(next);
    return render();
  }
  drawing = true;
  card.classList.add('leaving');
  setTimeout(() => {
    setCurrent(next);
    render();
    $('#draw-card')?.classList.add('arriving');
    drawing = false;
  }, 200);
}

// Opening, finishing and reading (moving your place) all count as a day you
// picked something from the shelf.
const ACTIVE_TYPES = ['open', 'done', 'progress', 'note'];

// Days this week (from Monday) with something opened, read or finished.
function daysThisWeek() {
  const monday = new Date();
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const days = new Set();
  for (const entry of state.data.log) {
    if (ACTIVE_TYPES.includes(entry.type) && new Date(entry.at) >= monday) days.add(dayKey(entry.at));
  }
  return days;
}

function renderHome(root) {
  const current = findItem(state.current);
  if (!current || !homeItems().includes(current) || !fitsTime(current)) setCurrent(pickNext());
  const item = findItem(state.current);
  const week = daysThisWeek().size;
  const goal = weeklyGoal();

  root.innerHTML = `
    <section class="home">
      ${pageHead(momentTitle(), `
        <button class="goal-pill" data-nav="log" title="${t('home.goalTip', { goal })}">
          ${goalSquares(week, goal)}<span>${t('home.goal', { done: Math.min(week, goal), goal })}</span>
        </button>`)}
      <div class="hero">
        <div class="hero-stage">${item ? poster(item) : emptyPoster()}</div>
        <aside class="hero-side">
          <h2 class="side-title cond">${t('home.howLong')}</h2>
          <div class="time-grid">${TIME_TILES.map(timeTile).join('')}</div>
        </aside>
      </div>
      ${feedbackCard()}
      ${inboxRow()}
      ${toSortRow()}
      ${rows(item)}
    </section>`;
}

// Shared from the phone and not looked at yet. Opening one and saving it, or
// "Keep all", moves it onto the shelf.
function inboxRow() {
  const items = state.data.items.filter((item) => item.inbox && visible(item))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (!items.length) return '';
  return row(`${icon('telegram')}${t('home.fromPhone')}<span class="count-chip">${items.length}</span>`, items, 'cards',
    `<button class="pill-btn small" data-action="inbox-keep" title="${t('home.keepAllTip')}">${icon('check')}${t('home.keepAll')}</button>`);
}

// Bookmarks brought in from a browser that haven't got their category yet.
function toSortRow() {
  const items = waitingToSort();
  if (!items.length) return '';
  return row(`${icon('bookmark')}${t('home.toSort')}<span class="count-chip">${items.length}</span>`, items.slice(0, 20), 'cards',
    `<button class="pill-btn small" data-action="sort-links" title="${t('home.sortTip')}">${icon('tags')}${t('home.sort')}</button>`);
}

function timeTile([value, label]) {
  return `<button class="time-tile ${state.time === value ? 'on' : ''}" data-action="time" data-time="${value}">
    ${icon(value)}<span class="cond">${label}</span></button>`;
}

// What the big button does for this item, and its label (in a span, so a
// long one like "Open docs.npmjs.com" shortens with "..." to keep one row).
function primaryAction(item) {
  const id = esc(item.id);
  if (item.kind && item.url) {
    const next = item.status === 'want' ? 1 : item.at + (item.total && item.at >= item.total ? 0 : 1);
    return `<button class="pill-btn primary" data-action="open" data-id="${id}" title="${t('home.openEnter')}">${icon('play')}<span>${linkFollows(item) ? t('home.read', { unit: UNIT_SHORT[item.unit], at: next }) : t('home.open')}</span></button>`;
  }
  if (item.kind) return `<button class="pill-btn primary" data-action="book" data-id="${id}" title="${t('home.openPageEnter')}">${icon('book')}<span>${t('home.open')}</span></button>`;
  if (item.url || item.file) return `<button class="pill-btn primary" data-action="open" data-id="${id}" title="${item.url ? t('home.openSite', { site: esc(item.siteName || hostOf(item.url)) }) : t('home.openEnter')}">${icon('play')}<span>${t('home.open')}</span></button>`;
  if (item.status === 'want') return `<button class="pill-btn primary" data-action="start" data-id="${id}" title="${t('home.startTip')}">${icon('play')}<span>${t('home.start')}</span></button>`;
  return `<button class="pill-btn primary" data-action="edit" data-id="${id}" title="${t('home.updateTip')}">${icon('pencil')}<span>${t('home.update')}</span></button>`;
}

// One line under the title: why you saved it, or how far you are.
function whyLine(item) {
  if (item.note) return item.note;
  if (item.kind && item.total && item.at) {
    const left = Math.max(0, item.total - item.at);
    return left ? t('home.left', { count: left, units: UNIT_WORDS[item.unit] }) : t('home.atEnd');
  }
  if (item.kind && item.at) return t('home.place', { unit: UNIT_SHORT[item.unit], at: item.at });
  return item.description || (item.openedAt ? t('home.opened', { ago: timeAgo(item.openedAt) }) : t('home.neverOpened'));
}

// Tonight's pick: a framed poster. The picture sits whole on its category's
// colour; a book or manga carries its ribbon.
function poster(item) {
  const cat = categoryOf(item);
  const id = esc(item.id);
  const kindTag = item.kind ? (item.kind === 'manga' ? t('common.manga') : t('common.book')) : cat.name;
  const tags = [
    `<span class="tag pop">${icon(item.kind ? (item.kind === 'manga' ? 'manga' : 'book') : cat.icon)}${esc(kindTag)}</span>`,
    item.kind ? `<span class="tag">${esc(placeText(item))}</span>` : `<span class="tag">${esc(TIME_LABELS[item.time] || '')}</span>`,
    item.status === 'doing' && !item.kind && item.progress ? `<span class="tag">${t('home.upTo', { progress: esc(item.progress) })}</span>` : '',
    laterTag(item),
  ].join('');
  return `
    <article class="poster ${item.kind ? 'is-book' : ''}" id="draw-card" style="${colorVar(cat.color)}">
      <div class="poster-copy">
        <div class="tags">${tags}</div>
        <h2 class="cond" title="${esc(item.title)}">${esc(item.title || hostOf(item.url) || t('common.untitled'))}</h2>
        <p class="why">${esc(whyLine(item))}</p>
        ${item.kind && item.total && item.status !== 'want' ? `<div class="bar"><i style="width:${percent(item)}%"></i></div>` : ''}
        <div class="poster-actions">
          ${primaryAction(item)}
          <button class="pill-btn" data-action="draw">${icon('shuffle')}${t('home.another')}<kbd>${t('home.space')}</kbd></button>
          <button class="pill-btn" data-action="done" data-id="${id}" title="${t('home.doneTip')}">${icon('check')}${t('common.done')}</button>
          <button class="round-btn" data-action="later-menu" data-id="${id}" title="${t('home.laterTip')}">${icon('hourglass')}</button>
          <button class="round-btn" data-action="edit" data-id="${id}" title="${t('home.editTip')}">${icon('pencil')}</button>
        </div>
      </div>
      <div class="poster-pic" ${item.kind ? `data-action="book" data-id="${id}" tabindex="0" title="${t('home.openPage')}"` : ''}>
        ${cover(item, 'fill')}
        ${ribbon(item, 'big')}
      </div>
    </article>`;
}

function emptyPoster() {
  const waiting = homeItems().length;
  const fresh = !state.data.items.length; // nothing saved at all: show how to start
  let title = t('home.nothingShort');
  if (fresh) title = t('home.saveFirst');
  else if (!state.data.items.some(onHome)) title = t('home.shelfEmpty');
  else if (!waiting) title = t('home.allSeen');
  const button = waiting
    ? `<button class="pill-btn primary" data-action="time" data-time="any">${icon('any')}${t('home.showAll')}</button>`
    : `<button class="pill-btn primary" data-action="add">${icon('plus')}${t('home.addSomething')}</button>`
      + (fresh ? `<button class="pill-btn" data-action="add-book" data-kind="book">${icon('book')}${t('home.addBook')}</button>` : '');
  return `
    <article class="poster empty" style="--c: var(--slate)">
      <div class="poster-copy">
        <h2 class="cond">${title}</h2>
        <div class="poster-actions">${button}</div>
        ${fresh ? firstSteps() : ''}
      </div>
      <div class="poster-pic"><div class="cover plain fill">${icon('bookmark')}</div></div>
    </article>`;
}

// Rows to browse under the poster. The same item never shows in two rows.
// "Saved and forgotten" = saved a month or more ago and never opened.
function rows(hero) {
  const items = homeItems().filter((item) => item !== hero && !item.inbox);
  const today = dayKey(new Date());
  // Nothing on the go: your Up next books, in your order.
  const nextBooks = items.filter((item) => item.kind && item.status === 'want').sort(byReadingOrder);
  const doing = items.filter((item) => item.status === 'doing')
    .sort((a, b) => (b.openedAt || b.updatedAt || '').localeCompare(a.openedAt || a.updatedAt || ''));
  // Shuffled once a day, so the row changes but doesn't jump around while you look.
  const quick = items.filter((item) => item.status === 'want' && item.time === 'quick' && !nextBooks.includes(item))
    .sort((a, b) => hash(a.id + today) - hash(b.id + today)).slice(0, 12);
  const forgotten = items.filter((item) => item.status === 'want' && !item.openedAt && daysSince(item.createdAt) >= 30
    && !quick.includes(item) && !nextBooks.includes(item))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(0, 12);
  const books = doing.filter((item) => item.kind);
  const others = doing.filter((item) => !item.kind);
  return row(t('home.pickNext'), nextBooks, 'covers')
    + row(t('home.keepGoing'), books, 'covers', `<span class="hint">${t('home.tapRibbon')}</span>`)
    + row(books.length ? t('home.alsoDoing') : t('home.keepGoing'), others, 'cards')
    + row(t('home.quick'), quick, 'cards')
    + row(t('home.forgotten'), forgotten, 'cards');
}

// A small cover with its ribbon, a progress hairline, title and place.
function coverCard(item) {
  const id = esc(item.id);
  return `
    <article class="cover-card" style="${bookColor(item)}" data-id="${id}">
      <div class="cc-cover" data-action="book" data-id="${id}" tabindex="0" title="${t('home.openPage')}">${cover(item, 'fill')}
        ${item.url ? `<button class="read-btn" data-action="open" data-id="${id}" title="${esc(readLabel(item))}" aria-label="${esc(readLabel(item))}">${icon('play')}</button>` : ''}</div>
      ${ribbon(item)}
      <div class="hair"><i style="width:${item.total ? percent(item) : 0}%"></i></div>
      <h3>${esc(item.title)}</h3>
      <span class="muted">${esc(placeText(item))}</span>
    </article>`;
}

function row(title, items, shape, tools = '') {
  if (!items.length) return '';
  return `
    <section class="row">
      <div class="row-head">
        <h2 class="cond">${title}</h2>
        <div class="row-tools">
          ${tools}
          <button class="round-btn sm" data-action="scroll" data-dir="-1" title="${t('common.back')}">${icon('caret-left')}</button>
          <button class="round-btn sm" data-action="scroll" data-dir="1" title="${t('page.more')}">${icon('caret-right')}</button>
        </div>
      </div>
      <div class="row-track ${shape}">${items.map((item) => (shape === 'covers' ? coverCard(item) : tile(item))).join('')}</div>
    </section>`;
}
