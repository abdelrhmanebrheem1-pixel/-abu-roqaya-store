# إعداد البيئة والأسرار — محلات طيور أبو رُقيّة

## Cloudflare Secret

| الاسم | مطلوب | الاستخدام |
|---|---|---|
| `ADMIN_PASSWORD_HASH` | نعم | تجزئة PBKDF2 لكلمة مرور مدير المتجر. تُولّد محليًا باستخدام `npm run hash-password -- "كلمة-مرور-قوية-وفريدة"` ثم تُضاف عبر `npx wrangler secret put ADMIN_PASSWORD_HASH`. |

لا تحفظ كلمة المرور الأصلية أو التجزئة في GitHub أو ملفات المصدر. `.dev.vars` للتطوير المحلي فقط ومضاف إلى `.gitignore`.

## متغيرات Wrangler العادية

| الاسم | القيمة الافتراضية | الوصف |
|---|---|---|
| `ADMIN_USERNAME` | `admin` | اسم دخول الإدارة. غيّره في `[vars]` قبل النشر إذا أردت. |
| `TZ_OFFSET_HOURS` | `2` | إزاحة توقيت التقارير عن UTC. مصر UTC+2 شتاءً وUTC+3 صيفًا؛ حدّث القيمة عند تغيير التوقيت. |

## Bindings المطلوبة

| النوع | Binding في الكود | اسم المورد المقترح |
|---|---|---|
| D1 | `DB` | `abu-roqaya-db` (`7ff6ec10-883b-41c2-b655-7c83269f9528` في حساب Mafia المرتبط) |
| KV | `MEDIA` | `abu-roqaya-media` (`652c11a348784cb18a6c79dd58dba8c4` في حساب Mafia المرتبط) |
| Workers Static Assets | `ASSETS` | `./public` |

المعرّفات الفعلية للحساب المرتبط موجودة بالفعل في `wrangler.toml`. عند نقل المشروع إلى حساب آخر، أنشئ الموارد هناك وحدّث المعرفات. أسماء الموارد وحدها لا تكفي.

## أسرار GitHub للنشر الاختياري

| الاسم | مطلوب لـ |
|---|---|
| `CLOUDFLARE_API_TOKEN` | GitHub Actions Deploy. يجب أن يملك أقل الصلاحيات اللازمة لـ Workers Scripts وD1 وKV. |
| `CLOUDFLARE_ACCOUNT_ID` | GitHub Actions Deploy. |
| `ADMIN_PASSWORD_HASH` | تجزئة PBKDF2 الناتجة من `npm run hash-password`؛ يستخدمها Workflow لضبط Worker Secret بعد أول نشر. |

لا تضع كلمة المرور الأصلية أو تجزئتها داخل ملفات المستودع. خزّن التجزئة في GitHub Actions Secrets فقط، أو اضبطها يدويًا بعد أول نشر باستخدام `npx wrangler secret put ADMIN_PASSWORD_HASH`.
