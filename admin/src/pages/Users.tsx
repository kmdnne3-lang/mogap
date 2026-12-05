import React, { useEffect, useState } from 'react';
import { apiGet, apiPost, faDate, faNum, asList } from '../api';
import { User } from '../types';
import { Loading, EmptyState, ConfirmDialog, Badge, inputCls } from '../components/ui';
import { useToast } from '../toast';
import { useDebounce } from '../lib/useDebounce';

export default function Users() {
  const [users, setUsers] = useState<User[]>([]);
  const [q, setQ] = useState('');
  const debouncedQ = useDebounce(q, 400);
  const [loading, setLoading] = useState(true);
  const [banTarget, setBanTarget] = useState<{ user: User; action: 'ban' | 'unban' } | null>(null);
  const { toast } = useToast();

  const load = (query: string) => {
    setLoading(true);
    apiGet<User[]>(`/v1/admin/users?q=${encodeURIComponent(query)}`)
      .then((data) => setUsers(asList<User>(data)))
      .catch((e) => toast(e?.message || 'خطا در دریافت کاربران', 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load(debouncedQ);
  }, [debouncedQ]);

  const doAction = async () => {
    if (!banTarget) return;
    const { user, action } = banTarget;
    try {
      await apiPost(`/v1/admin/users/${user.id}/${action}`);
      setUsers((prev) =>
        prev.map((u) => (u.id === user.id ? { ...u, banned: action === 'ban' } : u))
      );
      toast(action === 'ban' ? 'کاربر مسدود شد' : 'مسدودی کاربر برداشته شد', 'success');
    } catch (e: any) {
      toast(e?.message || 'خطا در انجام عملیات', 'error');
    }
    setBanTarget(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">کاربران</h1>
        <input
          className={`${inputCls} max-w-xs`}
          placeholder="جستجو با ایمیل یا نام..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      {loading ? (
        <Loading />
      ) : users.length === 0 ? (
        <div className="rounded-xl border border-zinc-800 bg-surface">
          <EmptyState text="کاربری یافت نشد" icon="👥" />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-surface">
          <table className="w-full min-w-[700px] text-sm">
            <thead>
              <tr className="border-b border-zinc-800 text-zinc-500">
                <th className="p-3 text-right font-medium">ایمیل</th>
                <th className="p-3 text-right font-medium">نام</th>
                <th className="p-3 text-right font-medium">تاریخ عضویت</th>
                <th className="p-3 text-center font-medium">وضعیت</th>
                <th className="p-3 text-center font-medium">عملیات</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-b border-zinc-800/50 hover:bg-surface2/50">
                  <td className="p-3" dir="ltr">
                    {u.email}
                  </td>
                  <td className="p-3 font-medium">{u.name || '—'}</td>
                  <td className="p-3 text-zinc-400">{faDate(u.createdAt)}</td>
                  <td className="p-3 text-center">
                    {u.banned ? (
                      <Badge tone="red">مسدود</Badge>
                    ) : (
                      <Badge tone="green">فعال</Badge>
                    )}
                  </td>
                  <td className="p-3">
                    <div className="flex justify-center">
                      <button
                        onClick={() =>
                          setBanTarget({ user: u, action: u.banned ? 'unban' : 'ban' })
                        }
                        className={`rounded-lg border px-3 py-1.5 text-xs transition ${
                          u.banned
                            ? 'border-green-800/60 text-green-400 hover:bg-green-950/40'
                            : 'border-red-900/60 text-red-400 hover:bg-accent/10'
                        }`}
                      >
                        {u.banned ? 'رفع مسدودی' : 'مسدودسازی'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="p-3 text-xs text-zinc-600">
            مجموع: {faNum(users.length)} کاربر
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!banTarget}
        title={banTarget?.action === 'ban' ? 'مسدودسازی کاربر' : 'رفع مسدودی'}
        message={
          banTarget?.action === 'ban'
            ? `آیا از مسدودسازی «${banTarget?.user.email}» مطمئن هستید؟ کاربر دیگر نمی‌تواند وارد شود.`
            : `آیا از رفع مسدودی «${banTarget?.user.email}» مطمئن هستید؟`
        }
        confirmLabel={banTarget?.action === 'ban' ? 'مسدود کن' : 'رفع مسدودی'}
        danger={banTarget?.action === 'ban'}
        onConfirm={doAction}
        onCancel={() => setBanTarget(null)}
      />
    </div>
  );
}
