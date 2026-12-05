# راهنمای استقرار مو‌گپ (قدم‌به‌قدم)

## وضعیت فعلی (از قبل انجام شده)

- ✅ دیتابیس D1 با نام `mogap-db` ساخته شد و اسکیمای ۱۰ جدوله اعمال شد
- ✅ فضای KV برای rate-limit ساخته شد
- ✅ Worker با نام `mogap-api` دیپلوی شد: https://mogap-api.kmdnne3panel.workers.dev
- ✅ Secrets رمزنگاری (ECDH_SERVER_KEY, JWT_SECRET, STREAM_SECRET) تنظیم شد
- ✅ حساب ادمین اولیه ساخته شد
- ✅ پنل مدیریت build و داخل Worker سرو می‌شود

## دستورات مفید

```bash
cd backend
export CLOUDFLARE_API_TOKEN=<توکن>
export CLOUDFLARE_ACCOUNT_ID=0d60cf98ed5de613491d781451151a88

# اعمال تغییرات دیتابیس
npx wrangler d1 execute mogap-db --remote --file migrations/0001_init.sql -y

# دیپلوی مجدد (بعد از تغییر بک‌اند یا پنل)
cd ../admin && npm run build && cd ../backend && npx wrangler deploy

# تغییر Secrets
printf '%s' 'مقدار' | npx wrangler secret put JWT_SECRET

# تست E2E
node scripts/e2e_test.mjs
```

## افزودن ادمین جدید

```bash
# هش بسازید
node -e "
import('node:crypto').then(async c => {
  const crypto = c.webcrypto;
  const pass = 'رمز-جدید';
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:100000}, base, 256));
  const b64 = b => Buffer.from(b).toString('base64');
  console.log('pbkdf2\$100000\$' + b64(salt) + '\$' + b64(bits));
})"
npx wrangler d1 execute mogap-db --remote --command "INSERT INTO admins (username,pass_hash,created_at) VALUES ('user2','هش-بالا',$(date +%s000))" -y
```

## فعال‌سازی R2 (آپلود ویدیو مستقیم در پنل)

۱. https://dash.cloudflare.com → منوی **R2 Object Storage** → دکمه **Enable / خرید پلن** (رایگان تا ۱۰ گیگ)
۲. `cd backend && npx wrangler r2 bucket create mogap-media`
۳. در `backend/wrangler.toml` این بخش را از کامنت خارج کنید:
```toml
[[r2_buckets]]
binding = "MEDIA"
bucket_name = "mogap-media"
```
۴. `npx wrangler deploy`
۵. حالا در پنل مدیریت دکمه آپلود کنار هر source کار می‌کند (آپلود chunk-based تا فایل‌های بزرگ).

## اپ اندروید و APK

- ساخت APK خودکار: هر push به `main` → تب **Actions** → بیلد → آپلود در **Releases/latest**
- ساخت دستی: تب Actions → «Build MoGap APK» → Run workflow
- کلید امضا (`release.keystore`) به‌صورت Secret در مخزن ذخیره شده — **پشتیبان بگیرید**؛ بدون آن امکان انتشار آپدیت با همان امضا وجود ندارد.
- تغییر آدرس API: `android/app/build.gradle.kts` → `API_BASE`

## تغییر نسخه اپ

- `android/app/build.gradle.kts`: `versionCode` و `versionName`
- `backend/wrangler.toml` + پنل مدیریت → تنظیمات: `version` و `min_ver` (برای force update)

## به‌روزرسانی نسخه ۲ پنل (تغییرات دیتابیس الزامی است)

قبل از دیپلوی نسخه جدید، مایگریشن ۰۰۰۲ را اعمال کنید:

```bash
cd backend
export CLOUDFLARE_API_TOKEN=<توکن>
npx wrangler d1 execute mogap-db --remote --file migrations/0002_features.sql -y
cd ../admin && npm run build && cd ../backend && npx wrangler deploy
```

این مایگریشن اضافه می‌کند: جدول‌های `links`، `plans`، `subscriptions`، `purchases`، `notifications`، `view_stats`، ستون‌های جدید فیلم (کشور، کارگردان، بازیگران، رده سنی، مدت‌زمان، تریلر، زیرنویس، دانلود، پیشنهاد سردبیر)، ستون نقش برای مدیران و کاربران، و تصویر اختصاصی اپیزود.

## تست E2E

```bash
# روی محیط production
node scripts/e2e_test.mjs

# روی محیط local (بعد از wrangler dev)
E2E_BASE=http://127.0.0.1:8787 node scripts/e2e_test.mjs
```
۴۴ تست شامل: رمزنگاری سرتاسری، ضد-replay، ورود/ثبت‌نام، CRUD کامل، لینک‌ها، VIP، اعلان‌ها، مدیران، بکاپ و آمار.
