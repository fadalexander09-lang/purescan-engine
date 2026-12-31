# محرك PureScan (`purescan-engine`) — الإصدار `v1.0.0`

> **مهارة مطوّرين (Developer Skill) + معمارية انطلاق معيارية (Starter Architecture)** مفتوحة المصدر (إنكليزية افتراضياً مع دعم كامل للعربية RTL) لبناء تطبيقات **الويب (PWA)** و**الموبايل (Android/iOS)** التي تجمع بين **فحص السمّية وسلامة المكونات (0–100)** و**جدول السعرات والقيمة الغذائية الكامل** مع طبقة تحقق داخلية.

**[Read the Primary English Documentation →](README.md)**

---

## أبرز المزايا في الإصدار `v1.0.0`
1. **محرك مزدوج (`@purescan/core`):** تقييم شفاف للسمّية (0–100) بـ 3 مستويات تشدد (`standard`، `moderate`، `strict`) + جدول سعرات وقيمة غذائية كامل (`kcal`، الماكروز، `%DV`، `NOVA 1–4`).
2. **موصلات APIs رسمية 2026 (`@purescan/connectors`):** Open Food Facts v2، Open Beauty Facts v2، USDA FoodData Central، US EPA CompTox CTX v1.2، PubChem PUG REST، وسكريبت ETL لـ EFSA OpenFoodTox 3.0.
3. **طبقة المراجعة الداخلية (`@purescan/verifier`):** مقارنة قاعدة البيانات مع الملصق الحي (OCR/Vision)، كشف تغيّر التركيبة، فحص تناسق السعرات (Atwater)، وحساب نسبة الثقة (0–100%).
4. **مرونة الإدخال والتعريب (`@purescan/inputs` و `@purescan/i18n`):** اختيار المدخلات (`barcode`، `label-vision`، `meal-vision`، `text-search`) مع الإنجليزية كلغة افتراضية والتبديل الفوري للعربية RTL.
5. **قوالب انطلاق جاهزة:** قالب ويب `templates/pwa-nextjs` وقالب موبايل `templates/mobile-expo` مع أتمتة GitHub Actions CI/CD.

---

## التشغيل السريع
```bash
git clone https://github.com/fadalexander09-lang/purescan-engine.git
cd purescan-engine
npm install
npm test
npm run demo
```

---

## خارطة الطريق (مكتملة `v1.0.0`)

- [x] **المرحلة 0:** تجهيز المهارات وحزمة `.mcp.json` واختبار الاتصال الحي بالـ APIs.
- [x] **المرحلة 1:** التأسيس، التوثيق، مخطط `result-schema.json`، والـ Developer Skill الكامل.
- [x] **المرحلة 2:** `@purescan/core` وحزم القواعد التنظيمية وسكريبت تحويل `EFSA OpenFoodTox 3.0`.
- [x] **المرحلة 3:** `@purescan/connectors` مع التخزين المؤقت وحماية حدود الطلبات.
- [x] **المرحلة 4:** `@purescan/verifier` و`@purescan/inputs` و`@purescan/i18n`.
- [x] **المرحلة 5:** قوالب `templates/pwa-nextjs` و`templates/mobile-expo`.
- [x] **المرحلة 6:** أتمتة GitHub Actions، العرض التوضيحي `npm run demo`، وإصدار `v1.0.0`.
