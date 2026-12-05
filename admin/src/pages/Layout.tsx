import React, { useState } from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { clearToken } from '../api';
import { useToast } from '../toast';

const NAV = [
  { to: '/', label: 'داشبورد', icon: '📊' },
  { to: '/titles', label: 'فیلم‌ها و سریال‌ها', icon: '🎬' },
  { to: '/categories', label: 'دسته‌بندی‌ها', icon: '🗂️' },
  { to: '/banners', label: 'بنرها و اسلایدر', icon: '🖼️' },
  { to: '/links', label: 'لینک‌ها و دانلودها', icon: '🔗' },
  { to: '/extract', label: 'استخراج لینک', icon: '📥' },
  { to: '/vip', label: 'اشتراک و VIP', icon: '👑' },
  { to: '/notifications', label: 'اطلاع‌رسانی', icon: '🔔' },
  { to: '/users', label: 'کاربران', icon: '👥' },
  { to: '/admins', label: 'مدیران پنل', icon: '🛡️' },
  { to: '/settings', label: 'تنظیمات', icon: '⚙️' },
  { to: '/audit', label: 'لاگ امنیتی', icon: '📜' },
  { to: '/password', label: 'تغییر رمز', icon: '🔑' },
];

export default function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const navigate = useNavigate();
  const { toast } = useToast();

  const logout = () => {
    clearToken();
    toast('با موفقیت خارج شدید', 'info');
    navigate('/login');
  };

  const navLinkCls = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${
      isActive
        ? 'bg-accent/15 text-red-400 font-semibold border-r-2 border-accent'
        : 'text-zinc-400 hover:bg-surface2 hover:text-txt'
    }`;

  return (
    <div className="flex min-h-screen" dir="rtl">
      {/* Overlay for mobile */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar (right side) */}
      <aside
        className={`fixed inset-y-0 right-0 z-40 flex w-60 flex-col border-l border-zinc-800 bg-surface transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex items-center gap-2 border-b border-zinc-800 px-4 py-5">
          <span className="text-xl font-black text-accent">مو‌گپ</span>
          <span className="text-xs text-zinc-500">| پنل مدیریت</span>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === '/'} className={navLinkCls}>
              <span>{item.icon}</span>
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-zinc-800 p-3">
          <button
            onClick={logout}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-zinc-400 transition hover:bg-accent/10 hover:text-red-400"
          >
            <span>🚪</span>
            <span>خروج از حساب</span>
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-zinc-800 bg-base/90 px-4 py-3 backdrop-blur">
          <button
            className="rounded-lg border border-zinc-700 px-3 py-1.5 text-sm lg:hidden"
            onClick={() => setSidebarOpen(true)}
          >
            ☰ منو
          </button>
          <div className="hidden lg:block" />
          <div className="flex items-center gap-3">
            <span className="text-xs text-zinc-500">پنل مدیریت مو‌گپ</span>
            <button
              onClick={logout}
              className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 transition hover:border-accent hover:text-red-400"
            >
              خروج
            </button>
          </div>
        </header>
        <main className="flex-1 p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
