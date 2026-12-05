import React, { useEffect, useMemo, useState } from 'react';
import { apiGet, apiPost, apiPut, apiDelete, asList, faNum } from '../api';
import { MediaLink, Title } from '../types';
import {
  Loading, EmptyState, ConfirmDialog, Modal, Field, Badge, inputCls,
} from '../components/ui';
import { useToast } from '../toast';

const emptyForm = (): Partial<MediaLink> => ({
  titleId: null,
  episodeId: null,
  kind: 'download',
  quality: '1080p',
  sizeMb: null,
  server: '',
  url: '',
  subtitle: '',
  status: 'ok',
});

const statusLabel = (s: string) => {
  if (s === 'ok') return { text: 'سالم', tone: 'green' as const };
  if (s === 'broken') return { text: 'خراب', tone: 'red' as const };
  if (s.startsWith('http_')) return { text: `خطای ${s.slice(5)}`, tone: 'red' as const };
  return { text: 'بررسی نشده', tone: 'default' as const };
};

export default function Links() {
  const [links, setLinks] = useState<MediaLink[]>([]);
  const [titles, setTitles] = useState<Title[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'download' | 'play'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MediaLink | null>(null);
  const [form, setForm] = useState<Partial<MediaLink>>(emptyForm());
  const [deleteTarget, setDeleteTarget] = useState<MediaLink | null>(null);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState<number | null>(null);
  const { toast } = useToast();

  const load = () => {
    setLoading(true);
    Promise.all([
      apiGet<MediaLink[]>('/v1/admin/links'),
      apiGet<Title[]>('/v1/admin/titles'),
    ])
      .then(([l, t]) => {
        setLinks(asList<MediaLink>(l));
        setTitles(asList<Title>(t));
      })
      .catch((e) => toast(e?.message || 'خطا در دریافت لینک‌ها', 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const filtered = useMemo(() => {
    let list = links;
    if (kindFilter !== 'all') list = list.filter((l) => l.kind === kindFilter);
    if (q.trim()) {
      const needle = q.trim().toLowerCase();
      list = list.filter(
        (l) =>
          (l.url || '').toLowerCase().includes(needle) ||
          (l.titleName || '').toLowerCase().includes(needle) ||
          (l.server || '').toLowerCase().includes(needle) ||
          (l.quality || '').toLowerCase().includes(needle)
      );
    }
    return list;
  }, [links, q, kindFilter]);

  const openNew = () => {
    setEditing(null);
    setForm(emptyForm());
    setModalOpen(true);
  };

  const openEdit = (l: MediaLink) => {
    setEditing(l);
    setForm({ ...l });
    setModalOpen(true);
  };

  const set = (k: keyof MediaLink, v: any) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    if (!String(form.url || '').trim()) {
      toast('آدرس لینک را وارد کنید', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editing && editing.id) {
        await apiPut(`/v1/admin/links/${editing.id}`, form);
        toast('لینک ویرایش شد', 'success');
      } else {
        await apiPost('/v1/admin/links', form);
        toast('لینک اضافه شد', 'success');
      }
      setModalOpen(false);
      load();
    } catch (e: any) {
      toast(e?.message || 'خطا در ذخیره لینک', 'error');
    } finally {
      setSaving(false);
    }
  };

  const checkLink = async (l: MediaLink) => {
    if (!l.id) return;
    setChecking(l.id);
    try {
      const res = await apiPost<{ status: string }>(`/v1/admin/links/${l.id}/check`);
      const st = statusLabel(res.status);
      toast(`وضعیت لینک: ${st.text}`, res.status === 'ok' ? 'success' : 'error');
      setLinks((prev) => prev.map((x) => (x.id === l.id ? { ...x, status: res.status } : x)));
    } catch (e: any) {
      toast(e?.message || 'خطا در بررسی لینک', 'error');
    } finally {
      setChecking(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget?.id) return;
    try {
      await apiDelete(`/v1/admin/links/${deleteTarget.id}`);
      toast('لینک حذف شد', 'success');
      load();
    } catch (e: any) {
      toast(e?.message || 'خطا در حذف', 'error');
    }
    setDeleteTarget(null);
  };

  if (loading) return <Loading />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">مدیریت لینک‌ها</h1>
        <button
          onClick={openNew}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white transition hover:bg-red-700"
        >
          + افزودن لینک
        </button>
      </div>

      <div className="flex flex-wrap gap-3">
        <input
          className={`${inputCls} max-w-xs`}
          placeholder="جستجو در لینک، عنوان، سرور..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          className={`${inputCls} max-w-[180px]`}
          value={kindFilter}
          onChange={(e) => setKindFilter(e.target.value as any)}
        >
          <option value="all">همه انواع</option>
          <option value="download">دانلود</option>
          <option value="play">پخش آنلاین</option>
        </select>
        <span className="self-center text-xs text-zinc-500">{faNum(filtered.length)} لینک</span>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-zinc-800 bg-surface">
          <EmptyState text="لینکی یافت نشد" icon="🔗" />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-surface">
          <table className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="border-b border-zinc-800 text-zinc-500">
                <th className="p-3 text-right font-medium">عنوان</th>
                <th className="p-3 text-right font-medium">نوع</th>
                <th className="p-3 text-right font-medium">کیفیت</th>
                <th className="p-3 text-right font-medium">حجم (مگابایت)</th>
                <th className="p-3 text-right font-medium">سرور</th>
                <th className="p-3 text-right font-medium">لینک</th>
                <th className="p-3 text-center font-medium">وضعیت</th>
                <th className="p-3 text-center font-medium">عملیات</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((l) => {
                const st = statusLabel(l.status || 'unknown');
                return (
                  <tr key={l.id} className="border-b border-zinc-800/50 hover:bg-surface2/50">
                    <td className="p-3 max-w-[180px] truncate">{l.titleName || '—'}</td>
                    <td className="p-3">
                      <Badge tone={l.kind === 'play' ? 'red' : 'default'}>
                        {l.kind === 'play' ? 'پخش آنلاین' : 'دانلود'}
                      </Badge>
                    </td>
                    <td className="p-3 text-zinc-400" dir="ltr">{l.quality || '—'}</td>
                    <td className="p-3 text-zinc-400">{l.sizeMb ? faNum(l.sizeMb) : '—'}</td>
                    <td className="p-3 text-zinc-400">{l.server || '—'}</td>
                    <td className="p-3 max-w-[220px]">
                      <span className="block truncate text-xs text-zinc-500" dir="ltr" title={l.url}>
                        {l.url}
                      </span>
                      {l.subtitle && (
                        <span className="block truncate text-xs text-zinc-600" dir="ltr" title={l.subtitle}>
                          زیرنویس: {l.subtitle}
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-center">
                      <Badge tone={st.tone}>{st.text}</Badge>
                    </td>
                    <td className="p-3">
                      <div className="flex justify-center gap-2">
                        <button
                          onClick={() => checkLink(l)}
                          disabled={checking === l.id}
                          className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs transition hover:border-zinc-500 disabled:opacity-50"
                        >
                          {checking === l.id ? 'بررسی...' : 'بررسی'}
                        </button>
                        <button
                          onClick={() => openEdit(l)}
                          className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs transition hover:border-zinc-500"
                        >
                          ویرایش
                        </button>
                        <button
                          onClick={() => setDeleteTarget(l)}
                          className="rounded-lg border border-red-900/60 px-3 py-1.5 text-xs text-red-400 transition hover:bg-accent/10"
                        >
                          حذف
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Add/Edit modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'ویرایش لینک' : 'افزودن لینک جدید'} wide>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="عنوان مرتبط">
            <select
              className={inputCls}
              value={form.titleId ?? ''}
              onChange={(e) => set('titleId', e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">— بدون عنوان —</option>
              {titles.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </Field>
          <Field label="نوع لینک">
            <select className={inputCls} value={form.kind} onChange={(e) => set('kind', e.target.value)}>
              <option value="download">دانلود</option>
              <option value="play">پخش آنلاین</option>
            </select>
          </Field>
          <Field label="کیفیت">
            <select className={inputCls} value={form.quality || ''} onChange={(e) => set('quality', e.target.value)}>
              {['480p', '720p', '1080p', '4K'].map((q) => (
                <option key={q} value={q}>{q}</option>
              ))}
            </select>
          </Field>
          <Field label="حجم فایل (مگابایت)">
            <input
              type="number"
              className={inputCls}
              dir="ltr"
              value={form.sizeMb ?? ''}
              onChange={(e) => set('sizeMb', e.target.value ? Number(e.target.value) : null)}
            />
          </Field>
          <Field label="سرور دانلود" hint="مثلاً: سرور ۱، گوگل‌درایو، راپیدبیت">
            <input className={inputCls} value={form.server || ''} onChange={(e) => set('server', e.target.value)} />
          </Field>
          <Field label="وضعیت">
            <select className={inputCls} value={form.status || 'ok'} onChange={(e) => set('status', e.target.value)}>
              <option value="ok">سالم</option>
              <option value="broken">خراب</option>
              <option value="unknown">بررسی نشده</option>
            </select>
          </Field>
          <div className="md:col-span-2">
            <Field label="آدرس لینک">
              <input className={inputCls} dir="ltr" value={form.url || ''} onChange={(e) => set('url', e.target.value)} placeholder="https://..." />
            </Field>
          </div>
          <div className="md:col-span-2">
            <Field label="لینک زیرنویس (اختیاری)">
              <input className={inputCls} dir="ltr" value={form.subtitle || ''} onChange={(e) => set('subtitle', e.target.value)} placeholder="https://... (.srt)" />
            </Field>
          </div>
        </div>
        <div className="mt-5 flex gap-2">
          <button
            onClick={save}
            disabled={saving}
            className="rounded-lg bg-accent px-6 py-2.5 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-60"
          >
            {saving ? 'در حال ذخیره...' : 'ذخیره'}
          </button>
          <button
            onClick={() => setModalOpen(false)}
            className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 hover:bg-surface2"
          >
            انصراف
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="حذف لینک"
        message={`آیا از حذف این لینک مطمئن هستید؟ (${deleteTarget?.url?.slice(0, 60)}...)`}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
