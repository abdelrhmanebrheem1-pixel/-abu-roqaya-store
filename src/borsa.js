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
