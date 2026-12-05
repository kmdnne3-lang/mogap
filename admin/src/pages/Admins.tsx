import React, { useEffect, useState } from 'react';
import { apiGet, apiPost, apiDelete, asList, faNum, faDate } from '../api';
import { AdminAccount } from '../types';
import { Loading, EmptyState, ConfirmDialog, Modal, Field, Badge, inputCls } from '../components/ui';
import { useToast } from '../toast';

const ROLES = [
  { key: 'admin', label: 'مدیر کل' },
  { key: 'editor', label: 'ویراستار محتوا' },
  { key: 'viewer', label: 'فقط مشاهده' },
];

export default function Admins() {
  const [admins, setAdmins] = useState<AdminAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AdminAccount | null>(null);
  const [form, setForm] = useState({ username: '', password: '', role: 'editor' });
  const { toast } = useToast();

  const load = () => {
    setLoading(true);
    apiGet<AdminAccount[]>('/v1/admin/admins')
      .then((d) => setAdmins(asList<AdminAccount>(d)))
      .catch((e) => toast(e?.message || 'خطا در دریافت مدیران', 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const create = async () => {
    if (!form.username.trim() || form.password.length < 8) {
      toast('نام کاربری و رمز عبور (حداقل ۸ کاراکتر) را وارد کنید', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiPost('/v1/admin/admins', form);
      toast('مدیر جدید اضافه شد', 'success');
      setModalOpen(false);
      setForm({ username: '', password: '', role: 'editor' });
      load();
    } catch (e: any) {
      toast(e?.message || 'خطا در افزودن مدیر', 'error');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget?.id) return;
    try {
      await apiDelete(`/v1/admin/admins/${deleteTarget.id}`);
      toast('مدیر حذف شد', 'success');
      load();
    } catch (e: any) {
      toast(e?.message || 'خطا در حذف مدیر', 'error');
    }
    setDeleteTarget(null);
  };

  const roleLabel = (r: string) => ROLES.find((x) => x.key === r)?.label || r;
  const roleTone = (r: string): 'red' | 'green' | 'default' =>
    r === 'admin' ? 'red' : r === 'editor' ? 'green' : 'default';

  if (loading) return <Loading />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">مدیران پنل</h1>
        <button
          onClick={() => setModalOpen(true)}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white transition hover:bg-red-700"
        >
          + افزودن مدیر
        </button>
      </div>

      <p className="text-sm text-zinc-500">
        سطح دسترسی: «مدیر کل» به همه بخش‌ها دسترسی دارد؛ «ویراستار محتوا» برای مدیریت فیلم و سریال است؛ «فقط مشاهده» تنها می‌تواند آمار را ببیند. ثبت IP و فعالیت ورود هر مدیر به‌صورت خودکار در «لاگ امنیتی» ذخیره می‌شود.
      </p>

      {admins.length === 0 ? (
        <div className="rounded-xl border border-zinc-800 bg-surface">
          <EmptyState text="مدیری یافت نشد" icon="🛡️" />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-surface">
          <table className="w-full min-w-[600px] text-sm">
            <thead>
              <tr className="border-b border-zinc-800 text-zinc-500">
                <th className="p-3 text-right font-medium">نام کاربری</th>
                <th className="p-3 text-right font-medium">سطح دسترسی</th>
                <th className="p-3 text-right font-medium">تاریخ ساخت</th>
                <th className="p-3 text-right font-medium">آخرین ورود</th>
                <th className="p-3 text-center font-medium">عملیات</th>
              </tr>
            </thead>
            <tbody>
              {admins.map((a) => (
                <tr key={a.id} className="border-b border-zinc-800/50 hover:bg-surface2/50">
                  <td className="p-3 font-medium" dir="ltr">{a.username}</td>
                  <td className="p-3">
                    <Badge tone={roleTone(a.role)}>{roleLabel(a.role)}</Badge>
                  </td>
                  <td className="p-3 text-zinc-400">{faDate(a.createdAt)}</td>
                  <td className="p-3 text-zinc-400">{a.lastLogin ? faDate(a.lastLogin) : '—'}</td>
                  <td className="p-3 text-center">
                    <button
                      onClick={() => setDeleteTarget(a)}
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="افزودن مدیر جدید">
        <div className="grid grid-cols-1 gap-4">
          <Field label="نام کاربری" hint="فقط حروف انگلیسی، عدد، نقطه و خط تیره (۳ تا ۳۲ کاراکتر)">
            <input className={inputCls} dir="ltr" value={form.username} onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))} />
          </Field>
          <Field label="رمز عبور" hint="حداقل ۸ کاراکتر">
            <input type="password" className={inputCls} dir="ltr" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} />
          </Field>
          <Field label="سطح دسترسی">
            <select className={inputCls} value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}>
              {ROLES.map((r) => (
                <option key={r.key} value={r.key}>{r.label}</option>
              ))}
            </select>
          </Field>
        </div>
        <div className="mt-5 flex gap-2">
          <button onClick={create} disabled={saving} className="rounded-lg bg-accent px-6 py-2.5 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-60">
            {saving ? 'در حال ذخیره...' : 'افزودن'}
          </button>
          <button onClick={() => setModalOpen(false)} className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 hover:bg-surface2">
            انصراف
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        title="حذف مدیر"
        message={`آیا از حذف مدیر «${deleteTarget?.username}» مطمئن هستید؟`}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
