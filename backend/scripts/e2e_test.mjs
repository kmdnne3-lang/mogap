// Real E2E test client for MoGap API — implements the exact envelope protocol the Android app uses.
const BASE = process.env.E2E_BASE || 'https://mogap-api.kmdnne3panel.workers.dev';
import { webcrypto as crypto } from 'node:crypto';

const enc = new TextEncoder();
const dec = new TextDecoder();

function b64uFromBytes(b) { return Buffer.from(b).toString('base64url'); }
function bytesFromB64u(s) { return new Uint8Array(Buffer.from(s, 'base64url')); }

async function deriveKey(serverPubJwk, epkPub) {
  const serverKey = await crypto.subtle.importKey('jwk', serverPubJwk, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: serverKey }, epkPub, 256));
  const base = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveBits']);
  const aesRaw = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: enc.encode('mogap-v1-envelope'), info: enc.encode('aes-256-gcm') }, base, 256);
  return crypto.subtle.importKey('raw', aesRaw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

let serverKeyCache = null;
async function getServerKey() {
  if (serverKeyCache) return serverKeyCache;
  const r = await fetch(`${BASE}/v1/keys`);
  const j = await r.json();
  serverKeyCache = j.pub;
  return serverKeyCache;
}

async function envelopePost(path, body = {}) {
  const serverPub = await getServerKey();
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const pubJ = await crypto.subtle.exportKey('jwk', kp.publicKey);
  const epk = { kty: 'EC', crv: 'P-256', x: pubJ.x, y: pubJ.y };
  const key = await deriveKey(serverPub, kp.privateKey);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(8))).map(b => b.toString(16).padStart(2, '0')).join('');
  const plaintext = enc.encode(JSON.stringify({ path, ts: Date.now(), nonce, body }));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext));
  const wire = { epk, iv: b64uFromBytes(iv), ct: b64uFromBytes(ct) };
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(wire)
  });
  const resp = await res.json();
  if (!resp.iv || !resp.ct) return { http: res.status, plain: resp };
  const pt = new Uint8Array(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytesFromB64u(resp.iv) }, key, bytesFromB64u(resp.ct)));
  return { http: res.status, data: JSON.parse(dec.decode(pt)) };
}

function check(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${extra ? ' | ' + extra : ''}`);
  if (!cond) process.exitCode = 1;
}

async function main() {
  // 1. keys endpoint
  const keysRes = await fetch(`${BASE}/v1/keys`);
  const keys = await keysRes.json();
  check('GET /v1/keys', keysRes.status === 200 && keys.pub && keys.pub.x && keys.pub.y, `alg=${keys.alg}`);

  // 2. admin panel HTML served
  const home = await fetch(`${BASE}/`);
  const html = await home.text();
  check('admin panel served', home.status === 200 && html.includes('مو‌گپ'), `len=${html.length}`);

  // 3. encrypted bootstrap
  const boot = await envelopePost('/v1/app/bootstrap', {});
  check('E2E bootstrap', boot.data && boot.data.ok === true && Array.isArray(boot.data.data.sections), JSON.stringify(boot.data).slice(0, 120));

  // 4. encrypted settings
  const st = await envelopePost('/v1/app/settings', {});
  check('E2E settings', st.data && st.data.ok === true && 'version' in st.data.data, `v=${st.data?.data?.version}`);

  // 5. encrypted search
  const search = await envelopePost('/v1/app/titles', { q: 'test', page: 1 });
  check('E2E titles search', search.data && search.data.ok === true && 'items' in search.data.data);

  // 6. register + login user
  const email = `user${Date.now()}@mogap.test`;
  const reg = await envelopePost('/v1/app/auth/register', { email, password: 'Str0ngPass!234', name: 'تستر' });
  check('E2E register', reg.data && reg.data.ok === true && reg.data.data.token, reg.data?.ok === false ? reg.data.error : '');
  const tok = reg.data?.data?.token;

  const login = await envelopePost('/v1/app/auth/login', { email, password: 'Str0ngPass!234' });
  check('E2E login', login.data && login.data.ok === true);

  const badLogin = await envelopePost('/v1/app/auth/login', { email, password: 'wrong-pass-here' });
  check('E2E bad login rejected', badLogin.data && badLogin.data.ok === false && badLogin.data.error === 'bad_credentials', badLogin.data?.error);

  // 7. me
  const me = await envelopePost('/v1/app/me', { token: tok });
  check('E2E me', me.data && me.data.ok === true && me.data.data.user.email === email);

  // 8. favorites sync
  const fav = await envelopePost('/v1/app/favorites', { token: tok, ids: [1, 2] });
  check('E2E favorites sync', fav.data && fav.data.ok === true && Array.isArray(fav.data.data.favorites));

  // 9. replay protection: resend the exact same wire bytes
  const kp2 = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const pubJ2 = await crypto.subtle.exportKey('jwk', kp2.publicKey);
  const key2 = await deriveKey(serverKeyCache, kp2.privateKey);
  const iv2 = crypto.getRandomValues(new Uint8Array(12));
  const plaintext2 = enc.encode(JSON.stringify({ path: '/v1/app/settings', ts: Date.now(), nonce: 'replay-test-nonce-01', body: {} }));
  const ct2 = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv2 }, key2, plaintext2));
  const wire2 = JSON.stringify({ epk: { kty: 'EC', crv: 'P-256', x: pubJ2.x, y: pubJ2.y }, iv: b64uFromBytes(iv2), ct: b64uFromBytes(ct2) });
  await fetch(`${BASE}/v1/app/settings`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: wire2 });
  const replay = await fetch(`${BASE}/v1/app/settings`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: wire2 });
  const replayJson = await replay.json();
  check('replay rejected', replayJson.error === 'replay', JSON.stringify(replayJson));

  // 10. stale timestamp rejected
  const iv3 = crypto.getRandomValues(new Uint8Array(12));
  const plaintext3 = enc.encode(JSON.stringify({ path: '/v1/app/settings', ts: Date.now() - 300000, nonce: 'stale-nonce-02', body: {} }));
  const ct3 = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv3 }, key2, plaintext3));
  const stale = await (await fetch(`${BASE}/v1/app/settings`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ epk: { kty: 'EC', crv: 'P-256', x: pubJ2.x, y: pubJ2.y }, iv: b64uFromBytes(iv3), ct: b64uFromBytes(ct3) })
  })).json();
  check('stale ts rejected', stale.error === 'stale_request', JSON.stringify(stale));

  // 11. admin login + stats + CRUD
  const creds = JSON.parse((await import('node:fs')).readFileSync('/tmp/mogap_secrets.json', 'utf8'));
  const adminLogin = await fetch(`${BASE}/v1/admin/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: creds.adminUser, password: creds.adminPass })
  });
  const admin = await adminLogin.json();
  check('admin login', adminLogin.status === 200 && admin.token);
  const H = { Authorization: `Bearer ${admin.token}`, 'Content-Type': 'application/json' };

  const stats = await (await fetch(`${BASE}/v1/admin/stats`, { headers: H })).json();
  check('admin stats', typeof stats.users === 'number' && stats.users >= 1, `users=${stats.users} movies=${stats.movies}`);

  const cat = await (await fetch(`${BASE}/v1/admin/categories`, { method: 'POST', headers: H, body: JSON.stringify({ name: 'اکشن', slug: 'action', sort: 1 }) })).json();
  check('admin category create', cat && cat.id, `id=${cat.id}`);

  const title = await (await fetch(`${BASE}/v1/admin/titles`, { method: 'POST', headers: H, body: JSON.stringify({
    type: 'movie', name: 'فیلم نمونه تست', nameEn: 'Test Movie', year: 2024, imdb: 7.5, genres: 'اکشن,درام',
    poster: 'https://example.com/p.jpg', backdrop: 'https://example.com/b.jpg', description: 'توضیح تست',
    categoryId: cat.id, featured: 1, published: 1,
    sources: [{ quality: '720p', url: 'https://example.com/video.mp4' }]
  }) })).json();
  check('admin title create', title && title.id, `id=${title.id}`);

  const ep = await (await fetch(`${BASE}/v1/admin/episodes`, { method: 'POST', headers: H, body: JSON.stringify({
    titleId: title.id, seasonId: null, number: 1, name: 'فیلم نمونه تست', durationMin: 100,
    sources: [{ quality: '720p', url: 'https://example.com/video.mp4' }], published: 1
  }) })).json();
  check('admin episode create', ep && ep.id, `id=${ep.id}`);

  // 12. stream-token for external URL
  const stok = await envelopePost('/v1/app/stream-token', { episodeId: ep.id });
  check('E2E stream-token (external)', stok.data && stok.data.ok === true && stok.data.data.url.startsWith('https://'), stok.data?.data?.url || stok.data?.error);

  // 13. app title detail shows the movie
  const detail = await envelopePost('/v1/app/title', { id: title.id });
  check('E2E title detail', detail.data?.ok === true && detail.data.data.title.name === 'فیلم نمونه تست' && detail.data.data.episode?.sources?.length === 1);

  // 14. admin audit
  const audit = await (await fetch(`${BASE}/v1/admin/audit`, { headers: H })).json();
  check('admin audit', Array.isArray(audit) && audit.length > 0, `${audit.length} entries`);

  // 15. security headers
  const hdrs = await fetch(`${BASE}/v1/keys`);
  check('security headers', hdrs.headers.get('x-frame-options') === 'DENY' && !!hdrs.headers.get('content-security-policy'));

  // 16. extended title fields round-trip
  const ext = await (await fetch(`${BASE}/v1/admin/titles/${title.id}`, { method: 'PUT', headers: H, body: JSON.stringify({
    type: 'movie', name: 'فیلم نمونه تست', nameEn: 'Test Movie', year: 2024, imdb: 7.5, genres: 'اکشن',
    categoryId: cat.id, published: 1, country: 'ایران', director: 'کارگردان تست', actors: 'بازیگر ۱، بازیگر ۲',
    ageRating: '+۱۵', durationMin: 120, trailer: 'https://example.com/trailer.mp4',
    subtitles: 'fa: https://example.com/sub.srt', editorPick: 1, sortOrder: 5
  }) })).json();
  check('title extended fields saved', ext.country === 'ایران' && ext.director === 'کارگردان تست' && ext.ageRating === '+۱۵' && ext.editorPick === 1,
    JSON.stringify({ c: ext.country, a: ext.ageRating }));

  const listAgain = await (await fetch(`${BASE}/v1/admin/titles`, { headers: H })).json();
  const found = (Array.isArray(listAgain) ? listAgain : listAgain.items || []).find((x) => x.id === title.id);
  check('titles list camelCase', found && found.nameEn === 'Test Movie' && found.categoryName === 'اکشن', JSON.stringify(found && { n: found.nameEn, c: found.categoryName }));

  // 17. links CRUD + status check
  const link = await (await fetch(`${BASE}/v1/admin/links`, { method: 'POST', headers: H, body: JSON.stringify({
    titleId: title.id, kind: 'download', quality: '1080p', sizeMb: 850, server: 'سرور ۱', url: 'https://example.com/video-1080.mp4'
  }) })).json();
  check('link create', link && link.id, `id=${link.id}`);
  const linksList = await (await fetch(`${BASE}/v1/admin/links?titleId=${title.id}`, { headers: H })).json();
  check('links list', Array.isArray(linksList) && linksList.length === 1 && linksList[0].titleName === 'فیلم نمونه تست');
  const linkUpd = await (await fetch(`${BASE}/v1/admin/links/${link.id}`, { method: 'PUT', headers: H, body: JSON.stringify({
    titleId: title.id, kind: 'play', quality: '720p', url: 'https://example.com/video-1080.mp4'
  }) })).json();
  check('link update', linkUpd && linkUpd.kind === 'play');
  const linkChk = await (await fetch(`${BASE}/v1/admin/links/${link.id}/check`, { method: 'POST', headers: H })).json();
  check('link check endpoint', linkChk && typeof linkChk.status === 'string', `status=${linkChk.status}`);

  // 18. VIP plans CRUD
  const plan = await (await fetch(`${BASE}/v1/admin/plans`, { method: 'POST', headers: H, body: JSON.stringify({
    name: 'اشتراک ماهانه', price: 99000, durationDays: 30, description: 'دسترسی کامل'
  }) })).json();
  check('plan create', plan && plan.id, `id=${plan.id}`);
  const plansList = await (await fetch(`${BASE}/v1/admin/plans`, { headers: H })).json();
  check('plans list', Array.isArray(plansList) && plansList.length === 1 && plansList[0].durationDays === 30);

  // 19. subscription grant + user VIP status
  const users = await (await fetch(`${BASE}/v1/admin/users`, { headers: H })).json();
  const testUser = (Array.isArray(users) ? users : []).find((u) => u.email === email);
  check('admin users list with vip col', !!testUser, `found=${!!testUser}`);
  const grant = await (await fetch(`${BASE}/v1/admin/subscriptions`, { method: 'POST', headers: H, body: JSON.stringify({
    userId: testUser.id, planId: plan.id, free: true
  }) })).json();
  check('vip grant', grant && grant.ok === true && grant.expiresAt > Date.now());
  const usersAfter = await (await fetch(`${BASE}/v1/admin/users`, { headers: H })).json();
  const vipUser = (Array.isArray(usersAfter) ? usersAfter : []).find((u) => u.email === email);
  check('vip_until visible', vipUser && vipUser.vip_until > Date.now(), `until=${vipUser && vipUser.vip_until}`);
  const meVip = await envelopePost('/v1/app/me', { token: tok });
  check('E2E me vipUntil', meVip.data?.data?.user?.vipUntil > Date.now(), JSON.stringify(meVip.data?.data?.user?.vipUntil));
  const purchases = await (await fetch(`${BASE}/v1/admin/purchases`, { headers: H })).json();
  check('purchase history entry', Array.isArray(purchases) && purchases.length === 1 && purchases[0].status === 'free');

  // 20. notifications: broadcast + app fetch + delete
  const notif = await (await fetch(`${BASE}/v1/admin/notifications`, { method: 'POST', headers: H, body: JSON.stringify({
    title: 'اعلان تست', body: 'متن اعلان', kind: 'new_movie'
  }) })).json();
  check('notification broadcast', notif && notif.ok === true);
  const appNotif = await envelopePost('/v1/app/notifications', { token: tok });
  check('E2E app notifications', appNotif.data?.ok === true && appNotif.data.data.notifications.length === 1,
    JSON.stringify(appNotif.data).slice(0, 100));
  const adminNotifs = await (await fetch(`${BASE}/v1/admin/notifications`, { headers: H })).json();
  const nid = adminNotifs[0].id;
  const nDel = await fetch(`${BASE}/v1/admin/notifications/${nid}`, { method: 'DELETE', headers: H });
  check('notification delete', nDel.status === 200);

  // 21. app plans endpoint
  const appPlans = await envelopePost('/v1/app/plans', {});
  check('E2E app plans', appPlans.data?.ok === true && appPlans.data.data.plans.length === 1);

  // 22. admins management
  const newAdmin = await (await fetch(`${BASE}/v1/admin/admins`, { method: 'POST', headers: H, body: JSON.stringify({
    username: 'editor1', password: 'EditorPass!23', role: 'editor'
  }) })).json();
  check('admin create', newAdmin && newAdmin.id, `id=${newAdmin.id}`);
  const adminDup = await fetch(`${BASE}/v1/admin/admins`, { method: 'POST', headers: H, body: JSON.stringify({
    username: 'editor1', password: 'EditorPass!23', role: 'editor' }) });
  check('admin duplicate rejected', adminDup.status === 400);
  const adminDel = await fetch(`${BASE}/v1/admin/admins/${newAdmin.id}`, { method: 'DELETE', headers: H });
  check('admin delete', adminDel.status === 200);

  // 23. backup export
  const backup = await (await fetch(`${BASE}/v1/admin/backup/export`, { headers: H })).json();
  check('backup export', backup && Array.isArray(backup.titles) && Array.isArray(backup.plans) && backup.version === 2,
    `tables=${Object.keys(backup).length}`);

  // 24. extended stats
  const stats2 = await (await fetch(`${BASE}/v1/admin/stats`, { headers: H })).json();
  check('stats extended', stats2 && 'downloads' in stats2 && 'vips' in stats2 && Array.isArray(stats2.daily) && Array.isArray(stats2.recentUsers) && stats2.vips === 1,
    `vips=${stats2.vips}`);

  // 25. app title detail shows extended metadata
  const detail2 = await envelopePost('/v1/app/title', { id: title.id });
  check('E2E extended metadata in app', detail2.data?.data?.title?.director === 'کارگردان تست' && detail2.data?.data?.title?.trailer === 'https://example.com/trailer.mp4');

  // cleanup test content
  await fetch(`${BASE}/v1/admin/links/${link.id}`, { method: 'DELETE', headers: H });
  await fetch(`${BASE}/v1/admin/subscriptions`, { method: 'GET', headers: H }).then(r => r.json()).then(async (subs) => {
    for (const s of (Array.isArray(subs) ? subs : [])) {
      if (s.userId === testUser.id) await fetch(`${BASE}/v1/admin/subscriptions/${s.id}`, { method: 'DELETE', headers: H });
    }
  });
  await fetch(`${BASE}/v1/admin/plans/${plan.id}`, { method: 'DELETE', headers: H });
  await fetch(`${BASE}/v1/admin/users/${testUser.id}`, { method: 'DELETE', headers: H });
  await fetch(`${BASE}/v1/admin/titles/${title.id}`, { method: 'DELETE', headers: H });
  await fetch(`${BASE}/v1/admin/categories/${cat.id}`, { method: 'DELETE', headers: H });
  console.log('cleanup done');
}
main().catch(e => { console.error('ERROR', e); process.exit(1); });
