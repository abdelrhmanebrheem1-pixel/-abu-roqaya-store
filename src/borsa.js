import { ApiError, bad, json, readJson, vStr, vInt, vNum, normPhone, rateLimit, clientIp } from './lib.js';
async function register({env,request}) {
 const b=await readJson(request,12000),role=b.role;
 if(!['farm','trader'].includes(role))throw bad('نوع التسجيل غير صحيح');
 const full=vStr(b.full_name,{label:'الاسم',required:true,min:2,max:100}),phone=normPhone(b.phone),whatsapp=normPhone(b.whatsapp,'واتساب',false);
 if(!(await rateLimit(env,'borsa:register:'+clientIp(request),5,3600)))throw new ApiError(429,'تم إرسال طلبات كثيرة. حاول لاحقًا');
 const farmName=role==='farm'?vStr(b.farm_name,{label:'اسم المزرعة',required:true,min:2,max:120}):'';
 const address=role==='farm'?vStr(b.farm_address,{label:'عنوان المزرعة',required:true,min:4,max:250}):'';
 const birds=role==='farm'?vInt(b.bird_count,{label:'عدد الطيور',min:1,max:10000000}):0;
 const breed=role==='farm'?vStr(b.breed,{label:'نوع الفراخ',max:100}):'';
 const housing=role==='farm'?vStr(b.housing_type,{label:'نظام التربية',max:40}):'';
 const cycles=vInt(b.cycles_count??0,{label:'عدد الدورات',min:0,max:10000}),weight=vNum(b.average_weight??0,{label:'متوسط الوزن',min:0,max:10000}),notes=vStr(b.notes,{label:'ملاحظات',max:500});
 const dupe=await env.DB.prepare("SELECT id FROM borsa_registrations WHERE phone=? AND role=? AND status='pending'").bind(phone,role).first();
 if(dupe)throw new ApiError(409,'لديك طلب تسجيل قيد المراجعة بالفعل');
 const r=await env.DB.prepare("INSERT INTO borsa_registrations(role,full_name,phone,whatsapp,farm_name,farm_address,bird_count,breed,housing_type,cycles_count,average_weight,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id").bind(role,full,phone,whatsapp,farmName,address,birds,breed,housing,cycles,weight,notes).first();
 return json({ok:true,id:r.id,status:'pending'},201);
}
async function farms({env}){const {results}=await env.DB.prepare("SELECT id,full_name,phone,farm_name,farm_address,bird_count,breed,housing_type,cycles_count,average_weight FROM borsa_registrations WHERE role='farm' AND status='approved' ORDER BY id DESC LIMIT 100").all();return json({farms:results})}
export const borsaRoutes=[['POST','/api/borsa/register',register],['GET','/api/borsa/farms',farms]];

async function adminList({env,url}) {
 const role=url.searchParams.get('role');
 const status=url.searchParams.get('status');
 const where=[],bind=[];
 if(['farm','trader'].includes(role)){where.push('role=?');bind.push(role)}
 if(['pending','approved','rejected'].includes(status)){where.push('status=?');bind.push(status)}
 const {results}=await env.DB.prepare(`SELECT * FROM borsa_registrations ${where.length?'WHERE '+where.join(' AND '):''} ORDER BY id DESC LIMIT 300`).bind(...bind).all();
 return json({registrations:results});
}
async function adminStatus({env,request,params}) {
 const b=await readJson(request,2000),status=b.status;
 if(!['approved','rejected','pending'].includes(status))throw bad('حالة الطلب غير صحيحة');
 const r=await env.DB.prepare("UPDATE borsa_registrations SET status=?,updated_at=datetime('now') WHERE id=?").bind(status,vInt(params.id,{min:1})).run();
 if(!r.meta.changes)throw new ApiError(404,'طلب التسجيل غير موجود');
 return json({ok:true,status});
}
export const borsaAdminRoutes=[['GET','/api/admin/borsa/registrations',adminList],['PATCH','/api/admin/borsa/registrations/:id',adminStatus]];
