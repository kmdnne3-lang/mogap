import React, { useEffect, useState } from 'react';
import { apiGet, apiPost, apiDelete, faDate, faNum, asList } from '../api';
import { User } from '../types';
import { Loading, EmptyState, ConfirmDialog, Badge, inputCls } from '../components/ui';
import { useToast } from '../toast';
import { useDebounce } from '../lib/useDebounce';

type Action =
  | { kind: 'ban' | 'unban'; user: User }
  | { kind: 'delete'; user: User };

export default function Users() {
  const [users, setUsers] = useState<User[]>([]);
  const [q, setQ] = useState('');
  const debouncedQ = useDebounce(q, 400);
  const [loading, setLoading] = useState(true);
  const [target, setTarget] = useState<Action | null>(null);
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
    if (!target) return;
    const { user } = target;
    try {
      if (target.kind === 'delete') {
        await apiDelete(`/v1/admin/users/${user.id}`);
        toast('حساب کاربری حذف شد', 'success');
      } else {
        await apiPost(`/v1/admin/users/${user.id}/${target.kind}`);
        setUsers((prev) =>
          prev.map((u) => (u.id === user.id ? { ...u, banned: target.kind === 'ban' } : u))
        );
        toast(target.kind === 'ban' ? 'کاربر مسدود شد' : 'مسدودی کاربر برداشته شد', 'success');
      }
    } catch (e: any) {
      toast(e?.message || 'خطا در انجام عملیات', 'error');
    }
    setTarget(null);
  };

  const isVip = (u: User) => !!u.vipUntil && u.vipUntil > Date.now();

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
          <table className="w-full min-w-[850px] text-sm">
            <thead>
              <tr className="border-b border-zinc-800 text-zinc-500">
                <th className="p-3 text-right font-medium">ایمیل</th>
                <th className="p-3 text-right font-medium">نام</th>
                <th className="p-3 text-right font-medium">تاریخ ثبت‌نام</th>
                <th className="p-3 text-right font-medium">آخرین فعالیت</th>
                <th className="p-3 text-center font-medium">اشتراک VIP</th>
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
                  <td className="p-3 text-zinc-400">{u.lastLogin ? faDate(u.lastLogin) : 'هرگز'}</td>
                  <td className="p-3 text-center">
                    {isVip(u) ? (
                      <Badge tone="green">VIP تا {faDate(u.vipUntil)}</Badge>
                    ) : (
                      <Badge>عادی</Badge>
                    )}
                  </td>
                  <td className="p-3 text-center">
                    {u.banned ? (
                      <Badge tone="red">مسدود</Badge>
                    ) : (
                      <Badge tone="green">فعال</Badge>
                    )}
                  </td>
                  <td className="p-3">
                    <div className="flex flex-wrap justify-center gap-2">
                      <button
                        onClick={() =>
                          setTarget({ kind: u.banned ? 'unban' : 'ban', user: u })
                        }
                        className={`rounded-lg border px-3 py-1.5 text-xs transition ${
                          u.banned
                            ? 'border-green-800/60 text-green-400 hover:bg-green-950/40'
                            : 'border-red-900/60 text-red-400 hover:bg-accent/10'
                        }`}
                      >
                        {u.banned ? 'رفع مسدودی' : 'مسدودسازی'}
                      </button>
                      <button
                        onClick={() => setTarget({ kind: 'delete', user: u })}
                        className="rounded-lg border border-red-900/60 px-3 py-1.5 text-xs text-red-400 transition hover:bg-accent/10"
                      >
                        حذف حساب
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
        open={!!target}
        title={
          target?.kind === 'ban'
            ? 'مسدودسازی کاربر'
            : target?.kind === 'unban'
            ? 'رفع مسدودی'
            : 'حذف حساب کاربری'
        }
        message={
          target?.kind === 'ban'
            ? `آیا از مسدودسازی «${target?.user.email}» مطمئن هستید؟ کاربر دیگر نمی‌تواند وارد شود.`
            : target?.kind === 'unban'
            ? `آیا از رفع مسدودی «${target?.user.email}» مطمئن هستید؟`
            : `آیا از حذف کامل حساب «${target?.user.email}» مطمئن هستید؟ علاقه‌مندی‌ها و اشتراک VIP این کاربر نیز حذف می‌شود و بازگشت‌پذیر نیست.`
        }
        confirmLabel={
          target?.kind === 'ban' ? 'مسدود کن' : target?.kind === 'unban' ? 'رفع مسدودی' : 'حذف کن'
        }
        danger={target?.kind !== 'unban'}
        onConfirm={doAction}
        onCancel={() => setTarget(null)}
      />
    </div>
  );
}
