import React, { useEffect, useState } from 'react';
import { apiGet, apiPut } from '../api';
import { AppSettings } from '../types';
import { Loading, Field, inputCls } from '../components/ui';
import { useToast } from '../toast';

const EMPTY: AppSettings = {
  about: '',
  version: '1.0.0',
  force_update: 0,
  min_ver: '1.0.0',
  announcement: '',
};

export default function Settings() {
  const [form, setForm] = useState<AppSettings>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    apiGet<AppSettings>('/v1/admin/settings')
      .then((data) => setForm({ ...EMPTY, ...(data || {}) }))
      .catch((e) => toast(e?.message || 'خطا در دریافت تنظیمات', 'error'))
      .finally(() => setLoading(false));
  }, []);

  const set = (k: keyof AppSettings, v: any) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    setSaving(true);
    try {
      await apiPut('/v1/admin/settings', {
        about: form.about,
        version: form.version,
        force_update: form.force_update,
        min_ver: form.min_ver,
        announcement: form.announcement,
      });
      toast('تنظیمات ذخیره شد', 'success');
    } catch (e: any) {
      toast(e?.message || 'خطا در ذخیره تنظیمات', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;

  const forceStr = String(form.force_update);
  const forceNum = ['1', 'true', 'yes'].includes(forceStr.toLowerCase()) || form.force_update === 1;

  return (
    <div className="max-w-2xl space-y-5">
      <h1 className="text-2xl font-bold">تنظیمات اپلیکیشن</h1>

      <div className="space-y-4 rounded-xl border border-zinc-800 bg-surface p-5">
        <Field label="درباره (about)">
          <textarea
            className={`${inputCls} min-h-[90px]`}
            value={form.about}
            onChange={(e) => set('about', e.target.value)}
          />
        </Field>

        <Field label="نسخه فعلی (version)">
          <input
            className={inputCls}
            dir="ltr"
            value={form.version}
            onChange={(e) => set('version', e.target.value)}
            placeholder="1.0.0"
          />
        </Field>

        <Field label="حداقل نسخه مجاز (min_ver)" hint="نسخه‌های قدیمی‌تر هشدار به‌روزرسانی دریافت می‌کنند">
          <input
            className={inputCls}
            dir="ltr"
            value={form.min_ver}
            onChange={(e) => set('min_ver', e.target.value)}
            placeholder="1.0.0"
          />
        </Field>

        <div>
          <span className="mb-1.5 block text-sm text-zinc-400">
            به‌روزرسانی اجباری (force_update)
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => set('force_update', !forceNum)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${
                forceNum ? 'bg-accent' : 'bg-zinc-700'
              }`}
              role="switch"
              aria-checked={forceNum}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                  forceNum ? '-translate-x-6' : '-translate-x-1'
                }`}
              />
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

        <div className="pt-2">
          <button
            onClick={save}
            disabled={saving}
            className="rounded-lg bg-accent px-6 py-2.5 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-60"
          >
            {saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات'}
          </button>
        </div>
      </div>
    </div>
  );
}
