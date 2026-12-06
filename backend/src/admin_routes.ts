// MoGap ADMIN routes: plain JSON + Bearer JWT, full CRUD, uploads, audit.
import { Env, ApiError, signJwt, pbkdf2Hash, pbkdf2Verify, verifyJwt } from './crypto';
import { json, errJson, readJson, intOr, strOr, logAudit, isValidEmail } from './util';
import { extractFromUrl, crawlSite, Extracted } from './extract';

const ADMIN_TTL = 30 * 24 * 3600; // 30 روز — بدون خروج خودکار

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
    published: (data.published === undefined || data.published === true || intOr(data.published, 1) === 1) ? 1 : 0,
    country: strOr(data.country).slice(0, 100),
    director: strOr(data.director).slice(0, 300),
    actors: strOr(data.actors).slice(0, 3000),
    age_rating: strOr(data.ageRating).slice(0, 30),
    duration_min: Math.trunc(num(data.durationMin)),
    trailer: strOr(data.trailer).slice(0, 2000),
    subtitles: strOr(data.subtitles).slice(0, 2000),
    editor_pick: (data.editorPick === true || intOr(data.editorPick, 0) === 1) ? 1 : 0,
    sort_order: Math.trunc(num(data.sortOrder))
  };
}

/** snake_case DB row -> camelCase panel object */
function titleOut(r: any): any {
  if (!r) return r;
  return {
    id: r.id, type: r.type, name: r.name, nameEn: r.name_en || '',
    year: r.year || 0, imdb: r.imdb || 0, rating: r.rating || 0,
    genres: r.genres || '', poster: r.poster || '', backdrop: r.backdrop || '',
    description: r.description || '', categoryId: r.category_id ?? null,
    categoryName: r.category_name || '', featured: r.featured || 0,
    published: r.published === undefined ? 1 : r.published, views: r.views || 0,
    downloads: r.downloads || 0, country: r.country || '',
    director: r.director || '', actors: r.actors || '',
    ageRating: r.age_rating || '', durationMin: r.duration_min || 0,
    trailer: r.trailer || '', subtitles: r.subtitles || '',
    editorPick: r.editor_pick || 0, sortOrder: r.sort_order || 0,
    createdAt: r.created_at, updatedAt: r.updated_at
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
    image: strOr(data.image).slice(0, 2000),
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
      if (!username || !password) return errJson('bad_credentials', 401);
      const admin = await env.DB.prepare('SELECT * FROM admins WHERE username=?').bind(username).first();
      const ok = admin ? await pbkdf2Verify(password, admin.pass_hash) : false;
      if (!ok) return errJson('bad_credentials', 401);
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
      const downloads = await c('SELECT COALESCE(SUM(downloads),0) AS n FROM titles');
      const vips = ((await env.DB.prepare('SELECT COUNT(*) AS n FROM subscriptions WHERE active=1 AND expires_at>?').bind(now).first()) as any).n || 0;
      const today = new Date(now + 3.5 * 3600 * 1000); // Tehran offset approx for day bucket
      const todayStr = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())).toISOString().slice(0, 10);
      const viewsToday = await c(`SELECT views AS n FROM view_stats WHERE day='${todayStr.replace("'", "")}'`);
      const daily = (await env.DB.prepare(
        "SELECT day, views, downloads FROM view_stats ORDER BY day DESC LIMIT 30"
      ).all()).results.reverse();
      const monthly = (await env.DB.prepare(
        "SELECT substr(day,1,7) AS month, SUM(views) AS views, SUM(downloads) AS downloads FROM view_stats GROUP BY substr(day,1,7) ORDER BY month DESC LIMIT 12"
      ).all()).results.reverse();
      const top = (await env.DB.prepare('SELECT id,name,views,downloads FROM titles ORDER BY views DESC LIMIT 10').all()).results;
      const recentTitles = (await env.DB.prepare('SELECT id,name,type,poster,created_at FROM titles ORDER BY id DESC LIMIT 8').all()).results;
      const recentUsers = (await env.DB.prepare('SELECT id,email,name,created_at FROM users ORDER BY id DESC LIMIT 8').all()).results;
      return json({
        users, movies, series, episodes, views, downloads, vips, viewsToday,
        daily: daily.map((d: any) => ({ day: d.day, views: d.views || 0, downloads: d.downloads || 0 })),
        monthly: monthly.map((m: any) => ({ month: m.month, views: m.views || 0, downloads: m.downloads || 0 })),
        top: top.map((t: any) => ({ id: t.id, name: t.name, views: t.views || 0, downloads: t.downloads || 0 })),
        recentTitles, recentUsers
      });
    }

    // ---------- titles ----------
    if (seg[0] === 'titles' && (seg.length === 1 || seg.length === 2)) {
      if (method === 'GET' && seg.length === 1) {
        const rows = (await env.DB.prepare(
          'SELECT t.*, c.name AS category_name FROM titles t LEFT JOIN categories c ON c.id=t.category_id ORDER BY t.id DESC LIMIT 500'
        ).all()).results;
        return json(rows.map(titleOut));
      }
      if (method === 'POST' && seg.length === 1) {
        const body = await readJson(request);
        const f = titleFields(body);
        if (!f.name) return errJson('name_required');
        const r = await env.DB.prepare(
          'INSERT INTO titles (type,name,name_en,year,imdb,rating,genres,poster,backdrop,description,category_id,featured,published,country,director,actors,age_rating,duration_min,trailer,subtitles,editor_pick,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
        ).bind(f.type, f.name, f.name_en, f.year, f.imdb, f.rating, f.genres, f.poster, f.backdrop, f.description, f.category_id, f.featured, f.published, f.country, f.director, f.actors, f.age_rating, f.duration_min, f.trailer, f.subtitles, f.editor_pick, f.sort_order, now, now).run();
        await logAudit(env, adminId, 'title_create', f.name);
        const row = await getRow(env, 'titles', r.meta.last_row_id);
        return json(titleOut(row));
      }
      if (method === 'PUT' && seg.length === 2) {
        const id = intOr(seg[1]);
        const body = await readJson(request);
        const f = titleFields(body);
        await env.DB.prepare(
          'UPDATE titles SET type=?,name=?,name_en=?,year=?,imdb=?,rating=?,genres=?,poster=?,backdrop=?,description=?,category_id=?,featured=?,published=?,country=?,director=?,actors=?,age_rating=?,duration_min=?,trailer=?,subtitles=?,editor_pick=?,sort_order=?,updated_at=? WHERE id=?'
        ).bind(f.type, f.name, f.name_en, f.year, f.imdb, f.rating, f.genres, f.poster, f.backdrop, f.description, f.category_id, f.featured, f.published, f.country, f.director, f.actors, f.age_rating, f.duration_min, f.trailer, f.subtitles, f.editor_pick, f.sort_order, now, id).run();
        await logAudit(env, adminId, 'title_update', `id=${id}`);
        return json(titleOut(await getRow(env, 'titles', id)));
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
          'INSERT INTO episodes (title_id,season_id,number,name,duration_min,subtitle,size_mb,sources,image,published,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)'
        ).bind(f.title_id, f.season_id, f.number, f.name, f.duration_min, f.subtitle, f.size_mb, f.sources, f.image, f.published, now).run();
        await logAudit(env, adminId, 'episode_create', `title=${f.title_id} ep=${f.number}`);
        return json(await getRow(env, 'episodes', r.meta.last_row_id));
      }
      if (method === 'PUT' && seg.length === 2) {
        const id = intOr(seg[1]);
        const body = await readJson(request);
        const f = episodeFields(body);
        await env.DB.prepare(
          'UPDATE episodes SET season_id=?,number=?,name=?,duration_min=?,subtitle=?,size_mb=?,sources=?,image=?,published=? WHERE id=?'
        ).bind(f.season_id, f.number, f.name, f.duration_min, f.subtitle, f.size_mb, f.sources, f.image, f.published, id).run();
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
        const nowMs = Date.now();
        const base =
          'SELECT u.id, u.email, u.name, u.banned, u.created_at, u.last_login, u.role,' +
          ' (SELECT COALESCE(MAX(s.expires_at),0) FROM subscriptions s WHERE s.user_id=u.id AND s.active=1 AND s.expires_at>?' +
          ') AS vip_until FROM users u';
        const rows = q
          ? (await env.DB.prepare(base + ' WHERE u.email LIKE ? OR u.name LIKE ? ORDER BY u.id DESC LIMIT 100').bind(nowMs, `%${q}%`, `%${q}%`).all()).results
          : (await env.DB.prepare(base + ' ORDER BY u.id DESC LIMIT 100').bind(nowMs).all()).results;
        return json(rows);
      }
      if (method === 'POST' && seg.length === 3 && (seg[2] === 'ban' || seg[2] === 'unban')) {
        const id = intOr(seg[1]);
        const banned = seg[2] === 'ban' ? 1 : 0;
        await env.DB.prepare('UPDATE users SET banned=? WHERE id=?').bind(banned, id).run();
        await logAudit(env, adminId, banned ? 'user_ban' : 'user_unban', `id=${id}`);
        return json({ ok: true, banned });
      }
      if (method === 'DELETE' && seg.length === 2) {
        const id = intOr(seg[1]);
        await env.DB.batch([
          env.DB.prepare('DELETE FROM users WHERE id=?').bind(id),
          env.DB.prepare('DELETE FROM favorites WHERE user_id=?').bind(id),
          env.DB.prepare('DELETE FROM subscriptions WHERE user_id=?').bind(id),
          env.DB.prepare('DELETE FROM purchases WHERE user_id=?').bind(id)
        ]);
        await logAudit(env, adminId, 'user_delete', `id=${id}`);
        return json({ ok: true });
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

    // ---------- links (download / play manager) ----------
    if (seg[0] === 'links' && (seg.length === 1 || seg.length === 2 || (seg.length === 3 && seg[2] === 'check' && method === 'POST'))) {
      if (method === 'GET' && seg.length === 1) {
        const titleId = intOr(url.searchParams.get('titleId'), 0);
        const rows = titleId
          ? (await env.DB.prepare('SELECT l.*, t.name AS title_name FROM links l LEFT JOIN titles t ON t.id=l.title_id WHERE l.title_id=? ORDER BY l.id DESC').bind(titleId).all()).results
          : (await env.DB.prepare('SELECT l.*, t.name AS title_name FROM links l LEFT JOIN titles t ON t.id=l.title_id ORDER BY l.id DESC LIMIT 300').all()).results;
        return json(rows.map((r: any) => ({
          id: r.id, titleId: r.title_id, titleName: r.title_name || '', episodeId: r.episode_id ?? null,
          kind: r.kind, quality: r.quality || '', sizeMb: r.size_mb || 0, server: r.server || '',
          url: r.url, status: r.status || 'unknown', subtitle: r.subtitle || '', createdAt: r.created_at
        })));
      }
      if (method === 'POST' && seg.length === 1) {
        const body = await readJson(request);
        if (!strOr(body.url).trim()) return errJson('url_required');
        const r = await env.DB.prepare(
          'INSERT INTO links (title_id,episode_id,kind,quality,size_mb,server,url,status,subtitle,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)'
        ).bind(intOr(body.titleId), body.episodeId ? intOr(body.episodeId) : null,
          strOr(body.kind) === 'play' ? 'play' : 'download', strOr(body.quality),
          parseFloat(body.sizeMb) || 0, strOr(body.server), strOr(body.url),
          strOr(body.status) || 'ok', strOr(body.subtitle), now).run();
        await logAudit(env, adminId, 'link_create', strOr(body.url).slice(0, 100));
        return json(await getRow(env, 'links', r.meta.last_row_id));
      }
      if (method === 'PUT' && seg.length === 2) {
        const body = await readJson(request);
        await env.DB.prepare(
          'UPDATE links SET title_id=?,episode_id=?,kind=?,quality=?,size_mb=?,server=?,url=?,status=?,subtitle=? WHERE id=?'
        ).bind(intOr(body.titleId), body.episodeId ? intOr(body.episodeId) : null,
          strOr(body.kind) === 'play' ? 'play' : 'download', strOr(body.quality),
          parseFloat(body.sizeMb) || 0, strOr(body.server), strOr(body.url),
          strOr(body.status) || 'ok', strOr(body.subtitle), intOr(seg[1])).run();
        await logAudit(env, adminId, 'link_update', `id=${seg[1]}`);
        return json(await getRow(env, 'links', intOr(seg[1])));
      }
      if (method === 'DELETE' && seg.length === 2) {
        await env.DB.prepare('DELETE FROM links WHERE id=?').bind(intOr(seg[1])).run();
        await logAudit(env, adminId, 'link_delete', `id=${seg[1]}`);
        return json({ ok: true });
      }
      if (method === 'POST' && seg.length === 3 && seg[2] === 'check') {
        const link = await getRow(env, 'links', intOr(seg[1]));
        if (!link) return errJson('not_found', 404);
        let status = 'broken';
        try {
          const res = await fetch(link.url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(8000) });
          status = res.ok ? 'ok' : `http_${res.status}`;
        } catch { status = 'broken'; }
        await env.DB.prepare('UPDATE links SET status=? WHERE id=?').bind(status, link.id).run();
        return json({ id: link.id, status });
      }
    }

    // ---------- VIP plans ----------
    if (seg[0] === 'plans' && (seg.length === 1 || seg.length === 2)) {
      if (method === 'GET' && seg.length === 1) {
        const rows = (await env.DB.prepare('SELECT * FROM plans ORDER BY price, id').all()).results;
        return json(rows.map((r: any) => ({ id: r.id, name: r.name, description: r.description || '', price: r.price, durationDays: r.duration_days, active: r.active, createdAt: r.created_at })));
      }
      if (method === 'POST' && seg.length === 1) {
        const body = await readJson(request);
        const name = strOr(body.name).trim();
        if (!name) return errJson('name_required');
        const r = await env.DB.prepare('INSERT INTO plans (name,description,price,duration_days,active,created_at) VALUES (?,?,?,?,?,?)')
          .bind(name, strOr(body.description), Math.max(0, intOr(body.price, 0)), Math.max(1, intOr(body.durationDays, 30)),
            (body.active === undefined || body.active === true) ? 1 : 0, now).run();
        await logAudit(env, adminId, 'plan_create', name);
        return json(await getRow(env, 'plans', r.meta.last_row_id));
      }
      if (method === 'PUT' && seg.length === 2) {
        const body = await readJson(request);
        await env.DB.prepare('UPDATE plans SET name=?,description=?,price=?,duration_days=?,active=? WHERE id=?')
          .bind(strOr(body.name), strOr(body.description), Math.max(0, intOr(body.price, 0)), Math.max(1, intOr(body.durationDays, 30)),
            (body.active === undefined || body.active === true) ? 1 : 0, intOr(seg[1])).run();
        await logAudit(env, adminId, 'plan_update', `id=${seg[1]}`);
        return json(await getRow(env, 'plans', intOr(seg[1])));
      }
      if (method === 'DELETE' && seg.length === 2) {
        const id = intOr(seg[1]);
        await env.DB.batch([
          env.DB.prepare('DELETE FROM plans WHERE id=?').bind(id),
          env.DB.prepare('DELETE FROM subscriptions WHERE plan_id=?').bind(id)
        ]);
        await logAudit(env, adminId, 'plan_delete', `id=${id}`);
        return json({ ok: true });
      }
    }

    // ---------- subscriptions (VIP user management) ----------
    if (seg[0] === 'subscriptions') {
      if (method === 'GET' && seg.length === 1) {
        const rows = (await env.DB.prepare(
          'SELECT s.*, u.email AS user_email, p.name AS plan_name FROM subscriptions s LEFT JOIN users u ON u.id=s.user_id LEFT JOIN plans p ON p.id=s.plan_id ORDER BY s.id DESC LIMIT 300'
        ).all()).results;
        return json(rows.map((r: any) => ({
          id: r.id, userId: r.user_id, userEmail: r.user_email || '—', planId: r.plan_id, planName: r.plan_name || '—',
          startsAt: r.starts_at, expiresAt: r.expires_at, active: r.active, createdAt: r.created_at
        })));
      }
      if (method === 'POST' && seg.length === 1) {
        const body = await readJson(request);
        const userId = intOr(body.userId);
        const planId = intOr(body.planId);
        if (!userId || !planId) return errJson('validation');
        const plan = await getRow(env, 'plans', planId);
        if (!plan) return errJson('not_found', 404);
        const days = Math.max(1, intOr(body.days, plan.duration_days));
        // extend from current max expiry if the user still has active VIP
        const cur = await env.DB.prepare('SELECT MAX(expires_at) AS m FROM subscriptions WHERE user_id=? AND active=1 AND expires_at>?').bind(userId, now).first();
        const startAt = cur && cur.m ? cur.m : now;
        const expiresAt = startAt + days * 86400000;
        await env.DB.prepare('INSERT INTO subscriptions (user_id,plan_id,starts_at,expires_at,active,created_at) VALUES (?,?,?,?,1,?)')
          .bind(userId, planId, startAt, expiresAt, now).run();
        // purchase history entry (manual grant)
        await env.DB.prepare('INSERT INTO purchases (user_id,plan_id,amount,status,created_at) VALUES (?,?,?,?,?)')
          .bind(userId, planId, plan.price, body.free ? 'free' : 'paid', now).run();
        await logAudit(env, adminId, 'vip_grant', `user=${userId} plan=${plan.name} days=${days}`);
        return json({ ok: true, expiresAt });
      }
      if (method === 'POST' && seg.length === 3 && (seg[2] === 'activate' || seg[2] === 'deactivate')) {
        const active = seg[2] === 'activate' ? 1 : 0;
        await env.DB.prepare('UPDATE subscriptions SET active=? WHERE id=?').bind(active, intOr(seg[1])).run();
        await logAudit(env, adminId, active ? 'vip_activate' : 'vip_deactivate', `id=${seg[1]}`);
        return json({ ok: true, active });
      }
      if (method === 'DELETE' && seg.length === 2) {
        await env.DB.prepare('DELETE FROM subscriptions WHERE id=?').bind(intOr(seg[1])).run();
        await logAudit(env, adminId, 'vip_revoke', `id=${seg[1]}`);
        return json({ ok: true });
      }
    }

    // ---------- purchase history ----------
    if (seg[0] === 'purchases' && seg.length === 1 && method === 'GET') {
      const rows = (await env.DB.prepare(
        'SELECT p.*, u.email AS user_email, pl.name AS plan_name FROM purchases p LEFT JOIN users u ON u.id=p.user_id LEFT JOIN plans pl ON pl.id=p.plan_id ORDER BY p.id DESC LIMIT 300'
      ).all()).results;
      return json(rows.map((r: any) => ({
        id: r.id, userId: r.user_id, userEmail: r.user_email || '—', planName: r.plan_name || '—',
        amount: r.amount, status: r.status, createdAt: r.created_at
      })));
    }

    // ---------- notifications ----------
    if (seg[0] === 'notifications') {
      if (method === 'GET' && seg.length === 1) {
        const rows = (await env.DB.prepare('SELECT * FROM notifications ORDER BY id DESC LIMIT 200').all()).results;
        return json(rows.map((r: any) => ({
          id: r.id, userId: r.user_id ?? null, title: r.title, body: r.body || '', kind: r.kind || 'general', createdAt: r.created_at
        })));
      }
      if (method === 'POST' && seg.length === 1) {
        const body = await readJson(request);
        const title = strOr(body.title).trim();
        if (!title) return errJson('name_required');
        const userId = intOr(body.userId, 0) || null;
        const kind = ['general', 'new_episode', 'new_movie', 'renew'].includes(strOr(body.kind)) ? strOr(body.kind) : 'general';
        await env.DB.prepare('INSERT INTO notifications (user_id,title,body,kind,created_at) VALUES (?,?,?,?,?)')
          .bind(userId, title.slice(0, 200), strOr(body.body).slice(0, 2000), kind, now).run();
        await logAudit(env, adminId, userId ? 'notify_user' : 'notify_broadcast', title.slice(0, 80));
        return json({ ok: true });
      }
      if (method === 'DELETE' && seg.length === 2) {
        await env.DB.prepare('DELETE FROM notifications WHERE id=?').bind(intOr(seg[1])).run();
        return json({ ok: true });
      }
    }

    // ---------- smart link extraction ----------
    if (seg[0] === 'extract' && seg.length === 1 && method === 'POST') {
      const body = await readJson(request);
      const u = strOr(body.url).trim();
      if (!/^https?:\/\//i.test(u)) return errJson('bad_url');
      const extracted = await extractFromUrl(u, strOr(body.cookie));
      await logAudit(env, adminId, 'extract', u.slice(0, 200));
      return json(extracted);
    }

    // ---------- whole-site crawl ----------
    if (seg[0] === 'extract' && seg.length === 2 && seg[1] === 'crawl' && method === 'POST') {
      const body = await readJson(request);
      const u = strOr(body.url).trim();
      if (!/^https?:\/\//i.test(u)) return errJson('bad_url');
      const seen = Array.isArray(body.seen)
        ? body.seen.slice(0, 5000).map((s: any) => strOr(s)).filter((s: string) => /^https?:\/\//i.test(s))
        : [];
      const batch = Math.max(1, Math.min(8, intOr(body.batch, 5)));
      const r = await crawlSite(u, seen, batch, strOr(body.cookie));
      await logAudit(env, adminId, 'extract_crawl', `${u.slice(0, 200)} items=${r.items.length} next=${r.nextUrl ? 'yes' : 'no'}`);
      return json(r);
    }

    // ---------- import extracted title ----------
    if (seg[0] === 'import' && seg.length === 1 && method === 'POST') {
      const body = await readJson(request) as Partial<Extracted> & { categoryId?: number; featured?: boolean; published?: boolean; force?: boolean };
      const name = strOr(body.name).trim();
      if (!name) return errJson('name_required');
      const type = strOr(body.type) === 'series' ? 'series' : 'movie';
      const num = (v: any) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };

      // duplicate guard (by English name, or Persian name + year) unless force
      if (body.force !== true) {
        const nameEn0 = strOr(body.nameEn).trim().toLowerCase();
        let dup: any = null;
        if (nameEn0.length > 1) {
          dup = await env.DB.prepare('SELECT id FROM titles WHERE LOWER(TRIM(name_en))=?').bind(nameEn0).first();
        }
        if (!dup && Math.trunc(num(body.year)) > 0) {
          dup = await env.DB.prepare('SELECT id FROM titles WHERE name=? AND year=?').bind(name, Math.trunc(num(body.year))).first();
        }
        if (dup) {
          const row = await getRow(env, 'titles', dup.id);
          return json({ already: true, title: titleOut(row), episodes: 0, links: 0 });
        }
      }

      const published = body.published === false ? 0 : 1;
      const featured = body.featured === true ? 1 : 0;
      const r = await env.DB.prepare(
        'INSERT INTO titles (type,name,name_en,year,imdb,rating,genres,poster,backdrop,description,category_id,featured,published,country,director,actors,age_rating,duration_min,trailer,subtitles,editor_pick,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
      ).bind(type, name.slice(0, 300), strOr(body.nameEn).slice(0, 300), Math.trunc(num(body.year)), num(body.imdb), 0,
        strOr(body.genres).slice(0, 500), strOr(body.poster).slice(0, 2000), strOr(body.backdrop).slice(0, 2000),
        strOr(body.description).slice(0, 12000), intOr(body.categoryId, 0) || null, featured, published,
        strOr(body.country).slice(0, 100), strOr(body.director).slice(0, 300), strOr(body.actors).slice(0, 3000),
        '', 0, '', '', 0, 0, now, now).run();
      const titleId = r.meta.last_row_id;

      let epCount = 0, linkCount = 0;
      const cleanLink = (l: any) => {
        const url = strOr(l && l.url).trim();
        if (!/^https?:\/\//i.test(url) || !url.length) return null;
        return { quality: strOr(l && l.quality).slice(0, 60) || 'اصلی', url: url.slice(0, 1500), r2key: '' };
      };

      if (type === 'series' && Array.isArray(body.seasons)) {
        for (const s of body.seasons.slice(0, 60)) {
          const sNum = Math.max(1, intOr(s && s.number, 1));
          const sr = await env.DB.prepare('INSERT INTO seasons (title_id,number,name) VALUES (?,?,?)')
            .bind(titleId, sNum, strOr(s && s.name).slice(0, 200) || `فصل ${sNum}`).run();
          const seasonId = sr.meta.last_row_id;
          if (!Array.isArray(s && s.episodes)) continue;
          const eps = s.episodes.slice(0, 200).map((e: any) => {
            const ls = (Array.isArray(e && e.links) ? e.links : []).map(cleanLink).filter(Boolean);
            linkCount += ls.length;
            return {
              number: Math.max(1, intOr(e && e.number, 1)),
              name: strOr(e && e.name).slice(0, 300) || `قسمت ${intOr(e && e.number, 1)}`,
              sources: ls, sizeMb: Math.max(0, ...ls.map((l: any) => num(l && l.sizeMb))) || 0,
            };
          }).filter((e: any) => e.sources.length > 0);
          if (eps.length) {
            const stmts = eps.map((e: any) => env.DB.prepare(
              'INSERT INTO episodes (title_id,season_id,number,name,duration_min,subtitle,size_mb,sources,image,published,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)'
            ).bind(titleId, seasonId, e.number, e.name, 0, '', e.sizeMb, JSON.stringify(e.sources), '', published, now));
            for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
            epCount += eps.length;
          }
        }
      } else if (Array.isArray(body.links)) {
        const ls = body.links.slice(0, 40).map(cleanLink).filter(Boolean);
        linkCount = ls.length;
        if (ls.length) {
          await env.DB.prepare(
            'INSERT INTO episodes (title_id,season_id,number,name,duration_min,subtitle,size_mb,sources,image,published,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)'
          ).bind(titleId, null, 1, 'نسخه اصلی', 0, '', Math.max(0, ...ls.map((l: any) => num(l && l.sizeMb))) || 0,
            JSON.stringify(ls), '', published, now).run();
          epCount = 1;
        }
      }

      await logAudit(env, adminId, 'import_title', `id=${titleId} eps=${epCount} links=${linkCount}`);
      const row = await getRow(env, 'titles', titleId);
      return json({ title: titleOut(row), episodes: epCount, links: linkCount });
    }

    // ---------- admin accounts management ----------
    if (seg[0] === 'admins') {
      if (method === 'GET' && seg.length === 1) {
        const rows = (await env.DB.prepare('SELECT id,username,role,created_at,last_login FROM admins ORDER BY id').all()).results;
        return json(rows);
      }
      if (method === 'POST' && seg.length === 1) {
        const body = await readJson(request);
        const username = strOr(body.username).trim().toLowerCase();
        const password = strOr(body.password);
        const role = ['admin', 'editor', 'viewer'].includes(strOr(body.role)) ? strOr(body.role) : 'editor';
        if (!username || !/^[a-z0-9_.-]{3,32}$/.test(username)) return errJson('validation');
        if (password.length < 8) return errJson('weak_password');
        const exists = await env.DB.prepare('SELECT id FROM admins WHERE username=?').bind(username).first();
        if (exists) return errJson('username_taken');
        const r = await env.DB.prepare('INSERT INTO admins (username,pass_hash,role,created_at) VALUES (?,?,?,?)')
          .bind(username, await pbkdf2Hash(password), role, now).run();
        await logAudit(env, adminId, 'admin_create', `${username} role=${role}`);
        return json(await getRow(env, 'admins', r.meta.last_row_id));
      }
      if (method === 'DELETE' && seg.length === 2) {
        const id = intOr(seg[1]);
        if (id === adminId) return errJson('cannot_delete_self');
        const cnt = await env.DB.prepare('SELECT COUNT(*) AS n FROM admins').first();
        if (cnt && cnt.n <= 1) return errJson('last_admin');
        await env.DB.prepare('DELETE FROM admins WHERE id=?').bind(id).run();
        await logAudit(env, adminId, 'admin_delete', `id=${id}`);
        return json({ ok: true });
      }
    }

    // ---------- backup (export / import) ----------
    if (seg[0] === 'backup' && seg.length === 2 && seg[1] === 'export' && method === 'GET') {
      const dump: any = { exported_at: now, version: 2 };
      for (const table of ['admins', 'users', 'categories', 'titles', 'seasons', 'episodes', 'banners', 'links', 'plans', 'subscriptions', 'purchases', 'notifications', 'settings', 'favorites']) {
        dump[table] = (await env.DB.prepare(`SELECT * FROM ${table}`).all()).results;
      }
      await logAudit(env, adminId, 'backup_export', '');
      return json(dump);
    }
    if (seg[0] === 'backup' && seg.length === 2 && seg[1] === 'restore' && method === 'POST') {
      const body = await readJson(request);
      if (!body || typeof body !== 'object') return errJson('validation');
      const upsert = (table: string, cols: string[], rows: any[]) => rows.slice(0, 5000).map((row: any) => {
        const ph = cols.map(() => '?').join(',');
        return env.DB.prepare(`INSERT OR REPLACE INTO ${table} (${cols.join(',')}) VALUES (${ph})`)
          .bind(...cols.map((c) => row[c] ?? null));
      });
      const stmts: any[] = [];
      if (Array.isArray(body.categories)) stmts.push(...upsert('categories', ['id', 'name', 'slug', 'sort'], body.categories));
      if (Array.isArray(body.titles)) stmts.push(...upsert('titles', ['id', 'type', 'name', 'name_en', 'year', 'imdb', 'rating', 'genres', 'poster', 'backdrop', 'description', 'category_id', 'featured', 'published', 'country', 'director', 'actors', 'age_rating', 'duration_min', 'trailer', 'subtitles', 'downloads', 'editor_pick', 'sort_order', 'views', 'created_at', 'updated_at'], body.titles));
      if (Array.isArray(body.seasons)) stmts.push(...upsert('seasons', ['id', 'title_id', 'number', 'name'], body.seasons));
      if (Array.isArray(body.episodes)) stmts.push(...upsert('episodes', ['id', 'title_id', 'season_id', 'number', 'name', 'duration_min', 'subtitle', 'size_mb', 'sources', 'image', 'published', 'views', 'created_at'], body.episodes));
      if (Array.isArray(body.banners)) stmts.push(...upsert('banners', ['id', 'title_id', 'image', 'sort', 'active'], body.banners));
      if (Array.isArray(body.links)) stmts.push(...upsert('links', ['id', 'title_id', 'episode_id', 'kind', 'quality', 'size_mb', 'server', 'url', 'status', 'subtitle', 'created_at'], body.links));
      if (Array.isArray(body.plans)) stmts.push(...upsert('plans', ['id', 'name', 'description', 'price', 'duration_days', 'active', 'created_at'], body.plans));
      if (Array.isArray(body.settings)) stmts.push(...upsert('settings', ['key', 'value'], body.settings));
      // batch in chunks of 50
      for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
      await logAudit(env, adminId, 'backup_restore', `stmts=${stmts.length}`);
      return json({ ok: true, restored: stmts.length });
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
