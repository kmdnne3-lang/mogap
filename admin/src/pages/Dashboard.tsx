import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiGet, faNum, faDate } from '../api';
import { Stats } from '../types';
import { Loading, EmptyState, Badge } from '../components/ui';
import { useToast } from '../toast';

/** Simple SVG bar chart (RTL friendly) */
function BarChart({
  data,
  height = 160,
}: {
  data: { label: string; value: number }[];
  height?: number;
}) {
  if (!data.length) return null;
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="flex items-end gap-1" style={{ height }} dir="ltr">
      {data.map((d, i) => (
        <div key={i} className="group relative flex flex-1 flex-col items-center justify-end" style={{ height: '100%' }}>
          <div
            className="w-full rounded-t bg-gradient-to-t from-red-900 to-accent transition-all duration-500 group-hover:from-red-700"
            style={{ height: `${Math.max(2, (d.value / max) * 100)}%` }}
            title={`${d.label}: ${faNum(d.value)}`}
          />
          <span className="pointer-events-none absolute -top-5 rounded bg-black/80 px-1.5 py-0.5 text-[10px] text-white opacity-0 group-hover:opacity-100" dir="ltr">
            {faNum(d.value)}
          </span>
        </div>
      ))}
    </div>
  );
}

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
    { label: 'مجموع دانلود', value: stats?.downloads ?? 0, icon: '⬇️' },
    { label: 'بازدید امروز', value: stats?.viewsToday ?? 0, icon: '📅' },
    { label: 'کاربران VIP فعال', value: stats?.vips ?? 0, icon: '👑' },
  ];

  const top = stats?.top ?? [];
  const maxViews = Math.max(1, ...top.map((t) => t.views || 0));
  const daily = (stats?.daily ?? []).slice(-30).map((d) => ({
    label: d.day.slice(5),
    value: d.views,
  }));
  const monthly = (stats?.monthly ?? []).map((m) => ({ label: m.month, value: m.views }));
  const recentTitles = stats?.recentTitles ?? [];
  const recentUsers = stats?.recentUsers ?? [];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">داشبورد</h1>

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-8">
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

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="rounded-xl border border-zinc-800 bg-surface p-5">
          <h2 className="mb-4 text-lg font-bold">بازدید روزانه (۳۰ روز اخیر)</h2>
          {daily.length === 0 ? (
            <EmptyState text="هنوز بازدیدی ثبت نشده است" icon="📈" />
          ) : (
            <BarChart data={daily} />
          )}
        </div>
        <div className="rounded-xl border border-zinc-800 bg-surface p-5">
          <h2 className="mb-4 text-lg font-bold">بازدید ماهانه</h2>
          {monthly.length === 0 ? (
            <EmptyState text="هنوز بازدیدی ثبت نشده است" icon="📊" />
          ) : (
            <BarChart data={monthly} />
          )}
        </div>
      </div>

      {/* Top + recents */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="rounded-xl border border-zinc-800 bg-surface p-5 xl:col-span-2">
          <h2 className="mb-4 text-lg font-bold">محبوب‌ترین فیلم‌ها و سریال‌ها</h2>
          {top.length === 0 ? (
            <EmptyState text="هنوز داده‌ای برای نمایش وجود ندارد" icon="🏆" />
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
                  <div className="w-16 shrink-0 text-left text-xs text-zinc-400" dir="ltr">
                    {faNum(t.views || 0)}
                  </div>
                  <div className="w-16 shrink-0 text-left text-xs text-zinc-500" dir="ltr" title="دانلودها">
                    ⬇ {faNum(t.downloads || 0)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-zinc-800 bg-surface p-5">
            <h2 className="mb-3 text-lg font-bold">آخرین فیلم‌ها و سریال‌ها</h2>
            {recentTitles.length === 0 ? (
              <p className="text-sm text-zinc-500">هنوز موردی اضافه نشده است</p>
            ) : (
              <ul className="space-y-2">
                {recentTitles.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate text-zinc-300">{t.name || '—'}</span>
                    <Badge tone={t.type === 'series' ? 'red' : 'default'}>
                      {t.type === 'series' ? 'سریال' : 'فیلم'}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
            <Link to="/titles" className="mt-3 inline-block text-xs text-red-400 hover:underline">
              مشاهده همه ←
            </Link>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-surface p-5">
            <h2 className="mb-3 text-lg font-bold">آخرین کاربران ثبت‌نام‌شده</h2>
            {recentUsers.length === 0 ? (
              <p className="text-sm text-zinc-500">هنوز کاربری ثبت‌نام نکرده است</p>
            ) : (
              <ul className="space-y-2">
                {recentUsers.map((u) => (
                  <li key={u.id} className="text-sm">
                    <span className="block truncate text-zinc-300" dir="ltr">{u.email}</span>
                    <span className="text-xs text-zinc-500">{faDate(u.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
            <Link to="/users" className="mt-3 inline-block text-xs text-red-400 hover:underline">
              مشاهده همه ←
            </Link>
          </div>
        </div>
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
          <Link to="/links" className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 transition hover:bg-surface2">
            مدیریت لینک‌ها
          </Link>
          <Link to="/vip" className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 transition hover:bg-surface2">
            اشتراک و VIP
          </Link>
          <Link to="/notifications" className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 transition hover:bg-surface2">
            ارسال اعلان
          </Link>
          <Link to="/banners" className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 transition hover:bg-surface2">
            مدیریت بنرها
          </Link>
          <Link to="/users" className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 transition hover:bg-surface2">
            مدیریت کاربران
          </Link>
        </div>
      </div>
    </div>
  );
}
