import React, { useEffect, useState } from 'react';
import { apiGet, apiPost, apiPut, apiDelete, faNum, asList } from '../api';
import { Category } from '../types';
import { Loading, EmptyState, Modal, ConfirmDialog, Field, inputCls } from '../components/ui';
import { useToast } from '../toast';

export default function Categories() {
  const [items, setItems] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [form, setForm] = useState<Category>({ name: '', slug: '', sort: 0 });
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  const load = () => {
    setLoading(true);
    apiGet<Category[]>('/v1/admin/categories')
      .then((data) => setItems(asList<Category>(data)))
      .catch((e) => toast(e?.message || 'خطا در دریافت دسته‌بندی‌ها', 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const suggestSlug = (name: string) => {
    return name
      .trim()
      .toLowerCase()
      .replace(/[\s‌]+/g, '-')
      .replace(/[^a-z0-9\u0600-\u06FF-]/g, '')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
  };

  const openNew = () => {
    setEditing(null);
    setForm({ name: '', slug: '', sort: items.length });
    setModalOpen(true);
  };

  const openEdit = (c: Category) => {
    setEditing(c);
    setForm({ name: c.name, slug: c.slug, sort: c.sort ?? 0 });
    setModalOpen(true);
  };

  const save = async () => {
    if (!form.name.trim()) {
      toast('نام دسته‌بندی الزامی است', 'error');
      return;
    }
    setSaving(true);
    try {
      const body = { name: form.name.trim(), slug: form.slug || suggestSlug(form.name), sort: form.sort };
      if (editing?.id) {
        await apiPut(`/v1/admin/categories/${editing.id}`, body);
        toast('دسته‌بندی ویرایش شد', 'success');
      } else {
        await apiPost('/v1/admin/categories', body);
        toast('دسته‌بندی اضافه شد', 'success');
      }
      setModalOpen(false);
      load();
    } catch (e: any) {
      toast(e?.message || 'خطا در ذخیره', 'error');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget?.id) return;
    try {
      await apiDelete(`/v1/admin/categories/${deleteTarget.id}`);
      toast('حذف شد', 'success');
    } catch (e: any) {
      toast(e?.message || 'خطا در حذف', 'error');
    }
    setDeleteTarget(null);
    load();
  };

  if (loading) return <Loading />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">دسته‌بندی‌ها</h1>
        <button
          onClick={openNew}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white transition hover:bg-red-700"
        >
          + افزودن دسته‌بندی
        </button>
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-zinc-800 bg-surface">
          <EmptyState text="دسته‌بندی‌ای ثبت نشده است" icon="🗂️" />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-surface">
          <table className="w-full min-w-[500px] text-sm">
            <thead>
              <tr className="border-b border-zinc-800 text-zinc-500">
                <th className="p-3 text-right font-medium">نام</th>
                <th className="p-3 text-right font-medium">اسلاگ</th>
                <th className="p-3 text-right font-medium">ترتیب</th>
                <th className="p-3 text-center font-medium">عملیات</th>
              </tr>
            </thead>
            <tbody>
              {items
                .slice()
                .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))
                .map((c) => (
                  <tr key={c.id} className="border-b border-zinc-800/50 hover:bg-surface2/50">
                    <td className="p-3 font-medium">{c.name}</td>
                    <td className="p-3 text-zinc-400" dir="ltr">
                      {c.slug}
                    </td>
                    <td className="p-3 text-zinc-400">{faNum(c.sort ?? 0)}</td>
                    <td className="p-3">
                      <div className="flex justify-center gap-2">
                        <button
                          onClick={() => openEdit(c)}
                          className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs transition hover:border-zinc-500"
                        >
                          ویرایش
                        </button>
                        <button
                          onClick={() => setDeleteTarget(c)}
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'ویرایش دسته‌بندی' : 'افزودن دسته‌بندی'}>
        <div className="space-y-4">
          <Field label="نام *">
            <input
              className={inputCls}
              value={form.name}
              onChange={(e) => {
                const name = e.target.value;
                setForm((f) => ({
                  ...f,
                  name,
                  // auto-suggest slug only while creating or if slug untouched
                  slug: !editing || f.slug === suggestSlug(f.name) ? suggestSlug(name) : f.slug,
                }));
              }}
            />
          </Field>
          <Field label="اسلاگ">
            <input
              className={inputCls}
              dir="ltr"
              value={form.slug}
              onChange={(e) => setForm((f) => ({ ...f, slug: e.target.value }))}
              placeholder="action"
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
        title="حذف دسته‌بندی"
        message={`آیا از حذف «${deleteTarget?.name}» مطمئن هستید؟`}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
