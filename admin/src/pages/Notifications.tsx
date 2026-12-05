import React, { useEffect, useState } from 'react';
import { apiGet, apiPost, apiDelete, asList, faNum, faDate } from '../api';
import { NotificationItem, User, Title } from '../types';
import { Loading, EmptyState, ConfirmDialog, Modal, Field, Badge, inputCls } from '../components/ui';
import { useToast } from '../toast';

const KINDS = [
  { key: 'general', label: 'پیام همگانی' },
  { key: 'new_episode', label: 'انتشار قسمت جدید' },
  { key: 'new_movie', label: 'فیلم جدید' },
  { key: 'renew', label: 'تمدید اشتراک' },
];

export default function Notifications() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [titles, setTitles] = useState<Title[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<NotificationItem | null>(null);
  const [form, setForm] = useState({ kind: 'general', title: '', body: '', userId: '', titleId: '' });
  const { toast } = useToast();

  const load = () => {
    setLoading(true);
    Promise.all([
      apiGet<NotificationItem[]>('/v1/admin/notifications'),
      apiGet<User[]>('/v1/admin/users'),
      apiGet<Title[]>('/v1/admin/titles'),
    ])
      .then(([n, u, t]) => {
        setItems(asList<NotificationItem>(n));
        setUsers(asList<User>(u));
        setTitles(asList<Title>(t));
      })
      .catch((e) => toast(e?.message || 'خطا در دریافت اعلان‌ها', 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const send = async () => {
    if (!form.title.trim()) {
      toast('عنوان اعلان را وارد کنید', 'error');
      return;
    }
    setSending(true);
    try {
      await apiPost('/v1/admin/notifications', {
        title: form.title.trim(),
        body: form.body,
        kind: form.kind,
        userId: form.userId ? Number(form.userId) : undefined,
      });
      toast('اعلان ارسال شد', 'success');
      setModalOpen(false);
      setForm({ kind: 'general', title: '', body: '', userId: '', titleId: '' });
      load();
    } catch (e: any) {
      toast(e?.message || 'خطا در ارسال اعلان', 'error');
    } finally {
      setSending(false);
    }
  };

  const quickNotify = async (kind: string, title: string) => {
    setSending(true);
    try {
      await apiPost('/v1/admin/notifications', { title, kind });
      toast('اعلان ارسال شد', 'success');
      load();
    } catch (e: any) {
      toast(e?.message || 'خطا در ارسال', 'error');
    } finally {
      setSending(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget?.id) return;
    try {
      await apiDelete(`/v1/admin/notifications/${deleteTarget.id}`);
      toast('اعلان حذف شد', 'success');
      load();
    } catch (e: any) {
      toast(e?.message || 'خطا در حذف', 'error');
    }
    setDeleteTarget(null);
  };

  const kindLabel = (k: string) => KINDS.find((x) => x.key === k)?.label || k;

  if (loading) return <Loading />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">سیستم اطلاع‌رسانی</h1>
        <button
          onClick={() => setModalOpen(true)}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white transition hover:bg-red-700"
        >
          + ارسال اعلان جدید
        </button>
      </div>

      {/* Quick actions */}
      <div className="rounded-xl border border-zinc-800 bg-surface p-5">
        <h2 className="mb-3 text-sm font-bold text-zinc-400">اعلان‌های سریع</h2>
        <div className="flex flex-wrap gap-2">
          {titles.slice(0, 5).map((t) => (
            <button
              key={t.id}
              disabled={sending}
              onClick={() =>
                quickNotify(t.type === 'series' ? 'new_episode' : 'new_movie', `«${t.name}» ${t.type === 'series' ? 'قسمت جدید منتشر شد!' : 'به مو‌گپ اضافه شد!'}`)
              }
              className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 transition hover:bg-surface2 disabled:opacity-50"
            >
              {t.type === 'series' ? '📺' : '🎥'} {t.name}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-zinc-600">با کلیک روی هر عنوان، اعلان انتشار برای همه کاربران ارسال می‌شود.</p>
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-zinc-800 bg-surface">
          <EmptyState text="هنوز اعلانی ارسال نشده است" icon="🔔" />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-surface">
          <table className="w-full min-w-[700px] text-sm">
            <thead>
              <tr className="border-b border-zinc-800 text-zinc-500">
                <th className="p-3 text-right font-medium">عنوان</th>
                <th className="p-3 text-right font-medium">متن</th>
                <th className="p-3 text-right font-medium">نوع</th>
                <th className="p-3 text-right font-medium">گیرنده</th>
                <th className="p-3 text-right font-medium">تاریخ</th>
                <th className="p-3 text-center font-medium">عملیات</th>
              </tr>
            </thead>
            <tbody>
              {items.map((n) => (
                <tr key={n.id} className="border-b border-zinc-800/50 hover:bg-surface2/50">
                  <td className="p-3 font-medium max-w-[200px] truncate">{n.title}</td>
                  <td className="p-3 max-w-[250px] truncate text-zinc-500">{n.body || '—'}</td>
                  <td className="p-3">
                    <Badge tone={n.kind === 'general' ? 'default' : 'red'}>{kindLabel(n.kind)}</Badge>
                  </td>
                  <td className="p-3 text-zinc-400" dir="ltr">
                    {n.userId ? `کاربر #${faNum(n.userId)}` : 'همه کاربران'}
                  </td>
                  <td className="p-3 text-zinc-400">{faDate(n.createdAt)}</td>
                  <td className="p-3 text-center">
                    <button
                      onClick={() => setDeleteTarget(n)}
                      className="rounded-lg border border-red-900/60 px-3 py-1.5 text-xs text-red-400 transition hover:bg-accent/10"
                    >
                      حذف
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Send modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="ارسال اعلان به کاربران">
        <div className="grid grid-cols-1 gap-4">
          <Field label="نوع اعلان">
            <select className={inputCls} value={form.kind} onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))}>
              {KINDS.map((k) => (
                <option key={k.key} value={k.key}>{k.label}</option>
              ))}
            </select>
          </Field>
          <Field label="گیرنده" hint="خالی = همه کاربران">
            <select className={inputCls} value={form.userId} onChange={(e) => setForm((f) => ({ ...f, userId: e.target.value }))}>
              <option value="">همه کاربران</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>{u.email}</option>
              ))}
            </select>
          </Field>
          <Field label="عنوان اعلان">
            <input className={inputCls} value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
          </Field>
          <Field label="متن اعلان">
            <textarea className={`${inputCls} min-h-[90px]`} value={form.body} onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))} />
          </Field>
        </div>
        <div className="mt-5 flex gap-2">
          <button onClick={send} disabled={sending} className="rounded-lg bg-accent px-6 py-2.5 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-60">
            {sending ? 'در حال ارسال...' : 'ارسال'}
          </button>
          <button onClick={() => setModalOpen(false)} className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 hover:bg-surface2">
            انصراف
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="حذف اعلان"
        message={`آیا از حذف اعلان «${deleteTarget?.title}» مطمئن هستید؟`}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
