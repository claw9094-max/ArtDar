# ArtDar Robot — source

تطبيق ArtDar Robot: مخزن مشاريع ومخطط محتوى، عربي بالكامل، من اليمين للشمال، مخصص للموبايل.
المشاريع والبوستات محفوظة في D1 على الخادم، والصور والملفات في Google Drive الخاص بصاحب الحساب،
والواجهة بتقرا وتكتب من خلال Worker على Cloudflare Pages. مفيش أي توكن جوجل بيوصل للمتصفح.

ArtDar Robot is an Arabic RTL, mobile-first app: a project vault (renders, plans, site photos,
videos) plus a content planner (calendar, captions, hashtags) and a studio that exports
Instagram carousels and stories. Records live in Cloudflare D1, media lives in the owner's Google
Drive, and every Google call happens inside the Worker. The browser never receives a Google token.

Live: https://artdar.pages.dev

---

## 1. محتويات الحزمة / What is in the package

| ملف / File | إيه ده / What it is |
| --- | --- |
| `app.js` | الواجهة الأساسية: المشاريع، الغلاف، البوستات، الإعدادات / core UI: projects, covers, planner, settings |
| `app2.js` | الـ lightbox، الرندر، التقارير، أدوات مساعدة / lightbox, rendering, reports, helpers |
| `app3.js` | الورشة (استوديو): الكاروسيل والستوري، التصدير PNG/ZIP/PDF / studio: carousel + story, PNG/ZIP/PDF export |
| `sync.js` | المزامنة مع الخادم والدمج بين نسخة الجهاز ونسخة السيرفر / sync and merge between device and server |
| `session.js` | الدخول والخروج وحالة الجلسة / sign-in, sign-out, session state |
| `clients.js` | تبويب ملف العملاء (بيتبني بـ `CLIENTS=1`) / clients tab (built with `CLIENTS=1`) |
| `styles.css`, `fonts-src.css` | التنسيقات والخطوط / styles and embedded fonts |
| `index.tpl.html` | قالب الصفحة (`__ASSET_BASE__` و`__BUILD__` بيتبدلوا وقت البناء) / page template |
| `build.py` | سكربت البناء: بيجمّع JS وCSS، يولّد الأيقونات وmanifest وservice worker وversion.txt / build script |
| `subset_fonts.py`, `subset2.py` | أدوات تقليل حجم الخطوط / font subsetting helpers |
| `logo/master.jpg` | اللوجو الأصلي، وكل الأيقونات بتتولد منه / master logo, all icons derive from it |
| `assets/band-top.png`, `assets/band-rule.png` | شرايط فريم الكاروسيل والستوري / carousel and story frame bands |
| `privacy.html` | صفحة الخصوصية / privacy page |
| `owner.html` | شاشة المالك (لوحة إدارة الاتصال بالدرايف) / owner console page |
| `functions/` | Worker: كل مسارات `/api/*`، الدخول بجوجل، قراءة وكتابة D1، رفع الملفات لدرايف / all server routes |
| `functions/schema.sql`, `functions/schema-2.sql` | جداول D1 / D1 schema |
| `wrangler.toml.example` | مثال إعداد النشر / example deploy config |

مش موجود في الحزمة: أي أسرار، أي توكنات، أي بيانات مستخدمين، أي صور اختبار، أي ملف بناء جاهز
(`index.html`، `a/`، `icons/`، `sw.js`، `version.txt` كلهم بيتولدوا من `build.py`).

Not included: secrets, tokens, user data, test images, or build output. `index.html`, `a/`,
`icons/`, `sw.js`, `manifest.webmanifest`, `_headers` and `version.txt` are all produced by
`build.py`.

---

## 2. البناء / Build

```bash
pip install pillow
GATE=1 CLIENTS=1 python3 build.py
```

- `GATE=1` إجباري: الحزمة دي بتبني نسخة الإنتاج بس (فيها بوابة الدخول بجوجل). من غيره السكربت بيقف.
- `CLIENTS=1` يضيف تبويب ملف العملاء.
- `OUT` اختياري: مجلد الناتج (الافتراضي `../build` جنب مجلد المصدر). المجلد ده هو اللي بيتنشر.
- البناء بيطبع رقم build زي `build 1796699592`، وده اللي بيظهر في `/version.txt`.
- بعد البناء، انسخ `assets/band-top.png` و`assets/band-rule.png` لمجلد الناتج نفسه، لأن التطبيق
  بيطلبهم من جذر الموقع (`/band-top.png`، `/band-rule.png`).

`GATE=1` is required; the script refuses any other configuration. `OUT` sets the output directory
(default `../build`, which becomes the publish root). The script writes a timestamped asset folder
under `a/` so browsers never serve a stale bundle. Copy the two files from `assets/` to the root of
the output directory after building.

---

## 3. النشر على Cloudflare Pages / Deploy to Cloudflare Pages

```bash
npx wrangler@3 pages deploy . --project-name <your-project> --branch main
```

اتنفّذ من داخل مجلد البناء (اللي فيه `functions/` و`index.html`)، لأن wrangler بيجمّع الـ
`functions/` في اللحظة دي. لو عدّلت أي ملف في `functions/`، لازم تنشر من جديد.

Run it from inside the build output directory, because that is where Wrangler compiles
`functions/` into the Worker. Any change under `functions/` needs a new deploy.

---

## 4. الربط والبيانات / Bindings and data

| النوع / Kind | الاسم / Name | الاستخدام / Used for |
| --- | --- | --- |
| D1 | `DB` | المستخدمين، الجلسات، السجلات (مشاريع، بوستات، ميديا، إعدادات)، سجل الاتصال بالدرايف / users, sessions, records, owner connection |
| KV | `SESSIONS` | جلسات المستخدمين، توكن المالك (refresh token)، ومؤقتات / user sessions, owner refresh token |

الجداول في `functions/schema.sql` و`functions/schema-2.sql`. نفّذهم على قاعدة D1 قبل أول نشر:

```bash
npx wrangler@3 d1 execute DB --remote --file functions/schema.sql
npx wrangler@3 d1 execute DB --remote --file functions/schema-2.sql
```

The binding names matter: the code reads `env.DB` and `env.SESSIONS`. The IDs belong to whichever
Cloudflare account deploys this, so they are not shipped here; create the D1 database and the KV
namespace in your own account and put their IDs in `wrangler.toml` (see the example file).

---

## 5. المتغيرات / Environment variables

| المتغير / Variable | النوع / Type | من فين / Where it comes from |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | نص عادي / plain text | Google Cloud Console ← APIs & Services ← Credentials ← OAuth 2.0 Client ID (Web application) |
| `GOOGLE_CLIENT_SECRET` | سر / secret | نفس الشاشة، عند إنشاء العميل / same client, shown once when created |
| `READ_API` | نص عادي / plain text | `1` لتشغيل قراءة وكتابة البيانات من الخادم. لو مش موجود، التطبيق بيشتغل محلي بس / `1` enables the server data API |
| `OWNER_SETUP_CODE` | سر / secret (اختياري / optional) | كود تستخدمه مرة واحدة لربط درايف المالك / one-time code for the owner Drive connection |

حط الأسرار من غير ما تكتبها في أي ملف:

```bash
npx wrangler@3 pages secret put GOOGLE_CLIENT_SECRET --project-name <your-project>
npx wrangler@3 pages secret put OWNER_SETUP_CODE --project-name <your-project>
```

Never put the client secret, the owner refresh token or any API token in a file, in the repo, or
in the served bundle. `secret_text` variables read back empty from the API by design; the only
reliable test that a secret survived a config change is a fresh deploy that answers
`/api/session` with `{"signedIn":false}` rather than `{"error":"not_configured"}`.

---

## 6. جوجل / Google OAuth

- Authorised redirect URI: `https://<your-domain>/oauth2callback`
- Authorised JavaScript origin: `https://<your-domain>`
- Scopes: sign-in uses `openid email` only. The owner Drive connection uses
  `https://www.googleapis.com/auth/drive.file`.
- المسار: `/api/start` بيبني رابط جوجل، و`/oauth2callback` بيستقبل الكود ويحوّله لتوكن.
  كل نداءات Drive بتحصل داخل الـ Worker بتوكن المالك المخزّن في KV.

Any Google account can sign in and gets its own records. The storage Drive belongs to the account
that completed the owner connection once; every user's media is read and written there by the
Worker, never by the browser.

---

## 7. ملاحظات تشغيل / Operational notes

- الملفات اللي بتتمسح بتروح سلة المهملات في درايف، مفيش حذف نهائي / Drive deletions go to trash.
- كل كتابة بتحمل `rev`، والدمج بيحل التعارض بالأحدث، وبيحتفظ بملفات الطرف التاني / writes carry a
  revision and merges resolve to the newest record without dropping the other side's files.
- نسخة الجهاز (localStorage) بتفضل موجودة بعد الخروج، والمزامنة بتدمجها مع نسخة السيرفر بالـ id.
- الجلسات في KV، فإعادة النشر مش بتخرج حد / sessions live in KV, so a deploy does not sign anyone out.
