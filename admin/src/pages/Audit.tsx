import React, { useEffect, useState } from 'react';
import { apiGet, faDate, asList } from '../api';
import { AuditEntry } from '../types';
import { Loading, EmptyState } from '../components/ui';
import { useToast } from '../toast';

const ACTION_FA: Record<string, string> = {
  login: 'ورود',
  logout: 'خروج',
  create_title: 'ایجاد عنوان',
  update_title: 'ویرایش عنوان',
  delete_title: 'حذف عنوان',
  create_episode: 'ایجاد اپیزود',
  update_episode: 'ویرایش اپیزود',
  delete_episode: 'حذف اپیزود',
  create_category: 'ایجاد دسته‌بندی',
  update_category: 'ویرایش دسته‌بندی',
  delete_category: 'حذف دسته‌بندی',
  create_banner: 'ایجاد بنر',
  update_banner: 'ویرایش بنر',
  delete_banner: 'حذف بنر',
  ban_user: 'مسدودسازی کاربر',
  unban_user: 'رفع مسدودی',
  update_settings: 'ویرایش تنظیمات',
  change_password: 'تغییر رمز',
  upload: 'آپلود فایل',
};

export default function Audit() {
  const [items, setItems] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  useEffect(() => {
    apiGet<AuditEntry[]>('/v1/admin/audit')
      .then((data) => {
        setItems(asList<AuditEntry>(data));
      })
      .catch((e) => toast(e?.message || 'خطا در دریافت لاگ', 'error'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Loading />;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">لاگ امنیتی</h1>

      {items.length === 0 ? (
        <div className="rounded-xl border border-zinc-800 bg-surface">
          <EmptyState text="رخدادی ثبت نشده است" icon="🛡️" />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-surface">
          <table className="w-full min-w-[700px] text-sm">
            <thead>
              <tr className="border-b border-zinc-800 text-zinc-500">
                <th className="p-3 text-right font-medium">کاربر</th>
                <th className="p-3 text-right font-medium">عملیات</th>
                <th className="p-3 text-right font-medium">جزئیات</th>
                <th className="p-3 text-right font-medium">زمان</th>
              </tr>
            </thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id} className="border-b border-zinc-800/50 hover:bg-surface2/50">
                  <td className="p-3 font-medium" dir="ltr">
                    {a.username || '—'}
                  </td>
                  <td className="p-3 text-zinc-300">
                    {ACTION_FA[a.action] || a.action}
                  </td>
                  <td className="p-3 max-w-md truncate text-zinc-400" title={a.details}>
                    {a.details || '—'}
                  </td>
                  <td className="p-3 text-zinc-500">{faDate(a.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
