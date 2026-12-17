// الإعدادات + استعلام المنتجات + حساب الأسعار من السيرفر
import { bad, ApiError, vInt, vNum, MAX_MONEY } from './lib.js';

export const SETTINGS_SCHEMA = {
  store_name: { t: 's', max: 80, label: 'اسم المتجر', required: true },
  tagline: { t: 's', max: 160, label: 'الوصف المختصر' },
  phone: { t: 'phone', label: 'رقم الهاتف' },
  whatsapp: { t: 'phone', label: 'رقم واتساب' },
  address: { t: 's', max: 250, label: 'العنوان' },
  description: { t: 's', max: 400, label: 'وصف المتجر' },
  privacy_policy: { t: 's', max: 10000, label: 'سياسة الخصوصية' },
  welcome_message: { t: 's', max: 300, label: 'رسالة الترحيب' },
  transfer_details: { t: 's', max: 600, label: 'بيانات التحويل' },
  delivery_fee_cents: { t: 'money', label: 'رسوم التوصيل' },
  free_delivery_min_cents: { t: 'money', label: 'حد التوصيل المجاني' },
  min_order_cents: { t: 'money', label: 'الحد الأدنى للطلب' },
  payment_cod: { t: 'bool' },
  payment_cash_transfer: { t: 'bool' },
  payment_instapay: { t: 'bool' },
  hero_show_mobile: { t: 'bool' },
  hero_show_desktop: { t: 'bool' },
  logo_media_id: { t: 'media' },
  hero_media_id: { t: 'media' },
};

export async function getSettings(env) {
  const { results } = await env.DB.prepare('SELECT key,value FROM settings').all();
  const raw = Object.fromEntries(results.map((r) => [r.key, r.value]));
  const out = {};
  for (const [k, def] of Object.entries(SETTINGS_SCHEMA)) {
    const v = raw[k] ?? '';
    out[k] = def.t === 'bool' ? v === '1' : def.t === 'money' ? Number(v) || 0 : def.t === 'media' ? (v ? Number(v) : null) : v;
  }
  return out;
}

export async function getPublicSettings(env) {
  const s = await getSettings(env);
  return {
    ...s,
    logo_url: s.logo_media_id ? `/media/${s.logo_media_id}` : null,
    hero_url: s.hero_media_id ? `/media/${s.hero_media_id}` : null,
  };
}

const OFFER_SUB = `(SELECT x.id FROM offers x WHERE x.product_id=p.id AND x.active=1
  AND (x.starts_at IS NULL OR x.starts_at<=?) AND (x.ends_at IS NULL OR x.ends_at>=?)
  ORDER BY x.new_price_cents ASC, x.id DESC LIMIT 1)`;

const SELECT_PRODUCT = `SELECT p.id,p.name,p.description,p.category_id,p.price_cents,p.unit,p.qty_step,p.image_media_id,
  p.active,p.available,p.is_special,c.name AS category_name,c.active AS category_active,
  i.track,i.quantity,o.id AS offer_id,o.old_price_cents AS offer_old,o.new_price_cents AS offer_new,o.ends_at AS offer_ends
  FROM products p JOIN categories c ON c.id=p.category_id
  LEFT JOIN inventory i ON i.product_id=p.id
  LEFT JOIN offers o ON o.id=${OFFER_SUB}`;

export function mapProduct(r, admin = false) {
  const hasOffer = r.offer_id != null;
  const price = hasOffer ? r.offer_new : r.price_cents;
  const old = hasOffer ? r.offer_old : null;
  const inStock = r.track ? r.quantity > 0 : true;
  const p = {
    id: r.id, name: r.name, description: r.description,
    category_id: r.category_id, category_name: r.category_name,
    unit: r.unit, qty_step: r.qty_step,
    image: r.image_media_id ? `/media/${r.image_media_id}` : null,
    price_cents: price, old_price_cents: old,
    discount_percent: old && old > price ? Math.round((1 - price / old) * 100) : 0,
    is_special: !!r.is_special || hasOffer,
    has_offer: hasOffer, offer_ends: r.offer_ends || null,
    available: !!r.available && inStock,
    max_qty: r.track ? r.quantity : null,
  };
  if (admin) {
    Object.assign(p, {
      base_price_cents: r.price_cents, image_media_id: r.image_media_id,
      active: !!r.active, manual_available: !!r.available, special_flag: !!r.is_special,
      track_stock: !!r.track, stock_qty: r.track ? r.quantity : (r.quantity ?? 0),
    });
  }
  return p;
}

// publicOnly: منتجات ظاهرة فقط وأقسامها مفعّلة
export async function fetchProducts(env, { ids, categoryId, q, special, limit = 60, offset = 0, publicOnly = true, admin = false } = {}) {
  const now = new Date().toISOString();
  const where = []; const binds = [now, now];
  if (publicOnly) where.push('p.active=1 AND c.active=1');
  if (ids) { where.push(`p.id IN (${ids.map(() => '?').join(',')})`); binds.push(...ids); }
  if (categoryId) { where.push('p.category_id=?'); binds.push(categoryId); }
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    where.push(`(p.search_key LIKE ? ESCAPE '\\' OR c.search_key LIKE ? ESCAPE '\\')`);
    binds.push(like, like);
  }
  if (special) where.push('(p.is_special=1 OR o.id IS NOT NULL)');
  const sql = `${SELECT_PRODUCT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY ${special ? 'o.id IS NULL, ' : ''}p.id DESC LIMIT ? OFFSET ?`;
  binds.push(limit, offset);
  const { results } = await env.DB.prepare(sql).bind(...binds).all();
  return results.map((r) => mapProduct(r, admin));
}

export const lineTotal = (unitCents, qty) => Math.round(unitCents * qty);

// يحسب السلة بالكامل من قاعدة البيانات — لا يُوثَق بأي سعر قادم من المتصفح
export async function priceCart(env, rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) throw bad('السلة فارغة');
  if (rawItems.length > 60) throw bad('عدد المنتجات في السلة كبير جدًا');
  const merged = new Map();
  for (const it of rawItems) {
    const id = vInt(it?.product_id ?? it?.id, { label: 'المنتج', min: 1 });
    const qty = vNum(it?.qty, { label: 'الكمية', min: 0.0001, max: 1000 });
    merged.set(id, (merged.get(id) || 0) + qty);
  }
  const products = await fetchProducts(env, { ids: [...merged.keys()], limit: 100, publicOnly: true });
  const byId = new Map(products.map((p) => [p.id, p]));
  const lines = []; const problems = [];
  for (const [id, qty] of merged) {
    const p = byId.get(id);
    if (!p) { problems.push({ product_id: id, missing: true, message: 'أحد المنتجات لم يعد متاحًا وتمت إزالته من السلة' }); continue; }
    const ratio = qty / p.qty_step;
    let problem = null;
    if (Math.abs(ratio - Math.round(ratio)) > 1e-6) problem = `الكمية المطلوبة من «${p.name}» غير صحيحة (الوحدة ${p.qty_step})`;
    else if (!p.available) problem = `«${p.name}» غير متوفر حاليًا`;
    else if (p.max_qty !== null && qty > p.max_qty + 1e-9) problem = `الكمية المتاحة من «${p.name}» هي ${p.max_qty} فقط`;
    if (problem) problems.push({ product_id: id, message: problem });
    const original = p.old_price_cents ?? p.price_cents;
    lines.push({
      product_id: id, name: p.name, category_name: p.category_name, unit: p.unit, qty, qty_step: p.qty_step,
      image: p.image, available: p.available, max_qty: p.max_qty,
      unit_price_cents: p.price_cents, original_price_cents: original,
      line_total_cents: lineTotal(p.price_cents, qty),
      line_discount_cents: lineTotal(original, qty) - lineTotal(p.price_cents, qty),
      ok: !problem,
    });
  }
  const good = lines.filter((l) => l.ok);
  const subtotal = good.reduce((a, l) => a + l.line_total_cents, 0);
  const discount = good.reduce((a, l) => a + l.line_discount_cents, 0);
  const s = await getSettings(env);
  const fee = s.free_delivery_min_cents > 0 && subtotal >= s.free_delivery_min_cents ? 0 : s.delivery_fee_cents;
  if (subtotal > MAX_MONEY) throw bad('قيمة الطلب كبيرة جدًا');
  return {
    lines, problems, subtotal_cents: subtotal, discount_cents: discount,
    delivery_fee_cents: good.length ? fee : 0, total_cents: subtotal + (good.length ? fee : 0),
    min_order_cents: s.min_order_cents, settings: s,
  };
}
