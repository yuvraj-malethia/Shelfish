// Finds covers (and how long a book or manga is) by title, from free public
// sources that need no account or key:
//   Apple Books (itunes.apple.com/search): sharp covers, forgiving search
//     ("harry potter 3" finds Prisoner of Azkaban), also manga volumes
//   AniList (graphql.anilist.co): manga series cover, chapters, volumes
//   Open Library (openlibrary.org): typical page count of a book
// Results: { title, year, author, image, thumb, total, unit, source }, best first.
const TIMEOUT_MS = 8000;
// Open Library is often slow (2-20 s measured). Searches give up sooner and
// just go without page counts; downloads wait longer.
const OPEN_LIBRARY_SEARCH_MS = 10000;
const DOWNLOAD_MS = 20000;
const AGENT = `Shelf/${require('../package.json').version} (personal reading tracker)`; // text-ok: sent to the cover sites

// quick: skip Open Library (slow), so the cover picker can show results at once
// and fill in page counts with a second, full search.
async function searchCovers(query, kind, quick = false) {
  const text = String(query || '').trim();
  if (!text) return [];
  if (kind === 'manga') {
    const [anilist, apple] = await settle([searchAniList(text), searchApple(text)]);
    return dedupe([...anilist, ...apple]);
  }
  const [apple, openLibrary] = await settle([searchApple(text), quick ? [] : searchOpenLibrary(text)]);
  // Apple has the sharp covers but no page counts: borrow them from Open Library.
  for (const result of apple) {
    const twin = openLibrary.find((book) => book.total && sameBook(book.title, result.title));
    if (twin) Object.assign(result, { total: twin.total, unit: 'page' });
  }
  return dedupe([...apple, ...openLibrary]);
}

// Each source on its own: one failing or timing out doesn't lose the others.
async function settle(searches) {
  return (await Promise.allSettled(searches)).map((r) => (r.status === 'fulfilled' ? r.value : []));
}

function dedupe(results) {
  const seen = new Set();
  return results.filter((r) => r.image && !seen.has(r.image) && seen.add(r.image));
}

// "Sapiens" and "Sapiens: A Brief History of Humankind" are the same book;
// "Sapiens: A Graphic History" is not.
function sameBook(a, b) {
  const plain = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const [x, y] = [plain(a), plain(b)];
  return Boolean(x && y) && (x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `));
}

// Study guides and summaries of a book are not the book.
const NOT_THE_BOOK = /\b(summary|summari[sz]ed|analysis|conversation starters|trivia|workbook|study guide|quiz|sparknotes|key takeaways)\b/i;

async function searchApple(term) {
  const url = `https://itunes.apple.com/search?media=ebook&entity=ebook&limit=12&term=${encodeURIComponent(term)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Apple answered ${res.status}`); // text-ok: a service's name; the error is caught (no cover found)
  const { results = [] } = await res.json();
  return results
    .filter((r) => r.artworkUrl100 && !NOT_THE_BOOK.test(r.trackName))
    .map((r) => ({
      title: r.trackName.replace(/\s*\((enhanced|illustrated|deluxe) edition\)/i, ''),
      year: r.releaseDate ? Number(r.releaseDate.slice(0, 4)) : null,
      author: r.artistName || '',
      // The artwork address takes any size: ask for a sharp but small-enough one.
      image: r.artworkUrl100.replace(/\d+x\d+bb/, '600x900bb'),
      thumb: r.artworkUrl100.replace(/\d+x\d+bb/, '200x300bb'),
      total: 0,
      unit: '',
      source: 'Apple Books', // text-ok: a service's name; the error is caught (no cover found)
    }));
}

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
async function searchOpenLibrary(q) {
  const url = `https://openlibrary.org/search.json?limit=8&fields=title,author_name,first_publish_year,cover_i,number_of_pages_median&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(OPEN_LIBRARY_SEARCH_MS), headers: { 'user-agent': AGENT } });
  if (!res.ok) throw new Error(`Open Library answered ${res.status}`); // text-ok: a service's name; the error is caught (no cover found)
  const { docs = [] } = await res.json();
  return docs.map((d) => ({
    title: d.title,
    year: d.first_publish_year || null,
    author: (d.author_name || [])[0] || '',
    image: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : '',
    thumb: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : '',
    total: d.number_of_pages_median || 0,
    unit: 'page',
    source: 'Open Library', // text-ok: a service's name; the error is caught (no cover found)
  }));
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
