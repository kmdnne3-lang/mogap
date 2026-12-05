import React, { useEffect, useState } from 'react';
import { apiGet, apiPut, apiPost, faNum } from '../api';
import { AppSettings, HOME_SECTIONS } from '../types';
import { Loading, Field, inputCls } from '../components/ui';
import { useToast } from '../toast';

const EMPTY: AppSettings = {
  about: '',
  version: '1.0.0',
  force_update: 0,
  min_ver: '1.0.0',
  announcement: '',
  app_name: 'MoGap',
  app_logo: '',
  home_sections: '["slider","featured","latest_movies","latest_series","top","editor_pick"]',
  two_fa_enabled: '0',
  login_max_attempts: '5',
};

export default function Settings() {
  const [form, setForm] = useState<AppSettings>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sections, setSections] = useState<string[]>([]);
  const [restoring, setRestoring] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    apiGet<AppSettings>('/v1/admin/settings')
      .then((data) => {
        const merged = { ...EMPTY, ...(data || {}) };
        setForm(merged);
        try {
          const parsed = JSON.parse(String(merged.home_sections || '[]'));
          if (Array.isArray(parsed)) {
            // add any known sections missing from the saved order
            const known = HOME_SECTIONS.map((s) => s.key);
            setSections([...parsed.filter((k: string) => known.includes(k)), ...known.filter((k) => !parsed.includes(k))]);
          } else {
            setSections(HOME_SECTIONS.map((s) => s.key));
          }
        } catch {
          setSections(HOME_SECTIONS.map((s) => s.key));
        }
      })
      .catch((e) => toast(e?.message || 'خطا در دریافت تنظیمات', 'error'))
      .finally(() => setLoading(false));
  }, []);

  const set = (k: keyof AppSettings, v: any) => setForm((f) => ({ ...f, [k]: v }));

  const move = (idx: number, dir: -1 | 1) => {
    setSections((prev) => {
      const next = [...prev];
      const j = idx + dir;
      if (j < 0 || j >= next.length) return prev;
      [next[idx], next[j]] = [next[j], next[idx]];
      return next;
    });
  };

  const save = async () => {
    setSaving(true);
    try {
      await apiPut('/v1/admin/settings', {
        about: form.about,
        version: form.version,
        force_update: form.force_update,
        min_ver: form.min_ver,
        announcement: form.announcement,
        app_name: form.app_name,
        app_logo: form.app_logo,
        home_sections: JSON.stringify(sections),
        two_fa_enabled: form.two_fa_enabled,
        login_max_attempts: form.login_max_attempts,
      });
      toast('تنظیمات ذخیره شد', 'success');
    } catch (e: any) {
      toast(e?.message || 'خطا در ذخیره تنظیمات', 'error');
    } finally {
      setSaving(false);
    }
  };

  const exportBackup = async () => {
    try {
      const token = localStorage.getItem('mogap_admin_token');
      const res = await fetch('/v1/admin/backup/export', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mogap-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast('نسخه پشتیبان دانلود شد', 'success');
    } catch {
      toast('خطا در تهیه نسخه پشتیبان', 'error');
    }
  };

  const restoreBackup = async (file: File) => {
    setRestoring(true);
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      await apiPost('/v1/admin/backup/restore', data);
      toast(`بازیابی انجام شد`, 'success');
    } catch (e: any) {
      toast(e?.message || 'فایل پشتیبان نامعتبر است', 'error');
    } finally {
      setRestoring(false);
    }
  };

  if (loading) return <Loading />;

  const forceStr = String(form.force_update);
  const forceNum = ['1', 'true', 'yes'].includes(forceStr.toLowerCase()) || form.force_update === 1;
  const twoFa = String(form.two_fa_enabled) === '1' || String(form.two_fa_enabled).toLowerCase() === 'true';
  const sectionLabel = (k: string) => HOME_SECTIONS.find((s) => s.key === k)?.label || k;

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold">تنظیمات و امنیت</h1>

      {/* ===== App identity ===== */}
      <div className="space-y-4 rounded-xl border border-zinc-800 bg-surface p-5">
        <h2 className="text-lg font-bold">هویت اپلیکیشن</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="نام اپلیکیشن">
            <input className={inputCls} value={form.app_name || ''} onChange={(e) => set('app_name', e.target.value)} />
          </Field>
          <Field label="آدرس لوگو" hint="آدرس تصویر لوگو (PNG)">
            <input className={inputCls} dir="ltr" value={form.app_logo || ''} onChange={(e) => set('app_logo', e.target.value)} placeholder="https://..." />
          </Field>
        </div>
      </div>

      {/* ===== Home sections order ===== */}
      <div className="space-y-4 rounded-xl border border-zinc-800 bg-surface p-5">
        <h2 className="text-lg font-bold">ترتیب بخش‌های صفحه اصلی اپلیکیشن</h2>
        <p className="text-sm text-zinc-500">با فلش‌ها ترتیب نمایش بخش‌ها در صفحه اصلی اپ را تغییر دهید.</p>
        <ul className="space-y-2">
          {sections.map((k, i) => (
            <li key={k} className="flex items-center justify-between rounded-lg border border-zinc-800 bg-surface2 px-3 py-2">
              <span className="text-sm text-zinc-300">
                <span className="ml-2 text-xs text-zinc-500">{faNum(i + 1)}.</span>
                {sectionLabel(k)}
              </span>
              <span className="flex gap-1">
                <button onClick={() => move(i, -1)} className="rounded border border-zinc-700 px-2 py-0.5 text-xs hover:bg-zinc-800" title="بالا">▲</button>
                <button onClick={() => move(i, 1)} className="rounded border border-zinc-700 px-2 py-0.5 text-xs hover:bg-zinc-800" title="پایین">▼</button>
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* ===== Update settings ===== */}
      <div className="space-y-4 rounded-xl border border-zinc-800 bg-surface p-5">
        <h2 className="text-lg font-bold">به‌روزرسانی و اعلان</h2>
        <Field label="درباره (about)">
          <textarea
            className={`${inputCls} min-h-[90px]`}
            value={form.about}
            onChange={(e) => set('about', e.target.value)}
          />
        </Field>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Field label="نسخه فعلی (version)">
            <input className={inputCls} dir="ltr" value={form.version} onChange={(e) => set('version', e.target.value)} placeholder="1.0.0" />
          </Field>
          <Field label="حداقل نسخه مجاز (min_ver)" hint="نسخه‌های قدیمی‌تر هشدار به‌روزرسانی دریافت می‌کنند">
            <input className={inputCls} dir="ltr" value={form.min_ver} onChange={(e) => set('min_ver', e.target.value)} placeholder="1.0.0" />
          </Field>
        </div>
        <div>
          <span className="mb-1.5 block text-sm text-zinc-400">به‌روزرسانی اجباری (force_update)</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => set('force_update', !forceNum)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${forceNum ? 'bg-accent' : 'bg-zinc-700'}`}
              role="switch"
              aria-checked={forceNum}
            >
              <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${forceNum ? '-translate-x-6' : '-translate-x-1'}`} />
            </button>
            <span className="text-sm text-zinc-400">
              {forceNum ? 'فعال — کاربران باید به‌روزرسانی کنند' : 'غیرفعال'}
            </span>
          </div>
        </div>
        <Field label="پیام اعلان (announcement)" hint="خالی بودن یعنی بدون اعلان">
          <textarea
            className={`${inputCls} min-h-[70px]`}
            value={form.announcement}
            onChange={(e) => set('announcement', e.target.value)}
          />
        </Field>
      </div>

      {/* ===== Security ===== */}
      <div className="space-y-4 rounded-xl border border-zinc-800 bg-surface p-5">
        <h2 className="text-lg font-bold">امنیت ورود</h2>
        <div>
          <span className="mb-1.5 block text-sm text-zinc-400">ورود دومرحله‌ای پنل</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => set('two_fa_enabled', twoFa ? '0' : '1')}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${twoFa ? 'bg-accent' : 'bg-zinc-700'}`}
              role="switch"
              aria-checked={twoFa}
            >
              <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${twoFa ? '-translate-x-6' : '-translate-x-1'}`} />
            </button>
            <span className="text-sm text-zinc-400">{twoFa ? 'فعال' : 'غیرفعال'}</span>
          </div>
        </div>
        <Field label="حداکثر تلاش ناموفق ورود" hint="پس از این تعداد تلاش ناموفق، حساب برای ۱۰ دقیقه قفل می‌شود و IP ورود در لاگ امنیتی ثبت می‌گردد">
          <input
            type="number"
            className={`${inputCls} max-w-[120px]`}
            dir="ltr"
            value={form.login_max_attempts || '5'}
            onChange={(e) => set('login_max_attempts', e.target.value)}
          />
        </Field>
        <p className="text-xs text-zinc-500">
          سایر حفاظت‌های فعال: رمزنگاری PBKDF2 با ۱۰۰,۰۰۰ تکرار، نشست JWT با انقضای ۸ ساعته، محدودیت نرخ درخواست، و ثبت کامل فعالیت مدیران در «لاگ امنیتی».
        </p>
      </div>

      {/* ===== Backup ===== */}
      <div className="space-y-4 rounded-xl border border-zinc-800 bg-surface p-5">
        <h2 className="text-lg font-bold">نسخه پشتیبان و بازیابی</h2>
        <p className="text-sm text-zinc-500">
          از تمام محتوا (فیلم‌ها، سریال‌ها، لینک‌ها، پلن‌ها، تنظیمات و...) خروجی JSON بگیرید و در صورت نیاز بازگردانید.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={exportBackup}
            className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 transition hover:bg-surface2"
          >
            ⬇ دریافت نسخه پشتیبان
          </button>
          <label className="cursor-pointer rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 transition hover:bg-surface2">
            {restoring ? 'در حال بازیابی...' : '⬆ بازیابی از فایل'}
            <input
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) restoreBackup(f);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>

      <div className="pb-8">
        <button
          onClick={save}
          disabled={saving}
          className="rounded-lg bg-accent px-6 py-2.5 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-60"
        >
          {saving ? 'در حال ذخیره...' : 'ذخیره همه تنظیمات'}
        </button>
      </div>
    </div>
  );
}
