import { $, esc, money, num, UNITS, STATUS, PAY, fmtDate, api } from '../assets/common.js';
const id = new URLSearchParams(location.search).get('id');
const box = $('#inv');
(async () => {
  try {
    const d = await api(`/api/admin/orders/${Number(id)}`);
    const o = d.order, st = d.store;
    document.title = `فاتورة ${o.order_no}`;
    box.innerHTML = `<div class="btns"><button id="pr">طباعة</button></div>
      <div class="top"><div><h1>${esc(st.name)}</h1><div class="sub">${esc(st.address || '')}</div><div class="sub" dir="ltr" style="text-align:right">${esc(st.phone || '')}</div></div>
      <div style="text-align:left"><b>فاتورة</b><div dir="ltr">${esc(o.order_no)}</div><div class="sub">${fmtDate(o.created_at)}</div><div class="sub">${STATUS[o.status]}</div></div></div>
      <div class="info"><div><b>العميل:</b> ${esc(o.customer_name)}</div><div><b>الهاتف:</b> <span dir="ltr">${esc(o.phone)}</span>${o.alt_phone ? ` / <span dir="ltr">${esc(o.alt_phone)}</span>` : ''}</div>
        <div><b>المنطقة:</b> ${esc(o.area)}${o.village ? ' — ' + esc(o.village) : ''}</div><div><b>الدفع:</b> ${PAY[o.payment_method]}</div><div style="grid-column:1/-1"><b>العنوان:</b> ${esc(o.address)}</div>
        ${o.notes ? `<div style="grid-column:1/-1"><b>ملاحظات:</b> ${esc(o.notes)}</div>` : ''}</div>
      <table><tr><th>المنتج</th><th>السعر</th><th>الكمية</th><th>الإجمالي</th></tr>${d.items.map((i) => `<tr><td>${esc(i.name)}</td><td>${money(i.unit_price_cents)} / ${UNITS[i.unit] || ''}</td><td>${num(i.qty)} ${UNITS[i.unit] || ''}</td><td>${money(i.line_total_cents)}</td></tr>`).join('')}</table>
      <div class="tot"><div><span>المجموع</span><b>${money(o.subtotal_cents)}</b></div>${o.discount_cents ? `<div><span>إجمالي التوفير</span><b>${money(o.discount_cents)}</b></div>` : ''}<div><span>التوصيل</span><b>${money(o.delivery_fee_cents)}</b></div><div class="g"><span>الإجمالي المطلوب</span><b>${money(o.total_cents)}</b></div></div>
      <p class="foot">شكرًا لتعاملكم مع ${esc(st.name)}</p>`;
    $('#pr').addEventListener('click', () => window.print());
  } catch (e) {
    box.innerHTML = `<p class="msg">${esc(e.status === 401 ? 'سجّل الدخول إلى لوحة الإدارة أولًا ثم أعد فتح الفاتورة.' : e.message)}</p>`;
  }
})();
