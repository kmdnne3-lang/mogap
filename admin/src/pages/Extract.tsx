import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiGet, apiPost } from '../api';
import { Field, Switch, Badge, inputCls, Loading } from '../components/ui';
import { useToast } from '../toast';

interface XLink { quality: string; url: string; sizeMb: number }
interface XEpisode { number: number; name: string; links: XLink[] }
interface XSeason { number: number; name: string; episodes: XEpisode[] }
interface XResult {
  type: 'movie' | 'series';
  name: string; nameEn: string; year: number; imdb: number;
  poster: string; backdrop: string; description: string;
  genres: string; country: string; director: string; actors: string;
  links: XLink[]; seasons: XSeason[]; sourceUrl: string;
}
interface Category { id: number; name: string }

export default function Extract() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [url, setUrl] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<XResult | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryId, setCategoryId] = useState(0);
  const [featured, setFeatured] = useState(false);
  const [published, setPublished] = useState(true);
  const [importedId, setImportedId] = useState<number | null>(null);

  // per-link enable flags: key = url
  const [linkOff, setLinkOff] = useState<Record<string, boolean>>({});

  useEffect(() => {
    apiGet<Category[]>('/v1/admin/categories')
      .then((c) => {
        setCategories(Array.isArray(c) ? c : []);
        if (Array.isArray(c) && c.length) setCategoryId(c[0].id);
      })
      .catch(() => {});
  }, []);

  const doExtract = async () => {
    if (!/^https?:\/\/.+/.test(url.trim())) {
      toast('آدرس صفحه را وارد کنید (با http یا https)', 'error');
      return;
    }
    setExtracting(true);
    setImportedId(null);
    setLinkOff({});
    try {
      const r = await apiPost<XResult>('/v1/admin/extract', { url: url.trim() });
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
          const on = e.links.filter((l) => !linkOff[l.url]);
          if (on.length) eps++;
          links += on.length;
        }
    } else {
      links = result.links.filter((l) => !linkOff[l.url]).length;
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
      const payload: any = {
        type: result.type, name: result.name, nameEn: result.nameEn, year: result.year,
        imdb: result.imdb, poster: result.poster, backdrop: result.backdrop,
        description: result.description, genres: result.genres, country: result.country,
        director: result.director, actors: result.actors,
        categoryId, featured, published,
      };
      if (result.type === 'series') {
        payload.seasons = result.seasons.map((s) => ({
          number: s.number,
          name: s.name,
          episodes: s.episodes.map((e) => ({
            number: e.number, name: e.name,
            links: e.links.filter((l) => !linkOff[l.url]),
          })),
        })).filter((s) => s.episodes.some((e: any) => e.links.length > 0));
      } else {
        payload.links = result.links.filter((l) => !linkOff[l.url]);
      }
      const r = await apiPost<{ title: { id: number; name: string }; episodes: number; links: number }>(
        '/v1/admin/import', payload);
      setImportedId(r.title.id);
      toast(`منتشر شد: ${r.episodes} قسمت، ${r.links} لینک`, 'success');
    } catch (e: any) {
      toast(e?.message || 'انتشار ناموفق بود', 'error');
    } finally {
      setImporting(false);
    }
  };

  const upd = (patch: Partial<XResult>) => setResult((r) => (r ? { ...r, ...patch } : r));

  const toggleLink = (u: string) => setLinkOff((o) => ({ ...o, [u]: !o[u] }));

  const sel = countSelected();

  return (
    <div className="space-y-6" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black">استخراج لینک و انتشار</h1>
          <p className="mt-1 text-sm text-zinc-400">
            آدرس صفحه فیلم/سریال را بدهید؛ پوستر، امتیاز IMDb، توضیحات و لینک‌های دانلود (با فصل‌بندی برای سریال‌ها) خودکار استخراج می‌شود.
          </p>
        </div>
      </div>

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
              <Field label="دسته‌بندی">
                <select className={inputCls} value={categoryId} onChange={(e) => setCategoryId(parseInt(e.target.value) || 0)}>
                  <option value={0}>بدون دسته‌بندی</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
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
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {result.links.map((l) => (
                  <LinkChip key={l.url} link={l} off={!!linkOff[l.url]} onToggle={() => toggleLink(l.url)} />
                ))}
                {!result.links.length && <p className="text-sm text-zinc-500">لینک دانلودی پیدا نشد</p>}
              </div>
            )}
          </div>

          {/* publish bar */}
          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-zinc-800 bg-surface p-4">
            <Switch checked={featured} onChange={setFeatured} label="ویژه (صفحه اصلی)" />
            <Switch checked={published} onChange={setPublished} label="انتشار در اپ" />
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
    </div>
  );
}

function LinkChip({ link, off, onToggle }: { link: XLink; off: boolean; onToggle: () => void }) {
  return (
    <button
      onClick={onToggle}
      dir="ltr"
      title={link.url}
      className={`inline-flex max-w-full items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition ${
        off
          ? 'border-zinc-800 bg-zinc-900 text-zinc-600 line-through'
          : 'border-zinc-700 bg-surface2 text-zinc-200 hover:border-accent'
      }`}
    >
      <span className="font-bold text-red-400">{link.quality}</span>
      {link.sizeMb > 0 && <span className="text-zinc-500">{(link.sizeMb / 1024).toFixed(1)}GB</span>}
      <span className="truncate max-w-40 text-zinc-500">{link.url.split('/').pop()}</span>
    </button>
  );
}
