// MoGap APP routes (end-to-end encrypted). Each handler returns a plain data object;
// index.ts wraps it in the encrypted envelope.
import { Env, ApiError, makeStreamToken, signJwt, pbkdf2Hash, pbkdf2Verify } from './crypto';
import { intOr, strOr, isValidEmail } from './util';

function mapTitle(r: any): any {
  return {
    id: String(r.id), type: r.type, name: r.name, nameEn: r.name_en || '',
    year: r.year || 0, imdb: r.imdb || 0, rating: r.rating || 0,
    genres: String(r.genres || '').split(',').map((g: string) => g.trim()).filter(Boolean),
    poster: r.poster || '', backdrop: r.backdrop || '',
    description: r.description || '', category: r.category_id != null ? String(r.category_id) : '',
    featured: !!r.featured, views: r.views || 0, downloads: r.downloads || 0,
    country: r.country || '', director: r.director || '', actors: r.actors || '',
    ageRating: r.age_rating || '', durationMin: r.duration_min || 0,
    trailer: r.trailer || '', subtitles: r.subtitles || ''
  };
}

/** upsert today's (Tehran time) view/download counter */
async function bumpStats(env: Env, col: 'views' | 'downloads') {
  try {
    const day = new Date(Date.now() + 3.5 * 3600 * 1000).toISOString().slice(0, 10);
    if (col === 'views') {
      await env.DB.prepare('INSERT INTO view_stats (day,views) VALUES (?,1) ON CONFLICT(day) DO UPDATE SET views=views+1').bind(day).run();
    } else {
      await env.DB.prepare('INSERT INTO view_stats (day,downloads) VALUES (?,1) ON CONFLICT(day) DO UPDATE SET downloads=downloads+1').bind(day).run();
    }
  } catch { /* non-fatal */ }
}

function parseSources(raw: any): any[] {
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw || '[]') : (raw || []);
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

function mapEpisode(r: any): any {
  return {
    id: String(r.id), seasonId: r.season_id != null ? String(r.season_id) : null, number: r.number, name: r.name || '',
    durationMin: r.duration_min || 0, subtitle: r.subtitle || '', sizeMb: r.size_mb || 0,
    image: r.image || '',
    sources: parseSources(r.sources).map((s: any) => ({ quality: s.quality || '', url: s.url || '' }))
  };
}

async function verifyUserToken(env: Env, token: string): Promise<any> {
  const { verifyJwt } = await import('./crypto');
  const payload = await verifyJwt(env, token);
  if (!payload || payload.role !== 'user') throw new ApiError('unauthorized', 401);
  const u = await env.DB.prepare('SELECT id,email,name,banned,created_at FROM users WHERE id=?')
    .bind(payload.sub).first();
  if (!u) throw new ApiError('unauthorized', 401);
  if (u.banned) throw new ApiError('user_banned', 403);
  return u;
}

export async function handleApp(env: Env, path: string, data: any): Promise<any> {
  const now = Date.now();

  switch (path) {
    case '/v1/app/bootstrap': {
      const banners = (await env.DB.prepare('SELECT id,title_id,image FROM banners WHERE active=1 ORDER BY sort, id LIMIT 10').all()).results;
      const categories = (await env.DB.prepare('SELECT id,name,slug FROM categories ORDER BY sort, id').all()).results;
      const featured = (await env.DB.prepare("SELECT * FROM titles WHERE published=1 AND featured=1 ORDER BY updated_at DESC LIMIT 12").all()).results;
      const latestMovies = (await env.DB.prepare("SELECT * FROM titles WHERE published=1 AND type='movie' ORDER BY id DESC LIMIT 12").all()).results;
      const latestSeries = (await env.DB.prepare("SELECT * FROM titles WHERE published=1 AND type='series' ORDER BY id DESC LIMIT 12").all()).results;
      const top = (await env.DB.prepare("SELECT * FROM titles WHERE published=1 ORDER BY views DESC LIMIT 12").all()).results;
      const editorPick = (await env.DB.prepare("SELECT * FROM titles WHERE published=1 AND editor_pick=1 ORDER BY sort_order DESC, id DESC LIMIT 12").all()).results;
      const sectionDefs: Record<string, { name: string; items: any[] }> = {
        slider: { name: '', items: [] },
        featured: { name: 'فیلم‌های ویژه', items: featured.map(mapTitle) },
        latest_movies: { name: 'جدیدترین فیلم‌ها', items: latestMovies.map(mapTitle) },
        latest_series: { name: 'جدیدترین سریال‌ها', items: latestSeries.map(mapTitle) },
        top: { name: 'پربازدیدترین‌ها', items: top.map(mapTitle) },
        popular: { name: 'محبوب‌ترین‌ها', items: featured.slice().reverse().map(mapTitle) },
        editor_pick: { name: 'پیشنهاد سردبیر', items: editorPick.map(mapTitle) }
      };
      let order: string[] = ['slider', 'featured', 'latest_movies', 'latest_series', 'top', 'editor_pick'];
      try {
        const sRow = await env.DB.prepare("SELECT value FROM settings WHERE key='home_sections'").first();
        const parsed = sRow ? JSON.parse(String(sRow.value)) : null;
        if (Array.isArray(parsed) && parsed.length) order = parsed.map(String);
      } catch { /* default order */ }
      const sections = order.filter((k) => k !== 'slider' && sectionDefs[k] && sectionDefs[k].items.length)
        .map((k) => ({ key: k, name: sectionDefs[k].name, items: sectionDefs[k].items }));
      return {
        banners: banners.map((b: any) => ({ id: String(b.id), titleId: b.title_id != null ? String(b.title_id) : '', image: b.image || '' })),
        categories: categories.map((c: any) => ({ id: String(c.id), name: c.name, slug: c.slug || '' })),
        featured: featured.map(mapTitle),
        sections
      };
    }

    case '/v1/app/titles': {
      const conds: string[] = ['published=1'];
      const binds: any[] = [];
      const q = strOr(data.q).trim();
      const cat = intOr(data.cat, 0);
      const genre = strOr(data.genre).trim();
      const type = strOr(data.type).trim();
      if (q) { conds.push('(name LIKE ? OR name_en LIKE ?)'); binds.push(`%${q}%`, `%${q}%`); }
      if (cat > 0) { conds.push('category_id=?'); binds.push(cat); }
      if (genre) { conds.push('genres LIKE ?'); binds.push(`%${genre}%`); }
      if (type === 'movie' || type === 'series') { conds.push('type=?'); binds.push(type); }
      const page = Math.max(1, intOr(data.page, 1));
      const offset = (page - 1) * 20;
      const where = conds.join(' AND ');
      const rows = (await env.DB.prepare(`SELECT * FROM titles WHERE ${where} ORDER BY id DESC LIMIT 20 OFFSET ${offset}`).bind(...binds).all()).results;
      const c = await env.DB.prepare(`SELECT COUNT(*) AS n FROM titles WHERE ${where}`).bind(...binds).first();
      return { items: rows.map(mapTitle), total: c ? c.n : 0, page };
    }

    case '/v1/app/title': {
      const id = intOr(data.id, 0);
      const t = await env.DB.prepare('SELECT * FROM titles WHERE id=?').bind(id).first();
      if (!t || !t.published) throw new ApiError('not_found', 404);
      await env.DB.prepare('UPDATE titles SET views=views+1 WHERE id=?').bind(id).run();
      await bumpStats(env, 'views');
      const relatedRows = (await env.DB.prepare(
        'SELECT * FROM titles WHERE published=1 AND id<>? AND category_id IS ? ORDER BY views DESC LIMIT 10')
        .bind(id, t.category_id ?? null).all()).results;
      if (t.type === 'movie') {
        const eps = (await env.DB.prepare('SELECT * FROM episodes WHERE title_id=? AND published=1 ORDER BY (season_id IS NULL) DESC, number LIMIT 5').bind(id).all()).results;
        const ep = eps.length ? eps[0] : null;
        return { title: mapTitle(t), seasons: [], episode: ep ? mapEpisode(ep) : null, related: relatedRows.map(mapTitle) };
      }
      const seasons = (await env.DB.prepare('SELECT * FROM seasons WHERE title_id=? ORDER BY number').bind(id).all()).results;
      const eps = (await env.DB.prepare('SELECT * FROM episodes WHERE title_id=? AND published=1 ORDER BY season_id, number').bind(id).all()).results;
      const bySeason = new Map<number, any[]>();
      for (const e of eps) {
        const key = e.season_id ?? -1;
        if (!bySeason.has(key)) bySeason.set(key, []);
        bySeason.get(key)!.push(mapEpisode(e));
      }
      return {
        title: mapTitle(t),
        seasons: seasons.map((s: any) => ({ id: String(s.id), number: s.number, name: s.name || `فصل ${s.number}`, eps: bySeason.get(s.id) || [] })),
        related: relatedRows.map(mapTitle)
      };
    }

    case '/v1/app/stream-token': {
      const id = intOr(data.episodeId, 0);
      const quality = strOr(data.quality);
      const isDownload = strOr(data.kind) === 'download';
      const ep = await env.DB.prepare('SELECT * FROM episodes WHERE id=? AND published=1').bind(id).first();
      if (!ep) throw new ApiError('not_found', 404);
      const sources = parseSources(ep.sources);
      let src = quality ? sources.find((s: any) => s.quality === quality) : null;
      if (!src) src = sources.find((s: any) => s.r2key) || sources[0];
      if (!src) throw new ApiError('no_source', 404);
      await env.DB.prepare('UPDATE episodes SET views=views+1 WHERE id=?').bind(id).run();
      if (isDownload) {
        await env.DB.prepare('UPDATE titles SET downloads=downloads+1 WHERE id=?').bind(ep.title_id).run();
        await bumpStats(env, 'downloads');
      }
      if (src.r2key && env.MEDIA) {
        const tok = await makeStreamToken(env, ep.id);
        return { url: `/v1/stream/${ep.id}?t=${tok.t}`, exp: tok.exp };
      }
      if (src.url && /^https?:\/\//.test(String(src.url))) {
        return { url: String(src.url), exp: Math.floor(Date.now() / 1000) + 21600 };
      }
      throw new ApiError('no_source', 404);
    }

    case '/v1/app/auth/register': {
      const email = strOr(data.email).trim().toLowerCase();
      const password = strOr(data.password);
      const name = strOr(data.name).trim() || 'کاربر';
      if (!isValidEmail(email)) throw new ApiError('bad_email');
      if (password.length < 8) throw new ApiError('weak_password');
      const exists = await env.DB.prepare('SELECT id FROM users WHERE email=?').bind(email).first();
      if (exists) throw new ApiError('email_taken');
      const hash = await pbkdf2Hash(password);
      const r = await env.DB.prepare('INSERT INTO users (email,pass_hash,name,banned,created_at) VALUES (?,?,?,0,?)')
        .bind(email, hash, name, now).run();
      const uid = r.meta && r.meta.last_row_id;
      const token = await signJwt(env, { sub: uid, email, role: 'user' }, 30 * 24 * 3600);
      return { token, user: { id: String(uid), email, name } };
    }

    case '/v1/app/auth/login': {
      const email = strOr(data.email).trim().toLowerCase();
      const password = strOr(data.password);
      const u = await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first();
      if (!u) throw new ApiError('bad_credentials', 401);
      if (u.banned) throw new ApiError('user_banned', 403);
      const ok = await pbkdf2Verify(password, u.pass_hash);
      if (!ok) throw new ApiError('bad_credentials', 401);
      await env.DB.prepare('UPDATE users SET last_login=? WHERE id=?').bind(now, u.id).run();
      const token = await signJwt(env, { sub: u.id, email: u.email, role: 'user' }, 30 * 24 * 3600);
      return { token, user: { id: String(u.id), email: u.email, name: u.name } };
    }

    case '/v1/app/me': {
      const u = await verifyUserToken(env, strOr(data.token));
      const sub = await env.DB.prepare(
        'SELECT MAX(expires_at) AS vip_until FROM subscriptions WHERE user_id=? AND active=1 AND expires_at>?'
      ).bind(u.id, now).first();
      return { user: { id: String(u.id), email: u.email, name: u.name, createdAt: u.created_at, vipUntil: sub && sub.vip_until ? sub.vip_until : null } };
    }

    case '/v1/app/notifications': {
      const u = await verifyUserToken(env, strOr(data.token));
      const rows = (await env.DB.prepare(
        'SELECT id,title,body,kind,created_at FROM notifications WHERE user_id IS NULL OR user_id=? ORDER BY id DESC LIMIT 50'
      ).bind(u.id).all()).results;
      return { notifications: rows.map((r: any) => ({ id: String(r.id), title: r.title || '', body: r.body || '', kind: r.kind || 'general', createdAt: r.created_at })) };
    }

    case '/v1/app/plans': {
      const rows = (await env.DB.prepare('SELECT id,name,description,price,duration_days FROM plans WHERE active=1 ORDER BY price').all()).results;
      return { plans: rows.map((r: any) => ({ id: String(r.id), name: r.name, description: r.description || '', price: r.price, durationDays: r.duration_days })) };
    }

    case '/v1/app/favorites': {
      const u = await verifyUserToken(env, strOr(data.token));
      let ids: number[] = Array.isArray(data.ids) ? data.ids.map((x: any) => intOr(x, 0)).filter(Boolean) : [];
      if (!ids.length && Array.isArray(data.favorites)) {
        ids = data.favorites.map((f: any) => intOr(f && (f.titleId ?? f.id), 0)).filter(Boolean);
      }
      ids = ids.slice(0, 500);
      await env.DB.prepare('DELETE FROM favorites WHERE user_id=?').bind(u.id).run();
      for (const tid of ids) {
        await env.DB.prepare('INSERT OR IGNORE INTO favorites (user_id,title_id,created_at) VALUES (?,?,?)')
          .bind(u.id, tid, now).run();
      }
      return { favorites: ids.map(String) };
    }

    case '/v1/app/settings': {
      const rows = (await env.DB.prepare('SELECT key,value FROM settings').all()).results;
      const out: any = { about: '', version: '1.0.0', force_update: false, min_ver: '1.0.0', announcement: '' };
      for (const r of rows) {
        let v: any = r.value;
        if (r.key === 'force_update') v = v === 'true' || v === '1';
        out[r.key] = v;
      }
      return out;
    }

    default:
      throw new ApiError('not_found', 404);
  }
}
