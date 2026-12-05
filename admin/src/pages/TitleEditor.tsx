import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { apiGet, apiPost, apiPut, apiDelete, faNum, asList } from '../api';
import { uploadToR2 } from '../upload';
import { Title, TitleType, Season, Episode, Source, Category } from '../types';
import {
  Loading,
  Field,
  Switch,
  inputCls,
  ConfirmDialog,
  EmptyState,
} from '../components/ui';
import { useToast } from '../toast';

/** Local working copies with unique ids */
interface LocalSource extends Source {
  uid: string;
}
interface LocalEpisode {
  uid: string;
  id?: number;
  number: number;
  name: string;
  durationMin: number | null;
  subtitle: string;
  sizeMb: number | null;
  image: string;
  published: boolean;
  sources: LocalSource[];
}
interface LocalSeason {
  uid: string;
  id?: number;
  number: number;
  name: string;
  eps: LocalEpisode[];
}

let uidCounter = 0;
const nextUid = () => `u${++uidCounter}`;

function srcFromApi(s: any): LocalSource {
  return { uid: nextUid(), quality: s.quality || '720p', url: s.url || '', r2key: s.r2key || '' };
}
function epFromApi(e: any): LocalEpisode {
  return {
    uid: nextUid(),
    id: e.id,
    number: e.number ?? 1,
    name: e.name || '',
    durationMin: e.durationMin ?? null,
    subtitle: e.subtitle || '',
    sizeMb: e.sizeMb ?? null,
    image: e.image || '',
    published: e.published === undefined ? true : !!e.published,
    sources: Array.isArray(e.sources) ? e.sources.map(srcFromApi) : [],
  };
}

const emptyTitle = (): Title => ({
  type: 'movie',
  name: '',
  nameEn: '',
  year: null,
  imdb: null,
  rating: null,
  genres: '',
  poster: '',
  backdrop: '',
  description: '',
  categoryId: null,
  featured: false,
  published: true,
  country: '',
  director: '',
  actors: '',
  ageRating: '',
  durationMin: null,
  trailer: '',
  subtitles: '',
  editorPick: false,
  sortOrder: 0,
});

const QUALITIES = ['480p', '720p', '1080p', '4K'];

export default function TitleEditor() {
  const { id } = useParams<{ id?: string }>();
  const isEdit = !!id;
  const navigate = useNavigate();
  const { toast } = useToast();

  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState<Title>(emptyTitle());
  const [categories, setCategories] = useState<Category[]>([]);

  // series state
  const [seasons, setSeasons] = useState<LocalSeason[]>([]);
  // movie state (single implicit episode)
  const [movieEp, setMovieEp] = useState<LocalEpisode | null>(null);

  // upload progress: map uid -> info
  const [uploads, setUploads] = useState<
    Record<string, { chunk: number; total: number; done: boolean; error?: string }>
  >({});
  // file input refs per source uid
  const fileInputs = useMemo(() => new Map<string, HTMLInputElement>(), []);

  const [confirmDeleteEp, setConfirmDeleteEp] = useState<{ ep: LocalEpisode; seasonUid?: string; hadId?: boolean } | null>(null);
  const [confirmDeleteSeason, setConfirmDeleteSeason] = useState<LocalSeason | null>(null);

  const setField = (k: keyof Title, v: any) => setTitle((t) => ({ ...t, [k]: v }));

  const loadCategories = useCallback(() => {
    apiGet<Category[]>('/v1/admin/categories')
      .then((data) => setCategories(asList<Category>(data)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadCategories();
    if (!isEdit) {
      // new title: create implicit movie episode
      setMovieEp(epFromApi({ number: 1, name: '' }));
      return;
    }
    let alive = true;
    (async () => {
      try {
        const all = await apiGet<Title[]>('/v1/admin/titles');
        const list = asList<Title>(all);
        const t = list.find((x) => String(x.id) === String(id));
        if (!alive) return;
        if (!t) {
          toast('عنوان مورد نظر یافت نشد', 'error');
          navigate('/titles');
          return;
        }
        setTitle({ ...emptyTitle(), ...t });

        const eps = await apiGet<Episode[]>(`/v1/admin/episodes?titleId=${t.id}`);
        const epList = asList<Episode>(eps);

        // try seasons endpoint (admin); fallback: group by seasonId from episodes
        let seasonList: Season[] = [];
        try {
          const sr = await apiGet<Season[]>(`/v1/admin/seasons?titleId=${t.id}`);
          seasonList = asList<Season>(sr);
        } catch {
          const ids = new Set<number>();
          epList.forEach((e) => {
            if (e.seasonId) ids.add(e.seasonId);
          });
          seasonList = Array.from(ids).map((sid, i) => ({
            id: sid,
            number: i + 1,
            name: '',
            eps: [],
          }));
        }

        const localSeasons: LocalSeason[] = seasonList
          .sort((a, b) => (a.number || 0) - (b.number || 0))
          .map((s) => ({
            uid: nextUid(),
            id: s.id,
            number: s.number ?? 1,
            name: s.name || '',
            eps: epList
              .filter((e) => s.id !== undefined && e.seasonId === s.id)
              .sort((a, b) => (a.number || 0) - (b.number || 0))
              .map(epFromApi),
          }));

        // episodes not belonging to any known season -> put into a virtual season
        const knownIds = new Set(localSeasons.map((s) => s.id));
        const orphans = epList.filter(
          (e) => e.seasonId && !knownIds.has(e.seasonId)
        );
        if (orphans.length) {
          localSeasons.push({
            uid: nextUid(),
            number: localSeasons.length + 1,
            name: '',
            eps: orphans.map(epFromApi),
          });
        }

        if (t.type === 'movie') {
          // movie: implicit episode with seasonId null (or episode #1)
          const movieEps = epList.filter((e) => !e.seasonId);
          const ep = movieEps.length
            ? movieEps.sort((a, b) => (a.number || 0) - (b.number || 0))[0]
            : null;
          setMovieEp(ep ? epFromApi(ep) : epFromApi({ number: 1, name: '' }));
        } else {
          setSeasons(localSeasons);
        }
      } catch (e: any) {
        toast(e?.message || 'خطا در بارگذاری اطلاعات', 'error');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  // ---------- season helpers ----------
  const addSeason = () => {
    setSeasons((s) => [
      ...s,
      {
        uid: nextUid(),
        number: s.length + 1,
        name: '',
        eps: [],
      },
    ]);
  };

  const renameSeason = (uid: string, patch: Partial<LocalSeason>) => {
    setSeasons((s) => s.map((x) => (x.uid === uid ? { ...x, ...patch } : x)));
  };

  const deleteSeasonRemote = async (s: LocalSeason) => {
    // delete episodes first
    for (const ep of s.eps) {
      if (ep.id) {
        try {
          await apiDelete(`/v1/admin/episodes/${ep.id}`);
        } catch (e: any) {
          toast(e?.message || 'خطا در حذف اپیزود', 'error');
        }
      }
    }
    if (s.id) {
      try {
        await apiDelete(`/v1/admin/seasons/${s.id}`);
        toast('فصل حذف شد', 'success');
      } catch (e: any) {
        toast(e?.message || 'خطا در حذف فصل', 'error');
      }
    } else {
      toast('فصل حذف شد', 'success');
    }
    setSeasons((prev) => prev.filter((x) => x.uid !== s.uid));
  };

  const deleteEpisode = async (target: {
    ep: LocalEpisode;
    seasonUid?: string;
    hadId?: boolean;
  }) => {
    if (target.ep.id) {
      try {
        await apiDelete(`/v1/admin/episodes/${target.ep.id}`);
        toast('اپیزود حذف شد', 'success');
      } catch (e: any) {
        toast(e?.message || 'خطا در حذف اپیزود', 'error');
      }
    } else {
      toast('اپیزود حذف شد', 'success');
    }
    if (target.seasonUid) {
      setSeasons((prev) =>
        prev.map((s) =>
          s.uid === target.seasonUid
            ? { ...s, eps: s.eps.filter((e) => e.uid !== target.ep.uid) }
            : s
        )
      );
    } else {
      setMovieEp((cur) => (cur?.uid === target.ep.uid ? null : cur));
    }
    setConfirmDeleteEp(null);
  };

  const addEpisode = (seasonUid: string) => {
    setSeasons((prev) =>
      prev.map((s) => {
        if (s.uid !== seasonUid) return s;
        const nextNum = s.eps.length ? Math.max(...s.eps.map((e) => e.number)) + 1 : 1;
        return {
          ...s,
          eps: [
            ...s.eps,
            {
              uid: nextUid(),
              number: nextNum,
              name: '',
              durationMin: null,
              subtitle: '',
              sizeMb: null,
              image: '',
              published: true,
              sources: [],
            },
          ],
        };
      })
    );
  };

  const patchEpisode = (seasonUid: string | null, epUid: string, patch: Partial<LocalEpisode>) => {
    if (seasonUid === null) {
      setMovieEp((cur) => (cur ? { ...cur, ...patch } : cur));
    } else {
      setSeasons((prev) =>
        prev.map((s) =>
          s.uid === seasonUid
            ? { ...s, eps: s.eps.map((e) => (e.uid === epUid ? { ...e, ...patch } : e)) }
            : s
        )
      );
    }
  };

  const patchSource = (
    seasonUid: string | null,
    epUid: string,
    srcUid: string,
    patch: Partial<LocalSource>
  ) => {
    const apply = (ep: LocalEpisode): LocalEpisode => ({
      ...ep,
      sources: ep.sources.map((s) => (s.uid === srcUid ? { ...s, ...patch } : s)),
    });
    if (seasonUid === null) {
      setMovieEp((cur) => (cur ? apply(cur) : cur));
    } else {
      setSeasons((prev) =>
        prev.map((s) =>
          s.uid === seasonUid
            ? { ...s, eps: s.eps.map((e) => (e.uid === epUid ? apply(e) : e)) }
            : s
        )
      );
    }
  };

  const addSource = (seasonUid: string | null, epUid: string) => {
    const src: LocalSource = { uid: nextUid(), quality: '720p', url: '', r2key: '' };
    const apply = (ep: LocalEpisode) => ({ ...ep, sources: [...ep.sources, src] });
    if (seasonUid === null) {
      setMovieEp((cur) => (cur ? apply(cur) : cur));
    } else {
      setSeasons((prev) =>
        prev.map((s) =>
          s.uid === seasonUid
            ? { ...s, eps: s.eps.map((e) => (e.uid === epUid ? apply(e) : e)) }
            : s
        )
      );
    }
  };

  const removeSource = (seasonUid: string | null, epUid: string, srcUid: string) => {
    const apply = (ep: LocalEpisode) => ({
      ...ep,
      sources: ep.sources.filter((s) => s.uid !== srcUid),
    });
    if (seasonUid === null) {
      setMovieEp((cur) => (cur ? apply(cur) : cur));
    } else {
      setSeasons((prev) =>
        prev.map((s) =>
          s.uid === seasonUid
            ? { ...s, eps: s.eps.map((e) => (e.uid === epUid ? apply(e) : e)) }
            : s
        )
      );
    }
    setUploads((u) => {
      const copy = { ...u };
      delete copy[srcUid];
      return copy;
    });
  };

  const registerFileInput = (uid: string, el: HTMLInputElement | null) => {
    if (el) fileInputs.set(uid, el);
    else fileInputs.delete(uid);
  };

  const pickFile = (uid: string) => {
    fileInputs.get(uid)?.click();
  };

  const startUpload = async (
    seasonUid: string | null,
    epUid: string,
    srcUid: string
  ) => {
    const input = fileInputs.get(srcUid);
    const file = input?.files?.[0];
    if (!file) {
      toast('ابتدا فایل ویدیو را انتخاب کنید', 'error');
      return;
    }
    setUploads((u) => ({ ...u, [srcUid]: { chunk: 0, total: 0, done: false } }));
    try {
      const key = await uploadToR2(file, (p) => {
        setUploads((u) => ({
          ...u,
          [srcUid]: { chunk: p.chunk, total: p.totalChunks, done: false },
        }));
      });
      patchSource(seasonUid, epUid, srcUid, { r2key: key });
      setUploads((u) => ({
        ...u,
        [srcUid]: { chunk: 1, total: 1, done: true },
      }));
      toast(`آپلود کامل شد — کلید: ${key}`, 'success');
    } catch (e: any) {
      setUploads((u) => ({
        ...u,
        [srcUid]: { chunk: 0, total: 0, done: false, error: e?.message || 'خطا در آپلود' },
      }));
      toast(e?.message || 'خطا در آپلود', 'error');
    }
  };

  // ---------- validation & save ----------
  const validate = (): string | null => {
    if (!title.name.trim()) return 'نام فیلم/سریال الزامی است';
    if (!title.categoryId) return 'انتخاب دسته‌بندی الزامی است';
    return null;
  };

  const episodePayload = (
    ep: LocalEpisode,
    titleId: number,
    seasonId: number | null
  ) => ({
    titleId,
    seasonId,
    number: ep.number || 1,
    name: ep.name,
    durationMin: ep.durationMin,
    subtitle: ep.subtitle,
    sizeMb: ep.sizeMb,
    image: ep.image,
    published: ep.published,
    sources: ep.sources.map((s) => ({ quality: s.quality, url: s.url, r2key: s.r2key || undefined })),
  });

  const save = async () => {
    const err = validate();
    if (err) {
      toast(err, 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        type: title.type,
        name: title.name.trim(),
        nameEn: title.nameEn,
        year: title.year,
        imdb: title.imdb,
        rating: title.rating,
        genres: title.genres,
        poster: title.poster,
        backdrop: title.backdrop,
        description: title.description,
        categoryId: title.categoryId,
        featured: title.featured ? 1 : 0,
        published: title.published ? 1 : 0,
        country: title.country || '',
        director: title.director || '',
        actors: title.actors || '',
        ageRating: title.ageRating || '',
        durationMin: title.durationMin ?? 0,
        trailer: title.trailer || '',
        subtitles: title.subtitles || '',
        editorPick: title.editorPick ? 1 : 0,
        sortOrder: title.sortOrder ?? 0,
      };

      let saved: Title & { id: number };
      if (isEdit) {
        saved = (await apiPut<Title>(`/v1/admin/titles/${id}`, payload)) as Title & {
          id: number;
        };
      } else {
        saved = (await apiPost<Title>('/v1/admin/titles', payload)) as Title & { id: number };
      }
      const titleId = saved.id ?? (id ? Number(id) : undefined);
      if (!titleId) throw new Error('شناسه عنوان پس از ذخیره دریافت نشد');

      if (title.type === 'movie') {
        // single implicit episode (seasonId null)
        if (movieEp) {
          const body = episodePayload(movieEp, titleId, null);
          if (movieEp.id) {
            await apiPut(`/v1/admin/episodes/${movieEp.id}`, body);
          } else {
            const created = await apiPost<Episode>('/v1/admin/episodes', body);
            if (created?.id) {
              setMovieEp((cur) => (cur ? { ...cur, id: created.id } : cur));
            }
          }
        }
      } else {
        // series: save seasons then episodes
        const savedSeasons = [...seasons];
        for (let i = 0; i < savedSeasons.length; i++) {
          const s = savedSeasons[i];
          const sBody = { titleId, number: s.number, name: s.name };
          if (!s.id) {
            try {
              const created = await apiPost<Season>('/v1/admin/seasons', sBody);
              if (created?.id) savedSeasons[i] = { ...s, id: created.id };
            } catch (e: any) {
              throw new Error(
                'ذخیره فصل ناموفق بود: ' + (e?.message || 'خطای سرور')
              );
            }
          } else {
            await apiPut(`/v1/admin/seasons/${s.id}`, sBody);
          }
        }
        setSeasons(savedSeasons);

        for (const s of savedSeasons) {
          for (const ep of s.eps) {
            const body = episodePayload(ep, titleId, s.id ?? null);
            if (ep.id) {
              await apiPut(`/v1/admin/episodes/${ep.id}`, body);
            } else {
              const created = await apiPost<Episode>('/v1/admin/episodes', body);
              if (created?.id) {
                setSeasons((prev) =>
                  prev.map((ps) =>
                    ps.uid === s.uid
                      ? {
                          ...ps,
                          eps: ps.eps.map((pe) =>
                            pe.uid === ep.uid ? { ...pe, id: created.id } : pe
                          ),
                        }
                      : ps
                  )
                );
              }
            }
          }
        }
      }

      toast('با موفقیت ذخیره شد', 'success');
      if (!isEdit) navigate(`/titles/${titleId}`, { replace: true });
    } catch (e: any) {
      toast(e?.message || 'خطا در ذخیره', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading text="در حال بارگذاری اطلاعات عنوان..." />;

  const typeIsSeries = title.type === 'series';

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">
          {isEdit ? `ویرایش: ${title.name || '—'}` : 'افزودن فیلم/سریال جدید'}
        </h1>
        <Link to="/titles" className="text-sm text-zinc-400 hover:text-txt">
          ← بازگشت به لیست
        </Link>
      </div>

      {/* ===== main form ===== */}
      <div className="rounded-xl border border-zinc-800 bg-surface p-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="نوع">
            <select
              className={inputCls}
              value={title.type}
              disabled={isEdit}
              onChange={(e) => {
                const t = e.target.value as TitleType;
                setField('type', t);
                if (t === 'movie') setMovieEp(epFromApi({ number: 1, name: '' }));
                else setMovieEp(null);
              }}
            >
              <option value="movie">فیلم</option>
              <option value="series">سریال</option>
            </select>
            {isEdit && <span className="mt-1 block text-xs text-zinc-600">نوع پس از ایجاد قابل تغییر نیست</span>}
          </Field>

          <Field label="نام (فارسی) *">
            <input
              className={inputCls}
              value={title.name}
              onChange={(e) => setField('name', e.target.value)}
              placeholder="مثال: جدا از جهان"
            />
          </Field>

          <Field label="نام لاتین">
            <input
              className={inputCls}
              dir="ltr"
              value={title.nameEn}
              onChange={(e) => setField('nameEn', e.target.value)}
              placeholder="e.g. Separation"
            />
          </Field>

          <Field label="سال ساخت">
            <input
              type="number"
              className={inputCls}
              dir="ltr"
              value={title.year ?? ''}
              onChange={(e) => setField('year', e.target.value ? Number(e.target.value) : null)}
            />
          </Field>

          <Field label="امتیاز IMDb (از ۱۰)">
            <input
              type="number"
              step="0.1"
              min="0"
              max="10"
              className={inputCls}
              dir="ltr"
              value={title.imdb ?? ''}
              onChange={(e) => setField('imdb', e.target.value ? Number(e.target.value) : null)}
            />
          </Field>

          <Field label="امتیاز سایت (۰ تا ۱۰۰)">
            <input
              type="number"
              min="0"
              max="100"
              className={inputCls}
              dir="ltr"
              value={title.rating ?? ''}
              onChange={(e) => setField('rating', e.target.value ? Number(e.target.value) : null)}
            />
          </Field>

          <Field label="ژانرها (با کاما جدا کنید)" hint="مثال: اکشن، درام، علمی‌تخیلی">
            <input
              className={inputCls}
              value={title.genres}
              onChange={(e) => setField('genres', e.target.value)}
              placeholder="اکشن، درام"
            />
          </Field>

          <Field label="دسته‌بندی *">
            <select
              className={inputCls}
              value={title.categoryId ?? ''}
              onChange={(e) =>
                setField('categoryId', e.target.value ? Number(e.target.value) : null)
              }
            >
              <option value="">— انتخاب کنید —</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>

          <Field label="آدرس پوستر">
            <input
              className={inputCls}
              dir="ltr"
              value={title.poster}
              onChange={(e) => setField('poster', e.target.value)}
              placeholder="https://..."
            />
          </Field>

          <Field label="آدرس تصویر پس‌زمینه (Backdrop)">
            <input
              className={inputCls}
              dir="ltr"
              value={title.backdrop}
              onChange={(e) => setField('backdrop', e.target.value)}
              placeholder="https://..."
            />
          </Field>

          <div className="md:col-span-2">
            <Field label="توضیحات">
              <textarea
                className={`${inputCls} min-h-[100px]`}
                value={title.description}
                onChange={(e) => setField('description', e.target.value)}
              />
            </Field>
          </div>

          <Field label="کشور سازنده">
            <input
              className={inputCls}
              value={title.country || ''}
              onChange={(e) => setField('country', e.target.value)}
              placeholder="مثال: ایران، آمریکا"
            />
          </Field>

          <Field label="رده‌بندی سنی">
            <select
              className={inputCls}
              value={title.ageRating || ''}
              onChange={(e) => setField('ageRating', e.target.value)}
            >
              <option value="">— انتخاب کنید —</option>
              {['همه سنین', '+۳', '+۷', '+۱۲', '+۱۵', '+۱۸'].map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </Field>

          <Field label="مدت زمان (دقیقه)">
            <input
              type="number"
              min="0"
              className={inputCls}
              dir="ltr"
              value={title.durationMin ?? ''}
              onChange={(e) => setField('durationMin', e.target.value ? Number(e.target.value) : null)}
            />
          </Field>

          <Field label="کارگردان">
            <input
              className={inputCls}
              value={title.director || ''}
              onChange={(e) => setField('director', e.target.value)}
              placeholder="مثال: اصغر فرهادی"
            />
          </Field>

          <div className="md:col-span-2">
            <Field label="بازیگران" hint="با کاما جدا کنید">
              <input
                className={inputCls}
                value={title.actors || ''}
                onChange={(e) => setField('actors', e.target.value)}
                placeholder="بازیگر ۱، بازیگر ۲، ..."
              />
            </Field>
          </div>

          <div className="md:col-span-2">
            <Field label="لینک تریلر">
              <input
                className={inputCls}
                dir="ltr"
                value={title.trailer || ''}
                onChange={(e) => setField('trailer', e.target.value)}
                placeholder="https://..."
              />
            </Field>
          </div>

          <div className="md:col-span-2">
            <Field label="زیرنویس‌ها (فارسی و زبان اصلی)" hint="هر لینک در یک خط؛ مثلاً: fa: https://... srt">
              <textarea
                className={`${inputCls} min-h-[70px]`}
                dir="ltr"
                value={title.subtitles || ''}
                onChange={(e) => setField('subtitles', e.target.value)}
                placeholder="fa: https://sub.example.com/movie-fa.srt\nen: https://sub.example.com/movie-en.srt"
              />
            </Field>
          </div>

          <div className="md:col-span-2">
            <Field label="ترتیب نمایش (برای پیشنهاد سردبیر)" hint="عدد بزرگ‌تر = بالاتر در لیست">
              <input
                type="number"
                className={inputCls}
                dir="ltr"
                value={title.sortOrder ?? 0}
                onChange={(e) => setField('sortOrder', Number(e.target.value) || 0)}
              />
            </Field>
          </div>

          <div className="flex items-center gap-8 md:col-span-2">
            <Switch
              checked={!!title.published}
              onChange={(v) => setField('published', v)}
              label="منتشرشده"
            />
            <Switch
              checked={!!title.featured}
              onChange={(v) => setField('featured', v)}
              label="ویژه"
            />
            <Switch
              checked={!!title.editorPick}
              onChange={(v) => setField('editorPick', v)}
              label="پیشنهاد سردبیر"
            />
          </div>
        </div>
      </div>

      {/* ===== MOVIE: sources at title level ===== */}
      {!typeIsSeries && movieEp && (
        <div className="rounded-xl border border-zinc-800 bg-surface p-5">
          <h2 className="mb-4 text-lg font-bold">فایل و منابع فیلم</h2>
          <EpisodeEditor
            seasonUid={null}
            episode={movieEp}
            uploads={uploads}
            onPatch={(patch) => patchEpisode(null, movieEp.uid, patch)}
            onAddSource={() => addSource(null, movieEp.uid)}
            onRemoveSource={(srcUid) => removeSource(null, movieEp.uid, srcUid)}
            onPatchSource={(srcUid, patch) => patchSource(null, movieEp.uid, srcUid, patch)}
            onUpload={(srcUid) => startUpload(null, movieEp.uid, srcUid)}
            registerFileInput={registerFileInput}
            onPickFile={pickFile}
            onDelete={() => setConfirmDeleteEp({ ep: movieEp })}
          />
        </div>
      )}

      {/* ===== SERIES: seasons & episodes ===== */}
      {typeIsSeries && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">فصل‌ها و اپیزودها</h2>
            <button
              onClick={addSeason}
              className="rounded-lg border border-accent px-4 py-2 text-sm text-red-400 transition hover:bg-accent/10"
            >
              + افزودن فصل
            </button>
          </div>

          {seasons.length === 0 && (
            <div className="rounded-xl border border-zinc-800 bg-surface">
              <EmptyState text="هنوز فصلی اضافه نشده است" icon="📺" />
            </div>
          )}

          {seasons.map((s) => (
            <div key={s.uid} className="rounded-xl border border-zinc-800 bg-surface p-5">
              <div className="mb-4 flex flex-wrap items-end gap-3">
                <div className="w-24">
                  <Field label="شماره فصل">
                    <input
                      type="number"
                      min="1"
                      className={inputCls}
                      dir="ltr"
                      value={s.number}
                      onChange={(e) =>
                        renameSeason(s.uid, { number: Number(e.target.value) || 1 })
                      }
                    />
                  </Field>
                </div>
                <div className="flex-1 min-w-[180px]">
                  <Field label="نام فصل">
                    <input
                      className={inputCls}
                      value={s.name}
                      onChange={(e) => renameSeason(s.uid, { name: e.target.value })}
                      placeholder="مثال: فصل اول"
                    />
                  </Field>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => addEpisode(s.uid)}
                    className="rounded-lg border border-accent px-3 py-2 text-xs text-red-400 transition hover:bg-accent/10"
                  >
                    + افزودن اپیزود
                  </button>
                  <button
                    onClick={() => setConfirmDeleteSeason(s)}
                    className="rounded-lg border border-red-900/60 px-3 py-2 text-xs text-red-400 transition hover:bg-accent/10"
                  >
                    حذف فصل
                  </button>
                </div>
              </div>

              {s.eps.length === 0 ? (
                <p className="py-3 text-center text-xs text-zinc-600">
                  اپیزودی برای این فصل ثبت نشده است
                </p>
              ) : (
                <div className="space-y-4">
                  {s.eps.map((ep) => (
                    <div
                      key={ep.uid}
                      className="rounded-lg border border-zinc-800 bg-surface2/40 p-4"
                    >
                      <EpisodeEditor
                        seasonUid={s.uid}
                        episode={ep}
                        uploads={uploads}
                        onPatch={(patch) => patchEpisode(s.uid, ep.uid, patch)}
                        onAddSource={() => addSource(s.uid, ep.uid)}
                        onRemoveSource={(srcUid) => removeSource(s.uid, ep.uid, srcUid)}
                        onPatchSource={(srcUid, patch) =>
                          patchSource(s.uid, ep.uid, srcUid, patch)
                        }
                        onUpload={(srcUid) => startUpload(s.uid, ep.uid, srcUid)}
                        registerFileInput={registerFileInput}
                        onPickFile={pickFile}
                        onDelete={() => setConfirmDeleteEp({ ep, seasonUid: s.uid })}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* save bar */}
      <div className="sticky bottom-4 z-10 flex items-center justify-between rounded-xl border border-zinc-800 bg-surface/95 px-5 py-3 shadow-lg backdrop-blur">
        <span className="text-xs text-zinc-500">
          {typeIsSeries
            ? `${faNum(seasons.length)} فصل، ${faNum(seasons.reduce((a, s) => a + s.eps.length, 0))} اپیزود`
            : 'حالت فیلم: یک اپیزود ضمنی'}
        </span>
        <button
          onClick={save}
          disabled={saving}
          className="rounded-lg bg-accent px-6 py-2.5 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-60"
        >
          {saving ? 'در حال ذخیره...' : 'ذخیره'}
        </button>
      </div>

      <ConfirmDialog
        open={!!confirmDeleteEp}
        title="حذف اپیزود"
        message="آیا از حذف این اپیزود و منابع آن مطمئن هستید؟ این عملیات بازگشت‌پذیر نیست."
        onConfirm={() => confirmDeleteEp && deleteEpisode(confirmDeleteEp)}
        onCancel={() => setConfirmDeleteEp(null)}
      />
      <ConfirmDialog
        open={!!confirmDeleteSeason}
        title="حذف فصل"
        message={`آیا از حذف «فصل ${confirmDeleteSeason?.number}» همراه با همه اپیزودهای آن مطمئن هستید؟`}
        onConfirm={() => confirmDeleteSeason && deleteSeasonRemote(confirmDeleteSeason)}
        onCancel={() => setConfirmDeleteSeason(null)}
      />
    </div>
  );
}

/* ================= EpisodeEditor ================= */

function EpisodeEditor({
  seasonUid,
  episode,
  uploads,
  onPatch,
  onAddSource,
  onRemoveSource,
  onPatchSource,
  onUpload,
  registerFileInput,
  onPickFile,
  onDelete,
}: {
  seasonUid: string | null;
  episode: LocalEpisode;
  uploads: Record<string, { chunk: number; total: number; done: boolean; error?: string }>;
  onPatch: (patch: Partial<LocalEpisode>) => void;
  onAddSource: () => void;
  onRemoveSource: (srcUid: string) => void;
  onPatchSource: (srcUid: string, patch: Partial<LocalSource>) => void;
  onUpload: (srcUid: string) => void;
  registerFileInput: (uid: string, el: HTMLInputElement | null) => void;
  onPickFile: (srcUid: string) => void;
  onDelete: () => void;
}) {
  const header = seasonUid === null ? 'اپیزود فیلم' : `اپیزود ${episode.number}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
        <div className="flex items-center gap-3">
          <span className="text-sm font-bold text-zinc-300">{header}</span>
          {episode.id && <span className="text-xs text-zinc-600" dir="ltr">#{episode.id}</span>}
        </div>
        <button
          onClick={onDelete}
          className="rounded-lg border border-red-900/60 px-3 py-1.5 text-xs text-red-400 transition hover:bg-accent/10"
        >
          حذف اپیزود
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
        <Field label="شماره">
          <input
            type="number"
            min="1"
            className={inputCls}
            dir="ltr"
            value={episode.number}
            onChange={(e) => onPatch({ number: Number(e.target.value) || 1 })}
          />
        </Field>
        <Field label="نام اپیزود">
          <input
            className={inputCls}
            value={episode.name}
            onChange={(e) => onPatch({ name: e.target.value })}
          />
        </Field>
        <Field label="مدت (دقیقه)">
          <input
            type="number"
            min="0"
            className={inputCls}
            dir="ltr"
            value={episode.durationMin ?? ''}
            onChange={(e) =>
              onPatch({ durationMin: e.target.value ? Number(e.target.value) : null })
            }
          />
        </Field>
        <Field label="حجم (مگابایت)">
          <input
            type="number"
            min="0"
            className={inputCls}
            dir="ltr"
            value={episode.sizeMb ?? ''}
            onChange={(e) => onPatch({ sizeMb: e.target.value ? Number(e.target.value) : null })}
          />
        </Field>
        <div className="md:col-span-2">
          <Field label="آدرس زیرنویس">
            <input
              className={inputCls}
              dir="ltr"
              value={episode.subtitle}
              onChange={(e) => onPatch({ subtitle: e.target.value })}
              placeholder="https://..."
            />
          </Field>
        </div>
        <div className="md:col-span-2">
          <Field label="تصویر اختصاصی اپیزود">
            <input
              className={inputCls}
              dir="ltr"
              value={episode.image || ''}
              onChange={(e) => onPatch({ image: e.target.value })}
              placeholder="https://..."
            />
          </Field>
        </div>
        <div className="flex items-end pb-1 md:col-span-2">
          <Switch
            checked={episode.published}
            onChange={(v) => onPatch({ published: v })}
            label="منتشرشده"
          />
        </div>
      </div>

      {/* sources */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-medium text-zinc-400">
            منابع پخش ({faNum(episode.sources.length)})
          </h4>
          <button
            onClick={onAddSource}
            className="rounded-lg border border-zinc-600 px-3 py-1.5 text-xs text-zinc-300 transition hover:border-zinc-400"
          >
            + افزودن منبع
          </button>
        </div>

        {episode.sources.length === 0 && (
          <p className="text-xs text-zinc-600">
            هنوز منبعی اضافه نشده — برای پخش، حداقل یک منبع (کیفیت + آدرس یا آپلود R2) لازم است.
          </p>
        )}

        {episode.sources.map((src) => {
          const up = uploads[src.uid];
          return (
            <div key={src.uid} className="rounded-lg border border-zinc-800 bg-surface2/60 p-3">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                <Field label="کیفیت">
                  <select
                    className={inputCls}
                    value={src.quality}
                    onChange={(e) => onPatchSource(src.uid, { quality: e.target.value })}
                  >
                    {QUALITIES.map((q) => (
                      <option key={q} value={q}>
                        {q}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="md:col-span-3">
                  <Field label="آدرس (در صورت منبع خارجی)">
                    <input
                      className={inputCls}
                      dir="ltr"
                      value={src.url}
                      onChange={(e) => onPatchSource(src.uid, { url: e.target.value })}
                      placeholder="https://..."
                    />
                  </Field>
                </div>
                <div className="md:col-span-4">
                  <Field
                    label="کلید R2 (r2key)"
                    hint={src.r2key ? `کلید فعلی: ${src.r2key}` : 'خالی است — یا آدرس خارجی وارد کنید یا آپلود کنید'}
                  >
                    <div className="flex flex-wrap gap-2">
                      <input
                        className={`${inputCls} flex-1`}
                        dir="ltr"
                        value={src.r2key || ''}
                        onChange={(e) => onPatchSource(src.uid, { r2key: e.target.value })}
                        placeholder="uploads/..."
                      />
                      <input
                        type="file"
                        accept="video/*"
                        className="hidden"
                        ref={(el) => registerFileInput(src.uid, el)}
                      />
                      <button
                        type="button"
                        onClick={() => onPickFile(src.uid)}
                        className="rounded-lg border border-zinc-600 px-4 py-2 text-xs text-zinc-300 transition hover:border-zinc-400"
                      >
                        انتخاب فایل
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpload(src.uid)}
                        className="rounded-lg bg-zinc-700 px-4 py-2 text-xs font-medium text-white transition hover:bg-zinc-600"
                      >
                        ⬆ آپلود
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveSource(src.uid)}
                        className="rounded-lg border border-red-900/60 px-3 py-2 text-xs text-red-400 transition hover:bg-accent/10"
                      >
                        حذف
                      </button>
                    </div>
                  </Field>
                </div>
              </div>

              {/* progress */}
              {up && !up.done && !up.error && up.total > 0 && (
                <div className="mt-3">
                  <div className="mb-1 flex justify-between text-xs text-zinc-400">
                    <span>
                      قطعه {faNum(up.chunk)} از {faNum(up.total)}
                    </span>
                    <span>{faNum(Math.round((up.chunk / up.total) * 100))}٪</span>
                  </div>
                  <div className="h-2 rounded bg-zinc-800">
                    <div
                      className="h-full rounded bg-accent transition-all duration-300"
                      style={{ width: `${(up.chunk / up.total) * 100}%` }}
                    />
                  </div>
                </div>
              )}
              {up?.done && (
                <p className="mt-2 text-xs text-green-500">✔ آپلود کامل شد و کلید در فرم ثبت گردید</p>
              )}
              {up?.error && <p className="mt-2 text-xs text-red-400">✖ {up.error}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
