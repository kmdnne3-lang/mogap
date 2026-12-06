// MoGap Stream endpoint: Range-capable proxy for R2 objects, redirect for external URLs.
import { Env, ApiError, verifyStreamToken } from './crypto';

function parseSources(raw: any): any[] {
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw || '[]') : (raw || []);
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

function parseRange(header: string | null, size: number): { offset: number; length: number; end: number } | null {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m) return null;
  let start = m[1] === '' ? NaN : parseInt(m[1], 10);
  let end = m[2] === '' ? NaN : parseInt(m[2], 10);
  if (isNaN(start) && isNaN(end)) return null;
  if (isNaN(start)) start = size - end; // suffix range
  if (isNaN(end)) end = size - 1;
  if (start > end || start >= size) return null;
  end = Math.min(end, size - 1);
  return { offset: start, length: end - start + 1, end };
}

export async function handleStream(env: Env, request: Request, url: URL): Promise<Response> {
  if (request.method !== 'GET') return new Response('method_not_allowed', { status: 405 });
  const m = /^\/v1\/stream\/(\d+)$/.exec(url.pathname);
  if (!m) return new Response('not_found', { status: 404 });
  const episodeId = parseInt(m[1], 10);
  const token = url.searchParams.get('t') || '';
  const epId = await verifyStreamToken(env, token);
  if (epId === null || epId !== episodeId) return new Response('bad_token', { status: 403 });

  const ep = await env.DB.prepare('SELECT * FROM episodes WHERE id=? AND published=1').bind(episodeId).first();
  if (!ep) return new Response('not_found', { status: 404 });
  const sources = parseSources(ep.sources);
  const src = sources.find((s: any) => s.r2key) || sources[0];
  if (!src) return new Response('no_source', { status: 404 });

  if (src.r2key) {
    if (!env.MEDIA) return new Response('r2_disabled', { status: 503 });
    const head = await env.MEDIA.head(src.r2key);
    if (!head) return new Response('not_found', { status: 404 });
    const size = head.size;
    const range = parseRange(request.headers.get('Range'), size);
    const obj = range
      ? await env.MEDIA.get(src.r2key, { range: { offset: range.offset, length: range.length } })
      : await env.MEDIA.get(src.r2key);
    if (!obj) return new Response('not_found', { status: 404 });
    const headers = new Headers();
    headers.set('Content-Type', 'video/mp4');
    headers.set('Accept-Ranges', 'bytes');
    headers.set('Cache-Control', 'private, max-age=0');
    if (range && obj.range) {
      headers.set('Content-Range', `bytes ${obj.range.offset}-${obj.range.offset + (obj.range.length ? obj.range.length - 1 : size - 1)}/${size}`);
      headers.set('Content-Length', String(obj.range.length || size));
      return new Response(obj.body, { status: 206, headers });
    }
    headers.set('Content-Length', String(size));
    return new Response(obj.body, { status: 200, headers });
  }

  if (src.url && /^https?:\/\//.test(String(src.url))) {
    return Response.redirect(String(src.url), 302);
  }
  return new Response('no_source', { status: 404 });
}
