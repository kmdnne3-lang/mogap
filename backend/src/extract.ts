// MoGap smart link extractor: fetches a movie/series page and parses
// metadata (poster, rating, description) + download links with quality
// and season/episode grouping. Generic heuristics — no site-specific code.
import { ApiError } from './crypto';
import { strOr } from './util';

export interface ExtractedLink { quality: string; url: string; sizeMb: number }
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
  // 2. longest run of capitalized words in title
  const runs = title.match(/(?:[A-Z][\w'’.-]*\s+){1,}[A-Z][\w'’.-]*/g);
  if (runs && runs.length) {
    const best = runs.sort((a, b) => b.length - a.length)[0].trim();
    if (best.split(/\s+/).length >= 1 && best.length > 2) return best;
  }
  // 3. JSON-LD alternateName / name
  const ld = html.match(/"alternateName"\s*:\s*"([^"]{3,80})"/);
  if (ld) return ld[1];
  return '';
}

function guessPersianName(title: string): string {
  const beforeParen = title.split('(')[0].trim();
  const fa = beforeParen.match(/[\u0600-\u06FF][\u0600-\u06FF،؛\s‌-]{1,120}/);
  if (fa && fa[0].trim().length > 1) return fa[0].trim();
  return '';
}

export async function extractFromUrl(sourceUrl: string): Promise<Extracted> {
  const url = strOr(sourceUrl).trim();
  if (!/^https?:\/\//i.test(url)) throw new ApiError('bad_url', 400);

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20000);
  let html = '';
  try {
    const res = await fetch(url, {
      signal: ctl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml',
        'Accept-Language': 'fa,en;q=0.8',
      },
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
      html = parts.join('');
    } else {
      html = await res.text();
    }
  } catch (e: any) {
    if (e instanceof ApiError) throw e;
    throw new ApiError('fetch_failed', 502);
  } finally {
    clearTimeout(timer);
  }
  return parseHtml(html, url);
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

  // IMDb rating: JSON-LD, "IMDb : 8.2", "امتیاز : 8.2/10"
  let imdb = 0;
  const rv = html.match(/"ratingValue"\s*:\s*"([0-9.]+)"/) || html.match(/"ratingValue"\s*:\s*([0-9.]+)/);
  if (rv) imdb = parseFloat(rv[1]);
  if (!imdb) {
    const im = toAsciiDigits(lower).match(/imdb[^0-9%]{0,15}(10(?:[.,]\d+)?|[0-9](?:[.,]\d{1,2})?)/i);
    if (im) imdb = parseFloat(im[1].replace(',', '.'));
  }
  if (!imdb) {
    const sc = toAsciiDigits(lower).match(/امتیاز[^0-9%]{0,20}(10(?:[.,]\d+)?|[0-9](?:[.,]\d{1,2})?)/);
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
      if (seen.has(abs)) continue;
      seen.add(abs);
      const quality = parseQuality(abs, '');
      const extra = parseExtraTags(abs, '');
      links.push({ quality: [quality, extra].filter(Boolean).join(' ') || 'اصلی', url: abs, sizeMb: 0 });
      if (parseSeasonEpisode(abs)) hasEpisodePattern = true;
      if (links.length > 200) break;
    }
  }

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
    name: guessPersianName(title) || title,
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
