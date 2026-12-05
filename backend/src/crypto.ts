// MoGap crypto core: envelope E2E encryption, PBKDF2, JWT, stream tokens.
// All primitives use Web Crypto. No external dependencies.

const enc = new TextEncoder();
const dec = new TextDecoder();

export interface Env {
  DB: any;
  RATE: any;
  MEDIA?: any;
  ASSETS?: any;
  ECDH_SERVER_KEY: string;
  JWT_SECRET: string;
  STREAM_SECRET: string;
}

export class ApiError extends Error {
  code: string;
  status: number;
  constructor(code: string, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

// ---------- base64 ----------
export function b64uFromBytes(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function bytesFromB64u(s: string): Uint8Array {
  s = String(s).replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function stdB64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  let diff = ab.length ^ bb.length;
  const n = Math.max(ab.length, bb.length);
  for (let i = 0; i < n; i++) diff |= (ab[i] || 0) ^ (bb[i] || 0);
  return diff === 0;
}

// ---------- envelope (E2E) ----------
interface ServerKey { kid: string; privJwk: JsonWebKey; pubJwk: JsonWebKey }

export function loadServerKey(env: Env): ServerKey {
  const raw = JSON.parse(env.ECDH_SERVER_KEY);
  const kid = String(raw.kid || 'k1');
  const privJwk = { kty: 'EC', crv: 'P-256', x: raw.x, y: raw.y, d: raw.d, ext: true } as JsonWebKey;
  const pubJwk = { kty: 'EC', crv: 'P-256', x: raw.x, y: raw.y } as JsonWebKey;
  return { kid, privJwk, pubJwk };
}

function normalizeEpk(epk: any): JsonWebKey {
  if (!epk || typeof epk !== 'object' || !epk.x || !epk.y) throw new ApiError('bad_envelope');
  return { kty: 'EC', crv: 'P-256', ext: true, x: epk.x, y: epk.y } as JsonWebKey;
}

async function deriveKey(privJwk: JsonWebKey, epk: JsonWebKey): Promise<CryptoKey> {
  const priv = await crypto.subtle.importKey('jwk', privJwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  const pub = await crypto.subtle.importKey('jwk', epk, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256));
  const base = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveBits']);
  const aesRaw = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: enc.encode('mogap-v1-envelope'), info: enc.encode('aes-256-gcm') },
    base, 256
  );
  return crypto.subtle.importKey('raw', aesRaw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export interface EnvelopeCtx { key: CryptoKey; path: string; body: any }

export async function readEnvelope(env: Env, request: Request): Promise<EnvelopeCtx> {
  let wire: any;
  try { wire = await request.json(); } catch { throw new ApiError('bad_envelope'); }
  const { epk, iv, ct } = wire || {};
  if (!epk || !iv || !ct) throw new ApiError('bad_envelope');
  const { privJwk } = loadServerKey(env);
  const key = await deriveKey(privJwk, normalizeEpk(epk));
  let plain: Uint8Array;
  try {
    plain = new Uint8Array(await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytesFromB64u(iv) }, key, bytesFromB64u(ct)));
  } catch { throw new ApiError('bad_envelope'); }
  let obj: any;
  try { obj = JSON.parse(dec.decode(plain)); } catch { throw new ApiError('bad_envelope'); }
  const now = Date.now();
  if (!obj || typeof obj.ts !== 'number' || Math.abs(now - obj.ts) > 120000) throw new ApiError('stale_request');
  if (!obj.nonce || typeof obj.nonce !== 'string' || obj.nonce.length > 64) throw new ApiError('bad_envelope');
  const nk = 'nonce:' + obj.nonce;
  const seen = await env.RATE.get(nk);
  if (seen) throw new ApiError('replay', 401);
  try { await env.RATE.put(nk, '1', { expirationTtl: 120 }); } catch { /* best effort */ }
  return { key, path: typeof obj.path === 'string' ? obj.path : new URL(request.url).pathname, body: obj.body ?? {} };
}

export async function writeEnvelope(key: CryptoKey, payload: any): Promise<Response> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const pt = enc.encode(JSON.stringify(payload));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, pt));
  return new Response(JSON.stringify({ iv: b64uFromBytes(iv), ct: b64uFromBytes(ct) }),
    { headers: { 'Content-Type': 'application/json' } });
}

// ---------- PBKDF2 ----------
export async function pbkdf2Hash(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iters = 100000;
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iters }, base, 256));
  return `pbkdf2$${iters}$${stdB64(salt)}$${stdB64(bits)}`;
}

export async function pbkdf2Verify(password: string, stored: string): Promise<boolean> {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iters = parseInt(parts[1], 10);
  if (!iters || iters > 500000) return false;
  const saltBin = atob(parts[2]);
  const salt = new Uint8Array(saltBin.length);
  for (let i = 0; i < saltBin.length; i++) salt[i] = saltBin.charCodeAt(i);
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iters }, base, 256));
  let bin = '';
  for (let i = 0; i < bits.length; i++) bin += String.fromCharCode(bits[i]);
  return timingSafeEqualStr(btoa(bin), parts[3]);
}

// ---------- JWT (HS256) ----------
async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function signJwt(env: Env, payload: any, ttlSec: number): Promise<string> {
  const header = b64uFromBytes(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const body = { ...payload, exp: Math.floor(Date.now() / 1000) + ttlSec };
  const bodyB = b64uFromBytes(enc.encode(JSON.stringify(body)));
  const k = await hmacKey(env.JWT_SECRET);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(`${header}.${bodyB}`)));
  return `${header}.${bodyB}.${b64uFromBytes(mac)}`;
}

export async function verifyJwt(env: Env, token: string): Promise<any | null> {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const k = await hmacKey(env.JWT_SECRET);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(`${parts[0]}.${parts[1]}`)));
  if (!timingSafeEqualStr(b64uFromBytes(mac), parts[2])) return null;
  let payload: any;
  try { payload = JSON.parse(dec.decode(bytesFromB64u(parts[1]))); } catch { return null; }
  if (!payload || typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) return null;
  return payload;
}

// ---------- stream token ----------
async function streamKey(env: Env): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', enc.encode(env.STREAM_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function makeStreamToken(env: Env, episodeId: number, ttlSec = 21600): Promise<{ t: string; exp: number }> {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const raw = `${episodeId}.${exp}`;
  const k = await streamKey(env);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(raw)));
  return { t: `${b64uFromBytes(enc.encode(raw))}.${b64uFromBytes(mac)}`, exp };
}

export async function verifyStreamToken(env: Env, token: string): Promise<number | null> {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  let raw: string;
  try { raw = dec.decode(bytesFromB64u(parts[0])); } catch { return null; }
  const k = await streamKey(env);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(raw)));
  if (!timingSafeEqualStr(b64uFromBytes(mac), parts[1])) return null;
  const seg = raw.split('.');
  if (seg.length !== 2) return null;
  const episodeId = parseInt(seg[0], 10);
  const exp = parseInt(seg[1], 10);
  if (!episodeId || !exp || exp < Math.floor(Date.now() / 1000)) return null;
  return episodeId;
}

// ---------- ECDH keypair generation helper (CLI) ----------
export function randomHex(n: number): string {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(b).map(x => x.toString(16).padStart(2, '0')).join('');
}
