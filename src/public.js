// واجهات المتجر العامة
import { ApiError, bad, json, readJson, vStr, vInt, vEnum, normPhone, normAr, rateLimit, clientIp, dbTimeToIso, PAYMENTS } from './lib.js';
import { getPublicSettings, fetchProducts, priceCart } from './catalog.js';

const mapCategory = (r) => ({ id: r.id, name: r.name, image: r.image_media_id ? `/media/${r.image_media_id}` : null });

async function listCategories(env) {
  const { results } = await env.DB.prepare('SELECT id,name,image_media_id FROM categories WHERE active=1 ORDER BY sort_order,id').all();
  return results.map(mapCategory);
}

export const publicRoutes = [
  ['GET', '/api/home', async ({ env }) => {
    const [settings, categories, specials, products] = await Promise.all([
      getPublicSettings(env), listCategories(env), fetchProducts(env, { special: true, limit: 24 }), fetchProducts(env, { limit: 12 }),
    ]);
    return json({ settings, categories, specials, products });
  }],
  ['GET', '/api/settings', async ({ env }) => json(await getPublicSettings(env))],
  ['GET', '/api/categories', async ({ env }) => json({ categories: await listCategories(env) })],
  ['GET', '/api/products', async ({ env, url }) => {
    const sp = url.searchParams;
    const q = normAr(sp.get('q') || '').slice(0, 60);
    const categoryId = sp.get('category') ? vInt(sp.get('category'), { label: 'القسم', min: 1 }) : undefined;
    const limit = Math.min(vInt(sp.get('limit') || 30, { label: 'العدد', min: 1, max: 100 }), 100);
    const offset = vInt(sp.get('offset') || 0, { label: 'الإزاحة', min: 0, max: 100000 });
    const rows = await fetchProducts(env, { q: q || undefined, categoryId, special: sp.get('special') === '1', limit: limit + 1, offset });
    return json({ products: rows.slice(0, limit), has_more: rows.length > limit });
  }],
  ['POST', '/api/cart/price', async ({ env, request }) => {
    const body = await readJson(request);
    const r = await priceCart(env, body.items);
    delete r.settings;
    return json(r);
  }],
  ['POST', '/api/orders', createOrder],
  ['GET', '/api/orders/track', async ({ env, url }) => {
    const no = vStr(url.searchParams.get('order_no'), { label: 'رقم الطلب', required: true, max: 40 }).toUpperCase();
    const phone = normPhone(url.searchParams.get('phone'));
    const order = await env.DB.prepare('SELECT * FROM orders WHERE order_no=?').bind(no).first();
    if (!order || order.phone !== phone) throw new ApiError(404, 'لم نجد طلبًا بهذه البيانات. تأكد من رقم الطلب ورقم الهاتف');
    const { results } = await env.DB.prepare('SELECT name,unit,qty,unit_price_cents,line_total_cents FROM order_items WHERE order_id=?').bind(order.id).all();
    return json({ order: publicOrder(order), items: results });
  }],
];

const publicOrder = (o) => ({
  order_no: o.order_no, status: o.status, payment_method: o.payment_method, created_at: dbTimeToIso(o.created_at), updated_at: dbTimeToIso(o.updated_at),
  subtotal_cents: o.subtotal_cents, discount_cents: o.discount_cents, delivery_fee_cents: o.delivery_fee_cents, total_cents: o.total_cents,
});

function newOrderNo() {
  const d = new Date();
  const ymd = `${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  const r = crypto.getRandomValues(new Uint32Array(1))[0] % 100000;
  return `AB${ymd}-${String(r).padStart(5, '0')}`;
}

async function createOrder({ env, request }) {
  const body = await readJson(request);
  if (body.website) throw bad('تعذّر إرسال الطلب'); // حقل مصيدة للروبوتات
  const key = vStr(body.idempotency_key, { label: 'معرّف الطلب', required: true, min: 16, max: 64 });
  if (!/^[A-Za-z0-9_-]+$/.test(key)) throw bad('معرّف الطلب غير صالح');

  const existing = await env.DB.prepare('SELECT order_no,status,total_cents FROM orders WHERE idempotency_key=?').bind(key).first();
  if (existing) return json({ order_no: existing.order_no, status: existing.status, total_cents: existing.total_cents, duplicate: true });

  const c = body.customer || {};
  const customer = {
    name: vStr(c.name, { label: 'الاسم', required: true, min: 2, max: 80 }),
    phone: normPhone(c.phone),
    alt_phone: normPhone(c.alt_phone, 'رقم الهاتف البديل', false),
    address: vStr(c.address, { label: 'العنوان', required: true, min: 5, max: 300 }),
    area: vStr(c.area, { label: 'المنطقة', required: true, min: 2, max: 80 }),
    village: vStr(c.village, { label: 'القرية', max: 80 }),
  };
  const notes = vStr(body.notes, { label: 'الملاحظات', max: 500 });
  const payment = vEnum(body.payment_method, PAYMENTS, 'طريقة الدفع');

  if (!(await rateLimit(env, `order:ip:${clientIp(request)}`, 10, 600)) || !(await rateLimit(env, `order:phone:${customer.phone}`, 5, 3600)))
    throw new ApiError(429, 'تم إرسال طلبات كثيرة. انتظر قليلًا ثم حاول مرة أخرى');

  const priced = await priceCart(env, body.items);
  const s = priced.settings;
  const enabled = { cod: s.payment_cod, cash_transfer: s.payment_cash_transfer, instapay: s.payment_instapay };
  if (!enabled[payment]) throw bad('طريقة الدفع المختارة غير متاحة حاليًا');
  if (priced.problems.length) throw new ApiError(409, priced.problems[0].message, { problems: priced.problems });
  if (priced.min_order_cents && priced.subtotal_cents < priced.min_order_cents)
    throw bad(`الحد الأدنى للطلب ${(priced.min_order_cents / 100).toLocaleString('ar-EG')} ج.م`);

  for (let attempt = 0; attempt < 4; attempt++) {
    const orderNo = newOrderNo();
    const stmts = [
      env.DB.prepare(`INSERT INTO customers(name,phone,alt_phone,address,area,village) VALUES(?,?,?,?,?,?)
        ON CONFLICT(phone) DO UPDATE SET name=excluded.name, alt_phone=excluded.alt_phone, address=excluded.address,
        area=excluded.area, village=excluded.village, updated_at=datetime('now')`)
        .bind(customer.name, customer.phone, customer.alt_phone, customer.address, customer.area, customer.village),
      env.DB.prepare(`INSERT INTO orders(order_no,idempotency_key,customer_id,customer_name,phone,alt_phone,address,area,village,notes,
        payment_method,subtotal_cents,discount_cents,delivery_fee_cents,total_cents,stock_deducted)
        VALUES(?,?,(SELECT id FROM customers WHERE phone=?),?,?,?,?,?,?,?,?,?,?,?,?,1)`)
        .bind(orderNo, key, customer.phone, customer.name, customer.phone, customer.alt_phone, customer.address, customer.area,
          customer.village, notes, payment, priced.subtotal_cents, priced.discount_cents, priced.delivery_fee_cents, priced.total_cents),
    ];
    for (const l of priced.lines) {
      stmts.push(env.DB.prepare(`INSERT INTO order_items(order_id,product_id,name,category_name,unit,qty,unit_price_cents,original_price_cents,line_total_cents)
        VALUES((SELECT id FROM orders WHERE order_no=?),?,?,?,?,?,?,?,?)`)
        .bind(orderNo, l.product_id, l.name, l.category_name, l.unit, l.qty, l.unit_price_cents, l.original_price_cents, l.line_total_cents));
      // خصم المخزون: إذا نقص يفشل CHECK ويتراجع كل شيء (الطلب لا يُحفظ)
      stmts.push(env.DB.prepare(`UPDATE inventory SET quantity=quantity-?, updated_at=datetime('now') WHERE product_id=? AND track=1`).bind(l.qty, l.product_id));
    }
    try {
      await env.DB.batch(stmts);
      return json({ order_no: orderNo, status: 'new', total_cents: priced.total_cents }, 201);
    } catch (e) {
      const m = String(e?.message || e);
      if (m.includes('idempotency_key')) {
        const o = await env.DB.prepare('SELECT order_no,status,total_cents FROM orders WHERE idempotency_key=?').bind(key).first();
        if (o) return json({ order_no: o.order_no, status: o.status, total_cents: o.total_cents, duplicate: true });
      }
      if (m.includes('orders.order_no')) continue; // رقم مكرر نادر: نعيد المحاولة
      if (m.includes('CHECK constraint')) {
        const again = await priceCart(env, body.items);
        throw new ApiError(409, again.problems[0]?.message || 'تغيّر المخزون أثناء إتمام الطلب. راجع السلة وحاول مرة أخرى', { problems: again.problems });
      }
      throw e;
    }
  }
  throw new ApiError(500, 'تعذّر إنشاء رقم الطلب. حاول مرة أخرى');
}
