import {api,esc,fmtDate,num} from '../assets/common.js';
const $=s=>document.querySelector(s);const app=$('#app');let csrf='',rows=[];
const roleName=r=>r==='farm'?'صاحب مزرعة':'تاجر';
const statusName=s=>({pending:'قيد المراجعة',approved:'معتمد',rejected:'مرفوض'})[s]||s;
function login(msg=''){
 app.innerHTML=`<main class="login"><form class="login-card" id="login"><div class="mark">ب</div><h1>بورصة الدواجن</h1><p class="muted">لوحة إدارة وليد عبد الحليم</p><div class="field"><label>اسم المستخدم</label><input name="username" autocomplete="username" required></div><div class="field"><label>كلمة المرور</label><input name="password" type="password" autocomplete="current-password" required></div><div class="error" id="err">${esc(msg)}</div><button class="btn primary full" id="submit">دخول آمن للوحة التحكم</button></form></main>`;
 $('#login').addEventListener('submit',async e=>{e.preventDefault();const b=$('#submit');b.disabled=true;b.textContent='جارٍ التحقق…';try{const r=await api('/api/admin/login',{method:'POST',body:Object.fromEntries(new FormData(e.currentTarget))});csrf=r.csrf;await dashboard()}catch(er){$('#err').textContent=er.message;b.disabled=false;b.textContent='دخول آمن للوحة التحكم'}});
}
function dashboard(){
 app.innerHTML=`<header class="top"><div class="topin"><div class="brand"><div class="mark">ب</div><div><strong>بورصة الدواجن</strong><small>إدارة وليد عبد الحليم</small></div></div><div class="topacts"><a class="btn soft" href="/" target="_blank" rel="noopener">عرض الموقع ↗</a><button class="btn gold" id="logout">خروج</button></div></div></header>
 <main class="wrap"><section class="welcome"><div><h1>لوحة التحكم</h1><p>إدارة تسجيلات المزارع والتجار ومتابعة طلبات الانضمام.</p></div><button class="btn primary" id="refresh">↻ تحديث البيانات</button></section>
 <section class="stats"><article class="stat"><span>إجمالي التسجيلات</span><b id="total">—</b></article><article class="stat"><span>طلبات قيد المراجعة</span><b id="pending">—</b></article><article class="stat"><span>التسجيلات المعتمدة</span><b id="approved">—</b></article><article class="stat"><span>التسجيلات المرفوضة</span><b id="rejected">—</b></article></section>
 <section class="panel"><div class="panelhead"><h2>طلبات الانضمام</h2><span class="sub" id="count">—</span></div><div class="filters"><input class="search" id="q" type="search" placeholder="ابحث بالاسم أو الهاتف أو اسم المزرعة"><select id="role"><option value="">كل الأنواع</option><option value="farm">أصحاب المزارع</option><option value="trader">التجار</option></select><select id="status"><option value="">كل الحالات</option><option value="pending" selected>قيد المراجعة</option><option value="approved">معتمدة</option><option value="rejected">مرفوضة</option></select></div><div class="list" id="list"><div class="empty">جاري تحميل التسجيلات…</div></div></section><div class="foot">بورصة الدواجن وليد عبد الحليم · لوحة إدارة خاصة</div></main>`;
 $('#refresh').addEventListener('click',load);$('#role').addEventListener('change',render);$('#status').addEventListener('change',render);$('#q').addEventListener('input',render);
 $('#logout').addEventListener('click',async()=>{try{await api('/api/admin/logout',{method:'POST',csrf})}catch{}csrf='';login()});
 load();
}
function render(){
 const role=$('#role').value,status=$('#status').value,q=$('#q').value.trim().toLowerCase();
 const filtered=rows.filter(x=>(!role||x.role===role)&&(!status||x.status===status)&&(!q||[x.full_name,x.phone,x.whatsapp,x.farm_name,x.farm_address].join(' ').toLowerCase().includes(q)));
 $('#count').textContent=`عرض ${num(filtered.length)} من ${num(rows.length)} تسجيل`;
 $('#list').innerHTML=filtered.length?filtered.map(x=>{
 const farm=x.role==='farm';
 const fields=farm?[[ 'اسم المزرعة',x.farm_name||'—'],['العنوان',x.farm_address||'—'],['عدد الطيور',num(x.bird_count||0)],['نوع التربية',x.breed||'—'],['نظام التربية',x.housing_type||'—'],['عدد الدورات',num(x.cycles_count||0)],['متوسط الوزن',x.average_weight||'—']]:[['نوع الحساب','تاجر']];
 return `<article class="reg"><div class="regtop"><div><h3>${esc(x.full_name)}</h3><div class="sub">${roleName(x.role)} · رقم الطلب #${x.id}</div></div><span class="pill ${x.status}">${statusName(x.status)}</span></div><div class="details"><div class="detail"><small>رقم الهاتف</small><b dir="ltr">${esc(x.phone||'—')}</b></div><div class="detail"><small>واتساب</small><b dir="ltr">${esc(x.whatsapp||'—')}</b></div>${fields.map(([a,b])=>`<div class="detail"><small>${a}</small><b>${esc(b)}</b></div>`).join('')}<div class="detail"><small>تاريخ التسجيل</small><b>${esc(fmtDate(x.created_at)||'—')}</b></div></div>${x.notes?`<p class="sub">ملاحظات: ${esc(x.notes)}</p>`:''}<div class="actions">${x.status!=='approved'?'<button class="btn primary" data-id="'+x.id+'" data-status="approved">✓ اعتماد التسجيل</button>':''}${x.status!=='rejected'?'<button class="btn danger" data-id="'+x.id+'" data-status="rejected">رفض</button>':''}${x.status!=='pending'?'<button class="btn soft" data-id="'+x.id+'" data-status="pending">إعادة للمراجعة</button>':''}<a class="btn soft" href="tel:${encodeURIComponent(x.phone||'')}">اتصال</a>${x.whatsapp?`<a class="btn soft" target="_blank" rel="noopener" href="https://wa.me/${encodeURIComponent(x.whatsapp.replace(/[^0-9]/g,''))}">واتساب</a>`:''}</div></article>`;
 }).join(''):'<div class="empty"><b>لا توجد تسجيلات مطابقة</b>جرّب تغيير البحث أو الفلاتر.</div>';
}
async function load(){
 $('#list').innerHTML='<div class="empty">جاري تحديث البيانات…</div>';
 try{const d=await api('/api/admin/borsa/registrations',{},);rows=d.registrations||[];$('#total').textContent=num(rows.length);for(const s of ['pending','approved','rejected'])$('#'+s).textContent=num(rows.filter(x=>x.status===s).length);render()}
 catch(e){$('#list').innerHTML='<div class="empty"><b>تعذّر تحميل التسجيلات</b>'+esc(e.message)+'</div>'}
}
$('#app').addEventListener('click',async e=>{const b=e.target.closest('[data-id][data-status]');if(!b)return;b.disabled=true;try{await api('/api/admin/borsa/registrations/'+b.dataset.id,{method:'PATCH',body:{status:b.dataset.status},csrf});await load()}catch(er){alert(er.message);b.disabled=false}});
(async()=>{try{const me=await api('/api/admin/me');csrf=me.csrf;dashboard()}catch{login()}})();