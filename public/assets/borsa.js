const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],fmt=n=>new Intl.NumberFormat('ar-EG',{maximumFractionDigits:2}).format(n),val=id=>Math.max(0,Number($('#'+id)?.value)||0),out=(id,fn)=>{const el=$('#'+id);if(el)el.textContent=fn()};
function calc(){out('fcrOut',()=>val('fcrGain')?fmt(val('fcrFeed')/val('fcrGain')):'أدخل الزيادة الكلية');out('waterOut',()=>fmt(val('waterBirds')*val('waterRate')/1000)+' لتر / يوم');out('growthOut',()=>val('growthDays')?fmt((val('growthNow')-val('growthPrev'))/val('growthDays'))+' جرام / يوم':'أدخل عدد الأيام');out('feedOut',()=>fmt(val('feedBirds')*val('feedRate')*val('feedDays')/1000)+' كجم');out('densityOut',()=>val('densityArea')?fmt(val('densityBirds')/val('densityArea'))+' طيور / م²':'أدخل المساحة');out('ageOut',()=> 'اليوم '+fmt(val('ageDays'))+' • '+fmt(val('ageWeight'))+' جرام')}
$$('.tool input').forEach(x=>x.addEventListener('input',calc));calc();
$$('.register-tabs button').forEach(b=>b.addEventListener('click',()=>{$$('.register-tabs button').forEach(x=>x.classList.toggle('active',x===b));const role=b.dataset.role;$('#registerForm [name=role]').value=role;$$('.farm-fields').forEach(x=>x.hidden=role!=='farm');$$('.farm-fields input, .farm-fields select').forEach(x=>x.required=role==='farm'&&['farm_name','farm_address'].includes(x.name))}));
$('#registerForm').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget,b=f.querySelector('button[type=submit]'),m=$('#formMsg');b.disabled=true;b.textContent='جاري إرسال التسجيل…';m.textContent='';const data=Object.fromEntries(new FormData(f));try{const r=await fetch('/api/borsa/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});const d=await r.json();if(!r.ok)throw Error(d.error||'تعذر إرسال التسجيل');m.textContent='تم استلام طلبك بنجاح، وسيتم مراجعته قبل ظهوره على المنصة.';f.reset();$('#registerForm [name=role]').value=data.role;$$('.register-tabs button').forEach(x=>x.classList.toggle('active',x.dataset.role===data.role));$$('.farm-fields').forEach(x=>x.hidden=data.role!=='farm')}catch(err){m.textContent=err.message}finally{b.disabled=false;b.textContent='إرسال طلب التسجيل'}});
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
async function farms(){const box=$('#farmList');try{const r=await fetch('/api/borsa/farms');const d=await r.json();box.innerHTML=d.farms.length?d.farms.map(f=>'<article class="farm-card"><h3>'+esc(f.farm_name)+'</h3><p>المسؤول: '+esc(f.full_name)+'</p><p>العنوان: '+esc(f.farm_address)+'</p><p>عدد الطيور: '+fmt(f.bird_count)+'</p><p>النوع: '+esc(f.breed||'غير محدد')+' • '+esc(f.housing_type||'')+'</p><a class="btn light" href="tel:'+encodeURIComponent(f.phone)+'">اتصال بالمزرعة</a></article>').join(''):'<div class="empty">لا توجد مزارع معتمدة للعرض حاليًا. كن أول من يضيف مزرعته.</div>'}catch{box.innerHTML='<div class="empty">تعذر تحميل المزارع الآن.</div>'}}farms();
async function loadPlatformContent(){
 const statusName={planned:'مجدولة',active:'جارية',completed:'مكتملة'};
 try{
  const [cr,gr]=await Promise.all([fetch('/api/borsa/cycles'),fetch('/api/borsa/content?section=guide')]);
  if(cr.ok){const d=await cr.json(),box=document.querySelector('.cycle-grid');if(box&&d.cycles.length)box.innerHTML=d.cycles.map((c,i)=>'<article class="cycle-card '+(i===0?'featured':'')+'"><span class="card-icon">'+esc(c.cycle_no||String(i+1).padStart(2,'0'))+'</span><h3>'+esc(c.cycle_name)+'</h3><p>'+esc(statusName[c.status]||c.status)+' · '+fmt(c.bird_count)+' طائر · '+esc(c.start_date)+'</p><a href="#register">تواصل وانضم للمنصة ←</a></article>').join('')}
  if(gr.ok){const d=await gr.json(),box=document.querySelector('.guide-grid');if(box&&d.items.length)box.innerHTML=d.items.map((x,i)=>'<article class="guide-card"><span>'+String(i+1).padStart(2,'0')+'</span><b>'+esc(x.title)+'</b><small>'+esc(x.summary||x.body||'محتوى إرشادي')+'</small>'+(x.url?'<a href="'+esc(x.url)+'" target="_blank" rel="noopener">عرض المحتوى ↗</a>':'')+'</article>').join('')}
 }catch(e){console.warn('تعذر تحميل محتوى المنصة',e)}
}
loadPlatformContent();

async function loadExtraManagedSections(){
 const types=[['video','مكتبة الفيديو'],['reference','الجداول الإرشادية'],['announcement','آخر الإعلانات']];
 for(const [type,title] of types){
  try{
   const r=await fetch('/api/borsa/content?section='+type);if(!r.ok)continue;const d=await r.json();if(!d.items?.length)continue;
   const section=document.createElement('section');section.className='wrap section managed-'+type;
   section.innerHTML='<div class="section-head"><div><span class="eyebrow">محتوى يتم تحديثه من الإدارة</span><h2>'+title+'</h2></div></div><div class="guide-grid">'+d.items.map((x,i)=>{
    let extra='';
    if(type==='reference'&&x.data_json&&Array.isArray(x.data_json.columns)&&Array.isArray(x.data_json.rows)){
     const cols=x.data_json.columns.map(c=>'<th>'+esc(c)+'</th>').join('');
     const rows=x.data_json.rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('');
     extra='<div style="overflow:auto;margin-top:12px"><table><thead><tr>'+cols+'</tr></thead><tbody>'+rows+'</tbody></table></div>';
    }
    return '<article class="guide-card"><span>'+String(i+1).padStart(2,'0')+'</span><b>'+esc(x.title)+'</b><small>'+esc(x.summary||'')+'</small>'+(x.body?'<p>'+esc(x.body)+'</p>':'')+extra+(x.url?'<a href="'+esc(x.url)+'" target="_blank" rel="noopener">'+(type==='video'?'مشاهدة الفيديو ↗':'فتح المرجع ↗')+'</a>':'')+'</article>';
   }).join('')+'</div>';
   const target=document.querySelector('#register');if(target)target.parentNode.insertBefore(section,target);
  }catch(e){console.warn('تعذر تحميل القسم',type,e)}
 }
}
loadExtraManagedSections();
