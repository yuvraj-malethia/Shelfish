// The Log's day: pick a day (a square in the calendar, a flag of the week, or
// Go to a date) and what you did that day hangs on a washing line across the
// whole day, 00:00 to midnight, each thing at the time you did it.
//
// state.logDay   'YYYY-MM-DD' (this session only; unset = today)
// state.logMonth the month open in Go to a date ('YYYY-MM'), or null
// state.logPile  the burst of saved links that was opened out, or null
//
// What happened comes from the log the app already keeps: add (saved), open,
// progress (pages or chapters), done and note. Nothing new is stored.

const PILE_MIN = 4;          // this many links saved close together become one pile
const PILE_GAP = 10 * 60000; // "close together" = within 10 minutes of the one before
const LINE_SAG = 22;         // how far the string hangs down in the middle (px)
const BOOK_SCALE = 0.58;     // books on the line, against their real size (reading.js CM)
const CARD_W = 112;          // a link's card

function shownDay() {
  const today = startOfDay(new Date());
  const day = state.logDay ? fromDayKey(state.logDay) : today;
  return day > today ? today : day;
}

function fromDayKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function startOfDay(date) {
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  return day;
}

// One row per thing you did that day; pages read on one book add up into one
// row, and a moment written about a book that day rides on that book.
function dayRows(day) {
  const key = dayKey(day);
  const rows = [];
  const read = new Map();
  for (const entry of state.data.log) {
    if (dayKey(entry.at) !== key) continue;
    const item = state.data.items.find((one) => one.id === entry.itemId);
    if (!item || !visible(item)) continue;
    if (entry.type === 'progress') {
      const row = read.get(item.id);
      if (row) { row.to = entry.value; row.delta += entry.delta || 0; continue; }
      const fresh = { at: entry.at, kind: 'read', item, to: entry.value, delta: entry.delta || 0, unit: entry.unit };
      read.set(item.id, fresh);
      rows.push(fresh);
      continue;
    }
    if (entry.type === 'note') {
      const note = (item.notes || []).find((one) => dayKey(one.at) === key && one.text);
      const host = rows.find((row) => row.item.id === item.id);
      if (host) { if (note && !host.note) host.note = note; continue; }
      rows.push({ at: entry.at, kind: 'note', item, note });
      continue;
    }
    if (['add', 'open', 'done'].includes(entry.type)) rows.push({ at: entry.at, kind: entry.type, item });
  }
  return rows.filter((row) => row.kind !== 'read' || row.delta > 0).sort((a, b) => a.at.localeCompare(b.at));
}

// Links saved in a burst (an import, a folder sorted at once) would cover the
// line from end to end: they become one pile until you open it.
function pileUp(rows) {
  const out = [];
  let run = [];
  const flush = () => {
    if (run.length >= PILE_MIN) out.push({ ...run[0], kind: 'pile', rows: run, id: run[0].at });
    else out.push(...run);
    run = [];
  };
  for (const row of rows) {
    const last = run[run.length - 1];
    if (row.kind === 'add' && (!last || new Date(row.at) - new Date(last.at) <= PILE_GAP)) { run.push(row); continue; }
    flush();
    if (row.kind === 'add') run.push(row); else out.push(row);
  }
  flush();
  return out.flatMap((row) => (row.kind === 'pile' && state.logPile === row.id ? row.rows : [row]));
}

// The colour of a day: the thing you spent most on (a book's pages count most).
function dayColor(rows) {
  if (!rows.length) return '';
  const top = rows.reduce((best, row) => ((row.delta || 1) > (best.delta || 1) ? row : best), rows[0]);
  return top.item.color || top.item.spineColor || colorValue(categoryOf(top.item).color);
}

function timeOf(iso) {
  return new Date(iso).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });
}

function rowWords(row) {
  if (row.kind === 'read') return `${icon('book')}${row.unit === 'chapter' ? t('log.lineChapters', { count: row.delta }) : t('log.linePages', { count: row.delta })}`;
  if (row.kind === 'add') return `${icon('plus')}${t('log.lineSaved')}`;
  if (row.kind === 'pile') return `${icon('plus')}${t('log.daySaved', { count: row.rows.length })}`;
  if (row.kind === 'open') return `${icon('external')}${t('log.lineOpened')}`;
  if (row.kind === 'done') return `${icon('check-circle')}${t('log.lineFinished')}`;
  return `${icon('quote')}${t('log.lineMoment')}`;
}

function rowWidth(row) {
  if (!row.item.kind) return CARD_W;
  return Math.max(Math.round(bookBox(row.item).w * CM * BOOK_SCALE), 64);
}

// One thing on the line: a book at its own size (with a ribbon at the page you
// reached, stars when finished), a link as its card, a pile as stacked cards.
function lineThing(row) {
  const item = row.item;
  const label = `<span class="dl-label ${row.kind}"><b>${timeOf(row.at)}</b>${rowWords(row)}</span>`;
  const slip = row.note ? `<span class="dl-slip">${icon('quote')}<i>${esc(row.note.text)}</i></span>` : '';
  let art;
  if (row.kind === 'pile') {
    art = `<span class="dl-art dl-pile" style="--w:${CARD_W}px">${row.rows.slice(0, 3).reverse().map((one) => `<span class="dl-card" style="${bookColor(one.item)}">${cover(one.item)}</span>`).join('')}</span>`;
    return `<button type="button" class="dl-thing pile" data-action="log-pile" data-pile="${esc(row.id)}" title="${esc(t('log.openPile'))}">${art}${label}</button>`;
  }
  if (item.kind) {
    const { h, w } = bookBox(item);
    const ribbon = row.kind === 'read' ? `<span class="dl-ribbon"><small>${row.unit === 'chapter' ? t('log.chapterShort') : t('log.pageShort')}</small><b>${esc(String(row.to))}</b></span>` : '';
    const rated = row.kind === 'done' && item.rating ? `<span class="dl-stars">${stars(item.rating)}</span>` : '';
    art = `<span class="dl-art book" style="--h:${Math.round(h * CM * BOOK_SCALE)}px; --w:${rowWidth(row)}px">${item.image ? `<img src="${esc(item.image)}" alt="" loading="lazy">` : `<span class="dl-nocover cond">${esc(item.title)}</span>`}${ribbon}${rated}</span>`;
  } else {
    art = `<span class="dl-art link" style="--w:${CARD_W}px">${cover(item)}<span class="dl-title">${esc(item.title)}</span></span>`;
  }
  return `<button type="button" class="dl-thing ${row.kind}" style="${bookColor(item)}" data-action="${item.kind ? 'book' : 'edit'}" data-id="${esc(item.id)}" title="${esc(item.title)}">${slip}${art}${label}</button>`;
}

function weekFlags(day, today) {
  const monday = new Date(day);
  monday.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  let out = '';
  for (let i = 0; i < 7; i++) {
    const date = new Date(monday);
    date.setDate(monday.getDate() + i);
    const future = date > today;
    const rows = future ? [] : dayRows(date);
    const color = dayColor(rows);
    const on = date.getTime() === day.getTime();
    out += `<button class="flag day-flag ${on ? 'on' : ''} ${rows.length ? '' : 'quiet'}" role="tab" aria-selected="${on}" data-action="log-day" data-day="${dayKey(date)}" ${future ? 'disabled' : ''}>
      <span class="day-dot" style="${color ? `background:${color}` : ''}"></span><span>${esc(date.toLocaleDateString(dateLocale(), { weekday: 'short', day: 'numeric' }))}</span>${rows.length ? `<span class="n">${rows.length}</span>` : ''}</button>`;
  }
  return out;
}

// Go to a date: a month you can page through; each day has the colour of what
// you did, and the years with anything in them sit at the bottom.
function monthPicker(day, today) {
  const [y, m] = (state.logMonth || dayKey(day).slice(0, 7)).split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const start = new Date(first);
  start.setDate(1 - ((first.getDay() + 6) % 7));
  const names = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    names.push(`<span class="mp-dow">${esc(d.toLocaleDateString(dateLocale(), { weekday: 'narrow' }))}</span>`);
  }
  let cells = '';
  for (let i = 0; i < 42; i++) {
    const date = new Date(start);
    date.setDate(start.getDate() + i);
    const future = date > today;
    const color = future ? '' : dayColor(dayRows(date));
    const cls = [date.getMonth() !== first.getMonth() && 'out', date.getTime() === today.getTime() && 'today', date.getTime() === day.getTime() && 'on'].filter(Boolean).join(' ');
    cells += `<button class="mp-day ${cls}" data-action="log-day" data-day="${dayKey(date)}" ${future ? 'disabled' : ''} title="${esc(date.toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' }))}">${date.getDate()}${color ? `<i style="background:${color}"></i>` : ''}</button>`;
  }
  const firstYear = state.data.log.length ? new Date(state.data.log[0].at).getFullYear() : today.getFullYear();
  let years = '';
  for (let year = Math.min(firstYear, today.getFullYear()); year <= today.getFullYear(); year++) {
    years += `<button class="chip ${year === y ? 'on' : ''}" data-action="log-year" data-year="${year}">${year}</button>`;
  }
  const lastMonth = first.getFullYear() === today.getFullYear() && first.getMonth() === today.getMonth();
  return `<div class="month-pick" role="dialog" aria-label="${esc(t('log.goToDate'))}">
    <div class="mp-head">
      <button class="round-btn tiny" data-action="log-month" data-dir="-1" title="${esc(t('log.monthBefore'))}">${icon('caret-left')}</button>
      <b class="cond">${esc(first.toLocaleDateString(dateLocale(), { month: 'long', year: 'numeric' }))}</b>
      <button class="round-btn tiny" data-action="log-month" data-dir="1" ${lastMonth ? 'disabled' : ''} title="${esc(t('log.monthAfter'))}">${icon('caret-right')}</button>
    </div>
    <div class="mp-grid">${names.join('')}${cells}</div>
    <div class="mp-foot"><button class="pill-btn small" data-action="log-today">${t('log.today')}</button><span class="mp-years">${years}</span></div>
  </div>`;
}

function dayPills(rows) {
  const sum = (unit) => rows.filter((row) => row.kind === 'read' && row.unit === unit).reduce((n, row) => n + row.delta, 0);
  const count = (kind) => rows.filter((row) => row.kind === kind).length;
  const pills = [];
  if (sum('page')) pills.push(`${icon('book')}${t('log.linePages', { count: sum('page') })}`);
  if (sum('chapter')) pills.push(`${icon('manga')}${t('log.lineChapters', { count: sum('chapter') })}`);
  if (count('add')) pills.push(`${icon('plus')}${t('log.daySaved', { count: count('add') })}`);
  if (count('open')) pills.push(`${icon('external')}${t('log.dayOpened', { count: count('open') })}`);
  if (count('done')) pills.push(`${icon('check-circle')}${t('log.dayFinished', { count: count('done') })}`);
  return pills.map((html) => `<span class="chip">${html}</span>`).join('');
}

// The line itself. Things are placed at their minute in placeDayLine(), once
// the line has a width; here they only get their hour and their width.
function dayLine(rows) {
  const things = pileUp(rows);
  // A note slip sticks out about 120px beside its book: count it, so a busy
  // day scrolls sideways instead of covering a note.
  const room = things.reduce((n, row) => n + (row.kind === 'pile' ? CARD_W : rowWidth(row)) + 12 + (row.note ? 120 : 0), 0);
  const ticks = [0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => {
    const at = new Date(2000, 0, 1, h % 24);
    return `<span style="left:${(h / 24) * 100}%">${esc(at.toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' }))}</span>`;
  }).join('');
  const pegs = things.map((row) => {
    const at = new Date(row.at);
    const w = row.kind === 'pile' ? CARD_W : rowWidth(row);
    return `<div class="dl-peg" data-h="${at.getHours() + at.getMinutes() / 60}" data-w="${w}" style="width:${w}px">${lineThing(row)}</div>`;
  }).join('');
  return `<div class="day-scroll"><div class="day-line" style="min-width:${room + 40}px">
    <svg class="dl-string" viewBox="0 0 100 ${LINE_SAG * 2 + 4}" preserveAspectRatio="none" aria-hidden="true"><path d="M0 2 Q 50 ${LINE_SAG * 2 + 2} 100 2"/></svg>
    <i class="dl-post left"></i><i class="dl-post right"></i>
    <div class="dl-ticks">${ticks}</div>${pegs}
  </div></div>`;
}

function dayView() {
  const today = startOfDay(new Date());
  const day = shownDay();
  const rows = dayRows(day);
  const isToday = day.getTime() === today.getTime();
  const weekAhead = new Date(day);
  weekAhead.setDate(day.getDate() + 7 - ((day.getDay() + 6) % 7));
  const empty = `<p class="day-empty">${icon('log')}${isToday ? t('log.emptyToday') : t('log.emptyDay')}</p>`;
  return `<section class="log-day" id="log-day">
    <div class="day-top">
      <nav class="flags day-flags" role="tablist">${weekFlags(day, today)}</nav>
      <span class="day-nav">
        <button class="round-btn small" data-action="log-week" data-dir="-1" title="${esc(t('log.weekBefore'))}">${icon('caret-left')}</button>
        <button class="round-btn small" data-action="log-week" data-dir="1" ${weekAhead > today ? 'disabled' : ''} title="${esc(t('log.weekAfter'))}">${icon('caret-right')}</button>
        <button class="pill-btn small" data-action="log-today" ${isToday ? 'disabled' : ''}>${t('log.today')}</button>
        <button class="pill-btn small ${state.logMonth ? 'on-warn' : ''}" data-action="log-pick" aria-expanded="${Boolean(state.logMonth)}">${icon('log')}${t('log.goToDate')}</button>
      </span>
    </div>
    <div class="tabsheet day-sheet">
      <div class="day-head">
        <span class="day-steps">
          <button class="round-btn tiny" data-action="log-step" data-dir="-1" title="${esc(t('log.dayBefore'))}">${icon('caret-left')}</button>
          <button class="round-btn tiny" data-action="log-step" data-dir="1" ${isToday ? 'disabled' : ''} title="${esc(t('log.dayAfter'))}">${icon('caret-right')}</button>
        </span>
        <h2 class="cond">${esc(day.toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long', ...(day.getFullYear() !== today.getFullYear() && { year: 'numeric' }) }))}</h2><span class="day-pills">${dayPills(rows)}</span></div>
      ${rows.length ? dayLine(rows) : empty}
    </div>
    ${state.logMonth ? monthPicker(day, today) : ''}
  </section>`;
}

// Things go at their minute; when two would overlap, the later one moves right
// (and back left at the end of the day), and each hangs as low as the string
// sags there.
function placeDayLine(root = document) {
  const line = root.querySelector('.day-line');
  if (!line) return;
  const W = line.clientWidth;
  // A peg takes as much room as its thing or its label, whichever is wider,
  // and a note slip on it counts too (3.5.0: a late note was covered by the
  // next thing). lo / hi = how far it reaches left / right of its own x.
  const pegs = [...line.querySelectorAll('.dl-peg')].map((el) => {
    const thing = Number(el.dataset.w);
    const w = Math.max(thing, el.querySelector('.dl-label').offsetWidth);
    const slip = el.querySelector('.dl-slip');
    const p = { el, thing, w, slip, lo: 0, hi: w, x: (Number(el.dataset.h) / 24) * W - w / 2 };
    if (slip) {
      const sw = slip.offsetWidth;
      const at = (w - thing) / 2; // where the thing starts inside the peg's room
      p.right = { lo: 0, hi: Math.max(w, at + 0.12 * thing + sw) }; // the slip hangs to the right...
      p.left = { lo: Math.min(0, at + 0.88 * thing - sw), hi: w }; // ...or to the left
    }
    return p;
  });
  // A slip hangs to the right unless the next thing (or the end of the day)
  // is too close there; then it hangs to the left, if there is more room there.
  pegs.forEach((p, i) => {
    if (!p.slip) return;
    const next = pegs[i + 1];
    const before = pegs[i - 1];
    const roomRight = Math.min(next ? next.x + next.lo : Infinity, W) - (p.x + p.right.hi);
    const roomLeft = (p.x + p.left.lo) - Math.max(before ? before.x + before.hi : -Infinity, 0);
    const toLeft = roomRight < 10 && roomLeft > roomRight;
    Object.assign(p, toLeft ? p.left : p.right);
    p.slip.classList.toggle('left', toLeft);
  });
  let right = -Infinity;
  for (const p of pegs) { p.x = Math.max(p.x, right + 10 - p.lo, -p.lo); right = p.x + p.hi; }
  let left = W;
  for (const p of pegs.slice().reverse()) { p.x = Math.min(p.x, left - 10 - p.hi); left = p.x + p.lo; }
  right = -Infinity;
  for (const p of pegs) { p.x = Math.max(p.x, right + 6 - p.lo, -p.lo); right = p.x + p.hi; }
  for (const p of pegs) {
    const t = Math.min(1, Math.max(0, (p.x + p.w / 2) / W));
    p.el.style.left = `${Math.round(p.x + (p.w - p.thing) / 2)}px`;
    p.el.style.top = `${Math.round(16 + 4 * LINE_SAG * t * (1 - t))}px`;
  }
}

function setLogDay(key) {
  state.logDay = key;
  state.logMonth = null;
  state.logPile = null;
  render();
}

// One day back or on (3.4.0): the buttons by the date, and the left and right
// arrow keys on the Log. The phone swipes the day sheet for this.
function moveLogDay(dir) {
  const day = shownDay();
  day.setDate(day.getDate() + dir);
  const today = startOfDay(new Date());
  if (day > today) return;
  setLogDay(dayKey(day));
}

function moveLogWeek(dir) {
  const day = shownDay();
  day.setDate(day.getDate() + dir * 7);
  const today = startOfDay(new Date());
  setLogDay(dayKey(day > today ? today : day));
}

function toggleLogPicker() {
  state.logMonth = state.logMonth ? null : dayKey(shownDay()).slice(0, 7);
  render();
}

function moveLogMonth(dir, year) {
  const [y, m] = (state.logMonth || dayKey(shownDay()).slice(0, 7)).split('-').map(Number);
  const date = year ? new Date(year, m - 1, 1) : new Date(y, m - 1 + dir, 1);
  const today = startOfDay(new Date());
  const last = new Date(today.getFullYear(), today.getMonth(), 1);
  state.logMonth = dayKey(date > last ? last : date).slice(0, 7);
  render();
}

function openLogPile(id) {
  state.logPile = state.logPile === id ? null : id;
  render();
}

// The calendar's squares: a click opens that day. The calendar is one stop for
// the keyboard (not 182): up and down move a day, left and right a week.
document.addEventListener('click', (event) => {
  const cell = event.target.closest('.heat-grid i[data-day]');
  if (cell) setLogDay(cell.dataset.day);
});
document.addEventListener('keydown', (event) => {
  const STEPS = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };
  if (!event.target.matches || !event.target.matches('.heat-grid') || !(event.key in STEPS)) return;
  event.preventDefault();
  const day = shownDay();
  day.setDate(day.getDate() + STEPS[event.key]);
  const first = document.querySelector('.heat-grid i[data-day]');
  if (first && dayKey(day) < first.dataset.day) return;
  const today = startOfDay(new Date());
  setLogDay(dayKey(day > today ? today : day));
  document.querySelector('.heat-grid')?.focus();
});

// Esc or a click outside closes Go to a date.
document.addEventListener('mousedown', (event) => {
  if (!state.logMonth || event.target.closest('.month-pick, [data-action="log-pick"]')) return;
  state.logMonth = null;
  render();
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !state.logMonth || document.querySelector('dialog[open]')) return;
  event.stopPropagation();
  state.logMonth = null;
  render();
}, true);
window.addEventListener('resize', () => { if (state.view === 'log') placeDayLine(); });
