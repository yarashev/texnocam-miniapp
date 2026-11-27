import { randomUUID } from 'node:crypto';
import { can,attachPermissions } from './admin-completion.js';
import { enqueueCustomerNotification } from './customer-notifications.js';
const fail=(message,statusCode=400)=>{throw Object.assign(new Error(message),{statusCode})};
const labels={preparing:'Tayyorlanmoqda',shipped:'Jo‘natildi',delivered:'Yetkazildi'};
const photoProjection='id,order_id,product_id,customer_id,issue_type,description,status,resolution,photo_type,version,created_at,updated_at';
async function orderFor(db,actor,id,write=false){
 const order=await db.get('SELECT id,order_number,customer_id,status,payment_status FROM orders WHERE id=?'+(write&&db.kind==='postgres'?' FOR UPDATE':''),id);
 if(!order)fail('Buyurtma topilmadi',404);
 if(Number(order.customer_id)!==Number(actor?.id)&&!can(actor,write?'orders.manage':'orders.read'))fail('Bu buyurtmaga ruxsat yo‘q',403);
 return order;
}
export async function orderCare(db,actor,id){
 const order=await orderFor(db,actor,id),fulfillment=await db.get('SELECT * FROM order_fulfillment WHERE order_id=?',id);
 const warranties=await db.all(`SELECT ${photoProjection} FROM warranty_requests WHERE order_id=? ORDER BY created_at DESC,id DESC`,id);
 const items=await db.all('SELECT oi.product_id,oi.model_snapshot AS model,oi.name_snapshot AS name,oi.quantity,s.warranty_months FROM order_items oi LEFT JOIN stock_reservations s ON s.order_id=oi.order_id AND s.product_id=oi.product_id WHERE oi.order_id=? ORDER BY oi.id',id);
 return {order,fulfillment:fulfillment||{order_id:id,status:'preparing',carrier:'',tracking_number:'',estimated_date:'',version:0},warranties,items,canRequest:order.payment_status==='confirmed'&&order.status!=='cancelled'&&(fulfillment?.status==='delivered'||order.status==='completed')};
}
export async function saveFulfillment(db,actor,id,input){
 if(!can(actor,'orders.manage'))fail('Yetkazishni boshqarishga ruxsat yo‘q',403);
 if(!input||!Object.hasOwn(labels,input.status))fail('Yetkazish holatini tanlang');
 const carrier=String(input.carrier||'').trim(),tracking=String(input.trackingNumber||'').trim(),date=String(input.estimatedDate||'');
 if(carrier.length>80||tracking.length>100||/[\u0000-\u001f]/.test(carrier+tracking))fail('Tashuvchi yoki trek raqamini tekshiring');
 if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date))fail('Yetkazish sanasini tekshiring');
 return db.transaction(async()=>{
  const order=await orderFor(db,actor,id,true);if(order.payment_status!=='confirmed'||order.status==='cancelled')fail('Faqat to‘langan faol buyurtmaning yetkazilishi boshqariladi',409);
  const current=await db.get('SELECT * FROM order_fulfillment WHERE order_id=?',id)||{status:'preparing',version:0};
  if(Number(input.version)!==Number(current.version))fail('Yetkazish boshqa jarayonda o‘zgargan. Qayta oching',409);
  const orderStates=['preparing','shipped','delivered'],from=orderStates.indexOf(current.status),to=orderStates.indexOf(input.status);
  if(to<from||to>from+1)fail('Yetkazish bosqichlarini ketma-ket bajaring',409);
  if(input.status!=='preparing'&&!carrier)fail('Tashuvchini kiriting');
  if(input.status!=='preparing'&&/^bts$/i.test(carrier)&&!tracking)fail('BTS trek raqamini kiriting');
  if(current.status===input.status&&(current.carrier||'')===carrier&&(current.tracking_number||'')===tracking&&(current.estimated_date||'')===date)return {changed:false,...await orderCare(db,actor,id)};
  const now=new Date().toISOString().slice(0,19).replace('T',' '),version=Number(current.version)+1;
  await db.run('INSERT INTO order_fulfillment(order_id,status,carrier,tracking_number,estimated_date,shipped_at,delivered_at,version) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(order_id) DO UPDATE SET status=excluded.status,carrier=excluded.carrier,tracking_number=excluded.tracking_number,estimated_date=excluded.estimated_date,shipped_at=excluded.shipped_at,delivered_at=excluded.delivered_at,version=excluded.version,updated_at=CURRENT_TIMESTAMP',id,input.status,carrier,tracking,date,current.shipped_at||(input.status==='shipped'?now:null),current.delivered_at||(input.status==='delivered'?now:null),version);
  await db.run("INSERT INTO audit_log(actor_id,action,entity_type,entity_id,details_json) VALUES (?,'delivery_updated','order',?,?)",actor.id,order.order_number,JSON.stringify({from:current.status,to:input.status,carrier,trackingNumber:tracking,estimatedDate:date}));
  await enqueueCustomerNotification(db,{userId:order.customer_id,orderId:id,eventKey:'delivery:'+id+':'+version,title:'Yetkazish holati',message:'📦 '+order.order_number+' — '+labels[input.status]+'.'+(carrier?'\nTashuvchi: '+carrier:'')+(tracking?'\nTrek raqami: '+tracking:'')+(date?'\nTaxminiy yetkazish: '+date:'')});
  return {changed:true,...await orderCare(db,actor,id)};
 });
}
function normalizePhoto(input){
 if(!input?.base64)return {base64:null,type:null};
 if(typeof input.base64!=='string'||input.base64.length>2800000||!/^[A-Za-z0-9+/]+={0,2}$/.test(input.base64))fail('Foto hajmi yoki formati noto‘g‘ri');
 const bytes=Buffer.from(input.base64,'base64');if(!bytes.length||bytes.length>2*1024*1024)fail('Foto 2 MB dan oshmasin');
 const hex=bytes.subarray(0,8).toString('hex');let type='';
 if(hex==='89504e470d0a1a0a')type='image/png';else if(hex.startsWith('ffd8ff'))type='image/jpeg';else if(bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP')type='image/webp';
 if(!type)fail('JPG, PNG yoki WEBP foto tanlang');return {base64:bytes.toString('base64'),type};
}
export async function createWarranty(db,actor,id,input){
 if(!actor?.id)fail('Telegram orqali kiring',401);
 const requestId=String(input?.requestId||''),productId=Number(input?.productId),description=String(input?.description||'').trim(),issue=String(input?.issueType||'');
 if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(requestId)||!Number.isSafeInteger(productId)||productId<1)fail('Murojaat ma’lumotlarini tekshiring');
 if(!['defect','wrong_item','missing_item','other'].includes(issue)||!description||description.length>1000)fail('Muammo turi va 1–1000 belgilik tavsifni kiriting');
 const photo=normalizePhoto(input.photo);
 return db.transaction(async()=>{
  const order=await db.get('SELECT id,order_number,customer_id,status,payment_status FROM orders WHERE id=?'+(db.kind==='postgres'?' FOR UPDATE':''),id);
  if(!order||Number(order.customer_id)!==Number(actor.id))fail('Bu buyurtma sizga tegishli emas',403);
  const previous=await db.get(`SELECT ${photoProjection} FROM warranty_requests WHERE id=?`,requestId);
  if(previous){if(Number(previous.customer_id)!==Number(actor.id)||Number(previous.order_id)!==id||Number(previous.product_id)!==productId||previous.description!==description||previous.issue_type!==issue)fail('Murojaat kaliti boshqa ma’lumotga tegishli',409);return previous;}
  const fulfillment=await db.get('SELECT status FROM order_fulfillment WHERE order_id=?',id);
  if(order.payment_status!=='confirmed'||order.status==='cancelled'||!(fulfillment?.status==='delivered'||order.status==='completed'))fail('Murojaat yetkazilgan, to‘langan buyurtma uchun ochiladi',409);
  if(!await db.get('SELECT id FROM order_items WHERE order_id=? AND product_id=?',id,productId))fail('Mahsulot bu buyurtmada yo‘q',404);
  const open=await db.get("SELECT id FROM warranty_requests WHERE order_id=? AND product_id=? AND status IN ('open','reviewing')",id,productId);
  if(open)fail('Bu mahsulot uchun ochiq murojaat bor. Uning javobini kuting',409);
  await db.run('INSERT INTO warranty_requests(id,order_id,product_id,customer_id,issue_type,description,photo_base64,photo_type) VALUES (?,?,?,?,?,?,?,?)',requestId,id,productId,actor.id,issue,description,photo.base64,photo.type);
  await db.run("INSERT INTO audit_log(actor_id,action,entity_type,entity_id,details_json) VALUES (?,'warranty_opened','order',?,?)",actor.id,order.order_number,JSON.stringify({requestId,productId,issueType:issue}));
  const admins=await db.all("SELECT id,role FROM users WHERE role IN ('super_admin','admin') AND is_active=1");
  for(const admin of admins)if(can(await attachPermissions(db,admin),'orders.manage'))await enqueueCustomerNotification(db,{userId:admin.id,orderId:id,eventKey:'warranty:'+requestId+':admin:'+admin.id,title:'Kafolat murojaati',message:'🛠 '+order.order_number+' — mijoz mahsulot bo‘yicha murojaat yubordi.\n'+description+'\nBuyurtma ichidagi “Yetkazish va kafolat” bo‘limini oching.'});
  await enqueueCustomerNotification(db,{userId:actor.id,orderId:id,eventKey:'warranty:'+requestId+':received',title:'Murojaat qabul qilindi',message:'🛠 '+order.order_number+' bo‘yicha murojaatingiz qabul qilindi. Admin javobi buyurtma ichida ko‘rinadi.'});
  return db.get(`SELECT ${photoProjection} FROM warranty_requests WHERE id=?`,requestId);
 });
}
export async function updateWarranty(db,actor,id,input){
 if(!can(actor,'orders.manage'))fail('Murojaatni boshqarishga ruxsat yo‘q',403);
 if(!['reviewing','resolved','rejected'].includes(input?.status))fail('Murojaat holatini tanlang');
 const resolution=String(input.resolution||'').trim();if(!resolution||resolution.length>1000)fail('Mijozga javobni 1–1000 belgida yozing');
 return db.transaction(async()=>{
  const current=await db.get('SELECT w.*,o.order_number FROM warranty_requests w JOIN orders o ON o.id=w.order_id WHERE w.id=?'+(db.kind==='postgres'?' FOR UPDATE OF w':''),id);
  if(!current)fail('Murojaat topilmadi',404);
  if(!['open','reviewing'].includes(current.status))fail('Murojaat yakunlangan',409);
  if(Number(input.version)!==Number(current.version))fail('Murojaat yangilangan. Qayta oching',409);
  const version=Number(current.version)+1;
  await db.run('UPDATE warranty_requests SET status=?,resolution=?,version=?,updated_at=CURRENT_TIMESTAMP WHERE id=?',input.status,resolution,version,id);
  await db.run("INSERT INTO audit_log(actor_id,action,entity_type,entity_id,details_json) VALUES (?,'warranty_updated','order',?,?)",actor.id,current.order_number,JSON.stringify({requestId:id,from:current.status,to:input.status,resolution}));
  const names={reviewing:'Ko‘rib chiqilmoqda',resolved:'Hal qilindi',rejected:'Rad etildi'};
  await enqueueCustomerNotification(db,{userId:current.customer_id,orderId:current.order_id,eventKey:'warranty:'+id+':'+version,title:'Kafolat murojaati javobi',message:'🛠 '+current.order_number+' — '+names[input.status]+'.\n'+resolution});
  return db.get(`SELECT ${photoProjection} FROM warranty_requests WHERE id=?`,id);
 });
}
export async function warrantyPhoto(db,actor,id){
 const row=await db.get('SELECT customer_id,photo_base64,photo_type FROM warranty_requests WHERE id=?',id);
 if(!row)fail('Foto topilmadi',404);
 if(Number(row.customer_id)!==Number(actor?.id)&&!can(actor,'orders.read'))fail('Foto uchun ruxsat yo‘q',403);
 if(!row.photo_base64)fail('Foto biriktirilmagan',404);
 return {base64:row.photo_base64,type:row.photo_type};
}
