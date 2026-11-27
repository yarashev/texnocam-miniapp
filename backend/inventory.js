import fs from 'node:fs';
import '../assets/catalog-technical.js';
import { utcTimeMillis } from './utc-time.js';
const fail=(message,statusCode=409)=>{throw Object.assign(new Error(message),{statusCode})};
export const inventoryTables=['product_inventory','stock_reservations','order_fulfillment','warranty_requests'];
export async function initializeCommerce(db){
 await db.exec(fs.readFileSync(new URL('./commerce-schema.sql',import.meta.url),'utf8'));
 if(db.kind==='postgres')for(const name of inventoryTables)await db.run(`ALTER TABLE ${name} ENABLE ROW LEVEL SECURITY`);
}
export function publicInventory(row){
 let technical={};try{technical=globalThis.UzCamTechnical.normalize(JSON.parse(row?.technical_json||'{}'));}catch{}
 const quantity=row?.quantity==null?null:Number(row.quantity),reserved=Number(row?.reserved||0);
 return {stock_quantity:quantity,stock_reserved:reserved,stock_available:quantity===null?null:Math.max(0,quantity-reserved),inventory_version:Number(row?.version||0),technical,warranty_months:row?.warranty_months==null?null:Number(row.warranty_months)};
}
export async function inventoryFor(db,ids){
 if(!ids.length)return new Map();
 const rows=await db.all('SELECT * FROM product_inventory WHERE product_id IN ('+ids.map(()=>'?').join(',')+')',...ids);
 return new Map(rows.map(row=>[Number(row.product_id),publicInventory(row)]));
}
export async function saveInventory(db,actor,id,body){
 const changes=['stockQuantity','technical','warrantyMonths'].some(key=>Object.hasOwn(body,key));if(!changes)return;
 await db.run('INSERT INTO product_inventory(product_id) VALUES (?) ON CONFLICT(product_id) DO NOTHING',id);
 const row=await db.get('SELECT * FROM product_inventory WHERE product_id=?'+(db.kind==='postgres'?' FOR UPDATE':''),id);
 if(body.inventoryVersion!==undefined&&Number(body.inventoryVersion)!==Number(row.version)&&!(Number(body.inventoryVersion)===0&&Number(row.version)===1))fail('Qoldiq boshqa jarayonda o‘zgargan. Mahsulotni qayta oching');
 const quantity=Object.hasOwn(body,'stockQuantity')?body.stockQuantity:row.quantity;
 if(quantity!==null&&(!Number.isSafeInteger(quantity)||quantity<0||quantity>10000000))fail('Ombor soni 0–10 000 000 oralig‘idagi butun son bo‘lsin',400);
 if(quantity!==null&&quantity<Number(row.reserved))fail('Ombor soni band qilingan '+row.reserved+' donadan kam bo‘la olmaydi');
 if(quantity===null&&Number(row.reserved)>0)fail('Band mahsulot bor. Qoldiq hisobini o‘chirib bo‘lmaydi');
 const warranty=Object.hasOwn(body,'warrantyMonths')?body.warrantyMonths:row.warranty_months;
 if(warranty!==null&&(!Number.isInteger(warranty)||warranty<0||warranty>120))fail('Kafolat muddati 0–120 oy oralig‘ida bo‘lsin',400);
 let technical;try{technical=Object.hasOwn(body,'technical')?JSON.stringify(globalThis.UzCamTechnical.normalize(body.technical)):row.technical_json;}catch(error){fail(error.message,400);}
 await db.run('UPDATE product_inventory SET quantity=?,technical_json=?,warranty_months=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE product_id=?',quantity,technical,warranty,id);
 await db.run("INSERT INTO audit_log(actor_id,action,entity_type,entity_id,details_json) VALUES (?,'stock_adjust','product',?,?)",actor.id,String(id),JSON.stringify({from:row.quantity,to:quantity,reserved:Number(row.reserved)}));
}
// Caller holds the order row lock (or is creating a new order) and transaction.
export async function reserveInventory(db,orderId,lines){
 const expiresAt=new Date(Date.now()+30*60000).toISOString().slice(0,19).replace('T',' ');
 for(const line of [...lines].sort((a,b)=>a.id-b.id)){
  await db.run('INSERT INTO product_inventory(product_id) VALUES (?) ON CONFLICT(product_id) DO NOTHING',line.id);
  const row=await db.get('SELECT * FROM product_inventory WHERE product_id=?'+(db.kind==='postgres'?' FOR UPDATE':''),line.id);
  const tracked=row.quantity!==null;
  if(tracked){const changed=await db.run('UPDATE product_inventory SET reserved=reserved+?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE product_id=? AND quantity-reserved>=?',line.quantity,line.id,line.quantity);if(!changed.changes)fail((line.product?.model||'Mahsulot')+': omborda yetarli mahsulot yo‘q');}
  await db.run("INSERT INTO stock_reservations(order_id,product_id,quantity,tracked,status,expires_at,warranty_months) VALUES (?,?,?,?,'held',?,?)",orderId,line.id,line.quantity,tracked?1:0,expiresAt,row.warranty_months);
 }return expiresAt;
}
export async function releaseInventory(db,orderId){
 const rows=await db.all("SELECT * FROM stock_reservations WHERE order_id=? AND status='held' ORDER BY product_id",orderId);
 for(const row of rows){
  if(row.tracked)await db.run('UPDATE product_inventory SET reserved=reserved-?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE product_id=?',row.quantity,row.product_id);
  await db.run("UPDATE stock_reservations SET status='released' WHERE order_id=? AND product_id=? AND status='held'",orderId,row.product_id);
 }
}
export async function commitInventory(db,orderId){
 // Imported/old orders have no reservation. Count them only when stock is now tracked.
 const items=await db.all('SELECT product_id AS id,quantity FROM order_items WHERE order_id=? AND product_id IS NOT NULL ORDER BY product_id',orderId);
 const totals=new Map();for(const item of items)totals.set(Number(item.id),(totals.get(Number(item.id))||0)+Number(item.quantity));
 for(const [id,quantity] of totals){
  const old=await db.get('SELECT * FROM stock_reservations WHERE order_id=? AND product_id=?',orderId,id);if(old?.status==='committed')continue;
  await db.run('INSERT INTO product_inventory(product_id) VALUES (?) ON CONFLICT(product_id) DO NOTHING',id);
  const row=await db.get('SELECT * FROM product_inventory WHERE product_id=?'+(db.kind==='postgres'?' FOR UPDATE':''),id);
  const held=old?.status==='held'&&old.tracked?quantity:0;
  if(row.quantity!==null){const changed=await db.run('UPDATE product_inventory SET quantity=quantity-?,reserved=reserved-?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE product_id=? AND quantity-reserved+?>=?',quantity,held,id,held,quantity);if(!changed.changes)fail('Mahsulot #'+id+' qoldig‘i yetmaydi. To‘lovni mijoz bilan aniqlashtiring; qayta to‘lashni so‘ramang');}
  await db.run("INSERT INTO stock_reservations(order_id,product_id,quantity,tracked,status,expires_at,warranty_months) VALUES (?,?,?,?,'committed',CURRENT_TIMESTAMP,?) ON CONFLICT(order_id,product_id) DO UPDATE SET status='committed'",orderId,id,quantity,row.quantity===null?0:1,row.warranty_months);
 }
}
export async function expireInventory(db){
 const now=new Date().toISOString().slice(0,19).replace('T',' ');
 const rows=await db.all("SELECT DISTINCT r.order_id FROM stock_reservations r JOIN orders o ON o.id=r.order_id WHERE r.status='held' AND o.payment_status='pending' AND r.expires_at<=? ORDER BY r.order_id LIMIT 100",now);
 for(const row of rows)await db.transaction(async()=>{
  const order=await db.get('SELECT id,payment_status FROM orders WHERE id=?'+(db.kind==='postgres'?' FOR UPDATE':''),row.order_id);
  // Once proof is submitted, only admin review may release or commit the hold.
  if(!order||order.payment_status!=='pending')return;
  await releaseInventory(db,row.order_id);
 });
}
export async function reservationState(db,orderId){
 const rows=await db.all('SELECT status,expires_at,tracked FROM stock_reservations WHERE order_id=?',orderId);
 const expired=rows.some(row=>row.status==='released'||row.status==='held'&&utcTimeMillis(row.expires_at)<=Date.now());
 return {expired,expiresAt:rows.length?new Date(Math.min(...rows.map(row=>utcTimeMillis(row.expires_at)))).toISOString():null};
}
