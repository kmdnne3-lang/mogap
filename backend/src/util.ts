import { Env } from './crypto';

export function json(data: any, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  });
}

export function errJson(code: string, status = 400): Response {
  return json({ error: code }, status);
}

const CSP = "default-src 'self'; img-src 'self' data: https:; media-src 'self' blob: https:; " +
  "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; script-src 'self'; connect-src 'self' https://cdn.jsdelivr.net; " +
  "font-src 'self' https://cdn.jsdelivr.net; frame-ancestors 'none'; base-uri 'self'";

export function withSecurityHeaders(res: Response): Response {
  const h = new Headers(res.headers);
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('X-Frame-Options', 'DENY');
  h.set('Referrer-Policy', 'no-referrer');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  h.set('Content-Security-Policy', CSP);
  if (new URL(res.url || 'https://x.dev').protocol === 'https:' || true) {
    h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  const out = new Response(res.body, { status: res.status, headers: h });
  return out;
}

export async function rateLimit(env: Env, ip: string, scope: string, limit: number, windowSec = 60): Promise<boolean> {
  const key = `rl:${scope}:${ip}`;
  try {
    const cur = parseInt((await env.RATE.get(key)) || '0', 10);
    if (cur >= limit) return false;
    await env.RATE.put(key, String(cur + 1), { expirationTtl: windowSec });
    return true;
  } catch {
    return true; // KV hiccup: fail open rather than block legitimate traffic
  }
}

export async function kvCounter(env: Env, key: string, max: number, ttl: number): Promise<boolean> {
  try {
    const cur = parseInt((await env.RATE.get(key)) || '0', 10);
    if (cur >= max) return false;
    await env.RATE.put(key, String(cur + 1), { expirationTtl: ttl });
    return true;
  } catch {
    return true;
  }
}

export async function kvReset(env: Env, key: string): Promise<void> {
  try { await env.RATE.delete(key); } catch { /* ignore */ }
}

export function clientIp(request: Request): string {
  return request.headers.get('CF-Connecting-IP') || 'unknown';
}

export async function readJson(request: Request): Promise<any> {
  try { return await request.json(); } catch { return {}; }
}

export function intOr(v: any, d = 0): number {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : d;
}

export function strOr(v: any, d = ''): string {
  if (v === null || v === undefined) return d;
  return String(v).slice(0, 20000);
}

export function isValidEmail(email: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && email.length <= 254;
}

export async function logAudit(env: Env, adminId: number | null, action: string, detail: string): Promise<void> {
  try {
    await env.DB.prepare('INSERT INTO audit (admin_id, action, detail, created_at) VALUES (?,?,?,?)')
      .bind(adminId, action, strOr(detail, ''), Date.now()).run();
  } catch { /* non-fatal */ }
}
