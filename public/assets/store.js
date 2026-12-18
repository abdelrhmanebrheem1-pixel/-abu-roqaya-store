import { $, $$, esc, num, money, UNITS, STATUS, PAY, fmtDate, api, icon, toast, modal } from './common.js';

const S = { settings: null, cart: [], busy: false };
const LS = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* التخزين ممتلئ/ممنوع */ } },
};
S.cart = LS.get('abu_cart_v1', []).filter((i) => i && i.id > 0 && i.qty > 0);
const saveCart = () => { LS.set('abu_cart_v1', S.cart); renderChrome(); };
const r4 = (n) => Math.round(n * 1e4) / 1e4;
const qtyOf = (id) => S.cart.find((i) => i.id === id)?.qty || 0;
const unitText = (q, unit) => `${num(q)} ${UNITS[unit] || ''}`;

function setQty(id, qty) {
  qty = r4(qty);
  const i = S.cart.findIndex((x) => x.id === id);
  if (qty <= 0) { if (i >= 0) S.cart.splice(i, 1); }
  else if (i >= 0) S.cart[i].qty = qty; else S.cart.push({ id, qty });
  saveCart();
}

// ---------- الهيكل الثابت ----------
function renderChrome() {
  const s = S.settings || {};
  const name = s.store_name || 'طيور ودواجن حمدي بسيوني';
  const count = S.cart.length;
  const logo = s.logo_url ? `<img src="${esc(s.logo_url)}" alt="">` : `<span>حمدي<br>بسيوني</span>`;
  $('#header').innerHTML = `<div class="hdr">
    <a class="brand" href="#/" aria-label="${esc(name)}">
      <span class="logo">${logo}</span>
      <span class="brand-text"><div class="brand-name">${esc(name)}</div><div class="brand-tag">${esc(s.tagline || '')}</div></span>
    </a>
    <nav class="dnav" aria-label="روابط">
      <a href="#/" data-nav="home">الرئيسية</a><a href="#/categories" data-nav="categories">الأقسام</a>
      <a href="#/search" data-nav="search">البحث</a><a href="#/orders" data-nav="orders">طلباتي</a>
    </nav>
    <div class="hdr-actions">
      ${s.phone ? `<a class="hdr-phone" href="tel:${esc(s.phone)}">${esc(s.phone)}</a>` : ''}
      <button class="hbtn" data-act="drawer" aria-label="القائمة">${icon('menu')}</button>
      <a class="hbtn" href="#/cart" aria-label="سلة التسوق">${icon('cart')}${count ? `<span class="badge">${num(count)}</span>` : ''}</a>
      <a class="hbtn" href="#/account">${icon('user')}<span>حسابي</span></a>
    </div></div>`;
  const nav = [['home', '#/', 'الرئيسية', 'home'], ['categories', '#/categories', 'الأقسام', 'grid'], ['search', '#/search', 'البحث', 'search'], ['cart', '#/cart', 'السلة', 'cart'], ['orders', '#/orders', 'طلباتي', 'list']];
  $('#bottomNav').innerHTML = nav.map(([k, h, t, ic]) =>
    `<a href="${h}" data-nav="${k}" class="${S.active === k ? 'on' : ''}">${icon(ic)}${k === 'cart' && count ? `<span class="badge">${num(count)}</span>` : ''}<span>${t}</span></a>`).join('');
  $$('.dnav a').forEach((a) => a.classList.toggle('on', a.dataset.nav === S.active));
  document.title = name;
}

// ---------- مكوّنات العرض ----------
const catCircle = (c) => `<a class="cat" href="#/category/${c.id}"><div class="cat-img">${c.image ? `<img src="${esc(c.image)}" alt="" loading="lazy">` : icon('cart')}</div>${esc(c.name)}</a>`;

function buyHtml(p) {
  if (!p.available) return `<button class="btn-add" disabled>غير متوفر حاليًا</button>`;
  const q = qtyOf(p.id);
  if (!q) return `<button class="btn-add" data-act="add" data-id="${p.id}">${icon('plus')} أضف للسلة</button>`;
  return `<div class="stepper"><button data-act="inc" data-id="${p.id}" aria-label="زيادة">${icon('plus')}</button><span>${unitText(q, p.unit)}</span>
    <button class="${q <= p.qty_step + 1e-9 ? 'del' : ''}" data-act="dec" data-id="${p.id}" aria-label="تقليل">${icon(q <= p.qty_step + 1e-9 ? 'trash' : 'minus')}</button></div>`;
}

const productMap = new Map();
function productCard(p) {
  productMap.set(p.id, p);
  return `<article class="pcard" data-pid="${p.id}">
    <div class="pimg">${p.is_special ? '<span class="pbadge">عرض خاص</span>' : ''}${p.discount_percent ? `<span class="pdisc">خصم ${num(p.discount_percent)}٪</span>` : ''}
      ${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy">` : icon('image')}</div>
    <div class="pbody"><h3 class="pname">${esc(p.name)}</h3>${p.description ? `<p class="pdesc">${esc(p.description)}</p>` : ''}
      <div class="pprice"><b>${money(p.price_cents)}</b><small>/ ${UNITS[p.unit]}</small>${p.old_price_cents ? `<s>${money(p.old_price_cents)}</s>` : ''}</div>
      ${p.max_qty !== null && p.available && p.max_qty <= 5 ? `<span class="pstate">متبقي ${unitText(p.max_qty, p.unit)} فقط</span>` : ''}</div>
    <div class="pbuy">${buyHtml(p)}</div></article>`;
}
const refreshBuy = (id) => { const p = productMap.get(id); if (p) $$(`.pcard[data-pid="${id}"] .pbuy`).forEach((el) => { el.innerHTML = buyHtml(p); }); };

const emptyBox = (title, text, action = '') => `<div class="empty">${icon('box')}<h3>${esc(title)}</h3><p>${esc(text)}</p>${action}</div>`;
const pageTitle = (t, back = true) => `<div class="page-title">${back ? `<button class="back" data-act="back" aria-label="رجوع">${icon('chevron')}</button>` : ''}<h1>${esc(t)}</h1></div>`;

function footer() {
  const s = S.settings;
  const pays = [s.payment_cod && 'الدفع عند الاستلام', s.payment_cash_transfer && 'تحويل نقدي', s.payment_instapay && 'إنستاباي'].filter(Boolean);
  return `<footer class="foot">
    ${s.description ? `<p>${esc(s.description)}</p>` : ''}
    ${s.phone ? `<p class="cs">خدمة العملاء</p><p><a class="ph" href="tel:${esc(s.phone)}">${esc(s.phone)}</a></p>` : ''}
    ${s.whatsapp ? `<p><a href="https://wa.me/${esc(waNumber(s.whatsapp))}" rel="noopener" target="_blank">واتساب: <span dir="ltr">${esc(s.whatsapp)}</span></a></p>` : ''}
    ${s.address ? `<p>${esc(s.address)}</p>` : ''}
    ${pays.length ? `<p>${esc(pays.join(' أو '))}</p>` : ''}
    <p><a href="#/privacy">سياسة الخصوصية</a></p></footer>`;
}
const waNumber = (p) => (p.startsWith('0') ? '20' + p.slice(1) : p).replace(/\D/g, '');

// ---------- الصفحات ----------
const views = {
  async home() {
    const timed = (promise, ms = 6000) => Promise.race([
      promise,
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))
    ]);
    const [settingsResult, categoriesResult] = await Promise.allSettled([
      timed(api('/api/settings')),
      timed(api('/api/categories'))
    ]);
    const settings = settingsResult.status === 'fulfilled' ? settingsResult.value : {};
    const categories = categoriesResult.status === 'fulfilled' ? (categoriesResult.value.categories || []) : [];
    S.settings = settings || {};
    renderChrome();
    const hero = settings.hero_url
      ? `<div class="hero ${settings.hero_show_mobile ? '' : 'hide-m'} ${settings.hero_show_desktop ? '' : 'hide-d'}"><img src="${esc(settings.hero_url)}" alt="${esc(settings.store_name || 'واجهة المتجر')}" fetchpriority="high"></div>`
      : `<section class="hero-empty"><span class="hero-kicker">أهلاً بكم في</span><h2>${esc(settings.store_name || 'طيور ودواجن حمدي بسيوني')}</h2><p>${esc(settings.welcome_message || settings.tagline || 'كل احتياجاتك من الطيور والدواجن واللحوم والمجمدات في مكان واحد')}</p><a class="hero-cta" href="#/categories">ابدأ التسوق ${icon('chevron')}</a><small>يمكنك إضافة صورة الواجهة من لوحة التحكم في أي وقت</small></section>`;
    const cats = categories.length
      ? `<div class="sec-head"><h2>تسوق حسب القسم</h2><a class="more" href="#/categories">عرض الكل</a></div><div class="cats">${categories.map(catCircle).join('')}</div>`
      : emptyBox('الأقسام غير متاحة مؤقتًا', 'حاول تحديث الصفحة بعد قليل.');
    return `<div class="container home-container">
      <form class="search-card" data-form="search" role="search"><span class="sicon">${icon('search')}</span>
        <input type="search" name="q" placeholder="ابحث عن طيور، لحوم، مجمدات، مواد غذائية…" aria-label="بحث" autocomplete="off"><button class="btn-search" type="submit">بحث</button></form>
      ${hero}
      ${cats}
      <div class="sec-head gold"><h2>عروض خاصة</h2><a class="more" href="#/offers">عرض الكل</a></div>
      <div class="empty-home-note">سيتم عرض العروض والمنتجات هنا عند إضافتها من لوحة التحكم.</div>
      <section class="about-home"><span>من نحن</span><h2>${esc(settings.store_name || 'طيور ودواجن حمدي بسيوني')}</h2><p>${esc(settings.description || settings.tagline || 'نوفر لكم مجموعة متنوعة من الطيور والدواجن واللحوم والمجمدات والمواد الغذائية.')}</p>${settings.phone ? `<a href="tel:${esc(settings.phone)}">تواصل معنا ${icon('phone')}</a>` : ''}</section>
    </div>${footer()}`;
  },

  async categories() {
    const { categories } = await api('/api/categories');
    return `<div class="container">${pageTitle('الأقسام', false)}${categories.length ? `<div class="cats-grid">${categories.map(catCircle).join('')}</div>` : emptyBox('لا توجد أقسام بعد', 'ستظهر الأقسام هنا عند إضافتها.')}</div>`;
  },

  async category([id]) {
    const { categories } = await api('/api/categories');
    const c = categories.find((x) => x.id === Number(id));
    return listPage(c ? c.name : 'القسم', `/api/products?category=${Number(id)}`, 'لا توجد منتجات في هذا القسم حاليًا');
  },
  async offers() { return listPage('العروض الخاصة', '/api/products?special=1', 'لا توجد عروض حاليًا'); },

  async search(_, qs) {
    const q = new URLSearchParams(qs).get('q') || '';
    setTimeout(() => { const i = $('#qbox'); if (i) { i.focus(); if (q) runSearch(q); } }, 0);
    return `<div class="container">${pageTitle('البحث', false)}
      <form class="search-card" data-form="search" role="search" style="margin-top:0"><button class="btn-search" type="submit">بحث</button>
      <input id="qbox" type="search" name="q" value="${esc(q)}" placeholder="اسم المنتج أو القسم…" aria-label="بحث" autocomplete="off"><span class="sicon">${icon('search')}</span></form>
      <div id="results">${q ? '<div class="loading">جاري البحث…</div>' : emptyBox('ابحث عن منتج', 'اكتب اسم المنتج أو القسم لتظهر النتائج فورًا.')}</div></div>`;
  },

  async cart() { return cartView(); },
  async checkout() { return checkoutView(); },
  async orders() { return ordersView(); },
  async order([no]) { return orderView(no); },

  async account() {
    const p = LS.get('abu_profile', {});
    const s = S.settings || {};
    return `<div class="container">${pageTitle('حسابي', false)}
      <form class="panel" data-form="profile"><h3>بياناتي</h3>
        <p style="margin-top:0;color:var(--ink-2)">تُحفظ هذه البيانات على جهازك فقط لتسريع إتمام الطلبات القادمة.</p>
        ${fields(p)}<button class="btn btn-green btn-block" type="submit">حفظ البيانات</button></form>
      <div class="panel"><h3>روابط سريعة</h3><div class="row-actions">
        <a class="btn btn-ghost" href="#/orders">${icon('list')} طلباتي</a>
        ${s.phone ? `<a class="btn btn-ghost" href="tel:${esc(s.phone)}">${icon('phone')} اتصل بنا</a>` : ''}
        ${s.whatsapp ? `<a class="btn btn-ghost" target="_blank" rel="noopener" href="https://wa.me/${esc(waNumber(s.whatsapp))}">${icon('whatsapp')} واتساب</a>` : ''}</div></div></div>`;
  },

  async privacy() {
    const s = (await api('/api/settings')); S.settings = s;
    return `<div class="container">${pageTitle('سياسة الخصوصية')}<div class="panel" style="white-space:pre-wrap">${s.privacy_policy ? esc(s.privacy_policy) : 'لم تتم إضافة سياسة الخصوصية بعد.'}</div></div>`;
  },
};

function listPage(title, url, emptyText) {
  S.listUrl = url; S.listOffset = 0;
  setTimeout(() => loadMore(true), 0);
  return `<div class="container">${pageTitle(title)}<div id="plist" class="pgrid"></div><div id="pmore" class="more-wrap"></div></div>`;
}
async function loadMore(first) {
  const box = $('#plist'); if (!box) return;
  const more = $('#pmore');
  more.innerHTML = '<div class="loading">جاري التحميل…</div>';
  try {
    const d = await api(`${S.listUrl}${S.listUrl.includes('?') ? '&' : '?'}limit=24&offset=${S.listOffset}`);
    if (first && !d.products.length) { box.outerHTML = emptyBox('لا توجد منتجات', 'جرّب قسمًا آخر أو عد لاحقًا.'); more.innerHTML = ''; return; }
    box.insertAdjacentHTML('beforeend', d.products.map(productCard).join(''));
    S.listOffset += d.products.length;
    more.innerHTML = d.has_more ? `<button class="btn btn-ghost" data-act="more">عرض المزيد</button>` : '';
  } catch (e) { more.innerHTML = `<p class="err-inline">${esc(e.message)}</p><button class="btn btn-ghost" data-act="more">إعادة المحاولة</button>`; }
}

let searchTimer, searchSeq = 0;
async function runSearch(q) {
  const box = $('#results'); if (!box) return;
  q = q.trim();
  if (!q) { box.innerHTML = emptyBox('ابحث عن منتج', 'اكتب اسم المنتج أو القسم لتظهر النتائج فورًا.'); return; }
  const seq = ++searchSeq;
  try {
    const d = await api(`/api/products?q=${encodeURIComponent(q)}&limit=40`);
    if (seq !== searchSeq) return;
    box.innerHTML = d.products.length ? `<div class="pgrid">${d.products.map(productCard).join('')}</div>` : emptyBox('لا توجد نتائج', `لم نجد منتجات تطابق «${q}». جرّب كلمة أخرى.`);
  } catch (e) { if (seq === searchSeq) box.innerHTML = `<p class="err-inline">${esc(e.message)}</p>`; }
}

// ---------- السلة ----------
async function pricedCart() {
  if (!S.cart.length) return null;
  const r = await api('/api/cart/price', { method: 'POST', body: { items: S.cart.map((i) => ({ product_id: i.id, qty: i.qty })) } });
  // إزالة المنتجات التي لم تعد موجودة، وضبط الكميات الزائدة على المتاح
  let changed = false;
  for (const p of r.problems) if (p.missing) { S.cart = S.cart.filter((i) => i.id !== p.product_id); changed = true; }
  if (changed) saveCart();
  return r;
}
const totalsHtml = (r) => `<div class="totals">
  <div><span>المجموع</span><b>${money(r.subtotal_cents)}</b></div>
  ${r.discount_cents ? `<div class="save"><span>وفّرت</span><b>${money(r.discount_cents)}</b></div>` : ''}
  <div><span>التوصيل</span><b>${r.delivery_fee_cents ? money(r.delivery_fee_cents) : 'مجاني'}</b></div>
  <div class="grand"><span>الإجمالي</span><b>${money(r.total_cents)}</b></div></div>`;

async function cartView() {
  if (!S.cart.length) return `<div class="container">${pageTitle('سلة التسوق', false)}${emptyBox('سلتك فارغة', 'أضف منتجات من المتجر لتبدأ طلبك.', '<a class="btn btn-primary" href="#/">تصفح المنتجات</a>')}</div>`;
  const r = await pricedCart();
  if (!r || !S.cart.length) return cartView();
  const bad = new Map(r.problems.filter((p) => !p.missing).map((p) => [p.product_id, p.message]));
  const lines = r.lines.map((l) => `<div class="cart-line"><div class="thumb">${l.image ? `<img src="${esc(l.image)}" alt="">` : icon('image')}</div>
    <div><h4>${esc(l.name)}</h4><div class="meta">${money(l.unit_price_cents)} / ${UNITS[l.unit]}${l.original_price_cents > l.unit_price_cents ? ` <s>${money(l.original_price_cents)}</s>` : ''}</div>
      ${bad.has(l.product_id) ? `<div class="warn" style="margin:6px 0 0">${esc(bad.get(l.product_id))}</div>` : ''}
      <div class="ctl"><div class="stepper"><button data-act="cinc" data-id="${l.product_id}" data-step="${l.qty_step}" aria-label="زيادة">${icon('plus')}</button><span>${unitText(l.qty, l.unit)}</span>
        <button data-act="cdec" data-id="${l.product_id}" data-step="${l.qty_step}" aria-label="تقليل">${icon('minus')}</button></div>
        <span class="line-total">${money(l.line_total_cents)}</span>
        <button class="icon-btn" style="color:var(--maroon)" data-act="cdel" data-id="${l.product_id}" aria-label="حذف">${icon('trash')}</button></div></div></div>`).join('');
  const blocked = r.problems.length > 0 || (r.min_order_cents && r.subtotal_cents < r.min_order_cents);
  return `<div class="container">${pageTitle('سلة التسوق', false)}<div class="layout-2"><div class="panel">${lines}</div>
    <div class="panel sticky">${totalsHtml(r)}
      ${r.min_order_cents && r.subtotal_cents < r.min_order_cents ? `<p class="warn">الحد الأدنى للطلب ${money(r.min_order_cents)}</p>` : ''}
      <a class="btn btn-primary btn-block" href="#/checkout" ${blocked ? 'aria-disabled="true" style="opacity:.55;pointer-events:none"' : ''}>إتمام الطلب</a>
      <button class="btn btn-ghost btn-block" style="margin-top:8px" data-act="clear">إفراغ السلة</button></div></div></div>`;
}

// ---------- إتمام الطلب ----------
const fields = (p = {}) => `
  <div class="field"><label for="f-name">الاسم</label><input id="f-name" name="name" value="${esc(p.name || '')}" required minlength="2" maxlength="80" autocomplete="name"></div>
  <div class="two"><div class="field"><label for="f-phone">رقم الهاتف</label><input id="f-phone" name="phone" type="tel" inputmode="tel" value="${esc(p.phone || '')}" required autocomplete="tel" dir="ltr" style="text-align:right"></div>
  <div class="field"><label for="f-alt">رقم هاتف بديل (اختياري)</label><input id="f-alt" name="alt_phone" type="tel" inputmode="tel" value="${esc(p.alt_phone || '')}" dir="ltr" style="text-align:right"></div></div>
  <div class="two"><div class="field"><label for="f-area">المنطقة</label><input id="f-area" name="area" value="${esc(p.area || '')}" required maxlength="80"></div>
  <div class="field"><label for="f-village">القرية</label><input id="f-village" name="village" value="${esc(p.village || '')}" maxlength="80"></div></div>
  <div class="field"><label for="f-addr">العنوان بالتفصيل</label><textarea id="f-addr" name="address" required minlength="5" maxlength="300">${esc(p.address || '')}</textarea></div>`;

async function checkoutView() {
  if (!S.cart.length) { location.hash = '#/cart'; return ''; }
  const r = await pricedCart();
  if (!r || r.problems.length) { toast(r?.problems[0]?.message || 'راجع السلة أولًا', 'err'); location.hash = '#/cart'; return ''; }
  if (!S.settings) S.settings = await api('/api/settings');
  const st = S.settings;
  const p = LS.get('abu_profile', {});
  const methods = [['cod', st.payment_cod], ['cash_transfer', st.payment_cash_transfer], ['instapay', st.payment_instapay]].filter((m) => m[1]);
  if (!sessionStorage.getItem('abu_idem')) sessionStorage.setItem('abu_idem', 'o' + crypto.randomUUID().replace(/-/g, ''));
  return `<div class="container">${pageTitle('إتمام الطلب')}<form data-form="checkout" class="layout-2" novalidate>
    <div><div class="panel"><h3>بيانات التوصيل</h3>${fields(p)}
      <div class="field"><label for="f-notes">ملاحظات الطلب (اختياري)</label><textarea id="f-notes" name="notes" maxlength="500"></textarea></div>
      <input class="honey" name="website" tabindex="-1" autocomplete="off" aria-hidden="true"></div>
      <div class="panel"><h3>طريقة الدفع</h3>${methods.map(([k], i) => `<label class="opt ${i ? '' : 'on'}"><input type="radio" name="payment_method" value="${k}" ${i ? '' : 'checked'}><span>${PAY[k]}</span></label>`).join('')}
        <div id="payNote" class="warn" hidden style="white-space:pre-wrap">${esc(st.transfer_details || 'سيتم التواصل معك لتأكيد بيانات التحويل.')}</div></div></div>
    <div class="panel sticky"><h3>ملخص الطلب</h3>
      ${r.lines.map((l) => `<div style="display:flex;justify-content:space-between;gap:8px;padding:3px 0"><span>${esc(l.name)} <small>× ${unitText(l.qty, l.unit)}</small></span><b>${money(l.line_total_cents)}</b></div>`).join('')}
      <hr style="border:0;border-top:1px solid var(--line)">${totalsHtml(r)}
      <p id="coErr" class="err-inline" hidden></p>
      <button class="btn btn-primary btn-block" type="submit" id="coBtn">تأكيد الطلب</button></div></form></div>`;
}

async function submitCheckout(form) {
  const btn = $('#coBtn'), err = $('#coErr');
  err.hidden = true;
  const fd = Object.fromEntries(new FormData(form));
  const customer = { name: fd.name, phone: fd.phone, alt_phone: fd.alt_phone, address: fd.address, area: fd.area, village: fd.village };
  if (!customer.name?.trim() || !customer.phone?.trim() || !customer.area?.trim() || !customer.address?.trim()) {
    err.textContent = 'من فضلك أكمل الاسم ورقم الهاتف والمنطقة والعنوان'; err.hidden = false; return;
  }
  btn.disabled = true; btn.textContent = 'جاري إرسال الطلب…';
  try {
    const res = await api('/api/orders', { method: 'POST', body: {
      idempotency_key: sessionStorage.getItem('abu_idem'), customer, notes: fd.notes, payment_method: fd.payment_method, website: fd.website,
      items: S.cart.map((i) => ({ product_id: i.id, qty: i.qty })) } });
    LS.set('abu_profile', customer);
    const saved = LS.get('abu_orders', []);
    saved.unshift({ order_no: res.order_no, phone: customer.phone, at: Date.now() });
    LS.set('abu_orders', saved.slice(0, 30));
    sessionStorage.removeItem('abu_idem');
    S.cart = []; saveCart();
    sessionStorage.setItem('abu_just', res.order_no);
    location.hash = `#/order/${res.order_no}`;
  } catch (e) {
    err.textContent = e.message; err.hidden = false; btn.disabled = false; btn.textContent = 'تأكيد الطلب';
    toast(e.message, 'err');
    if (e.status === 409) setTimeout(() => { location.hash = '#/cart'; }, 1800);
  }
}

// ---------- طلباتي ----------
async function ordersView() {
  const saved = LS.get('abu_orders', []);
  const rows = await Promise.all(saved.map(async (o) => {
    try { const d = await api(`/api/orders/track?order_no=${encodeURIComponent(o.order_no)}&phone=${encodeURIComponent(o.phone)}`); return { ...o, d }; }
    catch { return { ...o, d: null }; }
  }));
  return `<div class="container">${pageTitle('طلباتي', false)}
    ${rows.length ? rows.map((o) => `<a class="panel ocard" href="#/order/${esc(o.order_no)}"><div><b>${esc(o.order_no)}</b><div class="meta" style="color:var(--ink-2);font-size:13px">${o.d ? fmtDate(o.d.order.created_at) : 'تعذّر تحميل الحالة'}</div></div>
      <div style="text-align:left">${o.d ? `<span class="pill ${o.d.order.status}">${STATUS[o.d.order.status]}</span><div style="font-weight:800;margin-top:4px">${money(o.d.order.total_cents)}</div>` : ''}</div></a>`).join('') : emptyBox('لا توجد طلبات على هذا الجهاز', 'عند إتمام طلب سيظهر هنا ويمكنك متابعة حالته.')}
    <form class="panel" data-form="track"><h3>متابعة طلب برقمه</h3>
      <div class="field"><label for="t-no">رقم الطلب</label><input id="t-no" name="order_no" required dir="ltr" style="text-align:right" placeholder="AB******-*****"></div>
      <div class="field"><label for="t-ph">رقم الهاتف المسجل بالطلب</label><input id="t-ph" name="phone" type="tel" required dir="ltr" style="text-align:right"></div>
      <button class="btn btn-green btn-block" type="submit">تتبّع الطلب</button></form></div>`;
}

async function orderView(no) {
  const saved = LS.get('abu_orders', []).find((o) => o.order_no === no);
  const phone = saved?.phone || sessionStorage.getItem('abu_ph_' + no);
  if (!phone) return `<div class="container">${pageTitle('متابعة الطلب')}<form class="panel" data-form="track"><input type="hidden" name="order_no" value="${esc(no)}">
    <div class="field"><label for="t-ph">رقم الهاتف المسجل بالطلب ${esc(no)}</label><input id="t-ph" name="phone" type="tel" required dir="ltr" style="text-align:right"></div><button class="btn btn-green btn-block">عرض الطلب</button></form></div>`;
  const d = await api(`/api/orders/track?order_no=${encodeURIComponent(no)}&phone=${encodeURIComponent(phone)}`);
  const o = d.order;
  const flow = ['new', 'reviewing', 'preparing', 'out_for_delivery', 'delivered'];
  const idx = flow.indexOf(o.status);
  const just = sessionStorage.getItem('abu_just') === no; if (just) sessionStorage.removeItem('abu_just');
  return `<div class="container">${pageTitle('متابعة الطلب')}
    ${just ? `<div class="ok-box">${icon('check')} تم استلام طلبك بنجاح. سنتواصل معك قريبًا.</div>` : ''}
    <div class="panel"><div class="ocard"><div><div style="color:var(--ink-2);font-size:13px">رقم الطلب</div><b style="font-size:20px" dir="ltr">${esc(o.order_no)}</b></div><span class="pill ${o.status}">${STATUS[o.status]}</span></div>
      ${o.status === 'cancelled' ? '<p class="warn" style="margin-top:12px">تم إلغاء هذا الطلب.</p>' : `<div class="steps">${flow.map((k, i) => `<div class="step ${i < idx ? 'done' : i === idx ? 'now' : ''}"><i>${i <= idx ? icon('check') : ''}</i>${STATUS[k]}</div>`).join('')}</div>`}
      <p style="color:var(--ink-2);font-size:13px;margin-bottom:0">${fmtDate(o.created_at)} · ${PAY[o.payment_method]}</p></div>
    <div class="panel"><h3>المنتجات</h3>${d.items.map((i) => `<div style="display:flex;justify-content:space-between;gap:8px;padding:5px 0"><span>${esc(i.name)} <small>× ${unitText(i.qty, i.unit)}</small></span><b>${money(i.line_total_cents)}</b></div>`).join('')}
      <hr style="border:0;border-top:1px solid var(--line)">${totalsHtml(o)}</div>
    <button class="btn btn-ghost btn-block" data-act="reload">${icon('refresh')} تحديث الحالة</button></div>`;
}

// ---------- القائمة الجانبية ----------
function openDrawer() {
  const s = S.settings || {};
  let w = $('#drawerWrap');
  if (!w) { w = document.createElement('div'); w.id = 'drawerWrap'; document.body.append(w); }
  w.hidden = false; document.body.classList.add('no-scroll');
  w.innerHTML = `<aside class="drawer" role="dialog" aria-label="القائمة"><div class="dh"><b style="font-size:18px">${esc(s.store_name || 'القائمة')}</b><button class="icon-btn" data-act="closedrawer" aria-label="إغلاق">${icon('x')}</button></div>
    <a href="#/">${icon('home')} الرئيسية</a><a href="#/categories">${icon('grid')} الأقسام</a><a href="#/offers">${icon('tag')} العروض الخاصة</a>
    <a href="#/cart">${icon('cart')} السلة</a><a href="#/orders">${icon('list')} طلباتي</a><a href="#/account">${icon('user')} حسابي</a>
    ${s.phone ? `<a href="tel:${esc(s.phone)}">${icon('phone')} <span dir="ltr">${esc(s.phone)}</span></a>` : ''}
    ${s.whatsapp ? `<a href="https://wa.me/${esc(waNumber(s.whatsapp))}" target="_blank" rel="noopener">${icon('whatsapp')} واتساب</a>` : ''}
    <a href="#/privacy">${icon('check')} سياسة الخصوصية</a></aside>`;
}
const closeDrawer = () => { const w = $('#drawerWrap'); if (w) { w.hidden = true; w.innerHTML = ''; } if (!$('.modal-wrap')) document.body.classList.remove('no-scroll'); };

// ---------- التوجيه ----------
const NAV_OF = { '': 'home', categories: 'categories', category: 'categories', offers: 'home', search: 'search', cart: 'cart', checkout: 'cart', orders: 'orders', order: 'orders', account: '', privacy: '' };
let routeSeq = 0;
async function route() {
  const seq = ++routeSeq;
  closeDrawer();
  const h = location.hash.slice(1) || '/';
  const [path, qs = ''] = h.split('?');
  const [name = '', ...args] = path.split('/').filter(Boolean);
  S.active = NAV_OF[name] ?? ''; renderChrome();
  const view = $('#view');
  const fn = views[name || 'home'] || views.home;
  view.innerHTML = '<div class="loading">جاري التحميل…</div>';
  try {
    const html = await Promise.race([
      fn(args, qs),
      new Promise((_, reject) => setTimeout(() => reject(new Error('استغرق تحميل الصفحة وقتًا أطول من اللازم. تحقق من الاتصال ثم أعد المحاولة.')), 10000))
    ]);
    if (seq !== routeSeq) return;
    view.innerHTML = html; window.scrollTo(0, 0);
  } catch (e) {
    if (seq !== routeSeq) return;
    view.innerHTML = `<div class="container">${emptyBox('تعذّر تحميل الصفحة', e.message, '<button class="btn btn-primary" data-act="reload">إعادة المحاولة</button>')}</div>`;
  }
}

// ---------- الأحداث ----------
document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act, id = Number(el.dataset.id);
  const p = productMap.get(id);
  if (act === 'add' && p) { setQty(id, Math.min(p.qty_step, p.max_qty ?? Infinity)); refreshBuy(id); toast('تمت الإضافة إلى السلة'); }
  else if (act === 'inc' && p) { const q = qtyOf(id) + p.qty_step; if (p.max_qty !== null && q > p.max_qty + 1e-9) toast(`الكمية المتاحة ${unitText(p.max_qty, p.unit)} فقط`, 'err'); else setQty(id, q); refreshBuy(id); }
  else if (act === 'dec' && p) { setQty(id, qtyOf(id) - p.qty_step); refreshBuy(id); }
  else if (act === 'cinc' || act === 'cdec' || act === 'cdel') {
    const line = S.cart.find((i) => i.id === id); if (!line) return;
    const step = Number(el.dataset.step) || 1;
    setQty(id, act === 'cdel' ? 0 : line.qty + (act === 'cinc' ? step : -step));
    route();
  }
  else if (act === 'clear') { S.cart = []; saveCart(); route(); }
  else if (act === 'more') loadMore(false);
  else if (act === 'back') history.length > 1 ? history.back() : (location.hash = '#/');
  else if (act === 'drawer') openDrawer();
  else if (act === 'closedrawer') closeDrawer();
  else if (act === 'reload') route();
});
document.addEventListener('submit', async (ev) => {
  const f = ev.target.closest('[data-form]'); if (!f) return;
  ev.preventDefault();
  const kind = f.dataset.form, fd = Object.fromEntries(new FormData(f));
  if (kind === 'search') location.hash = `#/search?q=${encodeURIComponent(fd.q || '')}`;
  else if (kind === 'checkout') submitCheckout(f);
  else if (kind === 'profile') { LS.set('abu_profile', fd); toast('تم حفظ بياناتك على هذا الجهاز'); }
  else if (kind === 'track') {
    const no = String(fd.order_no || '').trim().toUpperCase();
    try {
      await api(`/api/orders/track?order_no=${encodeURIComponent(no)}&phone=${encodeURIComponent(fd.phone)}`);
      sessionStorage.setItem('abu_ph_' + no, fd.phone);
      if (location.hash === `#/order/${no}`) route(); else location.hash = `#/order/${no}`;
    } catch (e) { toast(e.message, 'err'); }
  }
});
document.addEventListener('input', (ev) => {
  if (ev.target.id === 'qbox') { clearTimeout(searchTimer); const v = ev.target.value; searchTimer = setTimeout(() => runSearch(v), 250); }
  if (ev.target.name === 'payment_method') {
    $$('.opt').forEach((o) => o.classList.toggle('on', o.querySelector('input').checked));
    const n = $('#payNote'); if (n) n.hidden = ev.target.value === 'cod';
  }
});
window.addEventListener('hashchange', route);
window.addEventListener('storage', (e) => { if (e.key === 'abu_cart_v1') { S.cart = LS.get('abu_cart_v1', []); renderChrome(); } });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
renderChrome();
api('/api/settings').then((s) => { S.settings = s; renderChrome(); const t = $('meta[name=theme-color]'); if (t) t.content = '#073F32'; }).catch(() => {});
route();
