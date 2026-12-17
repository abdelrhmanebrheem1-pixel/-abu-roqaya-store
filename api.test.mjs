import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, client, fakeWebp } from './harness.mjs';

const customer = (over = {}) => ({ name: 'أحمد علي', phone: '01012345678', alt_phone: '', address: 'شارع المدرسة بجوار المسجد', area: 'الفيوم', village: 'قرية الاختبار', ...over });
const key = () => 'k' + crypto.randomUUID().replace(/-/g, '');

async function setup(opts) {
  const env = await makeEnv(opts);
  const c = client(env);
  assert.equal((await c.login()).status, 200);
  return { env, c, anon: client(env) };
}

test('1) تسجيل دخول الإدارة: رفض الخطأ، قبول الصحيح، حماية المسارات', async () => {
  const env = await makeEnv();
  const c = client(env);
  assert.equal((await c.call('GET', '/api/admin/stats', { auth: false })).status, 401);
  const wrong = await c.login('خطأ');
  assert.equal(wrong.status, 401);
  const good = await c.login();
  assert.equal(good.status, 200);
  assert.match(good.res.headers.get('set-cookie'), /HttpOnly/);
  assert.match(good.res.headers.get('set-cookie'), /SameSite=Strict/);
  assert.equal((await c.call('GET', '/api/admin/stats')).status, 200);
  // لا تُحفظ كلمة المرور أو الرمز نفسه في القاعدة
  const row = env.DB.raw.prepare('SELECT token_hash FROM admin_sessions').get();
  assert.match(row.token_hash, /^[0-9a-f]{64}$/);
  assert.notEqual(c.jar.cookie.split('=')[1], row.token_hash);
  await c.call('POST', '/api/admin/logout');
  assert.equal((await c.call('GET', '/api/admin/stats')).status, 401);
});

test('تحديد معدل محاولات الدخول', async () => {
  const env = await makeEnv();
  const c = client(env);
  let last;
  for (let i = 0; i < 9; i++) last = await c.call('POST', '/api/admin/login', { body: { username: 'admin', password: 'x' }, auth: false, ip: '9.9.9.9' });
  assert.equal(last.status, 429);
});

test('CSRF: رفض الطلبات الإدارية بدون رمز أو من مصدر آخر', async () => {
  const { c } = await setup();
  const noCsrf = await c.call('POST', '/api/admin/categories', { body: { name: 'قسم' }, csrf: false });
  assert.equal(noCsrf.status, 403);
  const evil = await c.call('POST', '/api/admin/categories', { body: { name: 'قسم' }, headers: { Origin: 'https://evil.example' } });
  assert.equal(evil.status, 403);
});

test('2-8) قسم + صورة + منتج: إضافة وتعديل وعرض وحذف', async () => {
  const { env, c, anon } = await setup();
  const cat = await c.call('POST', '/api/admin/categories', { body: { name: 'الفراخ الكاملة', active: true } });
  assert.equal(cat.status, 201);
  // رفع صورة
  const up = await c.call('POST', '/api/admin/media?kind=product', { raw: fakeWebp(2000), headers: { 'content-type': 'image/webp', 'X-Image-Width': '800', 'X-Image-Height': '600' } });
  assert.equal(up.status, 201);
  // ملف ليس صورة
  const badUp = await c.call('POST', '/api/admin/media?kind=product', { raw: new TextEncoder().encode('هذا نص'), headers: { 'content-type': 'image/webp' } });
  assert.equal(badUp.status, 415);

  const p = await c.call('POST', '/api/admin/products', { body: { name: 'فراخ بلدي', description: 'طازجة', category_id: cat.data.id, price_cents: 15000, unit: 'kg', qty_step: 0.25, image_media_id: up.data.id, active: true, manual_available: true, track_stock: true, stock_qty: 20 } });
  assert.equal(p.status, 201);
  // تظهر في المتجر فورًا
  let list = await anon.call('GET', '/api/products', { auth: false });
  assert.equal(list.data.products.length, 1);
  assert.equal(list.data.products[0].price_cents, 15000);
  assert.equal(list.data.products[0].image, `/media/${up.data.id}`);
  // الصورة تُعرض (طلب جديد = كأنه بعد إعادة تحميل)
  const img = await anon.call('GET', `/media/${up.data.id}`, { auth: false });
  assert.equal(img.status, 200);
  assert.equal(img.res.headers.get('content-type'), 'image/webp');
  assert.equal(img.data.byteLength, 2000);
  // تعديل السعر
  const upd = await c.call('PUT', `/api/admin/products/${p.data.id}`, { body: { name: 'فراخ بلدي', description: 'طازجة', category_id: cat.data.id, price_cents: 16000, unit: 'kg', qty_step: 0.25, image_media_id: up.data.id, active: true, manual_available: true, track_stock: true, stock_qty: 20 } });
  assert.equal(upd.status, 200);
  list = await anon.call('GET', '/api/products', { auth: false });
  assert.equal(list.data.products[0].price_cents, 16000);
  // البحث بالاسم والقسم (مع تجاهل الهمزات/التاء المربوطة)
  assert.equal((await anon.call('GET', '/api/products?q=' + encodeURIComponent('فراخ'), { auth: false })).data.products.length, 1);
  assert.equal((await anon.call('GET', '/api/products?q=' + encodeURIComponent('الفراخ الكامله'), { auth: false })).data.products.length, 1);
  assert.equal((await anon.call('GET', '/api/products?q=' + encodeURIComponent('سمك'), { auth: false })).data.products.length, 0);
  // إخفاء المنتج
  await c.call('PUT', `/api/admin/products/${p.data.id}`, { body: { name: 'فراخ بلدي', category_id: cat.data.id, price_cents: 16000, unit: 'kg', qty_step: 0.25, image_media_id: up.data.id, active: false, manual_available: true } });
  assert.equal((await anon.call('GET', '/api/products', { auth: false })).data.products.length, 0);
  // حذف نهائي + حذف صورته من KV
  assert.equal((await c.call('DELETE', `/api/admin/products/${p.data.id}`)).status, 200);
  assert.equal((await c.call('GET', '/api/admin/products')).data.products.length, 0);
  assert.equal(env.MEDIA.store.size, 0); // صورة المنتج المحذوف نُظّفت من KV
});

test('تخزين الصور الكبيرة: تقسيم إلى أجزاء وإعادة التجميع', async () => {
  const { env, c, anon } = await setup();
  const big = fakeWebp(9 * 1024 * 1024); // أكبر من الحد → يُرفض
  assert.equal((await c.call('POST', '/api/admin/media?kind=hero', { raw: big, headers: { 'content-type': 'image/webp' } })).status, 413);
  const med = fakeWebp(7 * 1024 * 1024); // يحتاج جزأين (4MB + 3MB)
  const up = await c.call('POST', '/api/admin/media?kind=hero', { raw: med, headers: { 'content-type': 'image/webp' } });
  assert.equal(up.status, 201);
  assert.equal(env.DB.raw.prepare('SELECT chunks FROM media WHERE id=?').get(up.data.id).chunks, 2);
  assert.equal(env.MEDIA.store.size, 2);
  const got = await anon.call('GET', `/media/${up.data.id}`, { auth: false });
  assert.equal(got.data.byteLength, med.length);
  assert.deepEqual(new Uint8Array(got.data), med);
  // حذف الصورة ينظّف كل الأجزاء
  await c.call('DELETE', `/api/admin/media/${up.data.id}`);
  assert.equal(env.MEDIA.store.size, 0);
  assert.equal((await anon.call('GET', `/media/${up.data.id}`, { auth: false })).status, 404);
});

test('صورة الواجهة: رفع، ظهور تلقائي، استبدال يحذف القديمة، حذف', async () => {
  const { env, c, anon } = await setup();
  assert.equal((await anon.call('GET', '/api/home', { auth: false })).data.settings.hero_url, null); // لا صورة افتراضية
  const a = await c.call('POST', '/api/admin/media?kind=hero', { raw: fakeWebp(500), headers: { 'content-type': 'image/webp' } });
  await c.call('PUT', '/api/admin/settings', { body: { hero_media_id: a.data.id, hero_show_mobile: true, hero_show_desktop: false } });
  let home = (await anon.call('GET', '/api/home', { auth: false })).data.settings;
  assert.equal(home.hero_url, `/media/${a.data.id}`);
  assert.equal(home.hero_show_desktop, false);
  const b = await c.call('POST', '/api/admin/media?kind=hero', { raw: fakeWebp(600), headers: { 'content-type': 'image/webp' } });
  await c.call('PUT', '/api/admin/settings', { body: { hero_media_id: b.data.id } });
  assert.equal((await anon.call('GET', `/media/${a.data.id}`, { auth: false })).status, 404); // القديمة حُذفت
  await c.call('PUT', '/api/admin/settings', { body: { hero_media_id: null } });
  home = (await anon.call('GET', '/api/home', { auth: false })).data.settings;
  assert.equal(home.hero_url, null);
  assert.equal(env.MEDIA.store.size, 0);
});

test('الأقسام: إضافة، ترتيب، تعطيل، منع حذف قسم به منتجات', async () => {
  const { c, anon } = await setup();
  const a = (await c.call('POST', '/api/admin/categories', { body: { name: 'أ' } })).data.id;
  const b = (await c.call('POST', '/api/admin/categories', { body: { name: 'ب' } })).data.id;
  await c.call('POST', '/api/admin/categories/reorder', { body: { ids: [b, a] } });
  assert.deepEqual((await anon.call('GET', '/api/categories', { auth: false })).data.categories.map((x) => x.name), ['ب', 'أ']);
  await c.call('PUT', `/api/admin/categories/${a}`, { body: { name: 'أ', active: false } });
  assert.equal((await anon.call('GET', '/api/categories', { auth: false })).data.categories.length, 1);
  await c.call('POST', '/api/admin/products', { body: { name: 'منتج', category_id: b, price_cents: 1000, unit: 'piece', active: true } });
  const del = await c.call('DELETE', `/api/admin/categories/${b}`);
  assert.equal(del.status, 409);
  assert.equal((await c.call('DELETE', `/api/admin/categories/${a}`)).status, 200);
});

async function seedProducts(c) {
  const cat = (await c.call('POST', '/api/admin/categories', { body: { name: 'الدواجن' } })).data.id;
  const mk = async (over) => (await c.call('POST', '/api/admin/products', { body: { name: 'منتج', category_id: cat, price_cents: 10000, unit: 'kg', qty_step: 0.25, active: true, ...over } })).data.id;
  return { cat, kg: await mk({ name: 'فراخ', track_stock: true, stock_qty: 5 }), piece: await mk({ name: 'بيض', unit: 'piece', qty_step: 1, price_cents: 250, track_stock: true, stock_qty: 100 }) };
}

test('9-12) السلة والطلب: أسعار من السيرفر، وزن، مخزون، رقم فريد، منع التكرار، ظهور في الإدارة', async () => {
  const { env, c, anon } = await setup();
  const { kg, piece } = await seedProducts(c);
  const items = [{ product_id: kg, qty: 1.5 }, { product_id: piece, qty: 12 }];
  const price = await anon.call('POST', '/api/cart/price', { auth: false, body: { items } });
  assert.equal(price.data.subtotal_cents, 15000 + 3000);
  // الأسعار القادمة من المتصفح تُتجاهل
  const k = key();
  const order = await anon.call('POST', '/api/orders', { auth: false, body: { idempotency_key: k, customer: customer(), payment_method: 'cod', items: items.map((i) => ({ ...i, price_cents: 1 })) } });
  assert.equal(order.status, 201);
  assert.equal(order.data.total_cents, 18000);
  assert.match(order.data.order_no, /^AB\d{6}-\d{5}$/);
  // إعادة الإرسال بنفس المفتاح لا تنشئ طلبًا ثانيًا ولا تخصم مرتين
  const again = await anon.call('POST', '/api/orders', { auth: false, body: { idempotency_key: k, customer: customer(), payment_method: 'cod', items } });
  assert.equal(again.data.order_no, order.data.order_no);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) n FROM orders').get().n, 1);
  assert.equal(env.DB.raw.prepare('SELECT quantity FROM inventory WHERE product_id=?').get(kg).quantity, 3.5);
  // كمية غير مضبوطة بالخطوة
  const badStep = await anon.call('POST', '/api/orders', { auth: false, body: { idempotency_key: key(), customer: customer(), payment_method: 'cod', items: [{ product_id: kg, qty: 0.3 }] } });
  assert.equal(badStep.status, 409);
  // مخزون غير كافٍ: يرفض ولا يُنشئ شيئًا
  const tooMuch = await anon.call('POST', '/api/orders', { auth: false, body: { idempotency_key: key(), customer: customer(), payment_method: 'cod', items: [{ product_id: kg, qty: 4 }] } });
  assert.equal(tooMuch.status, 409);
  assert.match(tooMuch.data.error, /الكمية المتاحة/);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) n FROM orders').get().n, 1);
  // بيانات ناقصة
  const noName = await anon.call('POST', '/api/orders', { auth: false, body: { idempotency_key: key(), customer: customer({ name: '' }), payment_method: 'cod', items } });
  assert.equal(noName.status, 400);
  // طريقة دفع غير مفعلة
  assert.equal((await anon.call('POST', '/api/orders', { auth: false, body: { idempotency_key: key(), customer: customer(), payment_method: 'instapay', items } })).status, 400);
  // تظهر في لوحة التحكم فورًا
  const list = await c.call('GET', '/api/admin/orders');
  assert.equal(list.data.orders.length, 1);
  assert.equal(list.data.orders[0].status, 'new');
  assert.equal((await c.call('GET', '/api/admin/orders?q=' + encodeURIComponent('أحمد'))).data.orders.length, 1);
  assert.equal((await c.call('GET', '/api/admin/orders?q=' + order.data.order_no)).data.orders.length, 1);
  const detail = await c.call('GET', `/api/admin/orders/${list.data.orders[0].id}`);
  assert.equal(detail.data.items.length, 2);
  assert.equal(detail.data.order.phone, '01012345678');
});

test('رسوم التوصيل والحد الأدنى والتوصيل المجاني تُحسب من السيرفر', async () => {
  const { c, anon } = await setup();
  const { piece } = await seedProducts(c);
  assert.equal((await c.call('PUT', '/api/admin/settings', { body: { delivery_fee_cents: 2000, free_delivery_min_cents: 10000, min_order_cents: 1000 } })).status, 200);
  const small = await anon.call('POST', '/api/cart/price', { auth: false, body: { items: [{ product_id: piece, qty: 10 }] } });
  assert.equal(small.data.delivery_fee_cents, 2000);
  assert.equal(small.data.total_cents, 2500 + 2000);
  const big = await anon.call('POST', '/api/cart/price', { auth: false, body: { items: [{ product_id: piece, qty: 50 }] } });
  assert.equal(big.data.delivery_fee_cents, 0);
  const tiny = await anon.call('POST', '/api/orders', { auth: false, body: { idempotency_key: key(), customer: customer(), payment_method: 'cod', items: [{ product_id: piece, qty: 1 }] } });
  assert.equal(tiny.status, 400);
});

test('العروض: سعر العرض يظهر بنسبة الخصم ويُحسب في الطلب، وتنتهي بتاريخها', async () => {
  const { c, anon } = await setup();
  const { kg } = await seedProducts(c);
  assert.equal((await c.call('POST', '/api/admin/offers', { body: { product_id: kg, old_price_cents: 10000, new_price_cents: 12000 } })).status, 400);
  const o = await c.call('POST', '/api/admin/offers', { body: { product_id: kg, old_price_cents: 10000, new_price_cents: 8000, active: true } });
  assert.equal(o.status, 201);
  const home = (await anon.call('GET', '/api/home', { auth: false })).data;
  assert.equal(home.specials.length, 1);
  assert.equal(home.specials[0].price_cents, 8000);
  assert.equal(home.specials[0].old_price_cents, 10000);
  assert.equal(home.specials[0].discount_percent, 20);
  const priced = (await anon.call('POST', '/api/cart/price', { auth: false, body: { items: [{ product_id: kg, qty: 2 }] } })).data;
  assert.equal(priced.subtotal_cents, 16000);
  assert.equal(priced.discount_cents, 4000);
  // عرض منتهٍ لا يظهر
  const past = new Date(Date.now() - 86400e3).toISOString();
  await c.call('PUT', `/api/admin/offers/${o.data.id}`, { body: { product_id: kg, old_price_cents: 10000, new_price_cents: 8000, starts_at: new Date(Date.now() - 2 * 86400e3).toISOString(), ends_at: past, active: true } });
  assert.equal((await anon.call('GET', '/api/home', { auth: false })).data.specials.length, 0);
  assert.equal((await c.call('GET', '/api/admin/offers')).data.offers[0].state, 'expired');
  // إيقاف/تشغيل
  await c.call('PUT', `/api/admin/offers/${o.data.id}`, { body: { product_id: kg, old_price_cents: 10000, new_price_cents: 8000, active: false } });
  assert.equal((await c.call('GET', '/api/admin/offers')).data.offers[0].state, 'off');
});

test('11-12) تغيير الحالة، الإلغاء يعيد المخزون مرة واحدة فقط، والإحصائيات', async () => {
  const { env, c, anon } = await setup();
  const { kg, piece, cat } = await seedProducts(c);
  const mk = async (items) => (await anon.call('POST', '/api/orders', { auth: false, body: { idempotency_key: key(), customer: customer(), payment_method: 'cod', items } })).data.order_no;
  await mk([{ product_id: kg, qty: 2 }]);
  await mk([{ product_id: piece, qty: 10 }]);
  const ids = (await c.call('GET', '/api/admin/orders')).data.orders.map((o) => o.id); // [2,1]
  const stock = (p) => env.DB.raw.prepare('SELECT quantity FROM inventory WHERE product_id=?').get(p).quantity;
  assert.equal(stock(kg), 3);
  // تقدّم الحالة
  for (const s of ['reviewing', 'preparing', 'out_for_delivery']) assert.equal((await c.call('PATCH', `/api/admin/orders/${ids[1]}/status`, { body: { status: s } })).status, 200);
  assert.equal((await c.call('PATCH', `/api/admin/orders/${ids[1]}/status`, { body: { status: 'nonsense' } })).status, 400);
  // إلغاء: يعيد المخزون
  assert.equal((await c.call('PATCH', `/api/admin/orders/${ids[1]}/status`, { body: { status: 'cancelled' } })).status, 200);
  assert.equal(stock(kg), 5);
  // إلغاء ثانٍ لا يعيد مرة أخرى، وطلب ملغي لا يُعدَّل
  assert.equal((await c.call('PATCH', `/api/admin/orders/${ids[1]}/status`, { body: { status: 'cancelled' } })).status, 200);
  assert.equal(stock(kg), 5);
  assert.equal((await c.call('PATCH', `/api/admin/orders/${ids[1]}/status`, { body: { status: 'new' } })).status, 409);
  // تسليم ثم محاولة إلغاء مرفوضة
  await c.call('PATCH', `/api/admin/orders/${ids[0]}/status`, { body: { status: 'delivered' } });
  assert.equal((await c.call('PATCH', `/api/admin/orders/${ids[0]}/status`, { body: { status: 'cancelled' } })).status, 409);
  assert.equal(stock(piece), 90);
  // الإحصائيات حقيقية
  const st = (await c.call('GET', '/api/admin/stats')).data;
  assert.equal(st.totals.orders, 2);
  assert.equal(st.totals.cancelled_orders, 1);
  assert.equal(st.totals.sales_cents, 2500);   // طلب البيض المسلّم فقط
  assert.equal(st.totals.customers, 1);
  assert.equal(st.totals.products, 2);
  assert.equal(st.daily.length, 1);
  assert.equal(st.top_products[0].name, 'بيض');
  assert.equal(st.top_categories[0].name, 'الدواجن');
  // العملاء
  const cu = (await c.call('GET', '/api/admin/customers')).data.customers;
  assert.equal(cu.length, 1);
  assert.equal(cu[0].orders_count, 1);
  assert.equal(cu[0].total_cents, 2500);
  void cat;
});

test('منتج غير متوفر يدويًا لا يُباع، ويُحتسب في «غير المتوفرة»', async () => {
  const { c, anon } = await setup();
  const { kg } = await seedProducts(c);
  const cur = (await c.call('GET', '/api/admin/products')).data.products.find((p) => p.id === kg);
  await c.call('PUT', `/api/admin/products/${kg}`, { body: { ...cur, price_cents: cur.base_price_cents, manual_available: false } });
  const r = await anon.call('POST', '/api/orders', { auth: false, body: { idempotency_key: key(), customer: customer(), payment_method: 'cod', items: [{ product_id: kg, qty: 1 }] } });
  assert.equal(r.status, 409);
  assert.equal((await c.call('GET', '/api/admin/stats')).data.totals.out_of_stock, 1);
});

test('متابعة الطلب للعميل تتطلب رقم الطلب + رقم الهاتف', async () => {
  const { c, anon } = await setup();
  const { piece } = await seedProducts(c);
  const o = (await anon.call('POST', '/api/orders', { auth: false, body: { idempotency_key: key(), customer: customer(), payment_method: 'cod', items: [{ product_id: piece, qty: 2 }] } })).data;
  const ok = await anon.call('GET', `/api/orders/track?order_no=${o.order_no}&phone=${encodeURIComponent('٠١٠١٢٣٤٥٦٧٨')}`, { auth: false });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.order.status, 'new');
  assert.equal(ok.data.items.length, 1);
  assert.equal(ok.data.order.phone, undefined); // لا نكشف بيانات العميل
  assert.equal((await anon.call('GET', `/api/orders/track?order_no=${o.order_no}&phone=01099999999`, { auth: false })).status, 404);
});

test('الإعدادات: التحقق، منع تعطيل كل طرق الدفع، رفض مفاتيح غير معروفة', async () => {
  const { c, anon } = await setup();
  assert.equal((await c.call('PUT', '/api/admin/settings', { body: { phone: '٠١٠٠٠٣٩٢٥٠٣', store_name: 'محلات طيور أبو رُقيّة', delivery_fee_cents: 1500 } })).status, 200);
  const s = (await anon.call('GET', '/api/settings', { auth: false })).data;
  assert.equal(s.phone, '01000392503');
  assert.equal(s.delivery_fee_cents, 1500);
  assert.equal((await c.call('PUT', '/api/admin/settings', { body: { payment_cod: false } })).status, 400);
  assert.equal((await c.call('PUT', '/api/admin/settings', { body: { evil: 'x' } })).status, 400);
  assert.equal((await c.call('PUT', '/api/admin/settings', { body: { phone: 'abc' } })).status, 400);
});

test('الأخطاء برسائل عربية والمسارات غير الموجودة', async () => {
  const { anon } = await setup();
  const r = await anon.call('GET', '/api/nope', { auth: false });
  assert.equal(r.status, 404);
  assert.match(r.data.error, /[\u0600-\u06FF]/);
  const bad = await anon.call('POST', '/api/cart/price', { auth: false, body: { items: [] } });
  assert.equal(bad.status, 400);
  assert.match(bad.data.error, /السلة فارغة/);
});
