# ArtDar Robot

تطبيق ArtDar لإدارة المشاريع ومخطط المحتوى: مخزن مشاريع (رندرات، بلانات، صور موقع، فيديوهات) ومخطط بوستات للإنستجرام بكابشن وهاشتاجات، بواجهة عربية RTL مبنية للموبايل أولًا.

## البنية

- `index.tpl.html` قالب الصفحة، و`build.py` يبني منه `index.html` والأيقونات وملفات `a/<build>/app.js|app.css` و`version.txt`.
- `app.js` + `app2.js` + `sync.js` + `session.js` + `app3.js` + `clients.js` + `imgcache.js` هي التطبيق كله، بتتبني في ملف واحد عند البناء.
- `styles.css` نظام التصميم (متغيرات الألوان في `:root`، واللوحة الثانية `html[data-pal="gold"]`).
- `functions/` دوال Cloudflare Pages: الجلسة، ورفع/قراءة الميديا من درايف صاحب الحساب عبر Worker.
- `logo/` أيقونات التطبيق من الماستر، و`pdfjs/` لعرض ملفات PDF.
- `smoke.mjs` مجموعة الاختبارات التي تُشغَّل على النسخة المنشورة قبل أي نشر.

## البناء والنشر

```bash
GATE=1 CLIENTS=1 PREVIEW=0 OUT=<dir> python3 build.py
```

ثم نشر مجلد البناء على Cloudflare Pages. ملفات `functions/` و`privacy.html` و`pdfjs/` لازم تروح مع كل نشر.

## الاختبارات

```bash
BASE=https://<host> MODE=readonly FROM=1 TO=27 node smoke.mjs
BASE=https://<host> MODE=readonly FROM=28 TO=45 node smoke.mjs
```

## الحالة المنشورة

- الإنتاج: بناء `1796933065` / نشر `7abddb28`
