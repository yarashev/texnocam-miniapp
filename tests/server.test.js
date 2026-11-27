import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import os from 'node:os';
import path from 'node:path';
import { spawn,spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createHmac } from 'node:crypto';
import { exportSqlite } from '../backend/sqlite-snapshot.js';
import { getProductSpecification } from '../backend/product-specifications.js';
const root=path.resolve('.'),token='LOCAL-TEST-NOT-PRODUCTION',superId='91000001';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function initData(id) {
  const params=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),query_id:'local-test',user:JSON.stringify({id:Number(id),first_name:'Sinov'})});
  const text=[...params].sort(([a],[b])=>a.localeCompare(b)).map(([key,value])=>key+'='+value).join('\n');
  const secret=createHmac('sha256','WebAppData').update(token).digest();params.set('hash',createHmac('sha256',secret).update(text).digest('hex'));return params.toString();
}
async function startServer(directory, telegramLogPath) {
  const port=32000+Math.floor(Math.random()*9000),base='http://127.0.0.1:'+port;
  const args=telegramLogPath?['--import','./tests/mock-telegram-api.js','server.js']:['server.js'];
  const child=spawn(process.execPath,args,{cwd:root,env:{...process.env,DATABASE_URL:'',SUPABASE_URL:'',SUPABASE_SERVICE_ROLE_KEY:'',UZCAM_IMPORT_FILE:'',PORT:String(port),UZCAM_DATA_DIR:directory,TELEGRAM_BOT_TOKEN:token,SUPER_ADMIN_TELEGRAM_ID:superId,RENDER_EXTERNAL_URL:'',...(telegramLogPath?{UZCAM_TEST_TELEGRAM_LOG:telegramLogPath}:{})},stdio:['ignore','pipe','pipe']});
  let log='';child.stdout.on('data',chunk=>log+=chunk);child.stderr.on('data',chunk=>log+=chunk);
  for(let i=0;i<100;i++){try{if((await fetch(base+'/api/health')).ok) return {child,base,stop:async()=>{child.kill();await once(child,'exit');}};}catch{}if(child.exitCode!==null)break;await delay(50);}
  child.kill();throw new Error('Local server failed: '+log);
}

test('stock, delivery and private warranty HTTP flow survives restart and enforces customer ownership',async t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'uzcam-commerce-http-')),log=path.join(directory,'telegram.jsonl');
 let running=await startServer(directory,log);t.after(async()=>{if(running)await running.stop();});
 const db=new DatabaseSync(path.join(directory,'texnocam.sqlite'));t.after(()=>db.close());
 const session=await fetch(running.base+'/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:initData(superId)})}),cookie=session.headers.get('set-cookie').split(';')[0];
 const call=async(url,method='GET',body)=>{const r=await fetch(running.base+url,{method,headers:{cookie,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()};};
 const product=await call('/api/admin/products','POST',{name:'Isolated Commerce Camera',model:'HTTP-COMMERCE',brand:'Test',category:'Kameralar',image:'assets/ezviz/01.webp',salePrice:100000,priceMode:'sale',isActive:true,stockQuantity:2,warrantyMonths:12,technical:{deviceType:'camera',technology:'ip',resolutionMp:4,poe:true,powerWatts:8}});assert.equal(product.status,201);const id=product.data.product.id;
 const purchase={initData:initData('91008801'),idempotencyKey:'91e02d30-81e6-49e2-b380-dc5164265ab9',order:{items:[{id,quantity:1}],deliveryMethod:'address',phone:'+998900000000',address:'Isolated Commerce Address'}};
 assert.equal((await call('/api/checkout','POST',purchase)).status,201);
 assert.equal((await call('/api/admin/products/'+id)).data.product.stock_reserved,1);
 await call('/api/orders','POST',purchase);const order=db.prepare("SELECT id FROM orders WHERE customer_id=(SELECT id FROM users WHERE telegram_id='91008801')").get();
 assert.equal((await call('/api/admin/orders/'+order.id+'/payment','PATCH',{action:'confirm'})).status,200);
 assert.equal((await call('/api/admin/products/'+id)).data.product.stock_quantity,1);
 assert.equal((await call('/api/admin/orders/'+order.id+'/care')).status,200);
 const owner=async(url,body={})=>{const r=await fetch(running.base+url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:initData('91008801'),...body})});return {status:r.status,data:await r.json()};};
 const base='/api/admin/orders/'+order.id+'/delivery';
 assert.equal((await call(base,'PUT',{status:'shipped',carrier:'BTS',trackingNumber:'LOCAL-TRACK',version:0})).status,200);
 assert.equal((await call(base,'PUT',{status:'delivered',carrier:'BTS',trackingNumber:'LOCAL-TRACK',version:1})).status,200);
 assert.equal((await owner('/api/customer/orders/'+order.id+'/care')).data.canRequest,true);
 const warranty=await owner('/api/customer/orders/'+order.id+'/warranties',{requestId:'91e02d30-81e6-49e2-b380-dc5164265ac9',productId:id,issueType:'defect',description:'Isolated test defect',photo:{base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jH+0AAAAASUVORK5CYII='}});assert.equal(warranty.status,200);
 assert(!('photo_base64'in warranty.data));
 assert.equal((await owner('/api/customer/warranties/'+warranty.data.id+'/photo')).status,200);
 const unauthorized=await fetch(running.base+'/api/admin/warranties/'+warranty.data.id+'/photo');assert.equal(unauthorized.status,403);
 db.prepare("INSERT INTO users(telegram_id,role) VALUES ('91008802','customer')").run();
 assert.equal((await owner('/api/customer/orders/'+order.id+'/care',{initData:initData('91008802')})).status,403);
 assert.equal((await owner('/api/customer/warranties/'+warranty.data.id+'/photo',{initData:initData('91008802')})).status,403);
 assert.equal((await call('/api/admin/warranties/'+warranty.data.id,'PATCH',{status:'resolved',resolution:'Isolated test fixed',version:1})).status,200);
 await running.stop();running=null;running=await startServer(directory,log);
 const saved=await call('/api/admin/products/'+id);assert.equal(saved.data.product.stock_quantity,1);assert.equal(saved.data.product.technical.resolutionMp,4);
 const persisted=await owner('/api/customer/orders/'+order.id+'/care');assert.equal(persisted.data.fulfillment.status,'delivered');assert.equal(persisted.data.warranties[0].status,'resolved');assert.equal(persisted.data.items[0].warranty_months,12);
 // Warranty access must remain discoverable after more than 100 newer purchases.
 const customer=db.prepare("SELECT id FROM users WHERE telegram_id='91008801'").get();
 const insert=db.prepare("INSERT INTO orders(order_number,customer_id,delivery_method,delivery_phone,delivery_address,subtotal_uzs,total_uzs,created_at) VALUES (?,?,'address','+998900000000','Test',1000,1000,'2099-01-01 00:00:00')");
 db.exec('BEGIN');for(let i=0;i<121;i++)insert.run('HISTORY-NEW-'+i,customer.id);db.exec('COMMIT');
 const history=await owner('/api/customer/orders',{page:1});assert.equal(history.data.orders.length,25);assert.equal(history.data.pagination.total,122);
 const last=await owner('/api/customer/orders',{page:5});assert(last.data.orders.some(item=>Number(item.id)===Number(order.id)));
 const found=await owner('/api/customer/orders',{page:1,q:'HTTP-COMMERCE'});assert.equal(found.data.pagination.total,1);assert.equal(Number(found.data.orders[0].id),Number(order.id));
 assert.equal((await owner('/api/customer/orders',{page:-1})).status,400);
});

test('paginated orders and payment rejection persist reason, notify customer once and never offer rejected work',async t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'uzcam-payment-review-')),log=path.join(directory,'telegram.jsonl');
  const running=await startServer(directory,log);t.after(()=>running.stop());
  const db=new DatabaseSync(path.join(directory,'texnocam.sqlite'));t.after(()=>db.close());
  const customerId=Number(db.prepare("INSERT INTO users(telegram_id,full_name,role) VALUES ('91008001','Payment Test','customer')").run().lastInsertRowid);
  db.prepare('INSERT INTO telegram_notification_preferences(user_id,enabled) VALUES (?,1)').run(customerId);
  const orderId=Number(db.prepare("INSERT INTO orders(order_number,customer_id,delivery_method,delivery_phone,delivery_address,subtotal_uzs,total_uzs,payment_status,customer_note) VALUES ('TEST-REJECT',?,'address','+998900000000','Test',1000,1000,'proof_submitted','service_preference=assign_worker')").run(customerId).lastInsertRowid);
  db.prepare("INSERT INTO payments(order_id,amount_uzs,method,status) VALUES (?,1000,'qr','pending')").run(orderId);
  const session=await fetch(running.base+'/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:initData(superId)})});
  const cookie=session.headers.get('set-cookie').split(';')[0];
  const payment=body=>fetch(running.base+'/api/admin/orders/'+orderId+'/payment',{method:'PATCH',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await fetch(running.base+'/api/ready')).status,200);
  const list=await fetch(running.base+'/api/admin/orders?q=TEST-REJECT&page=1&pageSize=25',{headers:{cookie}});assert.equal(list.status,200);assert.equal((await list.json()).pagination.total,1);
  assert.equal((await fetch(running.base+'/api/admin/orders?page=oops',{headers:{cookie}})).status,400);
  assert.equal((await payment({action:'reject'})).status,400);
  assert.equal((await payment({action:'reject',reason:'x'.repeat(501)})).status,400);
  assert.equal((await payment({action:'reject',reason:'Chek summasi mos emas'})).status,200);
  assert.equal(db.prepare('SELECT payment_status FROM orders WHERE id=?').get(orderId).payment_status,'rejected');
  assert.equal(db.prepare('SELECT status FROM payments WHERE order_id=?').get(orderId).status,'rejected');
  const audit=db.prepare("SELECT details_json FROM audit_log WHERE action='reject_payment' AND entity_id='TEST-REJECT'").get();assert.equal(JSON.parse(audit.details_json).reason,'Chek summasi mos emas');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM work_claims WHERE order_id=?').get(orderId).n,0);
  assert.equal((await payment({action:'reject',reason:'Takror'})).status,409);
  const notices=db.prepare("SELECT message FROM customer_notifications WHERE order_id=? AND title='To‘lov rad etildi'").all(orderId);assert.equal(notices.length,1);assert.match(notices[0].message,/Chek summasi mos emas/);
  for(let i=0;i<100;i++){if(fs.existsSync(log)&&fs.readFileSync(log,'utf8').includes('Chek summasi mos emas'))break;await delay(25);}
  const calls=fs.readFileSync(log,'utf8').trim().split('\n').filter(Boolean).map(line=>JSON.parse(line));
  assert(calls.some(call=>call.method==='sendMessage'&&String(call.payload.chat_id)==='91008001'&&call.payload.text.includes('Chek summasi mos emas')));
  assert(!calls.some(call=>call.payload.text?.includes('Yangi xizmat buyurtmasi')));
  // New admin records deny every operation until the Super Admin explicitly grants it.
  const create=await fetch(running.base+'/api/staff',{method:'POST',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify({telegramId:'91008002',fullName:'New Admin',role:'admin'})});assert.equal(create.status,201);
  const permissions=await (await fetch(running.base+'/api/admin/permissions/91008002',{headers:{cookie}})).json();assert(Object.values(permissions.permissions).every(value=>value===false));
});

test('checkout HTTP retries preserve the payment total and order through server restart',async t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'uzcam-checkout-')),log=path.join(directory,'telegram.jsonl');
  let running=await startServer(directory,log);t.after(async()=>{if(running)await running.stop()});
  const db=new DatabaseSync(path.join(directory,'texnocam.sqlite'));t.after(()=>db.close());
  const product=db.prepare('SELECT id,sale_price_uzs FROM products WHERE is_active=1 AND deleted_at IS NULL ORDER BY id LIMIT 1').get(),key='91e02d30-81e6-49e2-b380-dc5164265ab1';
  const order={items:[{id:product.id,quantity:2}],total:1,deliveryMethod:'address',phone:'+998900000000',address:'Checkout test'};
  const post=async(path,body)=>{const r=await fetch(running.base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return{status:r.status,data:await r.json()}};
  const body={initData:initData('91005001'),idempotencyKey:key,order};
  assert.equal((await post('/api/checkout',{...body,idempotencyKey:undefined})).status,426);
  assert.equal((await post('/api/checkout',{...body,initData:'invalid'})).status,401);
  const prepared=await post('/api/checkout',body);assert.equal(prepared.status,201);assert.equal(prepared.data.total,Number(product.sale_price_uzs)*2);
  db.prepare('UPDATE products SET sale_price_uzs=sale_price_uzs+50000 WHERE id=?').run(product.id);
  const repeats=await Promise.all([post('/api/checkout',body),post('/api/checkout',body)]);assert(repeats.every(r=>r.status===200&&r.data.orderNumber===prepared.data.orderNumber));
  await running.stop();running=null;running=await startServer(directory,log);
  const submits=await Promise.all([post('/api/orders',body),post('/api/orders',body)]);assert(submits.every(r=>r.data.orderNumber===prepared.data.orderNumber&&r.data.total===prepared.data.total));assert(submits.some(r=>r.status===200));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM orders').get().n,1);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM payments').get().n,1);
  assert.equal(db.prepare('SELECT payment_status FROM orders').get().payment_status,'proof_submitted');
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM customer_notifications WHERE event_key LIKE 'order:%:created'").get().n,1);
});

test('admin completion API enforces saved permissions and persists payment settings across restart',async t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'uzcam-admin-completion-')),log=path.join(directory,'telegram.jsonl');
  let running=await startServer(directory,log);t.after(async()=>{if(running)await running.stop()});
  const db=new DatabaseSync(path.join(directory,'texnocam.sqlite'));t.after(()=>db.close());
  db.prepare("INSERT INTO users(telegram_id,full_name,role) VALUES ('91000600','Test Admin','admin')").run();
  const login=async id=>{const r=await fetch(running.base+'/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:initData(id)})});assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0]};
  let superCookie=await login(superId);const adminCookie=await login('91000600');
  const call=(url,method='GET',body,cookie=superCookie)=>fetch(running.base+url,{method,headers:{cookie,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  assert.equal((await fetch(running.base+'/api/settings/payment')).status,403);
  assert.equal((await call('/api/admin/dashboard','GET',undefined,adminCookie)).status,403);
  const labels=(await (await call('/api/admin/permissions/91000600')).json()).labels;
  assert.equal((await call('/api/admin/permissions/91000600','PUT',{permissions:Object.fromEntries(Object.keys(labels).map(key=>[key,true]))})).status,200);
  assert.equal((await call('/api/admin/dashboard','GET',undefined,adminCookie)).status,200);
  assert.equal((await fetch(running.base+'/api/admin/delivery-status')).status,403);
  assert.equal((await call('/api/admin/delivery-status','GET',undefined,adminCookie)).status,403);
  const delivery=await call('/api/admin/delivery-status');assert.equal(delivery.status,200);assert.equal(typeof (await delivery.json()).counts.pending,'number');
  const owner=db.prepare('SELECT id FROM users WHERE telegram_id=?').get(superId);
  const failedId=Number(db.prepare("INSERT INTO customer_notifications(user_id,event_key,title,message,delivery_status,attempts,last_error) VALUES (?,'test:manual-retry','Test','Test','failed',8,'Temporary failure')").run(owner.id).lastInsertRowid);
  assert.equal((await call('/api/admin/delivery-status/'+failedId+'/retry','POST',{},adminCookie)).status,403);
  assert.equal((await call('/api/admin/delivery-status/'+failedId+'/retry','POST',{})).status,200);
  assert.equal(db.prepare('SELECT attempts FROM customer_notifications WHERE id=?').get(failedId).attempts,0);
  const permissionResult=await (await call('/api/admin/permissions/91000600')).json();
  assert.equal((await call('/api/admin/permissions/91000600','PUT',{permissions:{...permissionResult.permissions,'payments.confirm':false}},adminCookie)).status,403);
  const permissions={...permissionResult.permissions,'payments.confirm':false,'reports.export':false,'catalog.write':false};
  assert.equal((await call('/api/admin/permissions/91000600','PUT',{permissions})).status,200);
  assert.equal((await call('/api/admin/orders/999999/payment','PATCH',{action:'confirm'},adminCookie)).status,403);
  assert.equal((await call('/api/admin/products','POST',{},adminCookie)).status,403);
  assert.equal((await call('/api/admin/orders/export','GET',undefined,adminCookie)).status,403);
  assert.equal((await call('/api/admin/products','GET',undefined,adminCookie)).status,200);
  const session=await (await call('/api/session','GET',undefined,adminCookie)).json();assert.equal(session.user.permissions['payments.confirm'],false);
  const qrBase64='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jH+0AAAAASUVORK5CYII=';
  const save=await call('/api/settings/payment','PUT',{cardNumber:'8600000000000000',cardHolder:'Test',qrImage:'',qrBase64});assert.equal(save.status,200);const payment=await save.json();
  const publicSettings=await (await fetch(running.base+'/api/payment-settings')).json();assert.equal(publicSettings.cardHolder,'Test');
  const image=await fetch(running.base+payment.qrImage);assert.equal(image.status,200);assert.equal(image.headers.get('content-type'),'image/png');assert(Buffer.from(await image.arrayBuffer()).equals(Buffer.from(qrBase64,'base64')));
  const report=await call('/api/admin/orders/export');assert.equal(report.status,200);assert.match(report.headers.get('content-type'),/text\/csv/);
  await running.stop();running=null;running=await startServer(directory,log);superCookie=await login(superId);
  assert.equal((await (await fetch(running.base+'/api/payment-settings')).json()).qrImage,payment.qrImage);
  assert.equal((await call('/api/admin/orders/export','GET',undefined,adminCookie)).status,403);
  const second=await call('/api/settings/payment','PUT',{cardNumber:'8600000000000000',qrImage:payment.qrImage,qrBase64});assert.equal(second.status,200);
  assert.equal((await fetch(running.base+payment.qrImage)).status,404);
});

test('worker offers hide customer contact until a worker successfully claims',async t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'uzcam-worker-privacy-'));
  const telegramLogPath=path.join(directory,'telegram.jsonl');
  let running=await startServer(directory,telegramLogPath);t.after(async()=>{if(running)await running.stop();});
  const db=new DatabaseSync(path.join(directory,'texnocam.sqlite'));t.after(()=>db.close());
  const customerId=Number(db.prepare("INSERT INTO users(telegram_id,username,full_name,role) VALUES(?,?,?,'customer')").run('91000113','privacy_customer','Private Customer').lastInsertRowid);
  const workerOneId=Number(db.prepare("INSERT INTO users(telegram_id,full_name,role) VALUES(?,?,'worker')").run('91000111','Worker One').lastInsertRowid);
  db.prepare("INSERT INTO users(telegram_id,full_name,role) VALUES(?,?,'worker')").run('91000112','Worker Two');
  db.prepare("INSERT INTO telegram_notification_preferences(user_id,enabled) VALUES (?,1)").run(workerOneId);
  const workerTwo=db.prepare("SELECT id FROM users WHERE telegram_id=?").get('91000112');
  db.prepare("INSERT INTO telegram_notification_preferences(user_id,enabled) VALUES (?,1)").run(workerTwo.id);
  const product=db.prepare("SELECT id FROM products ORDER BY id LIMIT 1").get();
  const orderId=Number(db.prepare("INSERT INTO orders(order_number,customer_id,delivery_method,delivery_phone,delivery_address,subtotal_uzs,total_uzs,customer_note) VALUES(?,?,'address',?,?,1000,1000,'service_preference=assign_worker')").run('UC-PRIVACY-TEST',customerId,'+998901112233','Private address 17').lastInsertRowid);
  db.prepare("INSERT INTO order_items(order_id,product_id,model_snapshot,name_snapshot,quantity,unit_price_uzs,line_total_uzs) VALUES(?,?,?,?,1,1000,1000)").run(orderId,product.id,'TEST-CAMERA','Privacy test camera');
  db.prepare("INSERT INTO payments(order_id,amount_uzs,method) VALUES (?,1000,'qr')").run(orderId);

  const session=await fetch(running.base+'/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:initData(superId)})});
  assert.equal(session.status,200);
  const cookie=session.headers.get('set-cookie').split(';')[0];
  const confirmation=await fetch(running.base+'/api/admin/orders/'+orderId+'/payment',{method:'PATCH',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({action:'confirm'})});
  assert.equal(confirmation.status,200);
  async function readTelegramCalls() {
    if(!fs.existsSync(telegramLogPath))return [];
    return fs.readFileSync(telegramLogPath,'utf8').trim().split('\n').filter(Boolean).map(line=>JSON.parse(line));
  }
  async function waitForTelegramCalls(count) {
    for(let i=0;i<100;i++){const calls=await readTelegramCalls();if(calls.length>=count)return calls;await delay(25);}
    assert.fail('Timed out waiting for Telegram mock calls');
  }
  const offers=(await waitForTelegramCalls(2)).filter(call=>call.method==='sendMessage'&&call.payload.text.includes('Yangi xizmat buyurtmasi'));
  assert.equal(offers.length,2);
  const privateData=['Private Customer','+998901112233','@privacy_customer','Private address 17'];
  for(const offer of offers)for(const value of privateData)assert.doesNotMatch(JSON.stringify(offer.payload),new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));

  const webhookSecret=createHmac('sha256',token).update('uzcam-telegram-webhook').digest('hex');
  async function submitClaim(workerTelegramId,callbackId) {
    return fetch(running.base+'/telegram/webhook',{method:'POST',headers:{'Content-Type':'application/json','x-telegram-bot-api-secret-token':webhookSecret},body:JSON.stringify({callback_query:{id:callbackId,from:{id:Number(workerTelegramId)},data:'claim:'+orderId,message:{message_id:1234,chat:{id:Number(workerTelegramId)}}}})});
  }
  assert.equal((await submitClaim('91000111','privacy-claim-one')).status,200);
  let calls=await waitForTelegramCalls(7);
  const detailMessages=calls.filter(call=>call.method==='sendMessage'&&call.payload.text.includes('buyurtma tafsilotlari'));
  assert.equal(detailMessages.length,1);
  assert.equal(String(detailMessages[0].payload.chat_id),'91000111');
  for(const value of privateData)assert.ok(detailMessages[0].payload.text.includes(value));
  assert.equal((await submitClaim('91000112','privacy-claim-two')).status,200);
  calls=await waitForTelegramCalls(8);
  const workerTwoCalls=calls.filter(call=>String(call.payload.chat_id)==='91000112');
  for(const call of workerTwoCalls)for(const value of privateData)assert.doesNotMatch(JSON.stringify(call.payload),new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
});

test('Telegram session, staff, workers, home content, uploads and restart use async database',async t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'uzcam-http-'));
  let running=await startServer(directory);t.after(async()=>{if(running)await running.stop();});
  let cookie='';
  async function request(route,method='GET',body) {
    const response=await fetch(running.base+route,{method,headers:{Cookie:cookie,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
    const value=await response.json();return {status:response.status,value,response};
  }
  assert.equal((await request('/api/admin/products')).status,403);
  assert.equal((await request('/api/admin/dashboard')).status,403);
  assert.equal((await request('/api/admin/categories')).status,403);
  let result=await request('/api/session','POST',{initData:initData(superId)});assert.equal(result.status,200);cookie=result.response.headers.get('set-cookie').split(';')[0];
  assert.equal((await request('/api/session')).value.user.role,'super_admin');
  result=await request('/api/admin/dashboard');assert.equal(result.status,200);const publicCatalog=await request('/api/products');assert.equal(result.value.summary.activeProducts,publicCatalog.value.products.length);assert.equal(result.value.summary.awaitingPayment,0);assert.deepEqual(result.value.recentOrders,[]);const catalogProductWithSpecs=publicCatalog.value.products.find(product=>product.specification);assert.ok(catalogProductWithSpecs);assert.equal(catalogProductWithSpecs.specification,getProductSpecification(catalogProductWithSpecs.model,catalogProductWithSpecs.name));
  result=await request('/api/admin/categories');assert.equal(result.status,200);assert.ok(result.value.categories.some(category=>category.name==='Kameralar'&&category.is_active));
  result=await request('/api/admin/categories','POST',{name:'Sinov bo‘limi'});assert.equal(result.status,201);
  assert.equal((await request('/api/admin/categories','POST',{name:'Sinov bo‘limi'})).value.category.created,false);
  assert.equal((await request('/api/admin/categories','POST',{name:'Barchasi'})).status,400);
  assert.equal((await request('/api/admin/products','POST',{name:'Kategoriya sinov mahsuloti',model:'CATEGORY-API-TEST',brand:'EZVIZ',category:'Sinov bo‘limi',image:'assets/ezviz/01.webp',priceMode:'sale',salePrice:100000,isActive:true})).status,201);
  assert.equal((await request('/api/admin/categories','DELETE',{name:'Sinov bo‘limi'})).status,409);
  result=await request('/api/admin/categories','DELETE',{name:'Sinov bo‘limi',replacementCategory:'Elektronika'});assert.equal(result.status,200);assert.equal(result.value.category.productCount,1);
  assert.equal((await request('/api/products')).value.products.find(product=>product.model==='CATEGORY-API-TEST').category,'Elektronika');
  assert.equal((await request('/api/admin/categories')).value.categories.find(category=>category.name==='Sinov bo‘limi').is_active,0);
  assert.equal((await request('/api/admin/categories','POST',{name:'Sinov bo‘limi'})).value.category.reactivated,true);
  assert.equal((await request('/api/staff','POST',{telegramId:'91000002',fullName:'Sinov Admin',role:'admin'})).status,201);
  const profile={telegramId:'91000003',fullName:'Sinov Usta',role:'worker',experienceYears:5,phone:'+998901234567',serviceRegion:'Toshkent viloyati',serviceCity:'Toshkent',serviceDistrict:'Chilonzor',telegramUsername:'uzcam_test',photoUrl:'https://example.com/photo.jpg',servicePrices:'Montaj: kelishiladi',description:'Sinov',isPublic:true};
  assert.equal((await request('/api/staff','POST',profile)).status,201);
  let publicWorker=(await request('/api/workers')).value.workers[0];assert.equal(publicWorker.full_name,'Sinov Usta');assert.equal(publicWorker.service_region,'Toshkent viloyati');assert.equal(publicWorker.service_city,'Toshkent');assert.equal(publicWorker.service_district,'Chilonzor');assert.equal(publicWorker.rating_count,0);
  const directWorkerRating=await request('/api/workers/91000003/rating','POST',{initData:initData('91000004'),rating:5});
  assert.equal(directWorkerRating.status,409);
  assert.equal(directWorkerRating.value.error,'Bahoni buyurtma yakunlanganda tasdiqlash orqali bering');
  assert.equal((await request('/api/workers/91000003/rating','POST',{rating:5})).status,401);
  assert.equal((await request('/api/workers/91000003','PUT',{...profile,fullName:'Yangilangan Usta'})).status,200);
  assert.equal((await request('/api/session','POST',{initData:initData('91000007')})).status,200);
  const notificationDb=new DatabaseSync(path.join(directory,'texnocam.sqlite'));
  const notificationUser=notificationDb.prepare("SELECT id FROM users WHERE telegram_id=?").get('91000007');
  notificationDb.prepare("INSERT INTO customer_notifications(user_id,event_key,title,message,delivery_status) VALUES (?,?,?,?,?)").run(notificationUser.id,'test:notification:1','Sinov xabari','Buyurtma xabari sinov uchun','pending');
  notificationDb.close();
  let notificationHistory=await request('/api/customer/notifications','POST',{initData:initData('91000007')});
  assert.equal(notificationHistory.status,200);assert.equal(notificationHistory.value.notifications.length,1);assert.equal(notificationHistory.value.botStarted,false);assert.equal(notificationHistory.value.unreadCount,1);
  notificationHistory=await request('/api/customer/notifications','POST',{initData:initData('91000007'),action:'read'});
  assert.equal(notificationHistory.status,200);assert.equal(notificationHistory.value.unreadCount,0);assert.ok(notificationHistory.value.notifications[0].read_at);
  assert.equal((await request('/api/customer/orders','POST',{})).status,401);
  assert.equal((await request('/api/session','POST',{initData:initData('91000008')})).status,200);
  const ordersDb=new DatabaseSync(path.join(directory,'texnocam.sqlite'));
  const firstCustomer=ordersDb.prepare("SELECT id FROM users WHERE telegram_id=?").get('91000007');
  const secondCustomer=ordersDb.prepare("SELECT id FROM users WHERE telegram_id=?").get('91000008');
  const insertOrder=ordersDb.prepare("INSERT INTO orders(order_number,customer_id,status,payment_status,delivery_method,delivery_phone,delivery_address,subtotal_uzs,total_uzs) VALUES(?,?,?,?,?,?,?,?,?)");
  const firstOrder=Number(insertOrder.run('UC-TEST-CUSTOMER-1',firstCustomer.id,'in_service','confirmed','address','+998901234567','Toshkent',250000,250000).lastInsertRowid);
  insertOrder.run('UC-TEST-CUSTOMER-2',secondCustomer.id,'pending_payment','pending','address','+998901234568','Toshkent',100000,100000);
  ordersDb.prepare("INSERT INTO order_items(order_id,model_snapshot,name_snapshot,quantity,unit_price_uzs,line_total_uzs) VALUES(?,?,?,?,?,?)").run(firstOrder,'H1C','EZVIZ H1C',2,125000,250000);
  ordersDb.prepare("INSERT INTO audit_log(actor_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?)").run(firstCustomer.id,'create','order','UC-TEST-CUSTOMER-1','{}');
  ordersDb.prepare("INSERT INTO audit_log(actor_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?)").run(firstCustomer.id,'change_status','order','UC-TEST-CUSTOMER-1',JSON.stringify({from:'paid',to:'in_service'}));
  ordersDb.prepare("INSERT INTO audit_log(actor_id,action,entity_type,entity_id,details_json) VALUES(?,?,?,?,?)").run(firstCustomer.id,'confirm_payment','order','UC-TEST-CUSTOMER-1',JSON.stringify({paymentStatus:'confirmed'}));
  ordersDb.close();
  const ownOrders=await request('/api/customer/orders','POST',{initData:initData('91000007')});
  assert.equal(ownOrders.status,200);assert.equal(ownOrders.value.orders.length,1);
  assert.equal(ownOrders.value.orders[0].order_number,'UC-TEST-CUSTOMER-1');
  assert.equal(ownOrders.value.orders[0].items[0].name,'EZVIZ H1C');
  assert.equal(ownOrders.value.orders[0].items[0].unit_price_uzs,125000);
  assert.equal(ownOrders.value.orders[0].items[0].line_total_uzs,250000);
  assert.deepEqual(ownOrders.value.orders[0].history.map(event=>event.type),['created','status','payment']);
  assert.equal(ownOrders.value.orders[0].history[1].to,'in_service');
  assert.equal(ownOrders.value.orders[0].history[2].action,'confirm_payment');
  const otherOrders=await request('/api/customer/orders','POST',{initData:initData('91000008')});
  assert.equal(otherOrders.status,200);assert.equal(otherOrders.value.orders.length,1);
  assert.equal(otherOrders.value.orders[0].order_number,'UC-TEST-CUSTOMER-2');
  assert.equal(otherOrders.value.orders.some(order=>order.order_number==='UC-TEST-CUSTOMER-1'),false);
  const content={contactPhone:'+998 50 855 41 87',hero:{title:'Saved Hero',productId:1,buttonText:'Ochish'},news:[{title:'Saved',body:'News',active:true}],videos:[{title:'Video',url:'https://youtu.be/abcdefghijk',category:'ColorVu',active:true}]};
  assert.equal((await request('/api/home-content','PUT',content)).status,200);
  assert.equal((await request('/api/home-content')).value.content.videos[0].category,'ColorVu');
  assert.equal((await request('/api/home-content')).value.content.contactPhone,'+998508554187');
  assert.equal((await request('/api/home-content','PUT',{...content,contactPhone:'javascript:alert(1)'})).status,400);
  assert.equal((await request('/api/home-content','PUT',{...content,contactPhone:'+998901234567'})).status,200);
  const {contactPhone:ignoredPhone,...legacyContent}=content;
  assert.equal((await request('/api/home-content','PUT',legacyContent)).status,200);
  assert.equal((await request('/api/home-content')).value.content.contactPhone,'+998901234567');
  assert.equal((await request('/api/home-content','PUT',{...content,contactPhone:''})).status,200);
  assert.equal((await request('/api/home-content')).value.content.contactPhone,'');
  await request('/api/home-content','PUT',content);
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jL1sAAAAASUVORK5CYII=','base64');
  result=await request('/api/admin/product-images','POST',{base64:png.toString('base64')});assert.equal(result.status,201);const image=result.value.image;
  const snapshot=exportSqlite(path.join(directory,'texnocam.sqlite'),path.join(directory,'uploads'));
  assert.equal(snapshot.tables.users.length,5);assert.equal(snapshot.tables.customer_notifications.length,1);assert.equal(snapshot.images.length,1);assert.equal(snapshot.tables.worker_profiles[0].experience_years,5);assert.equal(snapshot.tables.worker_profiles[0].service_region,'Toshkent viloyati');assert.equal(snapshot.tables.worker_ratings.length,0);
  await running.stop();running=await startServer(directory);
  assert.equal((await request('/api/home-content')).value.content.hero.title,'Saved Hero');
  assert.equal((await request('/api/home-content')).value.content.contactPhone,'+998508554187');
  publicWorker=(await request('/api/workers')).value.workers[0];assert.equal(publicWorker.full_name,'Yangilangan Usta');assert.equal(publicWorker.rating_average,0);assert.equal(publicWorker.rating_count,0);
  assert.equal((await request('/api/staff')).value.staff.length,3);
  assert.deepEqual(Buffer.from(await (await fetch(running.base+'/'+image)).arrayBuffer()),png);
});

test('Configured PostgreSQL failure stops startup without exposing URL or creating SQLite',()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'uzcam-fail-'));
  const result=spawnSync(process.execPath,['server.js'],{cwd:root,env:{...process.env,DATABASE_URL:'postgresql://test:DO-NOT-PRINT-THIS@127.0.0.1:1/postgres',UZCAM_DATA_DIR:directory},encoding:'utf8',timeout:20000});
  assert.notEqual(result.status,0);assert.doesNotMatch(result.stderr,/DO-NOT-PRINT-THIS/);assert.equal(fs.existsSync(path.join(directory,'texnocam.sqlite')),false);
});
