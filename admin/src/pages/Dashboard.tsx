import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiGet, faNum } from '../api';
import { Stats } from '../types';
import { Loading, EmptyState } from '../components/ui';
import { useToast } from '../toast';

export default function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  useEffect(() => {
    apiGet<Stats>('/v1/admin/stats')
      .then(setStats)
      .catch((e) => toast(e?.message || 'خطا در دریافت آمار', 'error'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Loading />;

  const cards = [
    { label: 'کاربران', value: stats?.users ?? 0, icon: '👥' },
    { label: 'فیلم‌ها', value: stats?.movies ?? 0, icon: '🎥' },
    { label: 'سریال‌ها', value: stats?.series ?? 0, icon: '📺' },
    { label: 'اپیزودها', value: stats?.episodes ?? 0, icon: '🎞️' },
    { label: 'مجموع بازدید', value: stats?.views ?? 0, icon: '👁️' },
  ];

  const top = stats?.top ?? [];
  const maxViews = Math.max(1, ...top.map((t) => t.views || 0));

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">داشبورد</h1>

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
        {cards.map((c) => (
          <div
            key={c.label}
            className="rounded-xl border border-zinc-800 bg-surface p-4 transition hover:border-zinc-600"
          >
            <div className="mb-2 text-2xl">{c.icon}</div>
            <div className="text-2xl font-black">{faNum(c.value)}</div>
            <div className="mt-1 text-xs text-zinc-500">{c.label}</div>
          </div>
        ))}
      </div>

      {/* Top views chart */}
      <div className="rounded-xl border border-zinc-800 bg-surface p-5">
        <h2 className="mb-4 text-lg font-bold">پربازدیدترین‌ها</h2>
        {top.length === 0 ? (
          <EmptyState text="هنوز داده‌ای برای نمایش وجود ندارد" icon="📈" />
        ) : (
          <div className="space-y-3">
            {top.map((t, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="w-40 shrink-0 truncate text-sm text-zinc-300" title={t.name}>
                  {t.name || '—'}
                </div>
                <div className="h-5 flex-1 rounded bg-surface2">
                  <div
                    className="h-full rounded bg-gradient-to-l from-accent to-red-800 transition-all duration-500"
                    style={{ width: `${Math.max(4, ((t.views || 0) / maxViews) * 100)}%` }}
                  />
                </div>
                <div className="w-20 shrink-0 text-left text-xs text-zinc-400" dir="ltr">
                  {faNum(t.views || 0)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Quick actions */}
      <div className="rounded-xl border border-zinc-800 bg-surface p-5">
        <h2 className="mb-4 text-lg font-bold">اقدامات سریع</h2>
        <div className="flex flex-wrap gap-3">
          <Link
            to="/titles/new"
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white transition hover:bg-red-700"
          >
            افزودن فیلم/سریال
          </Link>
          <Link
            to="/categories"
            className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 transition hover:bg-surface2"
          >
            مدیریت دسته‌بندی‌ها
          </Link>
          <Link
            to="/banners"
            className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 transition hover:bg-surface2"
          >
            مدیریت بنرها
          </Link>
          <Link
            to="/users"
            className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 transition hover:bg-surface2"
          >
            مدیریت کاربران
          </Link>
        </div>
      </div>
    </div>
  );
}
