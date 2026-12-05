import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiPost, clearToken } from '../api';
import { Field, inputCls } from '../components/ui';
import { useToast } from '../toast';

function strengthScore(pw: string): number {
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^a-zA-Z0-9]/.test(pw)) s++;
  return s;
}

const STRENGTH_LABEL = ['خیلی ضعیف', 'ضعیف', 'متوسط', 'خوب', 'قوی', 'بسیار قوی'];
const STRENGTH_COLOR = ['bg-red-600', 'bg-red-500', 'bg-yellow-600', 'bg-yellow-500', 'bg-green-500', 'bg-green-600'];

export default function ChangePassword() {
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();
  const { toast } = useToast();

  const score = strengthScore(newPw);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oldPw || !newPw) {
      toast('رمز فعلی و رمز جدید الزامی است', 'error');
      return;
    }
    if (newPw.length < 8) {
      toast('رمز جدید باید حداقل ۸ کاراکتر باشد', 'error');
      return;
    }
    if (newPw !== confirmPw) {
      toast('تکرار رمز جدید مطابقت ندارد', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiPost('/v1/admin/password', { old: oldPw, new: newPw });
      toast('رمز عبور تغییر کرد؛ لطفاً دوباره وارد شوید', 'success');
      clearToken();
      navigate('/login', { replace: true });
    } catch (err: any) {
      toast(err?.message || 'تغییر رمز ناموفق بود', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-md space-y-5">
      <h1 className="text-2xl font-bold">تغییر رمز عبور</h1>

      <form onSubmit={submit} className="space-y-4 rounded-xl border border-zinc-800 bg-surface p-5">
        <Field label="رمز عبور فعلی">
          <input
            type="password"
            className={inputCls}
            value={oldPw}
            onChange={(e) => setOldPw(e.target.value)}
            autoComplete="current-password"
          />
        </Field>

        <Field label="رمز عبور جدید">
          <input
            type="password"
            className={inputCls}
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
            autoComplete="new-password"
          />
        </Field>

        {newPw && (
          <div>
            <div className="mb-1 flex gap-1">
              {[0, 1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className={`h-1.5 flex-1 rounded ${
                    i < score ? STRENGTH_COLOR[score] : 'bg-zinc-800'
                  }`}
                />
              ))}
            </div>
            <p className="text-xs text-zinc-500">قدرت رمز: {STRENGTH_LABEL[score]}</p>
            <p className="mt-1 text-xs text-zinc-600">
              رمز قوی: حداقل ۸ کاراکتر، ترکیب حروف بزرگ و کوچک، عدد و علامت
            </p>
          </div>
        )}

        <Field label="تکرار رمز جدید">
          <input
            type="password"
            className={inputCls}
            value={confirmPw}
            onChange={(e) => setConfirmPw(e.target.value)}
            autoComplete="new-password"
          />
        </Field>

        <button
          type="submit"
          disabled={saving}
          className="w-full rounded-lg bg-accent py-2.5 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-60"
        >
          {saving ? 'در حال تغییر...' : 'تغییر رمز عبور'}
        </button>

        <p className="text-xs text-zinc-500">
          پس از تغییر رمز، از همه نشست‌ها خارج شده و باید دوباره وارد شوید.
        </p>
      </form>
    </div>
  );
}
