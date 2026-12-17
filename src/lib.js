// أدوات مشتركة: الاستجابات، التحقق من المدخلات، تحديد المعدل
export const UNITS = { kg: 'كيلو', half_kg: 'نصف كيلو', quarter_kg: 'ربع كيلو', piece: 'قطعة', pack: 'عبوة', carton: 'كرتونة' };
export const STATUSES = ['new', 'reviewing', 'preparing', 'out_for_delivery', 'delivered', 'cancelled'];
export const PAYMENTS = ['cod', 'cash_transfer', 'instapay'];
export const MAX_MONEY = 100_000_000; // 1,000,000 جنيه بالقروش

export class ApiError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}
export const bad = (m) => new ApiError(400, m);

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers },
  });
}

export async function readJson(request, maxBytes = 1_000_000) {
  const len = Number(request.headers.get('content-length') || 0);
  if (len > maxBytes) throw new ApiError(413, 'حجم الطلب كبير جدًا');
  const ct = request.headers.get('content-type') || '';
  if (!ct.includes('application/json')) throw bad('نوع المحتوى غير مدعوم');
  let text;
  try { text = await request.text(); } catch { throw bad('تعذّر قراءة الطلب'); }
  if (text.length > maxBytes) throw new ApiError(413, 'حجم الطلب كبير جدًا');
  try {
    const v = JSON.parse(text);
    if (v === null || typeof v !== 'object') throw 0;
    return v;
  } catch { throw bad('صيغة البيانات غير صحيحة'); }
}

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
export const toAsciiDigits = (s) =>
  String(s ?? '').replace(/[٠-٩]/g, (d) => ARABIC_DIGITS.indexOf(d)).replace(/[۰-۹]/g, (d) => PERSIAN_DIGITS.indexOf(d));

// تطبيع النص العربي للبحث (يتجاهل التشكيل والهمزات والتاء المربوطة…)
export const normAr = (s) =>
  toAsciiDigits(s).toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ').trim();

export function vStr(v, { label = 'الحقل', min = 0, max = 255, required = false } = {}) {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string') throw bad(`${label} غير صالح`);
  v = v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
  if (!v && required) throw bad(`${label} مطلوب`);
  if (v && v.length < min) throw bad(`${label} قصير جدًا (الحد الأدنى ${min} أحرف)`);
  if (v.length > max) throw bad(`${label} طويل جدًا (الحد الأقصى ${max} حرفًا)`);
  return v;
}

export function vInt(v, { label = 'القيمة', min = 0, max = 2_147_483_647, required = true } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw bad(`${label} مطلوب`);
    return null;
  }
  const n = typeof v === 'string' ? Number(toAsciiDigits(v)) : v;
  if (!Number.isInteger(n) || n < min || n > max) throw bad(`${label} غير صالح`);
  return n;
}

export function vNum(v, { label = 'الكمية', min = 0, max = 1_000_000, required = true } = {}) {
  if (v === undefined || v === null || v === '') {
    if (required) throw bad(`${label} مطلوبة`);
    return null;
  }
  const n = typeof v === 'string' ? Number(toAsciiDigits(v)) : v;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) throw bad(`${label} غير صالحة`);
  return n;
}

export const vMoney = (v, label = 'السعر', required = true) => vInt(v, { label, min: 0, max: MAX_MONEY, required });
export const vBool = (v) => (v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0);

export function vEnum(v, list, label) {
  if (!list.includes(v)) throw bad(`${label} غير صالح`);
  return v;
}

export function normPhone(v, label = 'رقم الهاتف', required = true) {
  let s = toAsciiDigits(v ?? '').replace(/[\s\-()]/g, '');
  if (!s) { if (required) throw bad(`${label} مطلوب`); return ''; }
  if (s.startsWith('+20')) s = '0' + s.slice(3);
  else if (s.startsWith('0020')) s = '0' + s.slice(4);
  else if (/^20\d{10}$/.test(s)) s = '0' + s.slice(2);
  if (!/^\+?\d{8,15}$/.test(s)) throw bad(`${label} غير صالح`);
  return s;
}

export function vIsoDate(v, label) {
  if (v === undefined || v === null || v === '') return null;
  const t = Date.parse(v);
  if (typeof v !== 'string' || Number.isNaN(t)) throw bad(`${label} غير صالح`);
  return new Date(t).toISOString();
}

export const dbTimeToIso = (s) => (s ? String(s).replace(' ', 'T') + 'Z' : null);
export const clientIp = (request) => request.headers.get('CF-Connecting-IP') || '0.0.0.0';

// تحديد معدل ذري: يرجع true إذا كان مسموحًا
export async function rateLimit(env, key, limit, windowSec) {
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits(key,count,window_start) VALUES(?,1,?)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN ? - window_start >= ? THEN 1 ELSE count + 1 END,
       window_start = CASE WHEN ? - window_start >= ? THEN ? ELSE window_start END
     RETURNING count`
  ).bind(key, now, now, windowSec, now, windowSec, now).first();
  return row.count <= limit;
}
export const clearRateLimit = (env, key) => env.DB.prepare('DELETE FROM rate_limits WHERE key=?').bind(key).run();

export function timingSafeEqual(a, b) {
  const x = new TextEncoder().encode(String(a));
  const y = new TextEncoder().encode(String(b));
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
