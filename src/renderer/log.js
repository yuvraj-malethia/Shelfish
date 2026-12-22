// The Log screen: your week against the goal, a calendar of the days you
// opened or finished something from the shelf (click a day to see it, day.js),
// and everything you finished.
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
  const monthName = new Date().toLocaleDateString(dateLocale(), { month: 'long' });
  const finished = state.data.items.filter((item) => item.status === 'done' && visible(item)).sort(byDoneDate);
  const finishedThisMonth = finished.filter((item) => item.doneAt && dayKey(item.doneAt).startsWith(month)).length;
  const run = currentRun(perDay);
  const goal = weeklyGoal();
  const left = goal - week.size;

  root.innerHTML = `
    <section class="log">
      ${pageHead(t('log.title'))}
      <div class="log-top">
        <div class="goal-card">
          <div class="goal-head">
            <span class="goal-label cond">${t('log.thisWeek')}</span>
            <span class="goal-set" title="${t('log.goalTip')}">${t('log.goal')}
              <button class="round-btn tiny" data-action="goal-step" data-dir="-1" ${goal <= 1 ? 'disabled' : ''} title="${t('log.fewerDays')}">${icon('minus')}</button>
              <b>${t('log.goalDays', { count: goal })}</b>
              <button class="round-btn tiny" data-action="goal-step" data-dir="1" ${goal >= 7 ? 'disabled' : ''} title="${t('log.moreDays')}">${icon('plus')}</button>
            </span>
          </div>
          <div class="goal-big cond">${Math.min(week.size, 99)}<span>/</span>${goal}</div>
          <h2>${left > 0 ? t('log.daysLeft', { count: left }) : t('log.goalDone')}</h2>
          <div class="week-dots">${weekDots(week)}</div>
        </div>
        <div class="stat-stack">
          ${statPill('fire', 'red', run ? t('log.run', { count: run }) : t('log.startRun'))}
          ${statPill('check-circle', 'teal', t('log.finishedIn', { count: finishedThisMonth, month: monthName }))}
          ${statPill('eye', 'plum', t('log.openedThisWeek', { count: openedThisWeek }))}
        </div>
      </div>
      <section class="panel">
        <h2 class="panel-title cond">${t('log.lastSixMonths')}</h2>
        ${heatmap(perDay)}
      </section>
      ${dayView()}
      ${finishedRow(finished)}
      ${recentlyOpened()}
    </section>`;
  placeDayLine(root);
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
    const label = day.toLocaleDateString(dateLocale(), { weekday: 'long' });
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
      months.push([week + 1, monday.toLocaleDateString(dateLocale('en-US'), { month: 'short' })]);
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
      const label = date.toLocaleDateString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short' });
      const detail = day
        ? [day.open && t('log.dayOpened', { count: day.open }), day.progress && t('log.dayRead', { count: day.progress }), day.done && t('log.dayFinished', { count: day.done })].filter(Boolean).join(', ')
        : t('log.dayNothing');
      const picked = dayKey(date) === dayKey(shownDay()) ? ' picked' : '';
      cells += `<i class="l${level}${date.getTime() === today.getTime() ? ' today' : ''}${picked}" data-day="${dayKey(date)}" title="${label}: ${detail}"></i>`;
    }
  }
  // A month that only has a week or two at the left edge would overlap the next label.
  const labels = months
    .filter(([col], i) => !months[i + 1] || months[i + 1][0] - col >= 3)
    .map(([col, text]) => `<span style="grid-column:${col}">${text}</span>`)
    .join('');
  return `
    <div class="heat">
      <div class="heat-days"><span>${t('log.mon')}</span><span></span><span>${t('log.wed')}</span><span></span><span>${t('log.fri')}</span><span></span><span></span></div>
      <div class="heat-body">
        <div class="heat-months" style="grid-template-columns:repeat(${WEEKS}, var(--cell))">${labels}</div>
        <div class="heat-grid" tabindex="0" aria-label="${t('log.pickDayKeys')}" style="grid-template-columns:repeat(${WEEKS}, var(--cell))">${cells}</div>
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
        <button type="button" class="takeaway" data-action="takeaway" data-id="${esc(item.id)}" title="${t('log.writeLine')}">${item.takeaway ? esc(item.takeaway) : t('log.addLine')}</button>
      </div>
    </article>`).join('');
  return `
    <section class="row">
      <div class="row-head"><h2 class="cond">${t('log.finished')}</h2></div>
      ${cards ? `<div class="row-track done">${cards}</div>`
        : `<div class="empty-strip">${ghost('cards')}${t('log.emptyFinished')}</div>`}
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
      <div class="row-head"><h2 class="cond">${t('log.recentlyOpened')}</h2></div>
      <div class="chips">${chips.join('')}</div>
    </section>`;
}
