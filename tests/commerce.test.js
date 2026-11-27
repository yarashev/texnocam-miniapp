import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {PGlite} from '@electric-sql/pglite';
import {createSqliteDatabase,createPostgresDatabase} from '../backend/database-adapters.js';
import {initializePostgres} from '../backend/postgres-initialize.js';
import {initializeCheckout,checkout} from '../backend/checkout.js';
import {initializeAdminCompletion} from '../backend/admin-completion.js';
import {saveInventory,inventoryFor,commitInventory,expireInventory} from '../backend/inventory.js';
import {orderCare,saveFulfillment,createWarranty,updateWarranty,warrantyPhoto} from '../backend/order-care.js';
import '../assets/catalog-technical.js';

async function setup(t,kind){
 let db;
 if(kind==='sqlite'){const sql=new DatabaseSync(':memory:');sql.exec(fs.readFileSync(new URL('../backend/schema.sql',import.meta.url),'utf8'));sql.exec('ALTER TABLE products ADD COLUMN deleted_at TEXT');db=createSqliteDatabase(sql);}
 else{const engine=new PGlite();await engine.waitReady;let queue=Promise.resolve();const lock=async()=>{const old=queue;let release;queue=new Promise(r=>release=r);await old;return release;};const execute=async(q,args=[])=>{const r=args.length?await engine.query(q,args):(await engine.exec(q)).at(-1);return {rows:r?.rows||[],rowCount:r?.affectedRows??r?.rows?.length??0};};db=createPostgresDatabase({query:async(q,args)=>{const release=await lock();try{return await execute(q,args)}finally{release()}},connect:async()=>{const release=await lock();return {query:execute,release};},end:()=>engine.close()});await initializePostgres(db);}
 t.after(()=>db.close());await initializeCheckout(db);await initializeAdminCompletion(db);
 await db.run("INSERT INTO users(id,telegram_id,role) VALUES (90003,'91900003','super_admin')");
 for(const [id,model] of [[90001,'COM-CAMERA'],[90002,'COM-EXPIRY'],[90003,'COM-OLD']])await db.run("INSERT INTO products(id,model,name,brand,sale_price_uzs) VALUES (?, ?,?,'Test',100000)",id,model,model);
 return db;
}
const boss={id:90003,role:'super_admin'},input=id=>({items:[{id,quantity:1}],deliveryMethod:'address',phone:'+998900000000',address:'Only isolated test',servicePreference:'own_master'}),user=id=>({id,first_name:'Commerce test'});
for(const kind of ['sqlite','postgres'])test(kind+': inventory cannot oversell, holds expire safely, delivery and warranty persist with owner checks',async t=>{
 const db=await setup(t,kind);
 await saveInventory(db,boss,90001,{stockQuantity:2,technical:{deviceType:'camera',technology:'ip',resolutionMp:4,poe:true,powerWatts:8},warrantyMonths:12});
 const key=randomUUID(),first=await checkout(db,user(91900101),{...input(90001),items:[{id:90001,quantity:2}]},key,'prepare');
 assert(Date.parse(first.expiresAt)>Date.now());assert(Date.parse(first.expiresAt)-Date.now()<=1800000);
 assert.equal((await inventoryFor(db,[90001])).get(90001).stock_available,0);
 await assert.rejects(checkout(db,user(91900102),input(90001),randomUUID(),'prepare'),{statusCode:409});
 await assert.rejects(saveInventory(db,boss,90001,{stockQuantity:1}),/band/i);
 await assert.rejects(saveInventory(db,boss,90001,{stockQuantity:2,inventoryVersion:0}),/o‘zgargan/);
 const repeated=await checkout(db,user(91900101),{...input(90001),items:[{id:90001,quantity:2}]},key,'prepare');assert.equal(repeated.orderNumber,first.orderNumber);
 const order=await db.get('SELECT id,customer_id FROM orders WHERE order_number=?',first.orderNumber),customer={id:order.customer_id,role:'customer'};
 await checkout(db,user(91900101),{...input(90001),items:[{id:90001,quantity:2}]},key,'submit');
 await db.run('UPDATE stock_reservations SET expires_at=? WHERE order_id=?','2000-01-01 00:00:00',order.id);await expireInventory(db);assert.equal((await inventoryFor(db,[90001])).get(90001).stock_reserved,2);
 await db.transaction(async()=>{await commitInventory(db,order.id);await db.run("UPDATE orders SET payment_status='confirmed',status='paid' WHERE id=?",order.id);});
 await db.transaction(()=>commitInventory(db,order.id));const sold=(await inventoryFor(db,[90001])).get(90001);assert.equal(sold.stock_quantity,0);assert.equal(sold.stock_reserved,0);
 await saveInventory(db,boss,90001,{stockQuantity:0,warrantyMonths:24});assert.equal(Number((await db.get('SELECT warranty_months FROM stock_reservations WHERE order_id=?',order.id)).warranty_months),12);
 await assert.rejects(saveFulfillment(db,customer,order.id,{status:'shipped',version:0}),{statusCode:403});
 await assert.rejects(saveFulfillment(db,boss,order.id,{status:'delivered',carrier:'BTS',trackingNumber:'TEST-1',version:0}),{statusCode:409});
 await assert.rejects(saveFulfillment(db,boss,order.id,{status:'shipped',carrier:'BTS',version:0}),/trek/);
 const shipped=await saveFulfillment(db,boss,order.id,{status:'shipped',carrier:'BTS',trackingNumber:'TEST-1',estimatedDate:'2026-12-01',version:0});assert.equal(shipped.fulfillment.status,'shipped');
 assert.equal((await orderCare(db,customer,order.id)).canRequest,false);
 await assert.rejects(orderCare(db,{id:999999,role:'customer'},order.id),{statusCode:403});
 const delivered=await saveFulfillment(db,boss,order.id,{status:'delivered',carrier:'BTS',trackingNumber:'TEST-1',estimatedDate:'2026-12-01',version:1});assert.equal(delivered.canRequest,true);
 assert.equal((await saveFulfillment(db,boss,order.id,{status:'delivered',carrier:'BTS',trackingNumber:'TEST-1',estimatedDate:'2026-12-01',version:2})).changed,false);
 await assert.rejects(saveFulfillment(db,boss,order.id,{status:'shipped',carrier:'BTS',trackingNumber:'TEST-1',version:2}),{statusCode:409});
 const body={requestId:randomUUID(),productId:90001,issueType:'defect',description:'Isolated camera test problem',photo:{base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jH+0AAAAASUVORK5CYII='}};
 const warranty=await createWarranty(db,customer,order.id,body);assert.equal(warranty.status,'open');assert(!('photo_base64'in warranty));assert.equal((await createWarranty(db,customer,order.id,body)).id,warranty.id);
 await assert.rejects(createWarranty(db,customer,order.id,{...body,requestId:randomUUID()}),{statusCode:409});
 await assert.rejects(warrantyPhoto(db,{id:999999,role:'customer'},warranty.id),{statusCode:403});assert.equal((await warrantyPhoto(db,customer,warranty.id)).type,'image/png');
 await assert.rejects(updateWarranty(db,customer,warranty.id,{status:'resolved',resolution:'done',version:1}),{statusCode:403});
 await assert.rejects(updateWarranty(db,boss,warranty.id,{status:'resolved',resolution:'',version:1}),{statusCode:400});
 await updateWarranty(db,boss,warranty.id,{status:'reviewing',resolution:'Usta tekshiradi',version:1});
 await assert.rejects(updateWarranty(db,boss,warranty.id,{status:'resolved',resolution:'Stale',version:1}),{statusCode:409});
 await updateWarranty(db,boss,warranty.id,{status:'resolved',resolution:'Nosozlik bartaraf etildi',version:2});
 const after=await orderCare(db,customer,order.id);assert.equal(after.warranties[0].resolution,'Nosozlik bartaraf etildi');assert(after.items.some(item=>Number(item.warranty_months)===12));
 assert(Number((await db.get("SELECT COUNT(*) AS n FROM customer_notifications WHERE event_key LIKE 'warranty:%'")).n)>=4);
 await saveInventory(db,boss,90002,{stockQuantity:1});const expiryKey=randomUUID(),expiring=await checkout(db,user(91900103),input(90002),expiryKey,'prepare'),expiryOrder=await db.get('SELECT id FROM orders WHERE order_number=?',expiring.orderNumber);
 await db.run('UPDATE stock_reservations SET expires_at=? WHERE order_id=?','2000-01-01 00:00:00',expiryOrder.id);await expireInventory(db);assert.equal((await inventoryFor(db,[90002])).get(90002).stock_available,1);
 await assert.rejects(checkout(db,user(91900103),input(90002),expiryKey,'prepare'),error=>error.code==='RESERVATION_EXPIRED');
 const competition=await Promise.allSettled([checkout(db,user(91900104),input(90002),randomUUID(),'prepare'),checkout(db,user(91900105),input(90002),randomUUID(),'prepare')]);assert.equal(competition.filter(r=>r.status==='fulfilled').length,1);
 const old=await checkout(db,user(91900106),{...input(90003),items:[{id:90003,quantity:10}]},randomUUID(),'prepare');assert(old.prepared);assert.equal((await inventoryFor(db,[90003])).get(90003).stock_available,null);
 await assert.rejects(saveInventory(db,boss,90003,{stockQuantity:-1}),{statusCode:400});await assert.rejects(saveInventory(db,boss,90003,{technical:{poe:'yes'}}),{statusCode:400});
});

test('kit checks channel, video technology, PoE power and disk capacity; missing specs are never certified',()=>{
 const kit=[{model:'Camera',quantity:4,technical:{deviceType:'camera',technology:'ip',resolutionMp:4,onvif:true,poe:true,powerWatts:8,wifi:false}},{model:'NVR',quantity:1,technical:{deviceType:'recorder',technology:'ip',channelCount:4,maxResolutionMp:8,onvif:true,poePorts:4,poeBudgetWatts:60,sataBays:1,maxDiskTb:8}},{model:'HDD',quantity:1,technical:{deviceType:'storage',storageType:'hdd',diskTb:4}},{model:'CAT6',quantity:1,technical:{deviceType:'cable',cableType:'cat6'}}];
 const tech=globalThis.UzCamTechnical;assert.equal(tech.validateKit(kit).status,'compatible');
 for(const [index,key,value]of [[1,'channelCount',2],[1,'technology','analog'],[1,'poeBudgetWatts',10],[2,'diskTb',10]]){const copy=structuredClone(kit);copy[index].technical[key]=value;assert.equal(tech.validateKit(copy).status,'incompatible');}
 const unknown=structuredClone(kit);delete unknown[0].technical.resolutionMp;assert.equal(tech.validateKit(unknown).status,'review');
 assert.throws(()=>tech.normalize({deviceType:'__proto__'}));assert.throws(()=>tech.normalize({resolutionMp:NaN}));assert.throws(()=>tech.normalize({poe:'true'}));
});
