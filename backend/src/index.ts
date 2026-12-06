// MoGap Worker entry point — API + admin panel assets + security headers.
import { Env, ApiError, loadServerKey, readEnvelope, writeEnvelope } from './crypto';
import { json, errJson, withSecurityHeaders, rateLimit, clientIp } from './util';
import { handleApp } from './app_routes';
import { handleAdmin } from './admin_routes';
import { handleStream } from './stream_routes';

function keysResponse(env: Env): Response {
  const { kid, pubJwk } = loadServerKey(env);
  return json({ kid, alg: 'ECDH-P256-AESGCM-256', pub: pubJwk });
}

async function handleAppEnvelope(env: Env, request: Request, ip: string): Promise<Response> {
  const urlPath = new URL(request.url).pathname;
  const isAuth = urlPath.startsWith('/v1/app/auth');
  const ok = await rateLimit(env, ip, isAuth ? 'auth' : 'app', isAuth ? 10 : 120);
  if (!ok) return errJson('rate_limited', 429);
  const ctx = await readEnvelope(env, request);
  try {
    const data = await handleApp(env, ctx.path, ctx.body);
    return await writeEnvelope(ctx.key, { ok: true, data, ts: Date.now() });
  } catch (e: any) {
    if (e instanceof ApiError) return await writeEnvelope(ctx.key, { ok: false, error: e.code });
    return await writeEnvelope(ctx.key, { ok: false, error: 'server_error' });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const url = new URL(request.url);
      const path = url.pathname;
      const ip = clientIp(request);

      if (path.startsWith('/v1/')) {
        let res: Response;
        if (path === '/v1/keys' && request.method === 'GET') {
          const ok = await rateLimit(env, ip, 'keys', 60);
          res = ok ? keysResponse(env) : errJson('rate_limited', 429);
        } else if (path.startsWith('/v1/admin/')) {
          const ok = await rateLimit(env, ip, 'admin', 120);
          res = ok ? await handleAdmin(env, request, url, ip) : errJson('rate_limited', 429);
        } else if (path.startsWith('/v1/stream/')) {
          res = await handleStream(env, request, url);
        } else if (path.startsWith('/v1/app/')) {
          res = await handleAppEnvelope(env, request, ip);
        } else {
          res = errJson('not_found', 404);
        }
        return withSecurityHeaders(res);
      }

      if (env.ASSETS) {
        const assetRes = await env.ASSETS.fetch(request);
        return withSecurityHeaders(assetRes);
      }
      return withSecurityHeaders(errJson('not_found', 404));
    } catch (e: any) {
      console.error('worker_error', e && (e.stack || e.message || String(e)));
      if (e instanceof ApiError) return withSecurityHeaders(errJson(e.code, e.status));
      return withSecurityHeaders(errJson('server_error', 500));
    }
  }
};
