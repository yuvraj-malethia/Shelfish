// Finds covers (and how long a book or manga is) by title, from free public
// sources that need no account or key:
//   AniList (graphql.anilist.co): manga series cover, chapters, volumes
//   Open Library (openlibrary.org): books, their typical page count, and the
//     covers of a book's other editions; also manga volumes
// Results: { title, year, author, image, thumb, total, unit, source }, best first.
const TIMEOUT_MS = 8000;
// Open Library is often slow (1 s, sometimes 10). The other editions are an
// extra: they get less time, and without them the first covers still show.
const OPEN_LIBRARY_SEARCH_MS = 10000;
const EDITIONS_MS = 5000;
const EDITIONS_SHOWN = 10;
const DOWNLOAD_MS = 20000;
const AGENT = `Shelfish/${require('../package.json').version} (personal reading tracker)`; // text-ok: sent to the cover sites

// quick: only the best match matters (a pasted list), so a book's other editions
// aren't asked for.
async function searchCovers(query, kind, quick = false) {
  const text = String(query || '').trim();
  if (!text) return [];
  if (kind === 'manga') {
    const [anilist, volumes] = await settle([searchAniList(text), searchOpenLibrary(text, '&language=eng')]);
    // Its page count is one volume's, not how many chapters the manga has.
    return dedupe([...anilist, ...volumes.map((v) => ({ ...v, total: 0, unit: '' }))]);
  }
  const [books] = await settle([searchOpenLibrary(text)]);
  const [best, ...rest] = dedupe(books);
  if (!best) return [];
  const [editions] = quick ? [[]] : await settle([searchEditions(best)]);
  return dedupe([best, ...editions, ...rest]);
}

// Each source on its own: one failing or timing out doesn't lose the others.
async function settle(searches) {
  return (await Promise.allSettled(searches)).map((r) => (r.status === 'fulfilled' ? r.value : []));
}

function dedupe(results) {
  const seen = new Set();
  return results.filter((r) => r.image && !seen.has(r.image) && seen.add(r.image));
}

// Study guides and summaries of a book are not the book.
const NOT_THE_BOOK = /\b(summary|summari[sz]ed|analysis|conversation starters|trivia|workbook|study guide|quiz|sparknotes|key takeaways)\b/i;

const ANILIST_QUERY = `query ($search: String) {
  Page(perPage: 8) {
    media(search: $search, type: MANGA, sort: SEARCH_MATCH) {
      title { english romaji }
      coverImage { extraLarge large }
      chapters volumes format status
      startDate { year }
      staff(perPage: 1) { nodes { name { full } } }
    }
  }
}`;

async function searchAniList(search) {
  const res = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ query: ANILIST_QUERY, variables: { search } }),
  });
  if (!res.ok) throw new Error(`AniList answered ${res.status}`); // text-ok: a service's name; the error is caught (no cover found)
  const { data } = await res.json();
  // The series itself first: a search for "Haikyuu!!" answers two one-shot
  // stories (1 chapter each) before the 404-chapter series. One-shots and
  // novels go last; otherwise AniList's own order stays.
  const rank = (m) => (m.format === 'ONE_SHOT' ? 1 : m.format === 'NOVEL' ? 2 : 0);
  const media = (data?.Page?.media || []).map((m, i) => ({ m, i })).sort((a, b) => rank(a.m) - rank(b.m) || a.i - b.i).map(({ m }) => m);
  return media.map((m) => ({
    title: m.title.english || m.title.romaji,
    year: m.startDate?.year || null,
    author: m.staff?.nodes?.[0]?.name?.full || '',
    image: m.coverImage?.extraLarge || m.coverImage?.large || '',
    thumb: m.coverImage?.large || m.coverImage?.extraLarge || '',
    // Series still running have no chapter count yet.
    total: m.chapters || m.volumes || 0,
    unit: m.chapters ? 'chapter' : m.volumes ? 'volume' : '',
    // Still coming out (or on a break): only then does Shelfish say "still running".
    ongoing: m.status === 'RELEASING' || m.status === 'HIATUS',
    source: 'AniList',
  }));
}

// Open Library asks apps to name themselves in the user agent.
async function askOpenLibrary(path, ms) {
  const res = await fetch(`https://openlibrary.org${path}`, { signal: AbortSignal.timeout(ms), headers: { 'user-agent': AGENT } });
  if (!res.ok) throw new Error(`Open Library answered ${res.status}`); // text-ok: a service's name; the error is caught (no cover found)
  return res.json();
}
const coverAt = (id, size) => (id > 0 ? `https://covers.openlibrary.org/b/id/${id}-${size}.jpg` : '');

// Several books can share a title ("The Psychology of Money"): of those with the
// first one's title, the one most people read comes first.
const plainTitle = (title) => String(title).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
function mostReadFirst(docs) {
  const twins = docs.filter((d) => plainTitle(d.title) === plainTitle(docs[0].title));
  twins.sort((a, b) => (b.readinglog_count || 0) - (a.readinglog_count || 0));
  return [...twins, ...docs.filter((d) => !twins.includes(d))];
}

async function searchOpenLibrary(q, more = '') {
  const { docs = [] } = await askOpenLibrary(`/search.json?limit=8&fields=key,title,author_name,first_publish_year,cover_i,number_of_pages_median,readinglog_count&q=${encodeURIComponent(q)}${more}`, OPEN_LIBRARY_SEARCH_MS);
  return mostReadFirst(docs.filter((d) => !NOT_THE_BOOK.test(d.title))).map((d) => ({
    title: d.title,
    year: d.first_publish_year || null,
    author: (d.author_name || [])[0] || '',
    image: coverAt(d.cover_i, 'L'),
    thumb: coverAt(d.cover_i, 'M'),
    total: d.number_of_pages_median || 0,
    unit: 'page',
    source: 'Open Library', // text-ok: a service's name; the error is caught (no cover found)
    key: d.key || '', // the book's own page there: searchEditions()
  }));
}

// The same book's other English editions, newest first: the search gives one
// cover per book, and that is often an old or a dark one. An edition more than
// twice as long as usual is a bad reprint or a bundle, not this book.
async function searchEditions(book) {
  if (!/^\/works\/OL\d+W$/.test(book.key)) return [];
  const { entries = [] } = await askOpenLibrary(`${book.key}/editions.json?limit=200`, EDITIONS_MS);
  const year = (e) => Number((/\d{4}/.exec(e.publish_date || '') || [0])[0]);
  const tooLong = (e) => book.total && e.number_of_pages > book.total * 2;
  return entries
    .filter((e) => e.covers?.[0] > 0 && (!e.languages || e.languages.some((l) => l.key === '/languages/eng')) && !tooLong(e))
    .sort((a, b) => year(b) - year(a))
    .slice(0, EDITIONS_SHOWN)
    .map((e) => ({ ...book, year: year(e) || null, image: coverAt(e.covers[0], 'L'), thumb: coverAt(e.covers[0], 'M') }));
}

// Downloads a chosen cover once, so it shows instantly and offline afterwards
// (Open Library covers go through a slow redirect to archive.org every time).
const COVER_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };
const MAX_COVER_BYTES = 5_000_000;

async function downloadCover(url) {
  if (!/^https:\/\//i.test(String(url))) return null;
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(DOWNLOAD_MS), headers: { 'user-agent': AGENT } });
  const ext = COVER_TYPES[(res.headers.get('content-type') || '').split(';')[0].trim()];
  if (!res.ok || !ext) return null;
  const bytes = Buffer.from(await res.arrayBuffer());
  return bytes.length && bytes.length <= MAX_COVER_BYTES ? { bytes, ext } : null;
}

module.exports = { searchCovers, downloadCover };
