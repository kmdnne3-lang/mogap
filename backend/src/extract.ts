// MoGap smart link extractor: fetches a movie/series page and parses
// metadata (poster, rating, description) + download links with quality
// and season/episode grouping. Generic heuristics — no site-specific code.
import { ApiError } from './crypto';
import { strOr } from './util';

export interface ExtractedLink { quality: string; url: string; sizeMb: number; gated?: boolean }
export interface ExtractedEpisode { number: number; name: string; links: ExtractedLink[] }
export interface ExtractedSeason { number: number; name: string; episodes: ExtractedEpisode[] }
export interface Extracted {
  type: 'movie' | 'series';
  name: string;
  nameEn: string;
  year: number;
  imdb: number;
  poster: string;
  backdrop: string;
  description: string;
  genres: string;
  country: string;
  director: string;
  actors: string;
  links: ExtractedLink[];
  seasons: ExtractedSeason[];
  sourceUrl: string;
}

const MAX_HTML = 3 * 1024 * 1024;

const MEDIA_EXT = /\.(mkv|mp4|avi|m4v|mov|webm|ts|rar|zip)(\?|#|$)/i;

function decodeEntities(s: string): string {
  return s
    .replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (m, code: string) => {
      if (code.startsWith('#x') || code.startsWith('#X')) {
        return String.fromCodePoint(parseInt(code.slice(2), 16));
      }
      if (code.startsWith('#')) return String.fromCodePoint(parseInt(code.slice(1), 10));
      const map: Record<string, string> = {
        amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…',
        raquo: '»', laquo: '«', mdash: '—', ndash: '–', recl: '›', lcrm: '‹',
      };
      return map[code.toLowerCase()] || m;
    })
    .replace(/&amp;/g, '&'); // double-encoded
}

/** Persian/Arabic digits -> ASCII */
function toAsciiDigits(s: string): string {
  return s.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

function stripTags(html: string): string {
  return decodeEntities(html.replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim());
}

function metaContent(html: string, key: string): string {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*>`, 'i');
  const tag = html.match(re);
  if (!tag) return '';
  const c = tag[0].match(/content=["']([^"']*)["']/i);
  return c ? decodeEntities(c[1]).trim() : '';
}

function absolute(href: string, base: string): string {
  try {
    return new URL(href, base).toString();
  } catch {
    return href;
  }
}

function parseQuality(url: string, text: string): string {
  const s = `${url} ${text}`;
  const q = s.match(/(2160p|1440p|1080p|1080i|720p|576p|540p|480p|4320p|360p|240p)/i);
  return q ? q[1].toLowerCase() : '';
}

function parseExtraTags(url: string, text: string): string {
  const s = `${url} ${text}`.toLowerCase();
  const tags: string[] = [];
  if (/x265|hevc|h\.265/.test(s)) tags.push('x265');
  if (/x264|h\.264/.test(s)) tags.push('x264');
  if (/dub|dubbed/.test(s)) tags.push('دوبله');
  return tags.join(' ');
}

function parseSizeMb(text: string): number {
  const m = text.match(/(\d+(?:[.,]\d+)?)\s*(GB|MB|GIG|مگابایت|گیگابایت)/i);
  if (!m) return 0;
  const n = parseFloat(m[1].replace(',', '.'));
  if (!Number.isFinite(n)) return 0;
  return /GB|GIG|گیگابایت/i.test(m[2]) ? Math.round(n * 1024) : Math.round(n);
}

/** S01E02 | S01.E02 | 1x02 */
function parseSeasonEpisode(s: string): { season: number; episode: number } | null {
  const t = toAsciiDigits(s);
  let m = t.match(/S(\d{1,2})[\._\- ]?E(\d{1,3})/i);
  if (m) return { season: parseInt(m[1], 10), episode: parseInt(m[2], 10) };
  m = t.match(/\b(\d{1,2})x(\d{1,3})\b/);
  if (m) return { season: parseInt(m[1], 10), episode: parseInt(m[2], 10) };
  return null;
}

/** season without episode: S02 / Season 2 / فصل 2 */
function parseSeasonOnly(s: string): number {
  const t = toAsciiDigits(s);
  let m = t.match(/[\._\- ]S(\d{1,2})[\._\- ]/i) || t.match(/season[\._\- ]?(\d{1,2})/i) || t.match(/فصل[\s]*(\d{1,2})/);
  if (m) return parseInt(m[1], 10);
  return 0;
}

function parseEpisodeOnly(s: string): number {
  const t = toAsciiDigits(s);
  const m = t.match(/(?:^|[\._\- \/])(?:E|EP|قسمت|Qesmat)?(?:E|EP)?(\d{1,3})(?=[\._\- ]|$)/);
  return m ? parseInt(m[1], 10) : 0;
}

function cleanTitle(raw: string): string {
  let t = decodeEntities(raw || '').trim();
  t = t.replace(/\s*[|«—–-]\s*[^|«»]*?(دانلود|Download|MoGap| Movie| Series|Film|Serial)[^|«»]*$/i, '');
  // trailing Persian site name after a dash: "... - دیجی موویز"
  t = t.replace(/\s*[\-—–|«]\s*[\u0600-\u06FF][\u0600-\u06FF\s‌]{2,40}$/g, '');
  // subtitle/dub notes: "با زیرنویس فارسی چسبیده و بدون سانسور"
  t = t.replace(/\s*با\s+(?:زیرنویس|دوبله)[\u0600-\u06FF\s‌0-9]*$/g, '');
  t = t.replace(/\s*(بدون سانسور|زیرنویس چسبیده)\s*/g, ' ');
  t = t.replace(/^\s*دانلود\s*/i, '');
  t = t.replace(/\s*(با لینک مستقیم|با کیفیت عالی|بی‌نهایت|سریال|فیلم)\s*$/g, '');
  return t.replace(/\s+/g, ' ').trim();
}

const TEXT_LABELS = ['ژانر', 'گنر', 'کارگردان', 'بازیگران', 'ستارگان', 'محصول', 'سال تولید', 'سال', 'IMDb', 'امتیاز', 'خلاصه داستان', 'خلاصه', 'دانلود', 'زیرنویس', 'کیفیت', 'فرمت', 'حجم', 'نمره', 'رده سنی', 'پوستر'];

/** grab the value right after a Persian metadata label, cutting at the next label/pipe */
function afterLabel(text: string, label: string, maxLen = 60): string {
  const re = new RegExp(label + '\\s*[:：]?\\s*([\\s\\S]{0,' + maxLen * 3 + '})');
  const m = text.match(re);
  if (!m) return '';
  let s = m[1];
  let cut = s.length;
  for (const L of TEXT_LABELS) {
    const i = s.indexOf(L);
    if (i > 0 && i < cut) cut = i;
  }
  const pipe = s.search(/[|»«\n]/);
  if (pipe > 0 && pipe < cut) cut = pipe;
  return s.slice(0, cut).replace(/[\s\-_]+$/, '').trim().slice(0, maxLen);
}

function guessEnglishName(title: string, html: string): string {
  // 1. explicit (English) in parentheses
  const paren = title.match(/\(([^)]*[A-Za-z]{3,}[^)]*)\)/);
  if (paren && /[A-Za-z]{3,}/.test(paren[1])) return paren[1].trim();
  // 2. longest run of latin words in the title (allow lowercase words),
  //    dropping the trailing year (2026) or quality tokens (1080p ...)
  const runs = title.match(/[A-Za-z][\w'’:.\-]*(?:\s+[A-Za-z][\w'’:.\-]*)*/g);
  if (runs && runs.length) {
    const best = runs.sort((a, b) => b.length - a.length)[0].trim();
    const cleaned = best
      .replace(/\s*(?:19|20)\d{2}\s*$/g, '')
      .replace(/\s*\d{3,4}p[\w .-]*\s*$/gi, '')
      .trim();
    if (cleaned.length > 2) return cleaned;
  }
  // 3. JSON-LD alternateName / name
  const ld = html.match(/"alternateName"\s*:\s*"([^"]{3,80})"/);
  if (ld) return ld[1];
  return '';
}

const NAME_LABELS = 'دانلود|فیلم|سریال|انیمه|انیمیشن|مستند|مینی\s*سریال|زیرنویس|دوبله|کامل|با لینک مستقیم';

function guessPersianName(title: string): string {
  const beforeParen = title.split('(')[0].trim();
  // remove download/genre labels from the Persian run
  const stripped = beforeParen.replace(new RegExp('(?:' + NAME_LABELS + ')', 'g'), ' ');
  const fa = stripped.match(/[\u0600-\u06FF][\u0600-\u06FF،؛\s‌-]{1,120}/);
  if (fa) {
    const v = fa[0].replace(/[\s‌\-]+$/, '').trim();
    if (v.length >= 3) return v;
  }
  return '';
}

async function fetchHtml(sourceUrl: string, timeoutMs = 20000, cookie = ''): Promise<string> {
  const url = strOr(sourceUrl).trim();
  if (!/^https?:\/\//i.test(url)) throw new ApiError('bad_url', 400);

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  const headers: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml',
    'Accept-Language': 'fa,en;q=0.8',
  };
  if (cookie.trim()) headers['Cookie'] = cookie.trim().slice(0, 2000);
  try {
    const res = await fetch(url, {
      signal: ctl.signal,
      headers,
      redirect: 'follow',
    });
    if (!res.ok) throw new ApiError('fetch_failed', 502);
    const reader = res.body ? res.body.getReader() : null;
    if (reader) {
      const dec = new TextDecoder();
      const parts: string[] = [];
      let total = 0;
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        parts.push(dec.decode(value, { stream: true }));
        if (total > MAX_HTML) break;
      }
      return parts.join('');
    }
    return await res.text();
  } catch (e: any) {
    if (e instanceof ApiError) throw e;
    throw new ApiError('fetch_failed', 502);
  } finally {
    clearTimeout(timer);
  }
}

export async function extractFromUrl(sourceUrl: string, cookie = ''): Promise<Extracted> {
  const url = strOr(sourceUrl).trim();
  const html = await fetchHtml(url, 20000, cookie);
  return parseHtml(html, url);
}

// ---------------- whole-site crawling ----------------

export interface CrawlResult {
  items: Extracted[];
  detailUrls: string[];
  fetched: string[];
  nextUrl: string | null;
  scanned: number;
}

const DETAIL_HINTS = /(\/(download|movie|movies|series|serial|serials|film|tvshows?|tv)\/[^/]{2,}|%d8%af%d8%a7%d9%86%d9%84%d9%88%d8%af)/i;
const YEAR_SLUG = /\/[a-z0-9\u0600-\u06FF%-]*-\d{4}\/?$/i;
const EXCLUDE_HINTS = /(\/tag\/|\/tags\/|\/category\/|\/categories\/|\/genres?\/|\/year\/|\/actor\/|\/star\/|\/director\/|\/imdb\/|\/top-|\/best-|\/contact|\/about|\/dmca|\/faq|\/request|\/ads|\/advert|\/subscribe|\/login|\/register|\/account|\/author\/|\/search|\/feed|\/wp-|\/cast|\/members|\/pricing|\.xml|\.css|\.js(\?|$)|\.jpg|\.jpeg|\.png|\.webp|\.gif|\.pdf|mailto:|tel:)/i;
const PAGE_HINTS = /(\/page\/\d+|[?&]paged=\d+|\/\?page=\d+)/i;

/** Discover movie/series detail pages on a listing page + parse a batch of them. */
export async function crawlSite(startUrl: string, seen: string[] = [], batch = 5, cookie = ''): Promise<CrawlResult> {
  const url = strOr(startUrl).trim();
  const base = new URL(url);
  const html = await fetchHtml(url, 20000, cookie);
  const seenSet = new Set(seen.map((s) => s.split('#')[0]));

  const anchorRe = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]{0,400}?)<\/a>/gi;
  const details: string[] = [];
  let nextUrl: string | null = null;
  let m: RegExpExecArray | null;
  while ((m = anchorRe.exec(html)) !== null) {
    const tag = m[0];
    const href = absolute(decodeEntities(m[1]).trim(), url);
    let u: URL;
    try { u = new URL(href); } catch { continue; }
    if (!/^https?:$/.test(u.protocol) || u.host !== base.host) continue;
    const text = stripTags(m[2]).slice(0, 120);
    const path = u.pathname + u.search;
    if (MEDIA_EXT.test(path)) continue;

    // pagination: rel=next, «بعدی», /page/N/, ?paged=N
    const pageNum = u.pathname.match(/\/page\/(\d+)/i) || u.searchParams.get('paged') || null;
    const isPageLink = !!pageNum || PAGE_HINTS.test(path);
    if (isPageLink && !nextUrl) {
      const relNext = /rel=["']next["']/i.test(tag);
      const nextText = /بعدی|صفحه.{0,8}بعد|next\s*page|older\s*posts/i.test(text) || relNext;
      if (nextText || pageNum || relNext) {
        // prefer a page greater than the current one when detectable
        const curPage = (base.pathname.match(/\/page\/(\d+)/i) || [])[1];
        const curQ = base.searchParams.get('paged');
        nextUrl = href;
        const pn = pageNum ? parseInt(pageNum, 10) : null;
        const cur = curPage ? parseInt(curPage, 10) : (curQ ? parseInt(curQ, 10) : null);
        if (pn != null && cur != null && pn <= cur) nextUrl = null;
        if (pn != null && cur == null && pn <= 1) nextUrl = null;
      }
    }

    if (EXCLUDE_HINTS.test(path)) continue;
    // a post page = either has a slug after a known section prefix (/series/xxx/),
    // or ends with a year slug (/clayface-2026/), or the anchor text is a download link
    const segs = u.pathname.split('/').filter(Boolean);
    const looksPost = segs.length >= 2 || YEAR_SLUG.test(u.pathname);
    if (looksPost && (DETAIL_HINTS.test(path) || /دانلود|قسمت|فصل/i.test(text))) {
      const clean = href.split('#')[0];
      if (!seenSet.has(clean) && !details.some((d) => d === clean)) details.push(clean);
    }
  }

  // also catch JS-built galleries: hrefs in scripts (no anchor text requirement)
  if (details.length < 3) {
    const hrefRe = /["'](https?:\/\/[^\s"'<>]+)["']/gi;
    let h: RegExpExecArray | null;
    while ((h = hrefRe.exec(html)) !== null) {
      let u: URL;
      try { u = new URL(h[1]); } catch { continue; }
      if (u.host !== base.host) continue;
      const path = u.pathname;
      if (MEDIA_EXT.test(path) || EXCLUDE_HINTS.test(path)) continue;
      if (DETAIL_HINTS.test(path) && !details.some((d) => d === u.toString())) details.push(u.toString());
      if (details.length >= 40) break;
    }
  }

  const toFetch = details.slice(0, Math.max(1, Math.min(8, Math.trunc(batch) || 5)));
  const results = await Promise.allSettled(toFetch.map((u) => fetchHtml(u, 20000, cookie).then((h) => parseHtml(h, u))));
  const items: Extracted[] = [];
  const fetched: string[] = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') {
      items.push(r.value);
      fetched.push(toFetch[i]);
    }
  });

  await Promise.resolve();
  return { items, detailUrls: details, fetched, nextUrl, scanned: details.length };
}

export function parseHtml(html: string, pageUrl: string): Extracted {
  const lower = html.slice(0, 200000);

  // ---- metadata ----
  const ogTitle = metaContent(lower, 'og:title') || stripTags((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || ['', ''])[1]);
  const title = cleanTitle(ogTitle);
  const posterRaw = metaContent(lower, 'og:image') || metaContent(lower, 'twitter:image');
  const descMeta = html.match(/<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]*content=["']([^"']*)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']*)["'][^>]*(?:name|property)=["'](?:description|og:description)["']/i);
  const divM = html.match(/<div[^>]*(?:class|id)=["'][^"']*(?:story|synopsis|description)[^"']*["'][^>]*>([\s\S]{0,3000}?)<\/div>/i);
  const description = descMeta ? decodeEntities(descMeta[1]).trim() : (divM ? stripTags(divM[1]).slice(0, 1200) : '');

  // IMDb rating: JSON-LD first, then text patterns — never match vote counts
  let imdb = 0;
  const rv = html.match(/"ratingValue"\s*:\s*"([0-9.]+)"/) || html.match(/"ratingValue"\s*:\s*([0-9.]+)/);
  const rc = html.match(/"ratingCount"\s*:\s*"?(\d+)"?/);
  if (rv && !(rc && parseInt(rc[1], 10) < 10)) imdb = parseFloat(rv[1]);
  if (!imdb) {
    const im = toAsciiDigits(lower).match(/imdb[^0-9%]{0,15}([0-9][.,]\d{1,2})(?!\d)(?:\s*\/\s*10)?/i);
    if (im) imdb = parseFloat(im[1].replace(',', '.'));
  }
  if (!imdb) {
    const sc = toAsciiDigits(lower).match(/امتیاز[^0-9%]{0,20}([0-9][.,]\d{1,2})(?!\d)(?:\s*\/\s*10)?/);
    if (sc) imdb = parseFloat(sc[1].replace(',', '.'));
  }
  if (!(imdb > 0 && imdb <= 10)) imdb = 0;

  // year from title or page
  let year = 0;
  const ym = toAsciiDigits(title).match(/\(?((19|20)\d{2})\)?/);
  if (ym) year = parseInt(ym[1], 10);

  const pageText = stripTags(html);

  let genres = '';
  const gd = html.match(/"genre"\s*:\s*\[([^\]]{0,300})\]/);
  if (gd) {
    genres = (gd[1].match(/"([^"]+)"/g) || []).map((g) => g.replace(/"/g, '')).slice(0, 5).join('، ');
  } else {
    genres = afterLabel(pageText, 'ژانر') || afterLabel(pageText, 'گنر');
  }

  const director = (() => { const d = html.match(/"director"\s*:\s*\{[^}]*"name"\s*:\s*"([^"]{2,80})"/); return d ? d[1] : ''; })() ||
    afterLabel(pageText, 'کارگردان');

  const country = afterLabel(pageText, 'محصول');
  const actors = afterLabel(pageText, 'بازیگران') || afterLabel(pageText, 'ستارگان');

  // ---- links ----
  const linkRe = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]{0,200}?)<\/a>/gi;
  const links: ExtractedLink[] = [];
  const seen = new Set<string>();
  let m: RegExpExecArray | null;
  let hasEpisodePattern = false;
  while ((m = linkRe.exec(html)) !== null) {
    const href = decodeEntities(m[1]).trim();
    const text = stripTags(m[2]);
    if (!MEDIA_EXT.test(href)) continue;
    const abs = absolute(href, pageUrl);
    // skip trailers — they are not download links
    if (/trailer|teaser/i.test(abs) || /تریلر/i.test(text)) continue;
    if (seen.has(abs)) continue;
    seen.add(abs);
    const quality = parseQuality(abs, text);
    const extra = parseExtraTags(abs, text);
    const label = [quality, extra].filter(Boolean).join(' ') || 'اصلی';
    links.push({ quality: label, url: abs, sizeMb: parseSizeMb(text) });
    if (parseSeasonEpisode(abs) || parseSeasonEpisode(text)) hasEpisodePattern = true;
  }
  if (!links.length) {
    // fallback: raw URLs in scripts (download buttons often built with JS)
    const urlRe = /https?:\/\/[^\s"'<>\\]+?\.(?:mkv|mp4|avi|m4v|mov|webm|rar|zip)(?:\?[^"'<>\s]*)?/gi;
    let u: RegExpExecArray | null;
    while ((u = urlRe.exec(html)) !== null) {
      const abs = u[0];
      if (/trailer|teaser/i.test(abs)) continue;
      if (seen.has(abs)) continue;
      seen.add(abs);
      const quality = parseQuality(abs, '');
      const extra = parseExtraTags(abs, '');
      links.push({ quality: [quality, extra].filter(Boolean).join(' ') || 'اصلی', url: abs, sizeMb: 0 });
      if (parseSeasonEpisode(abs)) hasEpisodePattern = true;
      if (links.length > 200) break;
    }
  }

  // ---- gated download boxes (login/VIP-required sites): keep quality+size, url stays empty
  const gatedPage = /وارد\s*پنل\s*کاربری|وارد\s*شوید|عضو\s*شوید|login_box|register_box|vip[_-]?row|عضویت ویژه|اشتراک ویژه|کاربران ویژه/.test(html);
  const capturedQualities = new Set(links.map((l) => l.quality.toLowerCase()));
  if (gatedPage) {
    const qRe = /(\d{3,4}p(?:[\w .\-+]{0,35}))(?=[\s<]|$)/g;
    let q: RegExpExecArray | null;
    const gatedSeen = new Set<string>();
    while ((q = qRe.exec(html)) !== null && gatedLinksCount() < 30) {
      const label = q[1].trim();
      // skip image dimensions (3000px) and bare summary labels without a release marker
      if (/^\d{3,4}px[\s\S]*$/i.test(label)) continue;
      const win = html.slice(q.index, q.index + 600);
      const size = parseSizeMb(win);
      // real download rows sit in an <h3> (or carry a size); the page-level
      // quality summary ("کیفیت : 1080p WEB-DL Full HD") has neither
      const inHeading = /<h3[^>]*>{0,80}$/.test(html.slice(Math.max(0, q.index - 100), q.index));
      if (size === 0 && !inHeading) continue;
      const norm = label.toLowerCase().replace(/\s+/g, ' ');
      if (gatedSeen.has(norm) || capturedQualities.has(norm)) continue;
      gatedSeen.add(norm);
      links.push({ quality: label, url: '', sizeMb: size, gated: true });
    }
  }
  function gatedLinksCount(): number { return links.filter((l) => l.gated).length; }

  const isSeries = hasEpisodePattern || /فصل|سریال|season|serial/i.test(title) ||
    (links.length > 0 && links.some((l) => parseSeasonOnly(l.url) > 0));

  // ---- group links ----
  const seasons: ExtractedSeason[] = [];
  const movieLinks: ExtractedLink[] = [];

  if (isSeries) {
    const seasonMap = new Map<number, Map<number, ExtractedLink[]>>();
    let fallbackSeason = 1;
    let fallbackEpisode = 1;
    for (const l of links) {
      // gated boxes have no episode numbers — never fabricate episodes from them
      if (l.gated) continue;
      const se = parseSeasonEpisode(l.url) || parseSeasonEpisode(l.url.split('/').pop() || '') || null;
      let s = se ? se.season : parseSeasonOnly(l.url);
      let e = se ? se.episode : 0;
      if (!s) s = fallbackSeason;
      if (!e) e = parseEpisodeOnly(l.url.split('/').pop() || '') || fallbackEpisode;
      fallbackSeason = s; fallbackEpisode = e + 1;
      if (!seasonMap.has(s)) seasonMap.set(s, new Map());
      const epMap = seasonMap.get(s)!;
      if (!epMap.has(e)) epMap.set(e, []);
      epMap.get(e)!.push(l);
    }
    const sorted = [...seasonMap.entries()].sort((a, b) => a[0] - b[0]);
    for (const [s, epMap] of sorted) {
      const episodes: ExtractedEpisode[] = [...epMap.entries()].sort((a, b) => a[0] - b[0]).map(([e, ls]) => ({
        number: e, name: `قسمت ${e}`, links: ls,
      }));
      seasons.push({ number: s, name: `فصل ${s}`, episodes });
    }
    // gated quality/size entries are surfaced without episode numbers
    movieLinks.push(...links.filter((l) => l.gated).slice(0, 30));
  } else {
    // movie: dedupe by quality keeping the first of each
    const qSeen = new Set<string>();
    for (const l of links) {
      const key = l.quality;
      if (qSeen.has(key)) continue;
      qSeen.add(key);
      movieLinks.push(l);
    }
  }

  return {
    type: isSeries ? 'series' : 'movie',
    name: guessPersianName(title) || guessEnglishName(title, html) || title,
    nameEn: guessEnglishName(title, html).replace(/[\s._-]*S\d{1,2}(\s?[._-]?E\d{1,3})?[\s._-]*$/i, '').trim(),
    year,
    imdb,
    poster: posterRaw ? absolute(posterRaw, pageUrl) : '',
    backdrop: posterRaw ? absolute(posterRaw, pageUrl) : '',
    description: decodeEntities(description).slice(0, 1200),
    genres,
    country,
    director,
    actors,
    links: movieLinks,
    seasons,
    sourceUrl: pageUrl,
  };
}
