import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiPost, setToken } from '../api';
import { useToast } from '../toast';
import { inputCls } from '../components/ui';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [shake, setShake] = useState(false);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const { toast } = useToast();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      showError('نام کاربری و رمز عبور را وارد کنید');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await apiPost<{ token: string }>('/v1/admin/login', {
        username: username.trim(),
        password,
      });
      setToken(res.token);
      toast('ورود موفق', 'success');
      navigate('/', { replace: true });
    } catch (err: any) {
      showError(err?.message || 'ورود ناموفق بود');
    } finally {
      setLoading(false);
    }
  };

  const showError = (msg: string) => {
    setError(msg);
    setShake(true);
    setTimeout(() => setShake(false), 450);
  };

  return (
    <div
      className="flex min-h-screen items-center justify-center bg-base p-4"
      dir="rtl"
    >
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-black">
            <span className="text-accent">مو‌گپ</span>
            <span className="text-zinc-500"> | </span>
            <span className="text-txt">پنل مدیریت</span>
          </h1>
        </div>
        <form
          onSubmit={submit}
          className={`rounded-xl border border-zinc-800 bg-surface p-6 shadow-2xl ${shake ? 'animate-shake' : ''}`}
        >
          {error && (
            <div className="mb-4 rounded-lg border border-red-800 bg-red-950/50 px-3 py-2 text-sm text-red-400">
              {error}
            </div>
          )}
          <label className="block mb-4">
            <span className="mb-1.5 block text-sm text-zinc-400">نام کاربری</span>
            <input
              className={inputCls}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="admin"
              autoFocus
              autoComplete="username"
            />
          </label>
          <label className="block mb-6">
            <span className="mb-1.5 block text-sm text-zinc-400">رمز عبور</span>
            <input
              type="password"
              className={inputCls}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
            />
          </label>
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-accent py-2.5 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-60"
          >
            {loading ? 'در حال ورود...' : 'ورود'}
          </button>
        </form>
      </div>
    </div>
  );
}
