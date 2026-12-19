import { $, $$, esc, num, money, UNITS, STATUS, PAY, fmtDate, api, icon, toast, modal, confirmBox, compressImage, uploadImage } from '../assets/common.js';

const A = { csrf: '', ptab: 'products', ostatus: '', cache: {} };
let ordersRefreshTimer = null;
const call = (path, opts = {}) => api(path, { ...opts, csrf: A.csrf });
const app = $('#app');
const toCents = (v) => Math.round(parseFloat(String(v).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))) * 100) || 0;
const fromCents = (c) => (c / 100).toString();
const toLocalInput = (iso) => { if (!iso) return ''; const d = new Date(iso); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const fromLocalInput = (v) => (v ? new Date(v).toISOString() : null);
const errToast = (e) => toast(e.message || 'حدث خطأ', 'err');
const empty = (t, s = '') => `<div class="empty">${icon('box')}<h3>${esc(t)}</h3><p>${esc(s)}</p></div>`;

// ---------- الدخول ----------
function loginView(msg = '') {
  app.innerHTML = `<div class="login-wrap"><form class="login-card" id="lf"><div class="logo"><img src="/icons/icon-192.png" alt="شعار بورصة الدواجن وليد عبد الحليم"></div>
    <h1>لوحة إدارة المنصة</h1><p class="s">بورصة الدواجن وليد عبد الحليم</p>
    <div class="field"><label for="u">اسم المستخدم</label><input id="u" name="username" autocomplete="username" required dir="ltr" style="text-align:right"></div>
    <div class="field"><label for="p">كلمة المرور</label><input id="p" name="password" type="password" autocomplete="current-password" required></div>
    <p class="err-inline" id="le" ${msg ? '' : 'hidden'}>${esc(msg)}</p>
    <button class="btn btn-green btn-block" id="lb">دخول</button></form></div>`;
  $('#lf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = $('#lb'); b.disabled = true; b.textContent = 'جاري الدخول…';
    try {
      const r = await api('/api/admin/login', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) });
      A.csrf = r.csrf; shell();
    } catch (er) { const le = $('#le'); le.textContent = er.message; le.hidden = false; b.disabled = false; b.textContent = 'دخول'; }
  });
}

// ---------- الهيكل ----------
const TABS = [['stats', 'الإحصائيات', 'chart'], ['orders', 'الطلبات', 'list'], ['products', 'المنتجات والعروض', 'box'], ['categories', 'الأقسام', 'grid'], ['customers', 'العملاء', 'users'], ['settings', 'الإعدادات', 'gear']];
function shell() {
  app.innerHTML = `<header class="ad-head"><div class="in"><h1>لوحة الإدارة</h1><div class="acts">
      <a class="ghost-gold" href="/" target="_blank" rel="noopener">المنصة</a><a class="ghost-gold" href="/admin/borsa.html">طلبات التسجيل</a>
      <button class="ghost-gold" id="lo" aria-label="تسجيل الخروج">${icon('logout')}</button></div></div></header>
    <main class="ad-main" id="aview"></main><nav class="ad-nav" id="anav"></nav>`;
  $('#lo').addEventListener('click', async () => { if (ordersRefreshTimer) { clearInterval(ordersRefreshTimer); ordersRefreshTimer = null; } try { await call('/api/admin/logout', { method: 'POST' }); } catch { /* تجاهل */ } A.csrf = ''; loginView(); });
  route();
}
const tabViews = { stats: statsView, orders: ordersView, products: productsView, categories: categoriesView, customers: customersView, settings: settingsView };
async function route() {
  if (ordersRefreshTimer) { clearInterval(ordersRefreshTimer); ordersRefreshTimer = null; }
  const tab = (location.hash.slice(2) || 'stats'); const name = tabViews[tab] ? tab : 'stats';
  $('#anav').innerHTML = TABS.map(([k, t, ic]) => `<a href="#/${k}" class="${k === name ? 'on' : ''}">${icon(ic)}<span>${t}</span></a>`).join('');
  const v = $('#aview'); v.innerHTML = '<div class="loading">جاري التحميل…</div>';
  try { await tabViews[name](v); }
  catch (e) { if (e.status === 401) { A.csrf = ''; loginView('انتهت الجلسة. سجّل الدخول مرة أخرى'); } else v.innerHTML = empty('تعذّر التحميل', e.message) + `<div class="more-wrap"><button class="btn btn-primary" id="rt">إعادة المحاولة</button></div>`, $('#rt')?.addEventListener('click', route); }
}
window.addEventListener('hashchange', () => { if (A.csrf) route(); });
const statusPill = (s) => `<span class="pill ${s}">${STATUS[s]}</span>`;

// ---------- الإحصائيات ----------
const bars = (items, label, value, tip) => {
  const max = Math.max(1, ...items.map(value));
  return items.length ? `<div class="bars">${items.map((i) => `<div class="bar" title="${esc(tip(i))}"><i style="height:${Math.max(3, (value(i) / max) * 100)}%"></i><small>${esc(label(i))}</small></div>`).join('')}</div>` : '<p style="color:var(--ink-2)">لا توجد مبيعات مسلّمة في هذه الفترة بعد.</p>';
};
async function statsView(v) {
  const d = await call('/api/admin/stats'); const t = d.totals;
  const box = (l, val, cls = '', sub = '') => `<div class="stat ${cls}"><div class="lbl">${l}</div><div class="val ${String(val).length > 8 ? 'sm' : ''}">${val}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
  v.innerHTML = `<div class="stat-grid">
    ${box('الطلبات', num(t.orders), 'hl')}${box('طلبات جديدة', num(t.new_orders))}${box('مبيعات مسلّمة', money(t.sales_cents), 'hl')}
    ${box('المنتجات', num(t.products))}${box('غير متوفرة', num(t.out_of_stock))}${box('العملاء', num(t.customers))}
    ${box('طلبات ملغاة', num(t.cancelled_orders), '', money(t.cancelled_cents))}</div>
    <div class="h2"><h2>المبيعات اليومية (آخر 30 يومًا)</h2></div><div class="panel">${bars(d.daily, (x) => x.day.slice(8), (x) => x.sales_cents, (x) => `${x.day}: ${money(x.sales_cents)} — ${num(x.orders)} طلب`)}<p style="margin:8px 0 0;color:var(--ink-2);font-size:13px">${esc(d.notes.sales)}</p></div>
    <div class="h2"><h2>المبيعات الشهرية (آخر 12 شهرًا)</h2></div><div class="panel">${bars(d.monthly, (x) => x.month.slice(5), (x) => x.sales_cents, (x) => `${x.month}: ${money(x.sales_cents)} — ${num(x.orders)} طلب`)}</div>
    <div class="h2"><h2>الطلبات حسب الحالة</h2></div><div class="panel">${d.by_status.length ? d.by_status.map((s) => `<span class="tag ${s.status === 'cancelled' ? 'r' : s.status === 'delivered' ? 'g' : 'y'}">${STATUS[s.status]}: ${num(s.n)}</span>`).join(' ') : 'لا توجد طلبات بعد.'}</div>
    <div class="h2"><h2>أكثر المنتجات مبيعًا</h2></div><div class="panel">${d.top_products.length ? `<table class="tbl"><tr><th>المنتج</th><th>الكمية</th><th>القيمة</th></tr>${d.top_products.map((p) => `<tr><td>${esc(p.name)}</td><td>${num(p.qty)} ${UNITS[p.unit] || ''}</td><td>${money(p.revenue_cents)}</td></tr>`).join('')}</table>` : 'لا توجد بيانات بعد.'}</div>
    <div class="h2"><h2>أكثر الأقسام طلبًا</h2></div><div class="panel">${d.top_categories.length ? `<table class="tbl"><tr><th>القسم</th><th>عدد الطلبات</th><th>القيمة</th></tr>${d.top_categories.map((c) => `<tr><td>${esc(c.name)}</td><td>${num(c.orders)}</td><td>${money(c.revenue_cents)}</td></tr>`).join('')}</table>` : 'لا توجد بيانات بعد.'}<p style="margin:8px 0 0;color:var(--ink-2);font-size:13px">${esc(d.notes.top)}</p></div>`;
}

// ---------- الطلبات ----------
async function ordersView(v) {
  v.innerHTML = `<div class="toolbar"><input id="oq" type="search" placeholder="بحث برقم الطلب أو اسم العميل أو الهاتف"><button class="btn btn-ghost btn-sm" id="orf">${icon('refresh')} تحديث</button><span class="sub" id="opoll" aria-live="polite">تحديث تلقائي كل 30 ثانية</span></div>
    <div class="chips" id="och">${[['', 'الكل'], ...Object.entries(STATUS)].map(([k, t]) => `<button class="chip ${A.ostatus === k ? 'on' : ''}" data-s="${k}">${t}</button>`).join('')}</div><div id="olist" class="rows cols"></div>`;
  let t;
  let newestOrderId = null;
  const load = async ({ quiet = false } = {}) => {
    const q = $('#oq').value.trim();
    const box = $('#olist');
    if (!box) return;
    if (!quiet) box.innerHTML = '<div class="loading">جاري التحميل…</div>';
    try {
      const d = await call(`/api/admin/orders?limit=100&status=${A.ostatus}&q=${encodeURIComponent(q)}`);
      const nextNewest = d.orders[0]?.id ?? null;
      if (quiet && newestOrderId !== null && nextNewest !== null && nextNewest > newestOrderId && !A.ostatus && !q) {
        toast('وصل طلب جديد إلى المتجر');
      }
      if (nextNewest !== null) newestOrderId = Math.max(newestOrderId ?? 0, nextNewest);
      box.innerHTML = d.orders.length ? d.orders.map((o) => `<div class="rowc click" data-id="${o.id}"><div class="grow"><h4 dir="ltr" style="text-align:right">${esc(o.order_no)}</h4>
        <div class="sub">${esc(o.customer_name)} · <span dir="ltr">${esc(o.phone)}</span></div><div class="sub">${fmtDate(o.created_at)}</div></div>
        <div style="text-align:left">${statusPill(o.status)}<div style="font-weight:800;margin-top:4px">${money(o.total_cents)}</div></div></div>`).join('') : empty('لا توجد طلبات', 'ستظهر الطلبات الجديدة هنا فور وصولها.');
      const pollLabel = $('#opoll'); if (pollLabel) pollLabel.textContent = `آخر تحديث ${new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })} · تحديث تلقائي كل 30 ثانية`;
    } catch (e) { if (!quiet) box.innerHTML = `<p class="err-inline">${esc(e.message)}</p>`; }
  };
  $('#oq').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => load(), 300); });
  $('#orf').addEventListener('click', () => load());
  $('#och').addEventListener('click', (e) => { const b = e.target.closest('[data-s]'); if (!b) return; A.ostatus = b.dataset.s; $$('#och .chip').forEach((c) => c.classList.toggle('on', c === b)); load(); });
  $('#olist').addEventListener('click', (e) => { const r = e.target.closest('[data-id]'); if (r) orderModal(Number(r.dataset.id), () => load()); });
  await load();
  ordersRefreshTimer = setInterval(() => {
    if (!$('#olist')) { clearInterval(ordersRefreshTimer); ordersRefreshTimer = null; return; }
    if (document.visibilityState === 'visible') load({ quiet: true });
  }, 30000);
}

async function orderModal(id, reload) {
  let d; try { d = await call(`/api/admin/orders/${id}`); } catch (e) { return errToast(e); }
  const o = d.order;
  const m = modal(`<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><b dir="ltr" style="font-size:18px">${esc(o.order_no)}</b>${statusPill(o.status)}</div>
    <dl class="kv"><dt>التاريخ</dt><dd>${fmtDate(o.created_at)}</dd><dt>العميل</dt><dd>${esc(o.customer_name)}</dd>
      <dt>الهاتف</dt><dd><a href="tel:${esc(o.phone)}" dir="ltr" style="color:var(--maroon)">${esc(o.phone)}</a></dd>
      ${o.alt_phone ? `<dt>هاتف بديل</dt><dd><a href="tel:${esc(o.alt_phone)}" dir="ltr">${esc(o.alt_phone)}</a></dd>` : ''}
      <dt>المنطقة</dt><dd>${esc(o.area)}${o.village ? ' — ' + esc(o.village) : ''}</dd><dt>العنوان</dt><dd>${esc(o.address)}</dd>
      <dt>الدفع</dt><dd>${PAY[o.payment_method]}</dd>${o.notes ? `<dt>ملاحظات</dt><dd>${esc(o.notes)}</dd>` : ''}</dl>
    <table class="tbl" style="margin-top:12px"><tr><th>المنتج</th><th>الكمية</th><th>الإجمالي</th></tr>${d.items.map((i) => `<tr><td>${esc(i.name)}<div class="sub" style="font-size:12px;color:var(--ink-2)">${money(i.unit_price_cents)} / ${UNITS[i.unit] || ''}</div></td><td>${num(i.qty)} ${UNITS[i.unit] || ''}</td><td>${money(i.line_total_cents)}</td></tr>`).join('')}</table>
    <div class="totals" style="margin-top:8px"><div><span>المجموع</span><b>${money(o.subtotal_cents)}</b></div>${o.discount_cents ? `<div class="save"><span>الخصم (وُفّر على العميل)</span><b>${money(o.discount_cents)}</b></div>` : ''}<div><span>التوصيل</span><b>${money(o.delivery_fee_cents)}</b></div><div class="grand"><span>الإجمالي</span><b>${money(o.total_cents)}</b></div></div>
    ${o.status === 'cancelled' ? '<p class="warn">هذا الطلب ملغي ولا يمكن تعديله.</p>' : `<div class="field" style="margin-top:12px"><label for="ns">تغيير حالة الطلب</label><select id="ns">${Object.entries(STATUS).filter(([k]) => k !== 'cancelled').map(([k, t]) => `<option value="${k}" ${k === o.status ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="row-actions"><button class="btn btn-green" id="sv">حفظ الحالة</button>${o.status !== 'delivered' ? '<button class="btn btn-danger" id="cx">إلغاء الطلب</button>' : ''}</div>`}
    <div class="row-actions" style="margin-top:10px"><a class="btn btn-ghost" href="/admin/invoice.html?id=${o.id}" target="_blank" rel="noopener">${icon('print')} طباعة الفاتورة</a></div>`, { title: 'تفاصيل الطلب', wide: true });
  const setStatus = async (s) => { try { await call(`/api/admin/orders/${id}/status`, { method: 'PATCH', body: { status: s } }); toast('تم تحديث حالة الطلب'); m.close(); reload?.(); } catch (e) { errToast(e); } };
  $('#sv', m.el)?.addEventListener('click', () => setStatus($('#ns', m.el).value));
  $('#cx', m.el)?.addEventListener('click', async () => { if (await confirmBox('هل تريد إلغاء هذا الطلب؟ سيتم إرجاع الكميات إلى المخزون ولا يمكن التراجع.', { okText: 'نعم، إلغاء الطلب', danger: true })) setStatus('cancelled'); });
}

// ---------- أداة اختيار الصورة ----------
function imagePicker(root, { kind, current, maxDim, maxBytes, round = false }) {
  const st = { id: current?.id ?? null, url: current?.url ?? null, pending: null, removed: false };
  const pv = $('.pv', root), file = $('input[type=file]', root);
  const paint = () => { pv.innerHTML = st.pending ? `<img src="${st.pending.preview}" alt="">` : st.url && !st.removed ? `<img src="${esc(st.url)}" alt="">` : icon('image'); };
  file.addEventListener('change', async () => {
    const f = file.files[0]; if (!f) return;
    try { const r = await compressImage(f, { maxDim, maxBytes }); if (st.pending) URL.revokeObjectURL(st.pending.preview); st.pending = { ...r, preview: URL.createObjectURL(r.blob) }; st.removed = false; paint(); toast(`تم تجهيز الصورة (${num(Math.round(r.blob.size / 1024))} ك.ب)`); }
    catch (e) { errToast(e); file.value = ''; }
  });
  $('[data-rm]', root)?.addEventListener('click', () => { st.removed = true; st.pending = null; file.value = ''; paint(); });
  paint();
  return {
    // يرفع الصورة الجديدة (إن وُجدت) ويرجع المعرّف النهائي؛ cleanup يحذف المرفوع إذا فشل الحفظ لاحقًا
    async commit() {
      if (st.pending) { const r = await uploadImage(st.pending.blob, { kind, width: st.pending.width, height: st.pending.height, csrf: A.csrf }); st.uploaded = r.id; return r.id; }
      return st.removed ? null : st.id;
    },
    async cleanup() { if (st.uploaded) { try { await call(`/api/admin/media/${st.uploaded}`, { method: 'DELETE' }); } catch { /* تجاهل */ } st.uploaded = null; } },
    hasPending: () => !!st.pending,
  };
}
const pickerHtml = (label, round = false, canRemove = true) => `<div class="imgpick"><div class="pv ${round ? 'round' : ''}"></div><div><label class="btn btn-ghost btn-sm" style="cursor:pointer">${icon('upload')} ${label}<input type="file" accept="image/*" hidden></label>
  ${canRemove ? `<button type="button" class="btn btn-danger btn-sm" data-rm style="margin-top:6px">إزالة الصورة</button>` : ''}<div class="sub" style="font-size:12px;color:var(--ink-2);margin-top:4px">تُضغط وتُحوّل إلى WebP تلقائيًا</div></div></div>`;

// ---------- المنتجات والعروض ----------
async function loadCats() { A.cache.cats = (await call('/api/admin/categories')).categories; return A.cache.cats; }
async function productsView(v) {
  v.innerHTML = `<div class="chips"><button class="chip ${A.ptab === 'products' ? 'on' : ''}" data-t="products">المنتجات</button><button class="chip ${A.ptab === 'offers' ? 'on' : ''}" data-t="offers">العروض</button></div><div id="pbody"></div>`;
  $$('.chips [data-t]', v).forEach((b) => b.addEventListener('click', () => { A.ptab = b.dataset.t; productsView(v); }));
  await (A.ptab === 'offers' ? offersBody : productsBody)($('#pbody'));
}

async function productsBody(box) {
  const cats = await loadCats();
  box.innerHTML = `<div class="toolbar"><input id="pq" type="search" placeholder="بحث عن منتج"><select id="pc"><option value="">كل الأقسام</option>${cats.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select><button class="btn btn-primary btn-sm" id="padd">${icon('plus')} إضافة منتج</button></div><div id="plist" class="rows cols"></div>`;
  let t;
  const load = async () => {
    const list = $('#plist'); list.innerHTML = '<div class="loading">جاري التحميل…</div>';
    try {
      const d = await call(`/api/admin/products?q=${encodeURIComponent($('#pq').value)}&category=${$('#pc').value}`);
      A.cache.products = d.products;
      list.innerHTML = d.products.length ? d.products.map((p) => `<div class="rowc"><div class="th">${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy">` : icon('image')}</div>
        <div class="grow"><h4>${esc(p.name)}</h4><div class="sub">${esc(p.category_name)} · ${money(p.base_price_cents)} / ${UNITS[p.unit]}</div>
          <div>${p.active ? '' : '<span class="tag r">مخفي</span>'}${p.available ? '<span class="tag g">متوفر</span>' : '<span class="tag r">غير متوفر</span>'}${p.special_flag ? '<span class="tag y">عرض خاص</span>' : ''}${p.has_offer ? '<span class="tag y">عليه عرض</span>' : ''}${p.track_stock ? `<span class="tag">المخزون: ${num(p.stock_qty)}</span>` : ''}</div></div>
        <div class="acts"><button class="ib" data-edit="${p.id}" aria-label="تعديل">${icon('edit')}</button><button class="ib red" data-del="${p.id}" aria-label="حذف">${icon('trash')}</button></div></div>`).join('') : empty('لا توجد منتجات', 'اضغط «إضافة منتج» لإضافة أول منتج.');
    } catch (e) { list.innerHTML = `<p class="err-inline">${esc(e.message)}</p>`; }
  };
  $('#pq').addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 300); });
  $('#pc').addEventListener('change', load);
  $('#padd').addEventListener('click', () => { if (!cats.length) return toast('أضف قسمًا أولًا من تبويب الأقسام', 'err'); productForm(null, cats, load); });
  $('#plist').addEventListener('click', async (e) => {
    const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
    if (ed) productForm(A.cache.products.find((p) => p.id === Number(ed.dataset.edit)), cats, load);
    if (del) {
      const p = A.cache.products.find((x) => x.id === Number(del.dataset.del));
      if (await confirmBox(`سيتم حذف «${p.name}» نهائيًا مع عروضه. الطلبات السابقة ستحتفظ ببياناته. هل أنت متأكد؟`, { okText: 'حذف نهائي', danger: true })) {
        try { await call(`/api/admin/products/${p.id}`, { method: 'DELETE' }); toast('تم حذف المنتج'); load(); } catch (er) { errToast(er); }
      }
    }
  });
  load();
}

const STEP_DEFAULT = { kg: 0.25, half_kg: 1, quarter_kg: 1, piece: 1, pack: 1, carton: 1 };
function productForm(p, cats, reload) {
  const m = modal(`<form id="pf">${pickerHtml('اختيار صورة المنتج')}
    <div class="field"><label>اسم المنتج</label><input name="name" required maxlength="120" value="${esc(p?.name || '')}"></div>
    <div class="field"><label>وصف مختصر</label><textarea name="description" maxlength="600">${esc(p?.description || '')}</textarea></div>
    <div class="field"><label>القسم</label><select name="category_id" required>${cats.map((c) => `<option value="${c.id}" ${p?.category_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
    <div class="two"><div class="field"><label>السعر (ج.م)</label><input name="price" type="number" step="0.01" min="0" required value="${p ? fromCents(p.base_price_cents) : ''}"></div>
      <div class="field"><label>وحدة البيع</label><select name="unit">${Object.entries(UNITS).map(([k, t]) => `<option value="${k}" ${(p?.unit || 'kg') === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div></div>
    <div class="field"><label>خطوة الكمية عند الطلب</label><input name="qty_step" type="number" step="0.01" min="0.01" max="100" required value="${p?.qty_step ?? 0.25}"><small>مثال: 0.25 يعني أن العميل يزيد ربع كيلو في كل مرة، والسعر يُحسب تلقائيًا حسب الكمية.</small></div>
    <label class="chk"><input type="checkbox" name="track_stock" ${p?.track_stock ? 'checked' : ''}> تتبّع المخزون (يمنع البيع عند نفاد الكمية)</label>
    <div class="field" id="stk" ${p?.track_stock ? '' : 'hidden'}><label>الكمية المتاحة (بوحدة البيع)</label><input name="stock_qty" type="number" step="0.01" min="0" value="${p?.stock_qty ?? 0}"></div>
    <label class="chk"><input type="checkbox" name="manual_available" ${p ? (p.manual_available ? 'checked' : '') : 'checked'}> متوفر للبيع</label>
    <label class="chk"><input type="checkbox" name="active" ${p ? (p.active ? 'checked' : '') : 'checked'}> ظاهر في المتجر</label>
    <label class="chk"><input type="checkbox" name="special_flag" ${p?.special_flag ? 'checked' : ''}> إظهاره في «عروض خاصة»</label>
    <p class="err-inline" id="pfe" hidden></p>
    <button class="btn btn-green btn-block" id="pfs">${p ? 'حفظ التعديلات' : 'إضافة المنتج'}</button></form>`, { title: p ? 'تعديل منتج' : 'إضافة منتج' });
  const f = $('#pf', m.el);
  const pick = imagePicker(f, { kind: 'product', current: p?.image_media_id ? { id: p.image_media_id, url: p.image } : null, maxDim: 1200, maxBytes: 600 * 1024 });
  f.unit.addEventListener('change', () => { f.qty_step.value = STEP_DEFAULT[f.unit.value]; });
  f.track_stock.addEventListener('change', () => { $('#stk', m.el).hidden = !f.track_stock.checked; });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = $('#pfs', m.el), er = $('#pfe', m.el); er.hidden = true; b.disabled = true; b.textContent = 'جاري الحفظ…';
    try {
      const imgId = await pick.commit();
      const body = { name: f.elements.name.value, description: f.description.value, category_id: Number(f.category_id.value), price_cents: toCents(f.price.value), unit: f.unit.value, qty_step: Number(f.qty_step.value),
        image_media_id: imgId, active: f.active.checked, manual_available: f.manual_available.checked, special_flag: f.special_flag.checked, track_stock: f.track_stock.checked, stock_qty: Number(f.stock_qty.value || 0) };
      try { await call(p ? `/api/admin/products/${p.id}` : '/api/admin/products', { method: p ? 'PUT' : 'POST', body }); }
      catch (err) { await pick.cleanup(); throw err; }
      toast(p ? 'تم حفظ التعديلات' : 'تمت إضافة المنتج'); m.close(); reload();
    } catch (err) { er.textContent = err.message; er.hidden = false; b.disabled = false; b.textContent = p ? 'حفظ التعديلات' : 'إضافة المنتج'; }
  });
}

async function offersBody(box) {
  const d = await call('/api/admin/offers');
  const prods = (await call('/api/admin/products')).products;
  const ST = { running: ['g', 'ساري'], scheduled: ['y', 'مجدول'], expired: ['r', 'منتهٍ'], off: ['', 'موقوف'] };
  box.innerHTML = `<div class="toolbar"><button class="btn btn-primary btn-sm" id="oadd">${icon('plus')} إضافة عرض</button></div><div class="rows cols">${d.offers.length ? d.offers.map((o) => `<div class="rowc"><div class="grow"><h4>${esc(o.product_name)}</h4>
    <div class="sub"><s>${money(o.old_price_cents)}</s> ← <b style="color:var(--maroon)">${money(o.new_price_cents)}</b></div>
    <div class="sub">${o.starts_at ? 'من ' + fmtDate(o.starts_at) : 'يبدأ فورًا'} ${o.ends_at ? '— إلى ' + fmtDate(o.ends_at) : '— بلا نهاية'}</div><span class="tag ${ST[o.state][0]}">${ST[o.state][1]}</span></div>
    <div class="acts"><button class="ib" data-toggle="${o.id}" aria-label="تفعيل/إيقاف">${icon(o.active ? 'x' : 'check')}</button><button class="ib" data-edit="${o.id}" aria-label="تعديل">${icon('edit')}</button><button class="ib red" data-del="${o.id}" aria-label="حذف">${icon('trash')}</button></div></div>`).join('') : empty('لا توجد عروض', 'أضف عرضًا بسعر قديم وجديد وتاريخ بداية ونهاية.')}</div>`;
  const reload = () => offersBody(box);
  const bodyOf = (o, active = o.active) => ({ product_id: o.product_id, old_price_cents: o.old_price_cents, new_price_cents: o.new_price_cents, starts_at: o.starts_at, ends_at: o.ends_at, active });
  $('#oadd').addEventListener('click', () => { if (!prods.length) return toast('أضف منتجات أولًا', 'err'); offerForm(null, prods, reload); });
  $('.rows', box).addEventListener('click', async (e) => {
    const t = e.target.closest('[data-toggle]'), ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
    try {
      if (t) { const o = d.offers.find((x) => x.id === Number(t.dataset.toggle)); await call(`/api/admin/offers/${o.id}`, { method: 'PUT', body: bodyOf(o, !o.active) }); toast(o.active ? 'تم إيقاف العرض' : 'تم تفعيل العرض'); reload(); }
      if (ed) offerForm(d.offers.find((x) => x.id === Number(ed.dataset.edit)), prods, reload);
      if (del && await confirmBox('حذف هذا العرض نهائيًا؟', { okText: 'حذف', danger: true })) { await call(`/api/admin/offers/${del.dataset.del}`, { method: 'DELETE' }); toast('تم حذف العرض'); reload(); }
    } catch (er) { errToast(er); }
  });
}
function offerForm(o, prods, reload) {
  const m = modal(`<form id="of"><div class="field"><label>المنتج</label><select name="product_id" required>${prods.map((p) => `<option value="${p.id}" data-price="${p.base_price_cents}" ${o?.product_id === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
    <div class="two"><div class="field"><label>السعر القديم (ج.م)</label><input name="old" type="number" step="0.01" min="0.01" required value="${o ? fromCents(o.old_price_cents) : ''}"></div>
    <div class="field"><label>السعر الجديد (ج.م)</label><input name="nu" type="number" step="0.01" min="0" required value="${o ? fromCents(o.new_price_cents) : ''}"></div></div>
    <div class="field"><label>بداية العرض (اختياري)</label><input name="starts" type="datetime-local" value="${toLocalInput(o?.starts_at)}"></div>
    <div class="field"><label>نهاية العرض (اختياري)</label><input name="ends" type="datetime-local" value="${toLocalInput(o?.ends_at)}"></div>
    <label class="chk"><input type="checkbox" name="active" ${o ? (o.active ? 'checked' : '') : 'checked'}> العرض مفعّل</label>
    <p class="err-inline" id="ofe" hidden></p><button class="btn btn-green btn-block">${o ? 'حفظ العرض' : 'إضافة العرض'}</button></form>`, { title: o ? 'تعديل عرض' : 'إضافة عرض' });
  const f = $('#of', m.el);
  const fill = () => { if (!o || f.product_id.value !== String(o.product_id)) f.old.value = fromCents(Number(f.product_id.selectedOptions[0].dataset.price)); };
  f.product_id.addEventListener('change', fill); if (!o) fill();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await call(o ? `/api/admin/offers/${o.id}` : '/api/admin/offers', { method: o ? 'PUT' : 'POST', body: { product_id: Number(f.product_id.value), old_price_cents: toCents(f.old.value), new_price_cents: toCents(f.nu.value), starts_at: fromLocalInput(f.starts.value), ends_at: fromLocalInput(f.ends.value), active: f.active.checked } });
      toast('تم حفظ العرض'); m.close(); reload();
    } catch (er) { const x = $('#ofe', m.el); x.textContent = er.message; x.hidden = false; }
  });
}

// ---------- الأقسام ----------
async function categoriesView(v) {
  const { categories } = await call('/api/admin/categories');
  v.innerHTML = `<div class="toolbar"><button class="btn btn-primary btn-sm" id="cadd">${icon('plus')} إضافة قسم</button></div>
    <div class="rows cols">${categories.length ? categories.map((c, i) => `<div class="rowc"><div class="th round">${c.image ? `<img src="${esc(c.image)}" alt="" loading="lazy">` : icon('image')}</div>
      <div class="grow"><h4>${esc(c.name)}</h4><div class="sub">${num(c.products_count)} منتج</div>${c.active ? '<span class="tag g">مفعّل</span>' : '<span class="tag r">معطّل</span>'}</div>
      <div class="acts"><button class="ib" data-up="${c.id}" ${i === 0 ? 'disabled' : ''} aria-label="تحريك لأعلى">${icon('up')}</button><button class="ib" data-down="${c.id}" ${i === categories.length - 1 ? 'disabled' : ''} aria-label="تحريك لأسفل">${icon('down')}</button>
        <button class="ib" data-edit="${c.id}" aria-label="تعديل">${icon('edit')}</button><button class="ib red" data-del="${c.id}" aria-label="حذف">${icon('trash')}</button></div></div>`).join('') : empty('لا توجد أقسام', 'أضف قسمًا ليظهر في المتجر.')}</div>`;
  const reload = () => categoriesView(v);
  $('#cadd').addEventListener('click', () => categoryForm(null, reload));
  $('.rows', v).addEventListener('click', async (e) => {
    const g = (a) => e.target.closest(`[data-${a}]`)?.dataset[a];
    const up = g('up'), down = g('down'), ed = g('edit'), del = g('del');
    try {
      if (up || down) { const ids = categories.map((c) => c.id); const i = ids.indexOf(Number(up || down)); const j = up ? i - 1 : i + 1; [ids[i], ids[j]] = [ids[j], ids[i]]; await call('/api/admin/categories/reorder', { method: 'POST', body: { ids } }); reload(); }
      if (ed) categoryForm(categories.find((c) => c.id === Number(ed)), reload);
      if (del) { const c = categories.find((x) => x.id === Number(del)); if (await confirmBox(`حذف القسم «${c.name}» نهائيًا؟`, { okText: 'حذف', danger: true })) { await call(`/api/admin/categories/${c.id}`, { method: 'DELETE' }); toast('تم حذف القسم'); reload(); } }
    } catch (er) { errToast(er); }
  });
}
function categoryForm(c, reload) {
  const m = modal(`<form id="cf">${pickerHtml('اختيار صورة القسم', true)}<div class="field"><label>اسم القسم</label><input name="name" required maxlength="80" value="${esc(c?.name || '')}"></div>
    <label class="chk"><input type="checkbox" name="active" ${c ? (c.active ? 'checked' : '') : 'checked'}> القسم مفعّل (ظاهر في المتجر)</label>
    <p class="err-inline" id="cfe" hidden></p><button class="btn btn-green btn-block">${c ? 'حفظ' : 'إضافة القسم'}</button></form>`, { title: c ? 'تعديل قسم' : 'إضافة قسم' });
  const f = $('#cf', m.el);
  const pick = imagePicker(f, { kind: 'category', current: c?.image_media_id ? { id: c.image_media_id, url: c.image } : null, maxDim: 600, maxBytes: 200 * 1024, round: true });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const image_media_id = await pick.commit();
      try { await call(c ? `/api/admin/categories/${c.id}` : '/api/admin/categories', { method: c ? 'PUT' : 'POST', body: { name: f.elements.name.value, active: f.active.checked, image_media_id } }); }
      catch (er) { await pick.cleanup(); throw er; }
      toast('تم الحفظ'); m.close(); reload();
    } catch (er) { const x = $('#cfe', m.el); x.textContent = er.message; x.hidden = false; }
  });
}

// ---------- العملاء ----------
async function customersView(v) {
  v.innerHTML = `<div class="toolbar"><input id="cq" type="search" placeholder="بحث بالاسم أو رقم الهاتف"></div><div id="clist" class="rows cols"></div>`;
  let t;
  const load = async () => {
    const box = $('#clist');
    try {
      const { customers } = await call(`/api/admin/customers?q=${encodeURIComponent($('#cq').value.trim())}`);
      box.innerHTML = customers.length ? customers.map((c) => `<div class="rowc"><div class="grow"><h4>${esc(c.name)}</h4>
        <div class="sub"><a href="tel:${esc(c.phone)}" dir="ltr" style="color:var(--maroon)">${esc(c.phone)}</a>${c.alt_phone ? ` · <span dir="ltr">${esc(c.alt_phone)}</span>` : ''}</div>
        <div class="sub">${esc([c.area, c.village, c.address].filter(Boolean).join(' — '))}</div>
        <div style="margin-top:4px"><span class="tag g">${num(c.orders_count)} طلب</span><span class="tag y">${money(c.total_cents)}</span></div></div></div>`).join('') : empty('لا يوجد عملاء', 'يُضاف العميل تلقائيًا عند أول طلب.');
    } catch (e) { box.innerHTML = `<p class="err-inline">${esc(e.message)}</p>`; }
  };
  $('#cq').addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 300); });
  load();
}

// ---------- الإعدادات ----------
async function settingsView(v) {
  const { settings: s } = await call('/api/admin/settings');
  const save = async (obj, okMsg = 'تم حفظ الإعدادات') => { try { await call('/api/admin/settings', { method: 'PUT', body: obj }); toast(okMsg); return true; } catch (e) { errToast(e); return false; } };
  const tf = (k, l, extra = '') => `<div class="field"><label>${l}</label><input name="${k}" value="${esc(s[k] || '')}" ${extra}></div>`;
  const mf = (k, l, hint = '') => `<div class="field"><label>${l}</label><input name="${k}" type="number" step="0.01" min="0" value="${fromCents(s[k])}">${hint ? `<small>${hint}</small>` : ''}</div>`;
  v.innerHTML = `<div class="panel" id="hero"><h3>إدارة صورة الواجهة الرئيسية</h3>
      <div class="hero-pv ${s.hero_url ? '' : 'empty'}" id="hpv">${s.hero_url ? `<img src="${esc(s.hero_url)}" alt="">` : 'لم يتم رفع صورة الواجهة بعد. ستظهر مساحة أنيقة بدلًا منها في المتجر.'}</div>
      <div class="row-actions"><label class="btn btn-ghost btn-sm" style="cursor:pointer">${icon('upload')} ${s.hero_url ? 'استبدال الصورة' : 'رفع صورة جديدة'}<input type="file" accept="image/*" id="hfile" hidden></label>
        <button class="btn btn-green btn-sm" id="hsave" hidden>حفظ الصورة الجديدة</button>${s.hero_url ? '<button class="btn btn-danger btn-sm" id="hdel">حذف الصورة</button>' : ''}</div>
      <p class="sub" style="font-size:13px;color:var(--ink-2)">تُحفظ بأبعادها ونسبتها الأصلية دون تشويه (أقصى عرض 2000 بكسل) وتُضغط إلى WebP.</p>
      <label class="chk"><input type="checkbox" id="hm" ${s.hero_show_mobile ? 'checked' : ''}> إظهار الصورة على الهاتف</label>
      <label class="chk"><input type="checkbox" id="hd" ${s.hero_show_desktop ? 'checked' : ''}> إظهار الصورة على الكمبيوتر</label>
      <button class="btn btn-green btn-sm" id="hvis">حفظ إعدادات الظهور</button></div>
    <div class="panel"><h3>شعار المتجر</h3><div id="lg">${pickerHtml('اختيار الشعار', true)}</div><button class="btn btn-green btn-sm" id="lsave">حفظ الشعار</button></div>
    <form class="panel" id="f-info"><h3>بيانات المتجر</h3>${tf('store_name', 'اسم المتجر', 'required maxlength="80"')}${tf('tagline', 'وصف مختصر (يظهر تحت الاسم)')}${tf('phone', 'رقم الهاتف', 'type="tel" dir="ltr" style="text-align:right"')}${tf('whatsapp', 'رقم واتساب', 'type="tel" dir="ltr" style="text-align:right"')}${tf('address', 'العنوان')}
      <div class="field"><label>وصف المتجر</label><textarea name="description" maxlength="400">${esc(s.description)}</textarea></div><div class="field"><label>رسالة الترحيب</label><input name="welcome_message" value="${esc(s.welcome_message)}"></div><button class="btn btn-green btn-sm">حفظ</button></form>
    <form class="panel" id="f-ship"><h3>التوصيل والدفع</h3>${mf('delivery_fee_cents', 'رسوم التوصيل (ج.م)')}${mf('free_delivery_min_cents', 'توصيل مجاني للطلبات من (ج.م)', 'اتركه 0 لإلغاء التوصيل المجاني')}${mf('min_order_cents', 'الحد الأدنى للطلب (ج.م)', '0 = بدون حد أدنى')}
      <label class="chk"><input type="checkbox" name="payment_cod" ${s.payment_cod ? 'checked' : ''}> الدفع عند الاستلام</label><label class="chk"><input type="checkbox" name="payment_cash_transfer" ${s.payment_cash_transfer ? 'checked' : ''}> تحويل نقدي</label><label class="chk"><input type="checkbox" name="payment_instapay" ${s.payment_instapay ? 'checked' : ''}> إنستاباي</label>
      <div class="field"><label>بيانات التحويل (تظهر للعميل عند اختيار التحويل)</label><textarea name="transfer_details" maxlength="600">${esc(s.transfer_details)}</textarea></div><button class="btn btn-green btn-sm">حفظ</button></form>
    <form class="panel" id="f-priv"><h3>سياسة الخصوصية</h3><div class="field"><textarea name="privacy_policy" style="min-height:160px" maxlength="10000">${esc(s.privacy_policy)}</textarea></div><button class="btn btn-green btn-sm">حفظ</button></form>`;

  // صورة الواجهة
  let heroPending = null;
  $('#hfile').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { const r = await compressImage(f, { maxDim: 2000, maxBytes: 1600 * 1024 }); heroPending = r; $('#hpv').className = 'hero-pv'; $('#hpv').innerHTML = `<img src="${URL.createObjectURL(r.blob)}" alt="">`; $('#hsave').hidden = false; toast(`معاينة الصورة جاهزة (${num(Math.round(r.blob.size / 1024))} ك.ب) — اضغط «حفظ الصورة الجديدة»`); }
    catch (er) { errToast(er); e.target.value = ''; }
  });
  $('#hsave').addEventListener('click', async (e) => {
    if (!heroPending) return; e.target.disabled = true;
    let up;
    try { up = await uploadImage(heroPending.blob, { kind: 'hero', width: heroPending.width, height: heroPending.height, csrf: A.csrf }); }
    catch (er) { errToast(er); e.target.disabled = false; return; }
    if (await save({ hero_media_id: up.id, hero_show_mobile: $('#hm').checked, hero_show_desktop: $('#hd').checked }, 'تم حفظ صورة الواجهة وستظهر في المتجر فورًا')) settingsView(v);
    else { try { await call(`/api/admin/media/${up.id}`, { method: 'DELETE' }); } catch { /* */ } e.target.disabled = false; }
  });
  $('#hdel')?.addEventListener('click', async () => { if (await confirmBox('حذف صورة الواجهة الرئيسية؟ ستعود المساحة الافتراضية الأنيقة.', { okText: 'حذف الصورة', danger: true }) && await save({ hero_media_id: null }, 'تم حذف الصورة')) settingsView(v); });
  $('#hvis').addEventListener('click', () => save({ hero_show_mobile: $('#hm').checked, hero_show_desktop: $('#hd').checked }));
  // الشعار
  const lp = imagePicker($('#lg'), { kind: 'logo', current: s.logo_media_id ? { id: s.logo_media_id, url: s.logo_url } : null, maxDim: 512, maxBytes: 150 * 1024, round: true });
  $('#lsave').addEventListener('click', async () => {
    try { const id = await lp.commit(); if (await save({ logo_media_id: id }, 'تم حفظ الشعار')) settingsView(v); else await lp.cleanup(); } catch (er) { errToast(er); }
  });
  const form = (id, pick) => $(id).addEventListener('submit', async (e) => { e.preventDefault(); const body = pick(e.target); await save(body); });
  form('#f-info', (f) => Object.fromEntries(['store_name', 'tagline', 'phone', 'whatsapp', 'address', 'description', 'welcome_message'].map((k) => [k, f[k].value])));
  form('#f-ship', (f) => ({ delivery_fee_cents: toCents(f.delivery_fee_cents.value), free_delivery_min_cents: toCents(f.free_delivery_min_cents.value), min_order_cents: toCents(f.min_order_cents.value),
    payment_cod: f.payment_cod.checked, payment_cash_transfer: f.payment_cash_transfer.checked, payment_instapay: f.payment_instapay.checked, transfer_details: f.transfer_details.value }));
  form('#f-priv', (f) => ({ privacy_policy: f.privacy_policy.value }));
}

// ---------- البدء ----------
(async () => {
  try { const r = await api('/api/admin/me'); A.csrf = r.csrf; shell(); }
  catch { loginView(); }
})();
