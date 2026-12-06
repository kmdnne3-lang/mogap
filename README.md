# مو‌گپ (MoGap) — پلتفرم فیلم و سریال

پلتفرم کامل استریم فیلم و سریال شامل **اپلیکیشن اندروید**، **بک‌اند کلادفلر** و **پنل مدیریت وب**.

## بخش‌های پروژه

| مسیر | توضیح |
|---|---|
| `android/` | اپ اندروید Kotlin + Jetpack Compose + Media3 (مینیمم اندروید ۷) |
| `backend/` | Cloudflare Worker — API رمزنگاری‌شده + پنل مدیریت + استریم |
| `admin/` | سورس پنل مدیریت (React + Vite، فارسی RTL) |
| `docs/` | قرارداد API، راهنمای استقرار و امنیت |

## لینک‌های زنده

- **پنل مدیریت:** https://mogap-api.kmdnne3panel.workers.dev
- **API:** https://mogap-api.kmdnne3panel.workers.dev/v1/keys
- **APK:** تب **Releases** مخزن → نسخه `latest` → `MoGap-v1.0.0.apk`

ساخت APK هر بار روی push به `main` به‌صورت خودکار با GitHub Actions انجام می‌شود و در Releases آپلود می‌شود.

## معماری امنیتی (خلاصه)

- **رمزنگاری سرتاسر API:** ECDH P-256 + HKDF + AES-256-GCM برای همه ترافیک اپ؛ کلید خصوصی سرور فقط به‌صورت Secret در Worker.
- **ضد ریپلی:** nonce + timestamp در هر درخواست.
- **امنیت سرور:** PBKDF2 برای رمزها، JWT امضاشده، Rate-limit و قفل حساب ادمین، لاگ امنیتی (Audit)، هدرهای امنیتی (CSP و ...).
- **ضد دی‌کامپایل اپ:** R8 کامل (minify + obfuscate + repackage + resource shrink).
- **ضد دیباگ/تامپر اپ:** تشخیص روت، دیباگر، نسخه debuggable و امضای APK در زمان اجرا.
- **امنیت شبکه اپ:** حذف ترافیک plaintext، کانفیگ امن شبکه، ذخیره توکن در EncryptedSharedPreferences.

جزئیات کامل: `docs/SECURITY.md`

## استقرار مجدد / توسعه

```bash
cd admin && npm install && npm run build   # ساخت پنل
cd ../backend && npx wrangler deploy       # دیپلوی API + پنل
```

راهنمای قدم‌به‌قدم: `docs/DEPLOY.md`

## فعال‌سازی آپلود R2 (اختیاری)

۱. در داشبورد کلادفلر: **R2 → Enable** (یک کلیک)
۲. `cd backend && npx wrangler r2 bucket create mogap-media`
۳. در `backend/wrangler.toml` بخش `[[r2_buckets]]` را uncomment کنید
۴. `npx wrangler deploy`

تا فعال‌سازی R2، همه‌چیز با لینک خارجی ویدیو کار می‌کند و آپلود در پنل پیام «R2 فعال نیست» می‌دهد.

## سلب مسئولیت قانونی

این پلتفرم فقط زیرساخت است. مسئولیت محتوای آپلودشده و مجوز پخش آن بر عهده مدیر سرویس است.
