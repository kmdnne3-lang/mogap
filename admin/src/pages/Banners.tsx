import React, { useEffect, useState } from 'react';
import { apiGet, apiPost, apiPut, apiDelete, asList } from '../api';
import { Banner, Title } from '../types';
import { Loading, EmptyState, Modal, ConfirmDialog, Field, Switch, inputCls, Badge } from '../components/ui';
import { useToast } from '../toast';

export default function Banners() {
  const [items, setItems] = useState<Banner[]>([]);
  const [titles, setTitles] = useState<Title[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<Banner>({ titleId: null, image: '', sort: 0, active: true });
  const [deleteTarget, setDeleteTarget] = useState<Banner | null>(null);
  const { toast } = useToast();

  const load = () => {
    setLoading(true);
    Promise.all([
      apiGet<Banner[]>('/v1/admin/banners'),
      apiGet<Title[]>('/v1/admin/titles').catch(() => []),
    ])
      .then(([banners, titleData]) => {
        setItems(asList<Banner>(banners));
        setTitles(asList<Title>(titleData));
      })
      .catch((e) => toast(e?.message || 'خطا در دریافت بنرها', 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const openNew = () => {
    setForm({ titleId: null, image: '', sort: items.length, active: true });
    setModalOpen(true);
  };

  const save = async () => {
    if (!form.image.trim()) {
      toast('آدرس تصویر بنر الزامی است', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiPost('/v1/admin/banners', {
        titleId: form.titleId,
        image: form.image.trim(),
        sort: form.sort,
        active: form.active ? 1 : 0,
      });
      toast('بنر اضافه شد', 'success');
      setModalOpen(false);
      load();
    } catch (e: any) {
      toast(e?.message || 'خطا در ذخیره', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (b: Banner) => {
    try {
      await apiPut(`/v1/admin/banners/${b.id}`, { ...b, active: !b.active });
      setItems((prev) => prev.map((x) => (x.id === b.id ? { ...x, active: !b.active } : x)));
      toast('وضعیت تغییر کرد', 'success');
    } catch (e: any) {
      toast(e?.message || 'خطا در تغییر وضعیت', 'error');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget?.id) return;
    try {
      await apiDelete(`/v1/admin/banners/${deleteTarget.id}`);
      toast('حذف شد', 'success');
    } catch (e: any) {
      toast(e?.message || 'خطا در حذف', 'error');
    }
    setDeleteTarget(null);
    load();
  };

  const titleName = (id: number | null) => {
    const t = titles.find((x) => x.id === id);
    return t ? t.name : '—';
  };

  if (loading) return <Loading />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">بنرها</h1>
        <button
          onClick={openNew}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white transition hover:bg-red-700"
        >
          + افزودن بنر
        </button>
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-zinc-800 bg-surface">
          <EmptyState text="بنری ثبت نشده است" icon="🖼️" />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-surface">
          <table className="w-full min-w-[700px] text-sm">
            <thead>
              <tr className="border-b border-zinc-800 text-zinc-500">
                <th className="p-3 text-right font-medium">تصویر</th>
                <th className="p-3 text-right font-medium">عنوان مرتبط</th>
                <th className="p-3 text-right font-medium">ترتیب</th>
                <th className="p-3 text-center font-medium">وضعیت</th>
                <th className="p-3 text-center font-medium">عملیات</th>
              </tr>
            </thead>
            <tbody>
              {items
                .slice()
                .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))
                .map((b) => (
                  <tr key={b.id} className="border-b border-zinc-800/50 hover:bg-surface2/50">
                    <td className="p-3">
                      <img
                        src={b.image}
                        alt="بنر"
                        className="h-14 w-28 rounded object-cover"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.opacity = '0.2';
                        }}
                      />
                    </td>
                    <td className="p-3 font-medium">{titleName(b.titleId)}</td>
                    <td className="p-3 text-zinc-400">{b.sort}</td>
                    <td className="p-3 text-center">
                      <Switch checked={!!b.active} onChange={() => toggleActive(b)} />
                    </td>
                    <td className="p-3">
                      <div className="flex justify-center gap-2">
                        {b.active ? (
                          <Badge tone="green">فعال</Badge>
                        ) : (
                          <Badge tone="red">غیرفعال</Badge>
                        )}
                        <button
                          onClick={() => setDeleteTarget(b)}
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="افزودن بنر">
        <div className="space-y-4">
          <Field label="عنوان مرتبط (اختیاری)">
            <select
              className={inputCls}
              value={form.titleId ?? ''}
              onChange={(e) =>
                setForm((f) => ({ ...f, titleId: e.target.value ? Number(e.target.value) : null }))
              }
            >
              <option value="">— بدون عنوان —</option>
              {titles.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="آدرس تصویر *">
            <input
              className={inputCls}
              dir="ltr"
              value={form.image}
              onChange={(e) => setForm((f) => ({ ...f, image: e.target.value }))}
              placeholder="https://..."
            />
          </Field>
          <Field label="ترتیب نمایش">
            <input
              type="number"
              className={inputCls}
              dir="ltr"
              value={form.sort}
              onChange={(e) => setForm((f) => ({ ...f, sort: Number(e.target.value) || 0 }))}
            />
          </Field>
          <div className="pt-1">
            <Switch
              checked={!!form.active}
              onChange={(v) => setForm((f) => ({ ...f, active: v }))}
              label="فعال"
            />
          </div>
          <div className="flex gap-2 pt-2">
            <button
              onClick={save}
              disabled={saving}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-60"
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
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="حذف بنر"
        message="آیا از حذف این بنر مطمئن هستید؟"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
