// يولّد تجزئة كلمة مرور الإدارة. الاستخدام:  node scripts/hash-password.mjs "كلمة-المرور" [iterations]
// ثم ضع الناتج في Cloudflare Secret باسم ADMIN_PASSWORD_HASH. لا تحفظ كلمة المرور نفسها في أي ملف.
import { hashPassword } from '../src/auth.js';
const [argPassword, it] = process.argv.slice(2);
const pw = argPassword || process.env.ADMIN_PASSWORD;
const iterations = it === undefined ? 100000 : Number(it);
if (!pw || pw.length < 12) { console.error('اكتب كلمة مرور قوية من 12 حرفًا على الأقل:\n  node scripts/hash-password.mjs "كلمة-مرور-طويلة-وفريدة"'); process.exit(1); }
if (!Number.isInteger(iterations) || iterations < 1000 || iterations > 100000) { console.error('عدد الدورات يجب أن يكون رقمًا صحيحًا بين 1000 و100000.'); process.exit(1); }
console.log(await hashPassword(pw, iterations));
