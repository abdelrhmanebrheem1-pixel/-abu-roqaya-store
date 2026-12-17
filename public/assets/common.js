// أدوات مشتركة بين المتجر ولوحة الإدارة
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const nf = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2 });
export const num = (n) => nf.format(n);
export const money = (cents) => `${nf.format((cents || 0) / 100)} ج.م`;

export const UNITS = { kg: 'كيلو', half_kg: 'نصف كيلو', quarter_kg: 'ربع كيلو', piece: 'قطعة', pack: 'عبوة', carton: 'كرتونة' };
export const STATUS = { new: 'طلب جديد', reviewing: 'قيد المراجعة', preparing: 'جاري التجهيز', out_for_delivery: 'خرج للتوصيل', delivered: 'تم التسليم', cancelled: 'ملغي' };
export const PAY = { cod: 'الدفع عند الاستلام', cash_transfer: 'تحويل نقدي', instapay: 'إنستاباي' };
export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }) : '');

export async function api(path, { method = 'GET', body, csrf, raw, headers = {} } = {}) {
  const h = { ...headers };
  let b;
  if (raw) b = raw;
  else if (body !== undefined) { b = JSON.stringify(body); h['content-type'] = 'application/json'; }
  if (csrf && method !== 'GET') h['X-CSRF-Token'] = csrf;
  let res;
  try { res = await fetch(path, { method, headers: h, body: b, credentials: 'same-origin' }); }
  catch { throw Object.assign(new Error('تعذّر الاتصال بالإنترنت. تحقق من الشبكة وحاول مرة أخرى'), { status: 0 }); }
  let data = null;
  try { data = await res.json(); } catch { /* غير JSON */ }
  if (!res.ok) throw Object.assign(new Error(data?.error || 'حدث خطأ غير متوقع'), { status: res.status, data });
  return data;
}

// ---------- الأيقونات ----------
const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>',
  cart: '<path d="M3 4h2.2l2.3 10.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6.2"/><circle cx="10" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  home: '<path d="m3 11 9-8 9 8v9a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  grid: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
  chevron: '<path d="m15 6-6 6 6 6"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-5-5-9 9"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  truck: '<path d="M2 6h11v10H2zM13 10h4l3 3v3h-7"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="16.5" cy="17.5" r="1.8"/>',
  logout: '<path d="M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5M15 8l4 4-4 4M19 12H9"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4l2-2M20 20v-5h-5"/>',
  print: '<path d="M7 9V3h10v6M7 17H5a1 1 0 0 1-1-1v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1h-2"/><rect x="7" y="14" width="10" height="7"/>',
  up: '<path d="m6 15 6-6 6 6"/>', down: '<path d="m6 9 6 6 6-6"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>',
  box: '<path d="m3 7 9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c2.2.7 4 2.3 4 5.2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  map: '<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  whatsapp: '<path d="M3 21l1.6-5A8.5 8.5 0 1 1 8 19.4z"/><path d="M9 9c.5 3 2.5 5 6 6l1.2-1.4-2.2-1-1 .8c-.8-.4-1.6-1.2-2-2l.8-1-1-2.2z"/>',
};
export const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;

// ---------- الإشعارات والنوافذ ----------
export function toast(msg, type = 'ok') {
  let box = $('#toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.append(box); }
  const t = document.createElement('div');
  t.className = `toast ${type}`; t.textContent = msg;
  box.append(t);
  setTimeout(() => t.remove(), type === 'err' ? 6000 : 3000);
}

export function modal(html, { title = '', wide = false, onClose } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="modal-head"><h3>${esc(title)}</h3><button class="icon-btn" data-close aria-label="إغلاق">${icon('x')}</button></div>
    <div class="modal-body">${html}</div></div>`;
  document.body.append(wrap);
  document.body.classList.add('no-scroll');
  const close = () => { wrap.remove(); if (!$('.modal-wrap')) document.body.classList.remove('no-scroll'); onClose?.(); };
  wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('[data-close]')) close(); });
  const onKey = (e) => { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', onKey); } };
  document.addEventListener('keydown', onKey);
  return { el: wrap, body: $('.modal-body', wrap), close };
}

export function confirmBox(message, { okText = 'تأكيد', danger = false } = {}) {
  return new Promise((resolve) => {
    const m = modal(`<p class="confirm-msg">${esc(message)}</p>
      <div class="row-actions"><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(okText)}</button><button class="btn btn-ghost" data-close>تراجع</button></div>`,
      { title: 'تأكيد', onClose: () => resolve(false) });
    $('[data-ok]', m.el).addEventListener('click', () => { m.el.remove(); if (!$('.modal-wrap')) document.body.classList.remove('no-scroll'); resolve(true); });
  });
}

// ---------- ضغط الصور وتحويلها إلى WebP في المتصفح ----------
const canvasBlob = (cv, type, q) => new Promise((res) => cv.toBlob(res, type, q));

export async function compressImage(file, { maxDim = 1200, maxBytes = 700 * 1024 } = {}) {
  if (!file || !/^image\//.test(file.type)) throw new Error('الملف المختار ليس صورة');
  if (file.size > 30 * 1024 * 1024) throw new Error('الصورة كبيرة جدًا (أكثر من 30 ميجابايت)');
  let bmp;
  try { bmp = await createImageBitmap(file); }
  catch { throw new Error('تعذّر قراءة الصورة. جرّب صورة بصيغة JPG أو PNG أو WebP'); }
  let scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
  for (let attempt = 0; attempt < 6; attempt++) {
    const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.drawImage(bmp, 0, 0, w, h);
    for (const q of [0.86, 0.76, 0.66, 0.56, 0.46]) {
      let blob = await canvasBlob(cv, 'image/webp', q);
      if (!blob || blob.type !== 'image/webp') {
        // بعض المتصفحات (مثل Safari) لا تدعم ترميز WebP: نستخدم JPEG بدلًا منه
        const c2 = document.createElement('canvas'); c2.width = w; c2.height = h;
        const x2 = c2.getContext('2d'); x2.fillStyle = '#fff'; x2.fillRect(0, 0, w, h); x2.drawImage(bmp, 0, 0, w, h);
        blob = await canvasBlob(c2, 'image/jpeg', q);
      }
      if (blob && blob.size <= maxBytes) { bmp.close?.(); return { blob, width: w, height: h, type: blob.type }; }
    }
    scale *= 0.8;
  }
  bmp.close?.();
  throw new Error('تعذّر تصغير الصورة إلى الحجم المسموح. جرّب صورة أخرى');
}

export async function uploadImage(blob, { kind, width, height, csrf }) {
  return api(`/api/admin/media?kind=${kind}`, { method: 'POST', raw: blob, csrf, headers: { 'content-type': blob.type, 'X-Image-Width': String(width), 'X-Image-Height': String(height) } });
}

export function injectBaseUI() { /* محجوز للتوسع */ }
