// MoGap ADMIN routes: plain JSON + Bearer JWT, full CRUD, uploads, audit.
import { Env, ApiError, signJwt, pbkdf2Hash, pbkdf2Verify, verifyJwt } from './crypto';
import { json, errJson, readJson, intOr, strOr, logAudit, kvCounter, kvReset, isValidEmail } from './util';

const ADMIN_TTL = 8 * 3600;

async function requireAdmin(env: Env, request: Request): Promise<any> {
  const auth = request.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const payload = await verifyJwt(env, token);
  if (!payload || payload.role !== 'admin') throw new ApiError('unauthorized', 401);
  return payload;
}

function titleFields(data: any): any {
  const num = (v: any) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
  return {
    type: strOr(data.type) === 'series' ? 'series' : 'movie',
    name: strOr(data.name).trim().slice(0, 300),
    name_en: strOr(data.nameEn).trim().slice(0, 300),
    year: Math.trunc(num(data.year)),
    imdb: num(data.imdb),
    rating: num(data.rating),
    genres: strOr(data.genres).slice(0, 500),
    poster: strOr(data.poster).slice(0, 2000),
    backdrop: strOr(data.backdrop).slice(0, 2000),
    description: strOr(data.description).slice(0, 20000),
    category_id: intOr(data.categoryId, 0) || null,
    featured: (data.featured === true || intOr(data.featured, 0) === 1) ? 1 : 0,
    published: (data.published === undefined || data.published === true || intOr(data.published, 1) === 1) ? 1 : 0
  };
}

function episodeFields(data: any): any {
  const num = (v: any) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
  let sources = '[]';
  if (Array.isArray(data.sources)) sources = JSON.stringify(data.sources.map((s: any) => ({
    quality: strOr(s && s.quality), url: strOr(s && s.url), r2key: strOr(s && s.r2key)
  })));
  else if (typeof data.sources === 'string' && data.sources.trim().startsWith('[')) sources = data.sources;
  return {
    title_id: intOr(data.titleId, 0),
    season_id: data.seasonId ? intOr(data.seasonId, 0) : null,
    number: Math.max(1, intOr(data.number, 1)),
    name: strOr(data.name).slice(0, 300),
    duration_min: Math.trunc(num(data.durationMin)),
    subtitle: strOr(data.subtitle).slice(0, 2000),
    size_mb: num(data.sizeMb),
    sources,
    published: (data.published === undefined || data.published === true || intOr(data.published, 1) === 1) ? 1 : 0
  };
}

async function getRow(env: Env, table: string, id: number): Promise<any> {
  return env.DB.prepare(`SELECT * FROM ${table} WHERE id=?`).bind(id).first();
}

export async function handleAdmin(env: Env, request: Request, url: URL, ip: string): Promise<Response> {
  const path = url.pathname;
  const method = request.method;
  const now = Date.now();

  try {
    // ---------- login (no auth) ----------
    if (path === '/v1/admin/login' && method === 'POST') {
      const body = await readJson(request);
      const username = strOr(body.username).trim().toLowerCase();
      const password = strOr(body.password);
      const lockKey = `lock:admin:${username}:${ip}`;
      const locked = await env.RATE.get(lockKey);
      if (locked) return errJson('account_locked', 429);
      if (!username || !password) return errJson('bad_credentials', 401);
      const admin = await env.DB.prepare('SELECT * FROM admins WHERE username=?').bind(username).first();
      const ok = admin ? await pbkdf2Verify(password, admin.pass_hash) : false;
      if (!ok) {
        const allowed = await kvCounter(env, `fl:admin:${username}:${ip}`, 5, 600);
        if (!allowed) await env.RATE.put(lockKey, '1', { expirationTtl: 600 });
        return errJson('bad_credentials', 401);
      }
      await kvReset(env, `fl:admin:${username}:${ip}`);
      await env.DB.prepare('UPDATE admins SET last_login=? WHERE id=?').bind(now, admin.id).run();
      await logAudit(env, admin.id, 'login', `ip=${ip}`);
      const token = await signJwt(env, { sub: admin.id, username, role: 'admin' }, ADMIN_TTL);
      return json({ token, username });
    }

    const admin = await requireAdmin(env, request);
    const adminId = admin.sub;
    const seg = path.replace(/^\/v1\/admin\/?/, '').split('/').filter(Boolean);

    // ---------- stats ----------
    if (path === '/v1/admin/stats' && method === 'GET') {
      const c = async (sql: string) => { const r = await env.DB.prepare(sql).first(); return r ? r.n : 0; };
      const users = await c('SELECT COUNT(*) AS n FROM users');
      const movies = await c("SELECT COUNT(*) AS n FROM titles WHERE type='movie'");
      const series = await c("SELECT COUNT(*) AS n FROM titles WHERE type='series'");
      const episodes = await c('SELECT COUNT(*) AS n FROM episodes');
      const views = await c('SELECT COALESCE(SUM(views),0) AS n FROM titles');
      const top = (await env.DB.prepare('SELECT id,name,views FROM titles ORDER BY views DESC LIMIT 10').all()).results;
      return json({ users, movies, series, episodes, views, top });
    }

    // ---------- titles ----------
    if (seg[0] === 'titles' && (seg.length === 1 || seg.length === 2)) {
      if (method === 'GET' && seg.length === 1) {
        const rows = (await env.DB.prepare('SELECT * FROM titles ORDER BY id DESC LIMIT 500').all()).results;
        return json(rows);
      }
      if (method === 'POST' && seg.length === 1) {
        const body = await readJson(request);
        const f = titleFields(body);
        if (!f.name) return errJson('name_required');
        const r = await env.DB.prepare(
          'INSERT INTO titles (type,name,name_en,year,imdb,rating,genres,poster,backdrop,description,category_id,featured,published,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
        ).bind(f.type, f.name, f.name_en, f.year, f.imdb, f.rating, f.genres, f.poster, f.backdrop, f.description, f.category_id, f.featured, f.published, now, now).run();
        await logAudit(env, adminId, 'title_create', f.name);
        return json(await getRow(env, 'titles', r.meta.last_row_id));
      }
      if (method === 'PUT' && seg.length === 2) {
        const id = intOr(seg[1]);
        const body = await readJson(request);
        const f = titleFields(body);
        await env.DB.prepare(
          'UPDATE titles SET type=?,name=?,name_en=?,year=?,imdb=?,rating=?,genres=?,poster=?,backdrop=?,description=?,category_id=?,featured=?,published=?,updated_at=? WHERE id=?'
        ).bind(f.type, f.name, f.name_en, f.year, f.imdb, f.rating, f.genres, f.poster, f.backdrop, f.description, f.category_id, f.featured, f.published, now, id).run();
        await logAudit(env, adminId, 'title_update', `id=${id}`);
        return json(await getRow(env, 'titles', id));
      }
      if (method === 'DELETE' && seg.length === 2) {
        const id = intOr(seg[1]);
        await env.DB.batch([
          env.DB.prepare('DELETE FROM titles WHERE id=?').bind(id),
          env.DB.prepare('DELETE FROM episodes WHERE title_id=?').bind(id),
          env.DB.prepare('DELETE FROM seasons WHERE title_id=?').bind(id),
          env.DB.prepare('DELETE FROM banners WHERE title_id=?').bind(id)
        ]);
        await logAudit(env, adminId, 'title_delete', `id=${id}`);
        return json({ ok: true });
      }
    }

    // ---------- seasons ----------
    if (seg[0] === 'seasons' && (seg.length === 1 || seg.length === 2)) {
      if (method === 'GET' && seg.length === 1) {
        const titleId = intOr(url.searchParams.get('titleId'), 0);
        const rows = titleId
          ? (await env.DB.prepare('SELECT * FROM seasons WHERE title_id=? ORDER BY number').bind(titleId).all()).results
          : [];
        return json(rows);
      }
      if (method === 'POST' && seg.length === 1) {
        const body = await readJson(request);
        const r = await env.DB.prepare('INSERT INTO seasons (title_id,number,name) VALUES (?,?,?)')
          .bind(intOr(body.titleId), Math.max(1, intOr(body.number, 1)), strOr(body.name)).run();
        await logAudit(env, adminId, 'season_create', `title=${intOr(body.titleId)}`);
        return json(await getRow(env, 'seasons', r.meta.last_row_id));
      }
      if (method === 'PUT' && seg.length === 2) {
        const body = await readJson(request);
        await env.DB.prepare('UPDATE seasons SET number=?,name=? WHERE id=?')
          .bind(Math.max(1, intOr(body.number, 1)), strOr(body.name), intOr(seg[1])).run();
        return json(await getRow(env, 'seasons', intOr(seg[1])));
      }
      if (method === 'DELETE' && seg.length === 2) {
        const id = intOr(seg[1]);
        await env.DB.batch([
          env.DB.prepare('DELETE FROM seasons WHERE id=?').bind(id),
          env.DB.prepare('UPDATE episodes SET season_id=NULL WHERE season_id=?').bind(id)
        ]);
        await logAudit(env, adminId, 'season_delete', `id=${id}`);
        return json({ ok: true });
      }
    }

    // ---------- episodes ----------
    if (seg[0] === 'episodes' && (seg.length === 1 || seg.length === 2)) {
      if (method === 'GET' && seg.length === 1) {
        const titleId = intOr(url.searchParams.get('titleId'), 0);
        if (!titleId) return errJson('titleId_required');
        const rows = (await env.DB.prepare('SELECT * FROM episodes WHERE title_id=? ORDER BY (season_id IS NULL) DESC, season_id, number').bind(titleId).all()).results;
        return json(rows);
      }
      if (method === 'POST' && seg.length === 1) {
        const body = await readJson(request);
        const f = episodeFields(body);
        if (!f.title_id) return errJson('titleId_required');
        const r = await env.DB.prepare(
          'INSERT INTO episodes (title_id,season_id,number,name,duration_min,subtitle,size_mb,sources,published,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)'
        ).bind(f.title_id, f.season_id, f.number, f.name, f.duration_min, f.subtitle, f.size_mb, f.sources, f.published, now).run();
        await logAudit(env, adminId, 'episode_create', `title=${f.title_id} ep=${f.number}`);
        return json(await getRow(env, 'episodes', r.meta.last_row_id));
      }
      if (method === 'PUT' && seg.length === 2) {
        const id = intOr(seg[1]);
        const body = await readJson(request);
        const f = episodeFields(body);
        await env.DB.prepare(
          'UPDATE episodes SET season_id=?,number=?,name=?,duration_min=?,subtitle=?,size_mb=?,sources=?,published=? WHERE id=?'
        ).bind(f.season_id, f.number, f.name, f.duration_min, f.subtitle, f.size_mb, f.sources, f.published, id).run();
        await logAudit(env, adminId, 'episode_update', `id=${id}`);
        return json(await getRow(env, 'episodes', id));
      }
      if (method === 'DELETE' && seg.length === 2) {
        await env.DB.prepare('DELETE FROM episodes WHERE id=?').bind(intOr(seg[1])).run();
        await logAudit(env, adminId, 'episode_delete', `id=${seg[1]}`);
        return json({ ok: true });
      }
    }

    // ---------- categories ----------
    if (seg[0] === 'categories' && (seg.length === 1 || seg.length === 2)) {
      if (method === 'GET' && seg.length === 1) {
        return json((await env.DB.prepare('SELECT * FROM categories ORDER BY sort, id').all()).results);
      }
      if (method === 'POST' && seg.length === 1) {
        const body = await readJson(request);
        const name = strOr(body.name).trim();
        const slug = strOr(body.slug).trim() || name.toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]+/g, '-');
        if (!name) return errJson('name_required');
        const r = await env.DB.prepare('INSERT INTO categories (name,slug,sort) VALUES (?,?,?)')
          .bind(name, slug, intOr(body.sort, 0)).run();
        await logAudit(env, adminId, 'category_create', name);
        return json(await getRow(env, 'categories', r.meta.last_row_id));
      }
      if (method === 'PUT' && seg.length === 2) {
        const body = await readJson(request);
        await env.DB.prepare('UPDATE categories SET name=?,slug=?,sort=? WHERE id=?')
          .bind(strOr(body.name), strOr(body.slug), intOr(body.sort, 0), intOr(seg[1])).run();
        return json(await getRow(env, 'categories', intOr(seg[1])));
      }
      if (method === 'DELETE' && seg.length === 2) {
        await env.DB.prepare('DELETE FROM categories WHERE id=?').bind(intOr(seg[1])).run();
        await logAudit(env, adminId, 'category_delete', `id=${seg[1]}`);
        return json({ ok: true });
      }
    }

    // ---------- banners ----------
    if (seg[0] === 'banners' && (seg.length === 1 || seg.length === 2)) {
      if (method === 'GET' && seg.length === 1) {
        return json((await env.DB.prepare('SELECT * FROM banners ORDER BY sort, id').all()).results);
      }
      if (method === 'POST' && seg.length === 1) {
        const body = await readJson(request);
        const r = await env.DB.prepare('INSERT INTO banners (title_id,image,sort,active) VALUES (?,?,?,?)')
          .bind(intOr(body.titleId), strOr(body.image), intOr(body.sort, 0), (body.active === undefined || body.active === true) ? 1 : 0).run();
        await logAudit(env, adminId, 'banner_create', `title=${intOr(body.titleId)}`);
        return json(await getRow(env, 'banners', r.meta.last_row_id));
      }
      if (method === 'PUT' && seg.length === 2) {
        const body = await readJson(request);
        await env.DB.prepare('UPDATE banners SET title_id=?,image=?,sort=?,active=? WHERE id=?')
          .bind(intOr(body.titleId), strOr(body.image), intOr(body.sort, 0), (body.active === undefined || body.active === true) ? 1 : 0, intOr(seg[1])).run();
        return json(await getRow(env, 'banners', intOr(seg[1])));
      }
      if (method === 'DELETE' && seg.length === 2) {
        await env.DB.prepare('DELETE FROM banners WHERE id=?').bind(intOr(seg[1])).run();
        await logAudit(env, adminId, 'banner_delete', `id=${seg[1]}`);
        return json({ ok: true });
      }
    }

    // ---------- users ----------
    if (seg[0] === 'users') {
      if (method === 'GET' && seg.length === 1) {
        const q = strOr(url.searchParams.get('q')).trim();
        const rows = q
          ? (await env.DB.prepare('SELECT id,email,name,banned,created_at,last_login FROM users WHERE email LIKE ? OR name LIKE ? ORDER BY id DESC LIMIT 100').bind(`%${q}%`, `%${q}%`).all()).results
          : (await env.DB.prepare('SELECT id,email,name,banned,created_at,last_login FROM users ORDER BY id DESC LIMIT 100').all()).results;
        return json(rows);
      }
      if (method === 'POST' && seg.length === 3 && (seg[2] === 'ban' || seg[2] === 'unban')) {
        const id = intOr(seg[1]);
        const banned = seg[2] === 'ban' ? 1 : 0;
        await env.DB.prepare('UPDATE users SET banned=? WHERE id=?').bind(banned, id).run();
        await logAudit(env, adminId, banned ? 'user_ban' : 'user_unban', `id=${id}`);
        return json({ ok: true, banned });
      }
    }

    // ---------- settings ----------
    if (seg[0] === 'settings' && seg.length === 1 && (method === 'GET' || method === 'PUT')) {
      if (method === 'GET') {
        const rows = (await env.DB.prepare('SELECT key,value FROM settings').all()).results;
        const out: any = {};
        for (const r of rows) out[r.key] = r.value;
        return json(out);
      }
      const body = await readJson(request);
      const stmts = Object.keys(body || {}).slice(0, 50).map((k: string) =>
        env.DB.prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
          .bind(String(k).slice(0, 100), strOr(body[k])));
      if (stmts.length) await env.DB.batch(stmts);
      await logAudit(env, adminId, 'settings_update', Object.keys(body || {}).join(','));
      const rows = (await env.DB.prepare('SELECT key,value FROM settings').all()).results;
      const out: any = {};
      for (const r of rows) out[r.key] = r.value;
      return json(out);
    }

    // ---------- audit ----------
    if (seg[0] === 'audit' && seg.length === 1 && method === 'GET') {
      const rows = (await env.DB.prepare(
        'SELECT a.id, a.action, a.detail, a.created_at, COALESCE(u.username, "?") AS admin FROM audit a LEFT JOIN admins u ON u.id=a.admin_id ORDER BY a.id DESC LIMIT 200'
      ).all()).results;
      return json(rows);
    }

    // ---------- change password ----------
    if (seg[0] === 'password' && seg.length === 1 && method === 'POST') {
      const body = await readJson(request);
      const oldP = strOr(body.old);
      const newP = strOr(body.new);
      if (newP.length < 8) return errJson('weak_password');
      const admin = await getRow(env, 'admins', adminId);
      if (!admin || !(await pbkdf2Verify(oldP, admin.pass_hash))) return errJson('bad_credentials', 401);
      await env.DB.prepare('UPDATE admins SET pass_hash=? WHERE id=?').bind(await pbkdf2Hash(newP), adminId).run();
      await logAudit(env, adminId, 'password_change', '');
      return json({ ok: true });
    }

    // ---------- uploads (R2) ----------
    if (seg[0] === 'upload') {
      if (!env.MEDIA) return errJson('r2_disabled', 501);
      if (method === 'POST' && seg[1] === 'init' && seg.length === 2) {
        const body = await readJson(request);
        const name = strOr(body.name).replace(/[^\w.\-\u0600-\u06FF]/g, '_').slice(0, 200);
        const parts = Math.min(10000, Math.max(1, intOr(body.parts, 1)));
        const key = `media/${Date.now()}-${Math.random().toString(36).slice(2, 10)}/${name}`;
        const mpu = await env.MEDIA.createMultipartUpload(key, { httpMetadata: { contentType: strOr(body.contentType) || 'video/mp4' } });
        await env.RATE.put(`up:${mpu.uploadId}`, JSON.stringify({ key, name, contentType: strOr(body.contentType) || 'video/mp4', totalParts: parts }), { expirationTtl: 86400 });
        await logAudit(env, adminId, 'upload_init', name);
        return json({ uploadId: mpu.uploadId, key });
      }
      if (method === 'PUT' && seg.length === 3) {
        const uploadId = seg[1];
        const n = intOr(seg[2], 0);
        if (!n || n > 10000) return errJson('bad_part');
        const metaRaw = await env.RATE.get(`up:${uploadId}`);
        if (!metaRaw) return errJson('upload_not_found', 404);
        const meta = JSON.parse(metaRaw);
        const buf = await request.arrayBuffer();
        if (buf.byteLength === 0) return errJson('empty_part');
        const part = await env.MEDIA.uploadPart(meta.key, { partNumber: n, body: new Uint8Array(buf) });
        return json({ etag: part.etag, n });
      }
      if (method === 'POST' && seg.length === 3 && seg[2] === 'complete') {
        const uploadId = seg[1];
        const body = await readJson(request);
        const metaRaw = await env.RATE.get(`up:${uploadId}`);
        if (!metaRaw) return errJson('upload_not_found', 404);
        const meta = JSON.parse(metaRaw);
        const parts = (body.parts || []).map((p: any) => ({ partNumber: intOr(p.n ?? p.partNumber, 0), etag: strOr(p.etag) }))
          .filter((p: any) => p.partNumber > 0 && p.etag).sort((a: any, b: any) => a.partNumber - b.partNumber);
        if (!parts.length) return errJson('no_parts');
        const obj = await env.MEDIA.completeMultipartUpload(meta.key, parts);
        await env.RATE.delete(`up:${uploadId}`);
        await logAudit(env, adminId, 'upload_complete', `${meta.name} size=${obj ? obj.size : '?'}`);
        return json({ key: meta.key, size: obj ? obj.size : 0 });
      }
    }

    return errJson('not_found', 404);
  } catch (e: any) {
    console.error('admin_error', e && (e.stack || e.message || String(e)));
    if (e instanceof ApiError) return errJson(e.code, e.status);
    return errJson('server_error', 500);
  }
}
