// The Log screen: your week against the goal, a calendar of the days you
// opened or finished something from the shelf, and everything you finished.
const WEEKS = 26;

function renderLog(root) {
  const perDay = new Map(); // 'YYYY-MM-DD' -> { open, done, progress }
  for (const entry of state.data.log) {
    if (!ACTIVE_TYPES.includes(entry.type)) continue;
    const key = dayKey(entry.at);
    const day = perDay.get(key) || { open: 0, done: 0, progress: 0 };
    day[entry.type] += 1;
    perDay.set(key, day);
  }

  const week = daysThisWeek();
  const weekAgo = Date.now() - 7 * DAY;
  const openedThisWeek = state.data.log.filter((e) => e.type === 'open' && new Date(e.at).getTime() > weekAgo).length;
  const month = dayKey(new Date()).slice(0, 7);
  const monthName = new Date().toLocaleDateString('en-GB', { month: 'long' });
  const finished = state.data.items.filter((item) => item.status === 'done' && visible(item)).sort(byDoneDate);
  const finishedThisMonth = finished.filter((item) => item.doneAt && dayKey(item.doneAt).startsWith(month)).length;
  const run = currentRun(perDay);
  const goal = weeklyGoal();
  const left = goal - week.size;

  root.innerHTML = `
    <section class="log">
      ${pageHead('Log')}
      <div class="log-top">
        <div class="goal-card">
          <div class="goal-head">
            <span class="goal-label cond">This week</span>
            <span class="goal-set" title="How many days a week you'd like to pick something">Goal
              <button class="round-btn tiny" data-action="goal-step" data-dir="-1" ${goal <= 1 ? 'disabled' : ''} title="Fewer days">${icon('minus')}</button>
              <b>${goal} ${goal === 1 ? 'day' : 'days'}</b>
              <button class="round-btn tiny" data-action="goal-step" data-dir="1" ${goal >= 7 ? 'disabled' : ''} title="More days">${icon('plus')}</button>
            </span>
          </div>
          <div class="goal-big cond">${Math.min(week.size, 99)}<span>/</span>${goal}</div>
          <h2>${left > 0 ? `${left} more ${left === 1 ? 'day' : 'days'} and the week counts.` : "This week's goal is done."}</h2>
          <div class="week-dots">${weekDots(week)}</div>
        </div>
        <div class="stat-stack">
          ${statPill('fire', 'red', run ? `<b>${run}</b>-day run` : 'Start a run today')}
          ${statPill('check-circle', 'teal', `<b>${finishedThisMonth}</b> finished in ${monthName}`)}
          ${statPill('eye', 'plum', `<b>${openedThisWeek}</b> opened this week`)}
        </div>
      </div>
      <section class="panel">
        <h2 class="panel-title cond">Last six months</h2>
        ${heatmap(perDay)}
      </section>
      ${finishedRow(finished)}
      ${recentlyOpened()}
    </section>`;
}

function statPill(iconName, color, html) {
  return `<div class="stat-pill" style="--c: var(--${color})"><span class="stat-icon">${icon(iconName)}</span><span>${html}</span></div>`;
}

// M T W T F S S, filled for the days you picked something.
function weekDots(week) {
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  const today = dayKey(new Date());
  let out = '';
  for (let i = 0; i < 7; i++) {
    const key = dayKey(day);
    const label = day.toLocaleDateString('en-GB', { weekday: 'long' });
    out += `<span class="dot-day ${week.has(key) ? 'on' : ''} ${key === today ? 'today' : ''}" title="${label}">${label[0]}</span>`;
    day.setDate(day.getDate() + 1);
  }
  return out;
}

// Days in a row with something opened or finished, counting back from today
// (or from yesterday, so the run isn't broken before you've had a chance today).
function currentRun(perDay) {
  let run = 0;
  const day = new Date();
  if (!perDay.has(dayKey(day))) day.setDate(day.getDate() - 1);
  while (perDay.has(dayKey(day))) {
    run += 1;
    day.setDate(day.getDate() - 1);
  }
  return run;
}

function heatmap(perDay) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = new Date(today);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7) - (WEEKS - 1) * 7); // a Monday

  let cells = '';
  const months = []; // [column, label]
  let lastMonth = -1;
  for (let week = 0; week < WEEKS; week++) {
    const monday = new Date(start);
    monday.setDate(start.getDate() + week * 7);
    if (monday.getMonth() !== lastMonth) {
      months.push([week + 1, monday.toLocaleDateString('en-US', { month: 'short' })]);
      lastMonth = monday.getMonth();
    }
    for (let d = 0; d < 7; d++) {
      const date = new Date(monday);
      date.setDate(monday.getDate() + d);
      if (date > today) {
        cells += '<i class="future"></i>';
        continue;
      }
      const day = perDay.get(dayKey(date));
      const total = day ? day.open + day.done + day.progress : 0;
      const level = total === 0 ? 0 : total === 1 ? 1 : total <= 3 ? 2 : total <= 5 ? 3 : 4;
      const label = date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
      const detail = day
        ? [day.open && `${day.open} opened`, day.progress && `read ${day.progress}x`, day.done && `${day.done} finished`].filter(Boolean).join(', ')
        : 'nothing';
      cells += `<i class="l${level}${date.getTime() === today.getTime() ? ' today' : ''}" title="${label}: ${detail}"></i>`;
    }
  }
  // A month that only has a week or two at the left edge would overlap the next label.
  const labels = months
    .filter(([col], i) => !months[i + 1] || months[i + 1][0] - col >= 3)
    .map(([col, text]) => `<span style="grid-column:${col}">${text}</span>`)
    .join('');
  return `
    <div class="heat">
      <div class="heat-days"><span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span><span></span></div>
      <div class="heat-body">
        <div class="heat-months" style="grid-template-columns:repeat(${WEEKS}, var(--cell))">${labels}</div>
        <div class="heat-grid" style="grid-template-columns:repeat(${WEEKS}, var(--cell))">${cells}</div>
      </div>
    </div>`;
}

// Finished things: the picture with the title, and your one line under it.
function finishedRow(finished) {
  const cards = finished.slice(0, 30).map((item) => `
    <article class="done-card" style="${colorVar(categoryOf(item).color)}" data-action="${item.kind ? 'book' : 'edit'}" data-id="${esc(item.id)}" tabindex="0">
      <div class="done-art">${cover(item, 'fill')}</div>
      <div class="done-body">
        <h3>${esc(item.title)}</h3>
        ${item.rating ? stars(item.rating) : ''}
        <button type="button" class="takeaway" data-action="takeaway" data-id="${esc(item.id)}" title="Write your one line">${item.takeaway ? esc(item.takeaway) : 'Add a line to remember it by'}</button>
      </div>
    </article>`).join('');
  return `
    <section class="row">
      <div class="row-head"><h2 class="cond">Finished</h2></div>
      ${cards ? `<div class="row-track done">${cards}</div>`
        : `<div class="empty-strip">${icon('check-circle')}Mark something as done and it lands here with your rating.</div>`}
    </section>`;
}

function recentlyOpened() {
  const chips = [];
  const seen = new Set();
  const opens = state.data.log.filter((e) => e.type === 'open');
  for (let i = opens.length - 1; i >= 0 && chips.length < 14; i--) {
    const item = findItem(opens[i].itemId);
    if (!item || seen.has(item.id) || !visible(item)) continue;
    seen.add(item.id);
    chips.push(`
      <button class="chip-link" style="${colorVar(categoryOf(item).color)}" data-action="edit" data-id="${esc(item.id)}">
        <span class="chip-thumb">${cover(item, 'fill')}</span>${esc(item.title)}<span class="chip-time">${timeAgo(opens[i].at)}</span>
      </button>`);
  }
  if (!chips.length) return '';
  return `
    <section class="row">
      <div class="row-head"><h2 class="cond">Recently opened</h2></div>
      <div class="chips">${chips.join('')}</div>
    </section>`;
}
