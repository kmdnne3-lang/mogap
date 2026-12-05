# MoGap API Specification v1

Base URL: `https://mogap-api.kmdnne3panel.workers.dev`

All responses are JSON. App traffic is end-to-end encrypted (envelope scheme below).
Admin panel traffic is plain JSON over TLS with `Authorization: Bearer <jwt>`.

---

## 1. End-to-End Envelope Encryption (APP traffic)

Everything under `/v1/app/*` (and `/v1/keys`) uses hybrid encryption:

### 1.1 Key exchange
```
GET /v1/keys        -> 200 {"kid":"<id>","alg":"ECDH-P256-AESGCM-256",
                            "pub":{"kty":"EC","crv":"P-256","x":"<b64url>","y":"<b64url>"}}
```
`x`/`y` are base64url WITHOUT padding, big-endian coordinate bytes.

### 1.2 Per-request derivation (client side)
1. Generate ephemeral ECDH P-256 keypair.
2. `sharedSecret = ECDH(ephemeral_priv, server_pub)` -> 32 bytes.
3. `aesKey = HKDF-SHA256(ikm=sharedSecret, salt="mogap-v1-envelope", info="aes-256-gcm", L=32)`.
4. `iv` = 12 random bytes. `nonce` = 16 random hex chars. `ts` = unix milliseconds.

### 1.3 Request format
Plaintext object (before encryption):
```json
{"path":"/v1/app/titles","ts":1730000000000,"nonce":"a1b2c3...","body":{ ...actual payload... }}
```
Wire body sent to the endpoint:
```json
{"epk":{"kty":"EC","crv":"P-256","x":"<b64url>","y":"<b64url>"},"iv":"<b64url>","ct":"<b64url>"}
```
`ct` = AES-256-GCM(plaintext) with 128-bit tag appended. All POST.

### 1.4 Response format
Server re-derives the SAME aesKey from the request `epk` and answers:
```json
{"iv":"<b64url>","ct":"<b64url>"}
```
Plaintext after decrypt: `{"ok":true,"data":{...},"ts":<ms>}` or `{"ok":false,"error":"code"}`.

### 1.5 Anti-replay
Server rejects if `|now - ts| > 120_000 ms` or `nonce` was seen in the last 120s (KV).

### 1.6 Errors before decryption succeed
Returned PLAIN: `{"error":"bad_envelope"}` with 400 etc.

---

## 2. APP endpoints (all POST, all encrypted)

| Path | body | data |
|---|---|---|
| `/v1/app/bootstrap` | `{}` | `{banners:[{id,titleId,image}],categories:[{id,name,slug}],featured:[Title],sections:[{key,name,items:[Title]}]}` |
| `/v1/app/titles` | `{q?,cat?,genre?,type?:"movie"\|"series",page?}` | `{items:[Title],total,page}` (20/page) |
| `/v1/app/title` | `{id}` | `{title,seasons:[{id,number,name,eps:[Episode]}],related:[Title]}` — for movies `seasons` is empty and `episode` (single, with sources) is attached |
| `/v1/app/stream-token` | `{episodeId,quality?}` | `{url,exp}` — R2 source -> relative `/v1/stream/<id>?t=...`; external -> full URL |
| `/v1/app/auth/register` | `{email,password,name}` | `{token,user}` |
| `/v1/app/auth/login` | `{email,password}` | `{token,user}` |
| `/v1/app/me` | `{token}` | `{user}` |
| `/v1/app/favorites` | `{token,favorites:[{titleId,action?}]}` | `{favorites:[titleId]}` (sync) |
| `/v1/app/settings` | `{}` | `{about,version,force_update,min_ver,announcement}` |

`Title = {id,type,name,nameEn,year,imdb,genres,poster,backdrop,description,category,featured,rating,views}`
`Episode = {id,seasonId?,number,name,durationMin,subtitle,sizeMb,sources:[{quality,url}]}`

## 3. Stream endpoint
```
GET /v1/stream/<episodeId>?t=<token>   (Range-capable; proxies R2 object; 302 for external)
```
Token = `b64url("<episodeId>.<exp>") + "." + b64url(HMAC-SHA256(STREAM_SECRET,"<episodeId>.<exp>"))`, exp = now+21600s.

## 4. ADMIN endpoints (plain JSON, JWT bearer, role=admin)

| Method/Path | purpose |
|---|---|
| POST `/v1/admin/login` `{username,password}` | `{token}` (8h) — rate-limited + lockout |
| GET `/v1/admin/stats` | `{users,movies,series,episodes,views,top:[{name,views}]}` |
| GET/POST `/v1/admin/titles` ; PUT/DELETE `/v1/admin/titles/:id` | CRUD (POST/PUT return full row) |
| GET/POST `/v1/admin/episodes?titleId=` ; PUT/DELETE `/v1/admin/episodes/:id` | CRUD; `sources` JSON array |
| GET/POST `/v1/admin/categories` ; PUT/DELETE `/v1/admin/categories/:id` | CRUD |
| GET/POST `/v1/admin/banners` ; PUT/DELETE `/v1/admin/banners/:id` | CRUD |
| GET `/v1/admin/users?q=` ; POST `/v1/admin/users/:id/ban` ; POST `/v1/admin/users/:id/unban` | user mgmt |
| GET/PUT `/v1/admin/settings` | key/value app settings |
| GET `/v1/admin/audit` | last 200 actions |
| POST `/v1/admin/upload/init` `{name,size,contentType,parts}` | -> `{uploadId}` (R2 only) |
| PUT `/v1/admin/upload/:uploadId/:n` | binary chunk (<=80MB) -> `{etag}` |
| POST `/v1/admin/upload/:uploadId/complete` `{parts:[{n,etag}]}` | -> `{key,size}` |
| POST `/v1/admin/password` `{old,new}` | change own password |

`Title` admin payload: `{type,name,nameEn,year,imdb,genres,poster,backdrop,description,categoryId,featured,published,rating}`
`Episode` payload: `{titleId,seasonId?,number,name,durationMin,subtitle,sizeMb,sources:[{quality,url,r2key?}],published}`

## 5. Server-side security

- Passwords: PBKDF2-SHA256, 120000 iterations, 16B random salt -> `pbkdf2$iters$saltB64$hashB64`.
- JWT HS256; admin 8h, user 30d; signature verified on every admin route.
- Rate limiting (KV sliding counter per IP): app 120/min, admin 60/min, auth 10/min -> 429.
- Admin lockout: 5 failed logins per (username+ip) -> 10 min lock.
- Timing-safe comparisons; parameterized D1 statements everywhere.
- Security headers: CSP, X-Frame-Options DENY, nosniff, Referrer-Policy, HSTS.
- Audit log for every admin mutation.
- Anti-CSRF: admin API is token-only (no cookies).
- Secrets (Workers encrypted env): `ECDH_SERVER_KEY` (P-256 JWK private), `JWT_SECRET`, `STREAM_SECRET`.
