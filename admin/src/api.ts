const TOKEN_KEY = 'mogap_admin_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

/** Force logout: clear token and redirect to /login */
export function forceLogout() {
  clearToken();
  if (window.location.pathname !== '/login') {
    window.location.href = '/login';
  }
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const FA_ERRORS: Record<string, string> = {
  invalid_credentials: 'نام کاربری یا رمز عبور اشتباه است',
  bad_credentials: 'نام کاربری یا رمز عبور اشتباه است',
  account_locked: 'حساب موقتاً قفل شده است؛ ۱۰ دقیقه دیگر تلاش کنید',
  locked: 'حساب موقتاً قفل شده است؛ ۱۰ دقیقه دیگر تلاش کنید',
  unauthorized: 'احراز هویت ناموفق؛ دوباره وارد شوید',
  forbidden: 'دسترسی مجاز نیست',
  not_found: 'مورد یافت نشد',
  name_required: 'نام را وارد کنید',
  titleId_required: 'شناسه عنوان نامعتبر است',
  weak_password: 'رمز عبور باید حداقل ۸ کاراکتر باشد',
  username_taken: 'این نام کاربری قبلاً استفاده شده است',
  rate_limited: 'تعداد درخواست‌ها بیش از حد مجاز است؛ کمی صبر کنید',
  validation: 'اطلاعات ارسالی نامعتبر است',
  exists: 'این مورد قبلاً ثبت شده است',
};

async function request<T>(method: string, path: string, body?: unknown, isForm = false): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  let payload: BodyInit | undefined;
  if (body !== undefined && !isForm) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  } else if (body !== undefined && isForm) {
    payload = body as BodyInit;
  }

  let res: Response;
  try {
    res = await fetch(path, { method, headers, body: payload });
  } catch {
    throw new ApiError(0, 'خطا در ارتباط با سرور؛ اتصال اینترنت را بررسی کنید');
  }

  // 401 handling:
  // - on the login endpoint it just means wrong username/password → show real error
  // - on other endpoints it means an expired/invalid session → force logout
  if (res.status === 401 && !path.startsWith('/v1/admin/login')) {
    forceLogout();
    throw new ApiError(401, 'نشست شما منقضی شده است؛ دوباره وارد شوید');
  }

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON */
  }

  if (!res.ok) {
    const code = data && typeof data === 'object' && 'error' in data ? String(data.error) : '';
    const msg = FA_ERRORS[code] || (data && data.message) || `خطای سرور (${res.status})`;
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

export function apiGet<T>(path: string): Promise<T> {
  return request<T>('GET', path);
}

export function apiPost<T>(path: string, body?: unknown): Promise<T> {
  return request<T>('POST', path, body);
}

export function apiPut<T>(path: string, body?: unknown): Promise<T> {
  return request<T>('PUT', path, body);
}

export function apiDelete<T>(path: string): Promise<T> {
  return request<T>('DELETE', path);
}

/** Normalize an API list response: accepts T[] or {items: T[]} */
export function asList<T>(data: any): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && Array.isArray(data.items)) return data.items as T[];
  return [];
}

export function faDate(d?: string | number | null): string {
  if (!d) return '—';
  try {
    const date = new Date(d);
    if (isNaN(date.getTime())) return String(d);
    return date.toLocaleDateString('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' });
  } catch {
    return String(d);
  }
}

export function faNum(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  return n.toLocaleString('fa-IR');
}
