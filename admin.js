// واجهات لوحة الإدارة (كلها محمية بالجلسة + CSRF ما عدا تسجيل الدخول)
import {
  ApiError, bad, json, readJson, vStr, vInt, vNum, vMoney, vBool, vEnum, vIsoDate, normPhone, normAr,
  rateLimit, clearRateLimit, clientIp, timingSafeEqual, dbTimeToIso, UNITS, STATUSES,
} from './lib.js';
import { verifyPassword, createSession, clearCookie, checkOrigin, getSession, sha256Hex, SESSION_COOKIE } from './auth.js';
import { saveMedia, releaseMedia, mediaExists, deleteMedia, KINDS } from './media.js';
import { SETTINGS_SCHEMA, getSettings, fetchProducts } from './catalog.js';

const ok = (extra = {}) => json({ ok: true, ...extra });
const notFound = (what = 'العنصر') => new ApiError(404, `${what} غير موجود`);
const id = (params) => vInt(params.id, { label: 'المعرّف', min: 1 });

// ---------- الدخول والخروج ----------
async function login({ env, request }) {
  checkOrigin(request);
  const ipKey = `login:${clientIp(request)}`;
  if (!(await rateLimit(env, ipKey, 8, 900))) throw new ApiError(429, 'محاولات دخول كثيرة. انتظر 15 دقيقة ثم حاول مرة أخرى');
  const body = await readJson(request, 5000);
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!env.ADMIN_PASSWORD_HASH) throw new ApiError(503, 'لم يتم ضبط كلمة مرور الإدارة بعد. راجع ملف README (السر ADMIN_PASSWORD_HASH)');
  const expectedUser = env.ADMIN_USERNAME || 'admin';
  const passOk = await verifyPassword(password.slice(0, 200), env.ADMIN_PASSWORD_HASH);
  const userOk = timingSafeEqual(username, expectedUser);
  if (!passOk || !userOk) throw new ApiError(401, 'اسم المستخدم أو كلمة المرور غير صحيحة');
  await clearRateLimit(env, ipKey);
  await env.DB.prepare('DELETE FROM rate_limits WHERE window_start < ?').bind(Math.floor(Date.now() / 1000) - 86400).run();
  const s = await createSession(env, request);
  return json({ ok: true, csrf: s.csrf, username: expectedUser }, 200, { 'set-cookie': s.cookie });
}

async function logout({ env, request, session }) {
  await env.DB.prepare('DELETE FROM admin_sessions WHERE id=?').bind(session.id).run();
  return json({ ok: true }, 200, { 'set-cookie': clearCookie(request) });
}

async function me({ env, request }) {
  const s = await getSession(env, request);
  if (!s) throw new ApiError(401, 'يجب تسجيل الدخول أولًا');
  return json({ ok: true, csrf: s.csrf_token, username: env.ADMIN_USERNAME || 'admin' });
}

// ---------- الإحصائيات والتقارير ----------
async function stats({ env }) {
  const off = Number(env.TZ_OFFSET_HOURS ?? 2);
  const mod = `${off >= 0 ? '+' : ''}${Number.isFinite(off) ? off : 2} hours`;
  const one = async (sql, ...b) => (await env.DB.prepare(sql).bind(...b).first());
  const [t, st, daily, monthly, topProducts, topCategories] = await Promise.all([
    one(`SELECT
      (SELECT COUNT(*) FROM orders) AS orders,
      (SELECT COUNT(*) FROM orders WHERE status='new') AS new_orders,
      (SELECT COALESCE(SUM(total_cents),0) FROM orders WHERE status='delivered') AS sales_cents,
      (SELECT COUNT(*) FROM products) AS products,
      (SELECT COUNT(*) FROM products p LEFT JOIN inventory i ON i.product_id=p.id
         WHERE p.available=0 OR (i.track=1 AND i.quantity<=0)) AS out_of_stock,
      (SELECT COUNT(*) FROM customers) AS customers,
      (SELECT COUNT(*) FROM orders WHERE status='cancelled') AS cancelled_orders,
      (SELECT COALESCE(SUM(total_cents),0) FROM orders WHERE status='cancelled') AS cancelled_cents`),
    env.DB.prepare('SELECT status, COUNT(*) AS n FROM orders GROUP BY status').all(),
    env.DB.prepare(`SELECT date(created_at, ?) AS day, COUNT(*) AS orders, SUM(total_cents) AS sales_cents FROM orders
      WHERE status='delivered' AND date(created_at, ?) >= date('now', ?, '-29 days') GROUP BY day ORDER BY day`).bind(mod, mod, mod).all(),
    env.DB.prepare(`SELECT strftime('%Y-%m', created_at, ?) AS month, COUNT(*) AS orders, SUM(total_cents) AS sales_cents FROM orders
      WHERE status='delivered' AND strftime('%Y-%m', created_at, ?) >= strftime('%Y-%m', 'now', ?, '-11 months') GROUP BY month ORDER BY month`).bind(mod, mod, mod).all(),
    env.DB.prepare(`SELECT oi.name, oi.unit, SUM(oi.qty) AS qty, SUM(oi.line_total_cents) AS revenue_cents, COUNT(DISTINCT oi.order_id) AS orders
      FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.status!='cancelled'
      GROUP BY oi.name, oi.unit ORDER BY revenue_cents DESC LIMIT 10`).all(),
    env.DB.prepare(`SELECT oi.category_name AS name, COUNT(DISTINCT oi.order_id) AS orders, SUM(oi.line_total_cents) AS revenue_cents
      FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.status!='cancelled' AND oi.category_name!=''
      GROUP BY oi.category_name ORDER BY orders DESC, revenue_cents DESC LIMIT 10`).all(),
  ]);
  return json({
    totals: t, by_status: st.results, daily: daily.results, monthly: monthly.results,
    top_products: topProducts.results, top_categories: topCategories.results,
    notes: { sales: 'المبيعات = مجموع الطلبات بحالة «تم التسليم» فقط', top: 'الأكثر مبيعًا/طلبًا يشمل كل الطلبات غير الملغاة' },
  });
}

// ---------- الطلبات ----------
const orderRow = (o) => ({ ...o, created_at: dbTimeToIso(o.created_at), updated_at: dbTimeToIso(o.updated_at) });

async function listOrders({ env, url }) {
  const sp = url.searchParams;
  const where = []; const b = [];
  const status = sp.get('status');
  if (status) { where.push('status=?'); b.push(vEnum(status, STATUSES, 'الحالة')); }
  const q = (sp.get('q') || '').trim().slice(0, 60);
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    where.push(`(order_no LIKE ? ESCAPE '\\' OR customer_name LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\')`);
    b.push(like, like, `%${normPhoneSafe(q)}%`);
  }
  const limit = Math.min(vInt(sp.get('limit') || 50, { min: 1, max: 200 }), 200);
  const offset = vInt(sp.get('offset') || 0, { min: 0, max: 100000 });
  const { results } = await env.DB.prepare(
    `SELECT id,order_no,customer_name,phone,area,status,payment_method,total_cents,created_at FROM orders
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT ? OFFSET ?`).bind(...b, limit + 1, offset).all();
  return json({ orders: results.slice(0, limit).map(orderRow), has_more: results.length > limit });
}
const normPhoneSafe = (q) => { try { return normPhone(q); } catch { return q.replace(/[\\%_]/g, ''); } };

async function getOrder({ env, params }) {
  const o = await env.DB.prepare('SELECT * FROM orders WHERE id=?').bind(id(params)).first();
  if (!o) throw notFound('الطلب');
  const { results } = await env.DB.prepare('SELECT * FROM order_items WHERE order_id=? ORDER BY id').bind(o.id).all();
  const settings = await getSettings(env);
  return json({ order: orderRow(o), items: results, store: { name: settings.store_name, phone: settings.phone, address: settings.address } });
}

async function setOrderStatus({ env, request, params }) {
  const oid = id(params);
  const status = vEnum((await readJson(request, 2000)).status, STATUSES, 'الحالة');
  const o = await env.DB.prepare('SELECT id,status FROM orders WHERE id=?').bind(oid).first();
  if (!o) throw notFound('الطلب');
  if (o.status === status) return ok({ status });
  if (o.status === 'cancelled') throw new ApiError(409, 'لا يمكن تعديل طلب ملغي');
  if (status === 'cancelled') {
    if (o.status === 'delivered') throw new ApiError(409, 'لا يمكن إلغاء طلب تم تسليمه');
    // إعادة المخزون مرة واحدة فقط: مشروطة بـ stock_deducted=1 داخل نفس المعاملة
    await env.DB.batch([
      env.DB.prepare(`UPDATE inventory SET quantity = quantity + (SELECT SUM(oi.qty) FROM order_items oi WHERE oi.order_id=? AND oi.product_id=inventory.product_id), updated_at=datetime('now')
        WHERE track=1 AND product_id IN (SELECT product_id FROM order_items WHERE order_id=? AND product_id IS NOT NULL)
        AND EXISTS (SELECT 1 FROM orders WHERE id=? AND stock_deducted=1 AND status NOT IN ('cancelled','delivered'))`).bind(oid, oid, oid),
      env.DB.prepare(`UPDATE orders SET status='cancelled', stock_deducted=0, updated_at=datetime('now') WHERE id=? AND status NOT IN ('cancelled','delivered')`).bind(oid),
    ]);
  } else {
    await env.DB.prepare(`UPDATE orders SET status=?, updated_at=datetime('now') WHERE id=? AND status!='cancelled'`).bind(status, oid).run();
  }
  return ok({ status });
}

// ---------- المنتجات ----------
function parseProduct(b, { partialStock = false } = {}) {
  const name = vStr(b.name, { label: 'اسم المنتج', required: true, max: 120 });
  const description = vStr(b.description, { label: 'الوصف', max: 600 });
  const unit = vEnum(b.unit, Object.keys(UNITS), 'وحدة البيع');
  const track = vBool(b.track_stock);
  return {
    name, description, search_key: normAr(`${name} ${description}`),
    category_id: vInt(b.category_id, { label: 'القسم', min: 1 }),
    price_cents: vMoney(b.price_cents),
    unit, qty_step: vNum(b.qty_step ?? 1, { label: 'خطوة الكمية', min: 0.01, max: 100 }),
    image_media_id: vInt(b.image_media_id, { label: 'الصورة', min: 1, required: false }),
    active: vBool(b.active), available: vBool(b.manual_available ?? 1), is_special: vBool(b.special_flag),
    track, stock: track ? vNum(b.stock_qty ?? 0, { label: 'الكمية المتاحة', min: 0, max: 10_000_000 }) : 0,
  };
}

async function assertRefs(env, p) {
  if (!(await env.DB.prepare('SELECT 1 AS x FROM categories WHERE id=?').bind(p.category_id).first())) throw bad('القسم المختار غير موجود');
  if (p.image_media_id && !(await mediaExists(env, p.image_media_id))) throw bad('الصورة المرفوعة غير موجودة. أعد رفعها');
}

async function listAdminProducts({ env, url }) {
  const sp = url.searchParams;
  const q = normAr(sp.get('q') || '').slice(0, 60);
  const category = sp.get('category') ? vInt(sp.get('category'), { min: 1 }) : undefined;
  const products = await fetchProducts(env, { q: q || undefined, categoryId: category, limit: 200, publicOnly: false, admin: true });
  return json({ products });
}

async function createProduct({ env, request }) {
  const p = parseProduct(await readJson(request));
  await assertRefs(env, p);
  const res = await env.DB.batch([
    env.DB.prepare(`INSERT INTO products(category_id,name,description,search_key,price_cents,unit,qty_step,image_media_id,active,available,is_special)
      VALUES(?,?,?,?,?,?,?,?,?,?,?) RETURNING id`).bind(p.category_id, p.name, p.description, p.search_key, p.price_cents, p.unit, p.qty_step, p.image_media_id, p.active, p.available, p.is_special),
    env.DB.prepare('INSERT INTO inventory(product_id,track,quantity) VALUES(last_insert_rowid(),?,?)').bind(p.track, p.stock),
  ]);
  return json({ ok: true, id: res[0].results[0].id }, 201);
}

async function updateProduct({ env, request, params }) {
  const pid = id(params);
  const p = parseProduct(await readJson(request));
  const old = await env.DB.prepare('SELECT image_media_id FROM products WHERE id=?').bind(pid).first();
  if (!old) throw notFound('المنتج');
  await assertRefs(env, p);
  await env.DB.batch([
    env.DB.prepare(`UPDATE products SET category_id=?,name=?,description=?,search_key=?,price_cents=?,unit=?,qty_step=?,image_media_id=?,active=?,available=?,is_special=?,updated_at=datetime('now') WHERE id=?`)
      .bind(p.category_id, p.name, p.description, p.search_key, p.price_cents, p.unit, p.qty_step, p.image_media_id, p.active, p.available, p.is_special, pid),
    env.DB.prepare(`INSERT INTO inventory(product_id,track,quantity) VALUES(?,?,?)
      ON CONFLICT(product_id) DO UPDATE SET track=excluded.track, quantity=excluded.quantity, updated_at=datetime('now')`).bind(pid, p.track, p.stock),
  ]);
  if (old.image_media_id && old.image_media_id !== p.image_media_id) await releaseMedia(env, old.image_media_id);
  return ok();
}

async function deleteProduct({ env, params }) {
  const pid = id(params);
  const old = await env.DB.prepare('SELECT image_media_id FROM products WHERE id=?').bind(pid).first();
  if (!old) throw notFound('المنتج');
  await env.DB.prepare('DELETE FROM products WHERE id=?').bind(pid).run(); // الطلبات القديمة تحتفظ بنسخة الاسم والسعر
  await releaseMedia(env, old.image_media_id);
  return ok();
}

// ---------- الأقسام ----------
const catImage = (r) => ({ ...r, image: r.image_media_id ? `/media/${r.image_media_id}` : null, active: !!r.active });

async function listAdminCategories({ env }) {
  const { results } = await env.DB.prepare(
    `SELECT c.id,c.name,c.image_media_id,c.active,c.sort_order,(SELECT COUNT(*) FROM products p WHERE p.category_id=c.id) AS products_count
     FROM categories c ORDER BY c.sort_order,c.id`).all();
  return json({ categories: results.map(catImage) });
}

function parseCategory(b) {
  const name = vStr(b.name, { label: 'اسم القسم', required: true, max: 80 });
  return { name, search_key: normAr(name), image_media_id: vInt(b.image_media_id, { label: 'الصورة', min: 1, required: false }), active: vBool(b.active ?? 1) };
}

async function createCategory({ env, request }) {
  const c = parseCategory(await readJson(request));
  if (c.image_media_id && !(await mediaExists(env, c.image_media_id))) throw bad('الصورة المرفوعة غير موجودة. أعد رفعها');
  const r = await env.DB.prepare(`INSERT INTO categories(name,search_key,image_media_id,active,sort_order)
    VALUES(?,?,?,?,(SELECT COALESCE(MAX(sort_order),0)+1 FROM categories)) RETURNING id`).bind(c.name, c.search_key, c.image_media_id, c.active).first();
  return json({ ok: true, id: r.id }, 201);
}

async function updateCategory({ env, request, params }) {
  const cid = id(params);
  const c = parseCategory(await readJson(request));
  const old = await env.DB.prepare('SELECT image_media_id FROM categories WHERE id=?').bind(cid).first();
  if (!old) throw notFound('القسم');
  if (c.image_media_id && !(await mediaExists(env, c.image_media_id))) throw bad('الصورة المرفوعة غير موجودة. أعد رفعها');
  await env.DB.prepare(`UPDATE categories SET name=?,search_key=?,image_media_id=?,active=?,updated_at=datetime('now') WHERE id=?`).bind(c.name, c.search_key, c.image_media_id, c.active, cid).run();
  if (old.image_media_id && old.image_media_id !== c.image_media_id) await releaseMedia(env, old.image_media_id);
  return ok();
}

async function deleteCategory({ env, params }) {
  const cid = id(params);
  const old = await env.DB.prepare('SELECT image_media_id FROM categories WHERE id=?').bind(cid).first();
  if (!old) throw notFound('القسم');
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM products WHERE category_id=?').bind(cid).first();
  if (n.n > 0) throw new ApiError(409, `لا يمكن حذف قسم يحتوي على ${n.n} منتج. انقل المنتجات إلى قسم آخر أو احذفها أولًا`);
  await env.DB.prepare('DELETE FROM categories WHERE id=?').bind(cid).run();
  await releaseMedia(env, old.image_media_id);
  return ok();
}

async function reorderCategories({ env, request }) {
  const ids = (await readJson(request)).ids;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 200) throw bad('ترتيب غير صالح');
  const clean = ids.map((x) => vInt(x, { min: 1 }));
  if (new Set(clean).size !== clean.length) throw bad('ترتيب غير صالح');
  await env.DB.batch(clean.map((cid, i) => env.DB.prepare('UPDATE categories SET sort_order=? WHERE id=?').bind(i + 1, cid)));
  return ok();
}

// ---------- العروض ----------
function parseOffer(b) {
  const o = {
    product_id: vInt(b.product_id, { label: 'المنتج', min: 1 }),
    old: vMoney(b.old_price_cents, 'السعر القديم'), nu: vMoney(b.new_price_cents, 'السعر الجديد'),
    starts: vIsoDate(b.starts_at, 'تاريخ البداية'), ends: vIsoDate(b.ends_at, 'تاريخ النهاية'), active: vBool(b.active ?? 1),
  };
  if (o.old <= 0) throw bad('السعر القديم يجب أن يكون أكبر من صفر');
  if (o.nu >= o.old) throw bad('سعر العرض يجب أن يكون أقل من السعر القديم');
  if (o.starts && o.ends && o.ends <= o.starts) throw bad('تاريخ نهاية العرض يجب أن يكون بعد تاريخ البداية');
  return o;
}

async function listOffers({ env }) {
  const { results } = await env.DB.prepare(
    `SELECT o.id,o.product_id,p.name AS product_name,o.old_price_cents,o.new_price_cents,o.starts_at,o.ends_at,o.active
     FROM offers o JOIN products p ON p.id=o.product_id ORDER BY o.id DESC`).all();
  const now = new Date().toISOString();
  return json({ offers: results.map((o) => ({ ...o, active: !!o.active,
    state: !o.active ? 'off' : o.ends_at && o.ends_at < now ? 'expired' : o.starts_at && o.starts_at > now ? 'scheduled' : 'running' })) });
}

async function saveOffer({ env, request, params }) {
  const o = parseOffer(await readJson(request));
  if (!(await env.DB.prepare('SELECT 1 AS x FROM products WHERE id=?').bind(o.product_id).first())) throw bad('المنتج غير موجود');
  if (params.id) {
    const r = await env.DB.prepare('UPDATE offers SET product_id=?,old_price_cents=?,new_price_cents=?,starts_at=?,ends_at=?,active=? WHERE id=?')
      .bind(o.product_id, o.old, o.nu, o.starts, o.ends, o.active, id(params)).run();
    if (!r.meta.changes) throw notFound('العرض');
    return ok();
  }
  const r = await env.DB.prepare('INSERT INTO offers(product_id,old_price_cents,new_price_cents,starts_at,ends_at,active) VALUES(?,?,?,?,?,?) RETURNING id')
    .bind(o.product_id, o.old, o.nu, o.starts, o.ends, o.active).first();
  return json({ ok: true, id: r.id }, 201);
}

async function deleteOffer({ env, params }) {
  const r = await env.DB.prepare('DELETE FROM offers WHERE id=?').bind(id(params)).run();
  if (!r.meta.changes) throw notFound('العرض');
  return ok();
}

// ---------- العملاء ----------
async function listCustomers({ env, url }) {
  const q = (url.searchParams.get('q') || '').trim().slice(0, 60);
  const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
  const { results } = await env.DB.prepare(
    `SELECT c.id,c.name,c.phone,c.alt_phone,c.address,c.area,c.village,c.created_at,
       COUNT(o.id) AS orders_count, COALESCE(SUM(o.total_cents),0) AS total_cents, MAX(o.created_at) AS last_order_at
     FROM customers c LEFT JOIN orders o ON o.customer_id=c.id AND o.status!='cancelled'
     ${q ? `WHERE c.name LIKE ? ESCAPE '\\' OR c.phone LIKE ? ESCAPE '\\'` : ''}
     GROUP BY c.id ORDER BY last_order_at DESC, c.id DESC LIMIT 300`).bind(...(q ? [like, like] : [])).all();
  return json({ customers: results.map((c) => ({ ...c, created_at: dbTimeToIso(c.created_at), last_order_at: dbTimeToIso(c.last_order_at) })) });
}

// ---------- الإعدادات ----------
async function getAdminSettings({ env }) {
  const s = await getSettings(env);
  return json({ settings: { ...s, logo_url: s.logo_media_id ? `/media/${s.logo_media_id}` : null, hero_url: s.hero_media_id ? `/media/${s.hero_media_id}` : null } });
}

async function updateSettings({ env, request }) {
  const body = await readJson(request, 60_000);
  const before = await getSettings(env);
  const stmts = [];
  for (const [k, v] of Object.entries(body)) {
    const def = SETTINGS_SCHEMA[k];
    if (!def) throw bad(`إعداد غير معروف: ${k}`);
    let val;
    if (def.t === 's') val = vStr(v, { label: def.label, max: def.max, required: !!def.required });
    else if (def.t === 'phone') val = normPhone(v, def.label, false);
    else if (def.t === 'money') val = String(vMoney(v, def.label));
    else if (def.t === 'bool') val = String(vBool(v));
    else if (def.t === 'media') {
      const mid = vInt(v, { label: 'الصورة', min: 1, required: false });
      if (mid && !(await mediaExists(env, mid))) throw bad('الصورة المرفوعة غير موجودة. أعد رفعها');
      val = mid ? String(mid) : '';
    }
    stmts.push(env.DB.prepare(`INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=datetime('now')`).bind(k, val));
  }
  if (!stmts.length) throw bad('لا توجد تغييرات');
  if ('payment_cod' in body || 'payment_cash_transfer' in body || 'payment_instapay' in body) {
    const merged = { ...before, ...Object.fromEntries(Object.entries(body).map(([k, v]) => [k, SETTINGS_SCHEMA[k]?.t === 'bool' ? !!vBool(v) : v])) };
    if (!merged.payment_cod && !merged.payment_cash_transfer && !merged.payment_instapay) throw bad('يجب تفعيل طريقة دفع واحدة على الأقل');
  }
  await env.DB.batch(stmts);
  for (const k of ['logo_media_id', 'hero_media_id']) {
    if (k in body && before[k] && before[k] !== Number(body[k] || 0)) await releaseMedia(env, before[k]);
  }
  return ok();
}

// ---------- رفع الصور ----------
async function uploadMedia({ env, request, url }) {
  const kind = url.searchParams.get('kind') || 'other';
  if (!KINDS.includes(kind)) throw bad('نوع الصورة غير صالح');
  return json({ ok: true, ...(await saveMedia(env, request, kind)) }, 201);
}
async function removeMedia({ env, params }) {
  const mid = id(params);
  await releaseMedia(env, mid); // لا يحذف صورة مستخدمة
  return ok();
}

export const adminPublic = [
  ['POST', '/api/admin/login', login],
];
export const adminRoutes = [
  ['POST', '/api/admin/logout', logout],
  ['GET', '/api/admin/me', me],
  ['GET', '/api/admin/stats', stats],
  ['GET', '/api/admin/orders', listOrders],
  ['GET', '/api/admin/orders/:id', getOrder],
  ['PATCH', '/api/admin/orders/:id/status', setOrderStatus],
  ['GET', '/api/admin/products', listAdminProducts],
  ['POST', '/api/admin/products', createProduct],
  ['PUT', '/api/admin/products/:id', updateProduct],
  ['DELETE', '/api/admin/products/:id', deleteProduct],
  ['GET', '/api/admin/categories', listAdminCategories],
  ['POST', '/api/admin/categories/reorder', reorderCategories],
  ['POST', '/api/admin/categories', createCategory],
  ['PUT', '/api/admin/categories/:id', updateCategory],
  ['DELETE', '/api/admin/categories/:id', deleteCategory],
  ['GET', '/api/admin/offers', listOffers],
  ['POST', '/api/admin/offers', saveOffer],
  ['PUT', '/api/admin/offers/:id', saveOffer],
  ['DELETE', '/api/admin/offers/:id', deleteOffer],
  ['GET', '/api/admin/customers', listCustomers],
  ['GET', '/api/admin/settings', getAdminSettings],
  ['PUT', '/api/admin/settings', updateSettings],
  ['POST', '/api/admin/media', uploadMedia],
  ['DELETE', '/api/admin/media/:id', removeMedia],
];
