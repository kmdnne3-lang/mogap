import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiGet, apiPost } from '../api';
import { Field, Switch, Badge, inputCls, Loading } from '../components/ui';
import { useToast } from '../toast';

interface XLink { quality: string; url: string; sizeMb: number; gated?: boolean }
interface XEpisode { number: number; name: string; links: XLink[] }
interface XSeason { number: number; name: string; episodes: XEpisode[] }
interface XResult {
  type: 'movie' | 'series';
  name: string; nameEn: string; year: number; imdb: number;
  poster: string; backdrop: string; description: string;
  genres: string; country: string; director: string; actors: string;
  links: XLink[]; seasons: XSeason[]; sourceUrl: string;
}
interface CrawlResp { items: XResult[]; detailUrls: string[]; fetched: string[]; nextUrl: string | null; scanned: number }
interface Category { id: number; name: string }
interface BulkStat { ok: number; dup: number; fail: number }

const MAX_ITEMS = 300;

function linkCount(r: XResult): number {
  return r.type === 'series'
    ? r.seasons.reduce((n, s) => n + s.episodes.reduce((m, e) => m + e.links.filter((l) => l.url).length, 0), 0)
    : r.links.filter((l) => l.url).length;
}

function gatedCount(r: XResult): number {
  const all = r.type === 'series'
    ? [...r.links, ...r.seasons.flatMap((s) => s.episodes.flatMap((e) => e.links))]
    : r.links;
  return all.filter((l) => !l.url).length;
}

function epCount(r: XResult): number {
  return r.type === 'series' ? r.seasons.reduce((n, s) => n + s.episodes.length, 0) : 0;
}

function payloadFor(r: XResult, categoryId: number, featured: boolean, published: boolean, force: boolean): any {
  const p: any = {
    type: r.type, name: r.name, nameEn: r.nameEn, year: r.year,
    imdb: r.imdb, poster: r.poster, backdrop: r.backdrop,
    description: r.description, genres: r.genres, country: r.country,
    director: r.director, actors: r.actors,
    categoryId, featured, published, force,
  };
  if (r.type === 'series') {
    p.seasons = r.seasons.map((s) => ({
      number: s.number, name: s.name,
      episodes: s.episodes.map((e) => ({ number: e.number, name: e.name, links: e.links.filter((l) => l.url) })),
    })).filter((s) => s.episodes.some((e) => e.links.length > 0));
    p.links = r.links.filter((l) => l.url);
  } else {
    p.links = r.links.filter((l) => l.url);
  }
  return p;
}

export default function Extract() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'single' | 'site'>('single');

  // ---------- shared publish options ----------
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryId, setCategoryId] = useState(0);
  const [featured, setFeatured] = useState(false);
  const [published, setPublished] = useState(true);

  // ---------- single page mode ----------
  const [url, setUrl] = useState('');
  const [cookie, setCookie] = useState('');
  const [showCookie, setShowCookie] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<XResult | null>(null);
  const [importedId, setImportedId] = useState<number | null>(null);
  const [linkOff, setLinkOff] = useState<Record<string, boolean>>({});

  // ---------- whole-site mode ----------
  const [siteUrl, setSiteUrl] = useState('');
  const [crawling, setCrawling] = useState(false);
  const [crawlItems, setCrawlItems] = useState<XResult[]>([]);
  const [pagesDone, setPagesDone] = useState(0);
  const [bulkImporting, setBulkImporting] = useState(false);
  const [bulkDone, setBulkDone] = useState(0);
  const [bulkStat, setBulkStat] = useState<BulkStat | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const seenRef = useRef<Set<string>>(new Set());
  const stopRef = useRef(false);
  const crawlingRef = useRef(false);

  useEffect(() => {
    apiGet<Category[]>('/v1/admin/categories')
      .then((c) => {
        setCategories(Array.isArray(c) ? c : []);
        if (Array.isArray(c) && c.length) setCategoryId(c[0].id);
      })
      .catch(() => {});
  }, []);

  // ================= single page =================
  const doExtract = async () => {
    if (!/^https?:\/\/.+/.test(url.trim())) {
      toast('آدرس صفحه را وارد کنید (با http یا https)', 'error');
      return;
    }
    setExtracting(true);
    setImportedId(null);
    setLinkOff({});
    try {
      const r = await apiPost<XResult>('/v1/admin/extract', { url: url.trim(), cookie });
      if (!r.links.length && !r.seasons.length) {
        toast('هیچ لینک دانلودی در صفحه پیدا نشد؛ می‌توانید مشخصات را خالی منتشر کنید', 'info');
      }
      setResult(r);
    } catch (e: any) {
      toast(e?.message || 'استخراج ناموفق بود', 'error');
    } finally {
      setExtracting(false);
    }
  };

  const countSelected = () => {
    if (!result) return { links: 0, eps: 0 };
    let links = 0, eps = 0;
    if (result.type === 'series') {
      for (const s of result.seasons)
        for (const e of s.episodes) {
          const on = e.links.filter((l) => !linkOff[l.url] && l.url);
          if (on.length) eps++;
          links += on.length;
        }
    } else {
      links = result.links.filter((l) => !linkOff[l.url] && l.url).length;
    }
    return { links, eps };
  };

  const doImport = async () => {
    if (!result) return;
    const sel = countSelected();
    if (sel.links === 0) {
      toast('حداقل یک لینک باید انتخاب شود', 'error');
      return;
    }
    setImporting(true);
    try {
      const p = payloadFor(
        result.type === 'series'
          ? { ...result, links: result.links.filter((l) => l.url), seasons: result.seasons.map((s) => ({ ...s, episodes: s.episodes.map((e) => ({ ...e, links: e.links.filter((l) => !linkOff[l.url] && l.url) })) })) }
          : { ...result, links: result.links.filter((l) => !linkOff[l.url] && l.url) },
        categoryId, featured, published, false,
      );
      const r = await apiPost<{ title: { id: number; name: string }; episodes: number; links: number; already?: boolean }>(
        '/v1/admin/import', p);
      if (r.already) {
        toast('این عنوان قبلاً منتشر شده است (تکراری)', 'info');
        setImportedId(r.title.id);
      } else {
        setImportedId(r.title.id);
        toast(`منتشر شد: ${r.episodes} قسمت، ${r.links} لینک`, 'success');
      }
    } catch (e: any) {
      toast(e?.message || 'انتشار ناموفق بود', 'error');
    } finally {
      setImporting(false);
    }
  };

  const upd = (patch: Partial<XResult>) => setResult((r) => (r ? { ...r, ...patch } : r));

  const toggleLink = (u: string) => setLinkOff((o) => ({ ...o, [u]: !o[u] }));

  // ================= whole site =================
  const crawlLoop = async () => {
    if (crawlingRef.current) return;
    if (!/^https?:\/\/.+/.test(siteUrl.trim())) {
      toast('آدرس سایت را وارد کنید (مثلاً https://site.com)', 'error');
      return;
    }
    crawlingRef.current = true;
    stopRef.current = false;
    setCrawling(true);
    let next: string | null = siteUrl.trim();
    let pages = 0;
    let total = crawlItems.length;
    try {
      while (next && pages < 100 && !stopRef.current && total <= MAX_ITEMS) {
        const r = await apiPost<CrawlResp>('/v1/admin/extract/crawl', {
          url: next,
          seen: Array.from(seenRef.current).slice(0, 5000),
          batch: 5,
          cookie,
        });
        pages++;
        setPagesDone(pages);
        for (const u of r.detailUrls) seenRef.current.add(u);
        if (r.items.length) {
          setCrawlItems((prev) => {
            const have = new Set(prev.map((p) => p.sourceUrl));
            const add = r.items.filter((it) => it.sourceUrl && !have.has(it.sourceUrl));
            return [...prev, ...add].slice(0, MAX_ITEMS);
          });
          total += r.items.length;
        }
        next = r.nextUrl && !seenRef.current.has(r.nextUrl.split('#')[0]) ? r.nextUrl : null;
        if (next && r.nextUrl) seenRef.current.add(r.nextUrl.split('#')[0]);
        if (!r.nextUrl) break;
      }
      if (!stopRef.current) toast(`اسکن تمام شد؛ ${pages} صفحه بررسی شد`, 'success');
      else toast('متوقف شد', 'info');
    } catch (e: any) {
      toast(e?.message || 'اسکن سایت ناموفق بود', 'error');
    } finally {
      crawlingRef.current = false;
      setCrawling(false);
    }
  };

  const stopCrawl = () => { stopRef.current = true; };

  const resetCrawl = () => {
    seenRef.current = new Set();
    setCrawlItems([]);
    setPagesDone(0);
    setSelected(new Set());
    setBulkStat(null);
  };

  const toggleSelect = (i: number) => setSelected((s) => {
    const n = new Set(s);
    if (n.has(i)) n.delete(i); else n.add(i);
    return n;
  });

  const selectAll = () => setSelected(new Set(crawlItems.map((_, i) => i)));
  const clearSelection = () => setSelected(new Set());

  const bulkPublish = async () => {
    if (!selected.size) {
      toast('ابتدا موارد را انتخاب کنید', 'error');
      return;
    }
    setBulkImporting(true);
    setBulkDone(0);
    const stat: BulkStat = { ok: 0, dup: 0, fail: 0 };
    const items = crawlItems.filter((_, i) => selected.has(i));
    for (let k = 0; k < items.length; k++) {
      const it = items[k];
      try {
        const r = await apiPost<{ already?: boolean }>('/v1/admin/import',
          payloadFor(it, categoryId, featured, published, false));
        if (r.already) stat.dup++; else stat.ok++;
      } catch {
        stat.fail++;
      }
      setBulkDone(k + 1);
      setBulkStat({ ...stat });
    }
    setBulkImporting(false);
    toast(`انتشار گروهی تمام شد: ${stat.ok} جدید، ${stat.dup} تکراری، ${stat.fail} خطا`, 'success');
  };

  const openInEditor = (r: XResult) => {
    setResult(r);
    setImportedId(null);
    setLinkOff({});
    setMode('single');
    window.scrollTo({ top: 0 });
  };

  const sel = countSelected();

  return (
    <div className="space-y-6" dir="rtl">
      <div>
        <h1 className="text-2xl font-black">استخراج لینک و انتشار</h1>
        <p className="mt-1 text-sm text-zinc-400">
          استخراج پوستر، امتیاز IMDb، توضیحات و لینک‌های دانلود (با فصل‌بندی برای سریال‌ها) — از یک صفحه یا از کل سایت.
        </p>
      </div>

      {/* mode tabs */}
      <div className="flex gap-2">
        <button
          onClick={() => setMode('single')}
          className={`rounded-lg px-5 py-2 text-sm font-bold transition ${mode === 'single' ? 'bg-accent text-white' : 'border border-zinc-800 bg-surface text-zinc-400 hover:text-zinc-200'}`}
        >
          استخراج یک صفحه
        </button>
        <button
          onClick={() => setMode('site')}
          className={`rounded-lg px-5 py-2 text-sm font-bold transition ${mode === 'site' ? 'bg-accent text-white' : 'border border-zinc-800 bg-surface text-zinc-400 hover:text-zinc-200'}`}
        >
          استخراج از کل سایت
        </button>
      </div>

      {/* shared publish options */}
      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-zinc-800 bg-surface p-4">
        <div className="w-48">
          <Field label="دسته‌بندی">
            <select className={inputCls} value={categoryId} onChange={(e) => setCategoryId(parseInt(e.target.value) || 0)}>
              <option value={0}>بدون دسته‌بندی</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </Field>
        </div>
        <Switch checked={featured} onChange={setFeatured} label="ویژه (صفحه اصلی)" />
        <Switch checked={published} onChange={setPublished} label="انتشار در اپ" />
      </div>

      {mode === 'single' && (
        <>
          {/* URL bar */}
          <div className="rounded-xl border border-zinc-800 bg-surface p-4">
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                className={inputCls + ' flex-1'}
                dir="ltr"
                placeholder="https://example.com/movie-page/"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && doExtract()}
              />
              <button
                onClick={doExtract}
                disabled={extracting}
                className="rounded-lg bg-accent px-6 py-2 text-sm font-bold text-white transition hover:opacity-90 disabled:opacity-50"
              >
                {extracting ? 'در حال استخراج...' : 'استخراج'}
              </button>
            </div>
            <button onClick={() => setShowCookie((v) => !v)} className="mt-2 text-xs text-zinc-500 underline hover:text-zinc-300">
              تنظیمات پیشرفته (کوکی حساب کاربری سایت مبدأ)
            </button>
            {showCookie && (
              <input
                className={inputCls + ' mt-2'}
                dir="ltr"
                placeholder="Cookie: member=... (اختیاری — برای سایت‌هایی که لینک‌ها را فقط به اعضا نشان می‌دهند)"
                value={cookie}
                onChange={(e) => setCookie(e.target.value)}
              />
            )}
          </div>

          {extracting && <Loading text="در حال دریافت و تحلیل صفحه..." />}

          {result && (
            <div className="space-y-6">
              {/* metadata editor */}
              <div className="rounded-xl border border-zinc-800 bg-surface p-4">
                <div className="mb-4 flex items-center gap-2">
                  <h2 className="text-lg font-bold">مشخصات</h2>
                  <Badge tone={result.type === 'series' ? 'green' : 'default'}>
                    {result.type === 'series' ? 'سریال' : 'فیلم'}
                  </Badge>
                  {result.poster && (
                    <img src={result.poster} alt="poster" className="ml-auto h-24 w-16 rounded object-cover" />
                  )}
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <Field label="نام فارسی">
                    <input className={inputCls} value={result.name} onChange={(e) => upd({ name: e.target.value })} />
                  </Field>
                  <Field label="نام انگلیسی">
                    <input dir="ltr" className={inputCls} value={result.nameEn} onChange={(e) => upd({ nameEn: e.target.value })} />
                  </Field>
                  <Field label="سال">
                    <input className={inputCls} value={result.year || ''} onChange={(e) => upd({ year: parseInt(e.target.value) || 0 })} />
                  </Field>
                  <Field label="امتیاز IMDb">
                    <input className={inputCls} value={result.imdb || ''} onChange={(e) => upd({ imdb: parseFloat(e.target.value) || 0 })} />
                  </Field>
                  <Field label="ژانر">
                    <input className={inputCls} value={result.genres} onChange={(e) => upd({ genres: e.target.value })} />
                  </Field>
                  <Field label="محصول">
                    <input className={inputCls} value={result.country} onChange={(e) => upd({ country: e.target.value })} />
                  </Field>
                  <Field label="کارگردان">
                    <input className={inputCls} value={result.director} onChange={(e) => upd({ director: e.target.value })} />
                  </Field>
                  <Field label="بازیگران">
                    <input className={inputCls} value={result.actors} onChange={(e) => upd({ actors: e.target.value })} />
                  </Field>
                </div>
                <div className="mt-4">
                  <Field label="توضیحات">
                    <textarea className={inputCls + ' min-h-24'} value={result.description}
                      onChange={(e) => upd({ description: e.target.value })} />
                  </Field>
                </div>
                <div className="mt-4">
                  <Field label="پوستر (لینک عکس)">
                    <input dir="ltr" className={inputCls} value={result.poster} onChange={(e) => upd({ poster: e.target.value })} />
                  </Field>
                </div>
              </div>

              {/* links */}
              <div className="rounded-xl border border-zinc-800 bg-surface p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-lg font-bold">لینک‌های دانلود</h2>
                  <span className="text-xs text-zinc-500">
                    {sel.links} لینک انتخاب شده{result.type === 'series' ? ` • ${sel.eps} قسمت` : ''}
                  </span>
                </div>

                {result.type === 'series' ? (
                  <div className="space-y-4">
                    {result.seasons.map((s) => (
                      <details key={s.number} open className="rounded-lg border border-zinc-800">
                        <summary className="cursor-pointer bg-surface2 px-4 py-2.5 text-sm font-bold text-red-400">
                          {s.name} ({s.episodes.length} قسمت)
                        </summary>
                        <div className="divide-y divide-zinc-800/60">
                          {s.episodes.map((e) => (
                            <div key={`${s.number}-${e.number}`} className="px-4 py-2.5">
                              <div className="mb-1.5 text-sm font-semibold">قسمت {e.number}</div>
                              <div className="flex flex-wrap gap-2">
                                {e.links.map((l) => (
                                  <LinkChip key={l.url} link={l} off={!!linkOff[l.url]} onToggle={() => toggleLink(l.url)} />
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </details>
                    ))}
                    {!result.seasons.length && <p className="text-sm text-zinc-500">لینکی با ساختار فصل/قسمت پیدا نشد</p>}
                    {result.links.length > 0 && (
                      <div>
                        <p className="mb-2 text-xs text-zinc-500">لینک‌های بدون شماره قسمت (کیفیت‌های محافظت‌شده سایت مبدأ):</p>
                        <div className="flex flex-wrap gap-2">
                          {result.links.map((l) => (
                            <LinkChip key={l.url || l.quality} link={l} off={false} onToggle={() => {}} />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {result.links.map((l) => (
                      <LinkChip
                        key={l.url || l.quality}
                        link={l}
                        off={!!linkOff[l.url]}
                        onToggle={l.url ? () => toggleLink(l.url) : () => {}}
                      />
                    ))}
                    {!result.links.length && <p className="text-sm text-zinc-500">لینک دانلودی پیدا نشد</p>}
                  </div>
                )}
              </div>

              {/* publish bar */}
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-zinc-800 bg-surface p-4">
                <div className="mr-auto flex items-center gap-3">
                  {importedId && (
                    <button
                      onClick={() => navigate(`/titles/${importedId}`)}
                      className="rounded-lg border border-green-700 px-4 py-2 text-sm text-green-400"
                    >
                      ویرایش عنوان جدید
                    </button>
                  )}
                  <button
                    onClick={doImport}
                    disabled={importing || sel.links === 0}
                    className="rounded-lg bg-accent px-8 py-2.5 text-sm font-bold text-white transition hover:opacity-90 disabled:opacity-50"
                  >
                    {importing ? 'در حال انتشار...' : 'انتشار در اپ'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {!result && !extracting && (
            <div className="rounded-xl border border-dashed border-zinc-800 p-10 text-center text-sm text-zinc-500">
              لینک صفحه را در کادر بالا بگذارید و «استخراج» را بزنید
            </div>
          )}
        </>
      )}

      {mode === 'site' && (
        <>
          {/* site url bar */}
          <div className="rounded-xl border border-zinc-800 bg-surface p-4">
            <p className="mb-3 text-xs text-zinc-500">
              آدرس سایت یا هر صفحه فهرست را بدهید؛ ربات به‌صورت خودکار صفحات بعدی را هم اسکن می‌کند و فیلم‌ها و سریال‌ها را با پوستر، امتیاز و لینک‌های دانلود استخراج می‌کند.
              {cookie && <span className="text-green-500"> کوکی حساب تنظیم شده است.</span>}
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                className={inputCls + ' flex-1'}
                dir="ltr"
                placeholder="https://example.com/"
                value={siteUrl}
                onChange={(e) => setSiteUrl(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && !crawling && crawlLoop()}
                disabled={crawling || bulkImporting}
              />
              {crawling ? (
                <button
                  onClick={stopCrawl}
                  className="rounded-lg border border-red-700 px-6 py-2 text-sm font-bold text-red-400"
                >
                  توقف
                </button>
              ) : (
                <button
                  onClick={crawlLoop}
                  disabled={bulkImporting}
                  className="rounded-lg bg-accent px-6 py-2 text-sm font-bold text-white transition hover:opacity-90 disabled:opacity-50"
                >
                  شروع اسکن
                </button>
              )}
            </div>
            <button onClick={() => setShowCookie((v) => !v)} className="mt-2 text-xs text-zinc-500 underline hover:text-zinc-300">
              تنظیمات پیشرفته (کوکی حساب کاربری سایت مبدأ — برای سایت‌هایی که لینک‌ها را فقط به اعضا نشان می‌دهند مثل دیجی‌موویز و زرفیلم)
            </button>
            {showCookie && (
              <input
                className={inputCls + ' mt-2'}
                dir="ltr"
                placeholder="Cookie: member=...; uid=... (اختیاری)"
                value={cookie}
                onChange={(e) => setCookie(e.target.value)}
              />
            )}
            {(pagesDone > 0 || crawlItems.length > 0) && (
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                <span className="rounded-md bg-surface2 px-2 py-1">{pagesDone} صفحه اسکن شد</span>
                <span className="rounded-md bg-surface2 px-2 py-1 text-red-400">{crawlItems.length} فیلم/سریال پیدا شد</span>
                {crawling && <span className="animate-pulse text-green-400">در حال اسکن...</span>}
                {!crawling && (
                  <button onClick={resetCrawl} className="text-zinc-500 underline hover:text-zinc-300">
                    پاک کردن نتایج
                  </button>
                )}
              </div>
            )}
          </div>

          {/* results table */}
          {crawlItems.length > 0 && (
            <div className="rounded-xl border border-zinc-800 bg-surface p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold">نتایج استخراج</h2>
                <div className="flex items-center gap-3 text-xs">
                  <button onClick={selectAll} className="text-zinc-400 underline hover:text-zinc-200">انتخاب همه</button>
                  <button onClick={clearSelection} className="text-zinc-400 underline hover:text-zinc-200">حذف انتخاب</button>
                  <span className="text-zinc-500">{selected.size} انتخاب شده</span>
                </div>
              </div>

              {bulkImporting && (
                <div className="mb-3 rounded-lg bg-surface2 p-3 text-xs text-zinc-300">
                  انتشار گروهی: {bulkDone}/{selected.size}
                  {bulkStat && (
                    <span className="mr-3 text-zinc-500">
                      ({bulkStat.ok} جدید • {bulkStat.dup} تکراری • {bulkStat.fail} خطا)
                    </span>
                  )}
                </div>
              )}

              <div className="divide-y divide-zinc-800/60">
                {crawlItems.map((it, i) => (
                  <div key={it.sourceUrl || i} className="flex items-center gap-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={selected.has(i)}
                      onChange={() => toggleSelect(i)}
                      className="h-4 w-4 accent-red-600"
                    />
                    {it.poster ? (
                      <img src={it.poster} alt="" className="h-16 w-11 flex-shrink-0 rounded object-cover" />
                    ) : (
                      <div className="h-16 w-11 flex-shrink-0 rounded bg-surface2" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-bold text-zinc-100">{it.name || it.nameEn}</span>
                        <Badge tone={it.type === 'series' ? 'green' : 'default'}>
                          {it.type === 'series' ? 'سریال' : 'فیلم'}
                        </Badge>
                      </div>
                      <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-zinc-500">
                        {it.nameEn && <span dir="ltr" className="truncate max-w-48">{it.nameEn}</span>}
                        {it.year > 0 && <span>{it.year}</span>}
                        {it.imdb > 0 && <span className="text-yellow-500">IMDb {it.imdb}</span>}
                        {it.type === 'series'
                          ? <span>{epCount(it)} قسمت</span>
                          : <span>{it.links.filter((l) => l.url).length} لینک</span>}
                        <span>{linkCount(it)} لینک دانلود</span>
                        {gatedCount(it) > 0 && <span className="text-yellow-600">{gatedCount(it)} بدون لینک</span>}
                      </div>
                    </div>
                    <button
                      onClick={() => openInEditor(it)}
                      className="flex-shrink-0 rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:border-accent hover:text-white"
                    >
                      ویرایش و انتشار
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* bulk publish bar */}
          {crawlItems.length > 0 && (
            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-zinc-800 bg-surface p-4">
              <span className="text-sm text-zinc-400">
                انتشار گروهی {selected.size} مورد انتخاب‌شده — عناوین تکراری خودکار رد می‌شوند
              </span>
              <button
                onClick={bulkPublish}
                disabled={bulkImporting || crawling || selected.size === 0}
                className="mr-auto rounded-lg bg-accent px-8 py-2.5 text-sm font-bold text-white transition hover:opacity-90 disabled:opacity-50"
              >
                {bulkImporting ? 'در حال انتشار...' : 'انتشار گروهی در اپ'}
              </button>
            </div>
          )}

          {!crawlItems.length && !crawling && (
            <div className="rounded-xl border border-dashed border-zinc-800 p-10 text-center text-sm text-zinc-500">
              آدرس سایت را در کادر بالا بگذارید و «شروع اسکن» را بزنید
            </div>
          )}
        </>
      )}
    </div>
  );
}

function LinkChip({ link, off, onToggle }: { link: XLink; off: boolean; onToggle: () => void }) {
  const gated = !link.url;
  return (
    <button
      onClick={onToggle}
      dir="ltr"
      title={link.url || 'بدون لینک — سایت مبدأ لینک را فقط به اعضا نشان می‌دهد'}
      className={`inline-flex max-w-full items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition ${
        gated
          ? 'border-dashed border-zinc-700 bg-zinc-900 text-zinc-500'
          : off
            ? 'border-zinc-800 bg-zinc-900 text-zinc-600 line-through'
            : 'border-zinc-700 bg-surface2 text-zinc-200 hover:border-accent'
      }`}
    >
      <span className={`font-bold ${gated ? 'text-zinc-500' : 'text-red-400'}`}>{link.quality}</span>
      {link.sizeMb > 0 && <span className="text-zinc-500">{(link.sizeMb / 1024).toFixed(1)}GB</span>}
      {gated ? (
        <span className="text-zinc-600">بدون لینک</span>
      ) : (
        <span className="truncate max-w-40 text-zinc-500">{link.url.split('/').pop()}</span>
      )}
    </button>
  );
}
