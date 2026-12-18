// Fetches a web page and reads its title, description and preview image from
// the <meta> tags sites add for link previews (Open Graph / Twitter cards).
// Only the first part of the page is read; the tags are always in <head>.
const { t } = require('./renderer/i18n.js');
const MAX_BYTES = 600_000;
const TIMEOUT_MS = 8000;

// Video sites put their tags deep inside a huge page (YouTube: ~780 KB in),
// but answer a small oEmbed request with the title and thumbnail directly.
const OEMBED = [
  [/^https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//i, 'https://www.youtube.com/oembed?format=json&url='],
  [/^https?:\/\/(www\.)?vimeo\.com\//i, 'https://vimeo.com/api/oembed.json?url='],
];

async function fetchPreview(url, userAgent) {
  const oembed = OEMBED.find(([pattern]) => pattern.test(url));
  if (oembed) {
    const found = await fetchOembed(url, oembed[1], userAgent).catch(() => null);
    if (found) return found;
  }

  const res = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'user-agent': userAgent, accept: 'text/html,application/xhtml+xml', 'accept-language': 'en' },
  });
  const finalUrl = res.url || url;
  const host = new URL(finalUrl).hostname.replace(/^www\./, '');
  const fallback = { title: '', description: '', image: '', icon: iconFor(finalUrl), siteName: host };

  if (!res.ok || !(res.headers.get('content-type') || '').includes('html')) {
    res.body?.cancel();
    return fallback;
  }

  const html = await readStart(res, MAX_BYTES);
  const meta = readMetaTags(html);
  const title = meta['og:title'] || meta['twitter:title'] || matchText(html, /<title[^>]*>([\s\S]*?)<\/title>/i);
  const image = meta['og:image:secure_url'] || meta['og:image'] || meta['twitter:image'] || meta['twitter:image:src'];

  return {
    title: tidy(title).slice(0, 200),
    description: tidy(meta['og:description'] || meta['twitter:description'] || meta.description).slice(0, 400),
    image: absolute(image, finalUrl),
    icon: absolute(findIcon(html), finalUrl) || fallback.icon,
    siteName: tidy(meta['og:site_name']) || host,
  };
}

async function fetchOembed(url, endpoint, userAgent) {
  const res = await fetch(endpoint + encodeURIComponent(url), {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'user-agent': userAgent },
  });
  if (!res.ok) return null;
  const data = await res.json();
  if (!data.title) return null;
  return {
    title: tidy(data.title).slice(0, 200),
    description: data.author_name ? t('preview.by', { author: tidy(data.author_name) }) : '',
    image: absolute(data.thumbnail_url, url),
    icon: iconFor(url),
    siteName: tidy(data.provider_name) || new URL(url).hostname.replace(/^www\./, ''),
  };
}

async function readStart(res, limit) {
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  while (size < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  reader.cancel().catch(() => {});
  return Buffer.concat(chunks).toString('utf8');
}

// Returns { 'og:title': '...', description: '...', ... } from every <meta> tag.
function readMetaTags(html) {
  const meta = {};
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const attrs = readAttributes(tag);
    const key = (attrs.property || attrs.name || '').toLowerCase();
    if (key && attrs.content && !(key in meta)) meta[key] = decode(attrs.content);
  }
  return meta;
}

function findIcon(html) {
  let best = '';
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
    const attrs = readAttributes(tag);
    const rel = (attrs.rel || '').toLowerCase();
    if (rel.includes('apple-touch-icon')) return decode(attrs.href || '');
    if (!best && /\bicon\b/.test(rel)) best = decode(attrs.href || '');
  }
  return best;
}

function readAttributes(tag) {
  const attrs = {};
  for (const m of tag.matchAll(/([a-zA-Z:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    attrs[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? '';
  }
  return attrs;
}

function matchText(html, re) {
  const m = html.match(re);
  return m ? decode(m[1]) : '';
}

function decode(text) {
  return String(text)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function tidy(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function absolute(link, base) {
  if (!link) return '';
  try {
    const url = new URL(link.trim(), base);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch {
    return '';
  }
}

function iconFor(pageUrl) {
  try {
    return new URL('/favicon.ico', pageUrl).href;
  } catch {
    return '';
  }
}

module.exports = { fetchPreview };
