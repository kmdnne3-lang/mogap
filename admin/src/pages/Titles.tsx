import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiGet, apiPut, apiDelete, faNum, asList } from '../api';
import { Title } from '../types';
import { Loading, EmptyState, ConfirmDialog, Switch, Badge, inputCls } from '../components/ui';
import { useToast } from '../toast';

const PAGE_SIZE = 20;

export default function Titles() {
  const [titles, setTitles] = useState<Title[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'movie' | 'series'>('all');
  const [page, setPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState<Title | null>(null);
  const { toast } = useToast();
  const navigate = useNavigate();

  const load = () => {
    setLoading(true);
    apiGet<Title[]>('/v1/admin/titles')
      .then((data) => setTitles(asList<Title>(data)))
      .catch((e) => toast(e?.message || 'خطا در دریافت لیست', 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const filtered = useMemo(() => {
    let list = titles;
    if (typeFilter !== 'all') list = list.filter((t) => t.type === typeFilter);
    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      list = list.filter(
        (t) =>
          (t.name || '').toLowerCase().includes(needle) ||
          (t.nameEn || '').toLowerCase().includes(needle)
      );
    }
    return list;
  }, [titles, q, typeFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    if (page > totalPages) setPage(1);
  }, [totalPages]);

  const togglePublished = async (t: Title) => {
    try {
      await apiPut(`/v1/admin/titles/${t.id}`, { ...t, published: !t.published });
      setTitles((prev) =>
        prev.map((x) => (x.id === t.id ? { ...x, published: !t.published } : x))
      );
      toast(!t.published ? 'منتشر شد' : 'از انتشار خارج شد', 'success');
    } catch (e: any) {
      toast(e?.message || 'خطا در تغییر وضعیت', 'error');
    }
  };

  const toggleFeatured = async (t: Title) => {
    try {
      await apiPut(`/v1/admin/titles/${t.id}`, { ...t, featured: !t.featured });
      setTitles((prev) =>
        prev.map((x) => (x.id === t.id ? { ...x, featured: !t.featured } : x))
      );
      toast(!t.featured ? 'به عنوان ویژه علامت‌گذاری شد' : 'از حالت ویژه خارج شد', 'success');
    } catch (e: any) {
      toast(e?.message || 'خطا در تغییر وضعیت', 'error');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiDelete(`/v1/admin/titles/${deleteTarget.id}`);
      toast('با موفقیت حذف شد', 'success');
      setDeleteTarget(null);
      load();
    } catch (e: any) {
      toast(e?.message || 'خطا در حذف', 'error');
      setDeleteTarget(null);
    }
  };

  if (loading) return <Loading />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">فیلم‌ها و سریال‌ها</h1>
        <button
          onClick={() => navigate('/titles/new')}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white transition hover:bg-red-700"
        >
          + افزودن
        </button>
      </div>

      <div className="flex flex-wrap gap-3">
        <input
          className={`${inputCls} max-w-xs`}
          placeholder="جستجوی نام..."
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
        <select
          className={`${inputCls} max-w-[180px]`}
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value as any);
            setPage(1);
          }}
        >
          <option value="all">همه انواع</option>
          <option value="movie">فیلم</option>
          <option value="series">سریال</option>
        </select>
        <span className="self-center text-xs text-zinc-500">
          {faNum(filtered.length)} مورد
        </span>
      </div>

      {pageItems.length === 0 ? (
        <div className="rounded-xl border border-zinc-800 bg-surface">
          <EmptyState text="موردی یافت نشد" icon="🎬" />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-surface">
          <table className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="border-b border-zinc-800 text-zinc-500">
                <th className="p-3 text-right font-medium">پوستر</th>
                <th className="p-3 text-right font-medium">نام</th>
                <th className="p-3 text-right font-medium">نوع</th>
                <th className="p-3 text-right font-medium">سال</th>
                <th className="p-3 text-right font-medium">IMDb</th>
                <th className="p-3 text-right font-medium">دسته</th>
                <th className="p-3 text-center font-medium">منتشرشده</th>
                <th className="p-3 text-center font-medium">ویژه</th>
                <th className="p-3 text-right font-medium">بازدید</th>
                <th className="p-3 text-center font-medium">عملیات</th>
              </tr>
            </thead>
            <tbody>
              {pageItems.map((t) => (
                <tr key={t.id} className="border-b border-zinc-800/50 hover:bg-surface2/50">
                  <td className="p-3">
                    {t.poster ? (
                      <img
                        src={t.poster}
                        alt={t.name}
                        className="h-16 w-11 rounded object-cover"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <div className="flex h-16 w-11 items-center justify-center rounded bg-surface2 text-xs text-zinc-600">
                        —
                      </div>
                    )}
                  </td>
                  <td className="p-3">
                    <div className="font-medium">{t.name}</div>
                    {t.nameEn && <div className="text-xs text-zinc-500" dir="ltr">{t.nameEn}</div>}
                  </td>
                  <td className="p-3">
                    <Badge tone={t.type === 'series' ? 'red' : 'default'}>
                      {t.type === 'series' ? 'سریال' : 'فیلم'}
                    </Badge>
                  </td>
                  <td className="p-3 text-zinc-400" dir="ltr">
                    {t.year ?? '—'}
                  </td>
                  <td className="p-3 text-zinc-400" dir="ltr">
                    {t.imdb ?? '—'}
                  </td>
                  <td className="p-3 text-zinc-400">{t.categoryName || '—'}</td>
                  <td className="p-3 text-center">
                    <Switch checked={!!t.published} onChange={() => togglePublished(t)} />
                  </td>
                  <td className="p-3 text-center">
                    <Switch checked={!!t.featured} onChange={() => toggleFeatured(t)} />
                  </td>
                  <td className="p-3 text-zinc-400">{faNum(t.views ?? 0)}</td>
                  <td className="p-3">
                    <div className="flex justify-center gap-2">
                      <Link
                        to={`/titles/${t.id}`}
                        className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs transition hover:border-zinc-500"
                      >
                        ویرایش
                      </Link>
                      <button
                        onClick={() => setDeleteTarget(t)}
                        className="rounded-lg border border-red-900/60 px-3 py-1.5 text-xs text-red-400 transition hover:bg-accent/10"
                      >
                        حذف
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <button
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="rounded-lg border border-zinc-700 px-3 py-1.5 text-sm disabled:opacity-40"
          >
            قبلی
          </button>
          <span className="text-sm text-zinc-400">
            صفحه {faNum(page)} از {faNum(totalPages)}
          </span>
          <button
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-lg border border-zinc-700 px-3 py-1.5 text-sm disabled:opacity-40"
          >
            بعدی
          </button>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="حذف فیلم/سریال"
        message={`آیا از حذف «${deleteTarget?.name}» مطمئن هستید؟ همه اپیزودهای مرتبط نیز حذف خواهند شد. این عملیات بازگشت‌پذیر نیست.`}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
