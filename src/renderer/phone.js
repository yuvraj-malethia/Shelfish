// Shelfish on your phone (3.5.0): Settings' "On your phone" part, and one card
// on Home. Until Shelfish for Android is out, both say it's coming soon, with the
// promise to early users. On launch day the website's news file (main.js
// readNews, news.js) brings its Google Play address and QR code, and both show
// them; no new version of Shelfish is needed for that.
// The card shows once per stage (coming soon, then out), and its x closes it for
// good: settings.androidCard = { soon, launch } (closed), on this computer only.

const androidNews = () => (state.data.settings.news && state.data.settings.news.android) || null;
const androidCardClosed = () => state.data.settings.androidCard || {};

// The QR code from the news file (rows of 0 and 1, checked in news.js), drawn as
// one path with a white border of 4 squares, so any phone camera can read it.
function qrPicture(rows) {
  const n = rows.length;
  let d = '';
  rows.forEach((row, y) => {
    for (let x = 0; x < n; x += 1) if (row[x] === '1') d += `M${x + 4} ${y + 4}h1v1h-1z`;
  });
  return `<svg class="qr" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges" role="img" aria-label="${t('phone.qrLabel')}"><rect width="${n + 8}" height="${n + 8}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

// "Free for life" in words: the promise before launch; after it, until which day
// (and nothing once that day has passed).
function freeLine(news) {
  if (!news) return t('phone.promise');
  if (!news.freeUntil) return '';
  const [y, m, d] = news.freeUntil.split('-').map(Number);
  const until = new Date(y, m - 1, d);
  if (startOfDay(new Date()) > until) return '';
  return t('phone.freeUntil', { date: until.toLocaleDateString(dateLocale(), { day: 'numeric', month: 'long', year: 'numeric' }) });
}

// Settings > On your phone.
function phonePartHtml() {
  const news = androidNews();
  const sync = `<p class="set-state">${icon('devices')}<span>${t('phone.withSync')}</span></p>`;
  if (!news) {
    return `<section class="set-section phone-part"><h3>${icon('phone')}${t('phone.title')}</h3>
      <p class="set-state">${icon('gift')}<span>${t('phone.soon')} <b>${t('phone.promise')}</b></span></p>${sync}</section>`;
  }
  const free = freeLine(news);
  return `<section class="set-section phone-part"><h3>${icon('phone')}${t('phone.title')}</h3>
    <div class="phone-launch">${news.qr ? qrPicture(news.qr) : ''}<div class="phone-launch-words">
      <p>${news.qr ? t('phone.scan') : t('phone.search')}</p>
      ${free ? `<p class="set-state">${icon('gift')}<span><b>${esc(free)}</b></span></p>` : ''}
      <div class="set-row"><button type="button" class="pill-btn" data-action="android-open">${icon('play-store')}${t('phone.openPlay')}</button></div>
    </div></div>${sync}</section>`;
}

// The card on Home, under the big card: only when no other card is there (the
// first-week cards, the feedback card, or a hint still to come go first).
function androidCard(hasCard) {
  if (state.data.settings.welcome || homeHintsWaiting() || firstWeekWhich(hasCard) || feedbackDue() || inFirstWeek()) return '';
  const news = androidNews();
  const stage = news ? 'launch' : 'soon';
  if (androidCardClosed()[stage]) return '';
  const close = `<button type="button" class="round-btn android-close" data-action="android-close" data-stage="${stage}" title="${t('common.close')}" aria-label="${t('common.close')}">${icon('x')}</button>`;
  if (!news) {
    return `<section class="fw-hello android" aria-label="${t('phone.soonTitle')}">
      <span class="fw-ic">${icon('phone')}</span>
      <div class="fw-words"><h2 class="cond"><span>${t('phone.soonTitle')}</span> <span>${t('phone.soonTitle2')}</span></h2>
        <p>${t('phone.promise')} ${t('phone.soonWhere')}</p></div>${close}</section>`;
  }
  const free = freeLine(news);
  return `<section class="fw-hello android" aria-label="${t('phone.outTitle')}">
    <span class="fw-ic">${icon('phone')}</span>
    <div class="fw-words"><h2 class="cond"><span>${t('phone.outTitle')}</span></h2>
      <p>${t('phone.outWords')}${free ? ` ${esc(free)}` : ''}</p>
      <div class="fw-three"><button type="button" class="pill-btn small" data-action="android-open">${icon('play-store')}${t('phone.openPlay')}</button></div></div>
    ${news.qr ? `<div class="android-qr">${qrPicture(news.qr)}<span>${t('phone.scanShort')}</span></div>` : ''}${close}</section>`;
}

// A new user's first week belongs to its own cards ("Hi, I make Shelfish"):
// the Android card waits until that week is over, so Home never has two.
function inFirstWeek() {
  const { since } = feedbackSettings();
  return Boolean(state.messagesOn && since && daysAgo(since) < FEEDBACK_WAIT);
}

async function closeAndroidCard(stage) {
  const closed = { ...androidCardClosed(), [stage]: true };
  state.data.settings.androidCard = closed;
  await shelf.setSetting('androidCard', closed);
  $('#view .fw-hello.android')?.remove();
}

// Only the Google Play address news.js let through is ever opened.
function openAndroid() {
  const news = androidNews();
  if (news) shelf.openLink(news.url);
}

// The website said something new: Home and Settings show it at once.
shelf.onNews((news) => {
  state.data.settings.news = news;
  if (state.view === 'home' && !document.querySelector('dialog[open]')) render();
  if ($('#settings').open && settingsPart === 'phone') openSettings('phone');
});
