import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { PGlite } from '@electric-sql/pglite';
import { createSqliteDatabase,createPostgresDatabase } from '../backend/database-adapters.js';
import { initializePostgres } from '../backend/postgres-initialize.js';
import { initializeAdminCompletion,attachPermissions,exportOrders } from '../backend/admin-completion.js';
import { listAdminOrders } from '../backend/admin-orders.js';
import { ensureEzvizSection,listCatalogBrands,deleteCatalogBrand } from '../backend/brand-management.js';

for(const kind of ['sqlite','postgres'])test(kind+': full-history search, pagination, literal queries, UTC dates and access migration',async t=>{
  let db;
  if(kind==='sqlite'){const engine=new DatabaseSync(':memory:');engine.exec(fs.readFileSync(new URL('../backend/schema.sql',import.meta.url),'utf8'));db=createSqliteDatabase(engine);}
  else{const engine=new PGlite();await engine.waitReady;const query=async(sql,args=[])=>{const r=args.length?await engine.query(sql,args):(await engine.exec(sql)).at(-1);return {rows:r?.rows||[],rowCount:r?.affectedRows??r?.rows?.length??0}};db=createPostgresDatabase({query,connect:async()=>({query,release(){}}),end:()=>engine.close()});await initializePostgres(db);}
  t.after(()=>db.close());
  await db.run("INSERT INTO users(id,telegram_id,full_name,role) VALUES (500,'9100500','Legacy admin','admin'),(501,'9100501','Customer','customer'),(502,'9100502','Boss','super_admin')");
  await initializeAdminCompletion(db);
  const legacy=await attachPermissions(db,{id:500,role:'admin'});assert.equal(legacy.permissions['payments.confirm'],true);
  await db.run("INSERT INTO users(id,telegram_id,role) VALUES (503,'9100503','admin')");
  await initializeAdminCompletion(db);
  const fresh=await attachPermissions(db,{id:503,role:'admin'});assert(Object.values(fresh.permissions).every(value=>value===false));
  const boss=await attachPermissions(db,{id:502,role:'super_admin'});
  await assert.rejects(listAdminOrders(db,fresh,new URLSearchParams()),{statusCode:403});
  await db.transaction(async()=>{for(let i=1;i<=131;i++){
    await db.run("INSERT INTO orders(id,order_number,customer_id,delivery_method,delivery_phone,delivery_address,subtotal_uzs,total_uzs,created_at) VALUES (?, ?,501,'address','+998900000000',?,1000,1000,?)",1000+i,'OLD-'+i,i===1?'100%_literal':'Street',i===1?'2026-01-01 12:00:00':'2026-11-26 12:00:00');
    await db.run("INSERT INTO order_items(order_id,model_snapshot,name_snapshot,quantity,unit_price_uzs,line_total_uzs) VALUES (?,?,'Camera',1,1000,1000)",1000+i,i===1?'RARE-OLD-CAMERA':'CAMERA');
  }});
  const first=await listAdminOrders(db,boss,new URLSearchParams());assert.equal(first.pagination.total,131);assert.equal(first.orders.length,25);assert.equal(first.orders[0].order_number,'OLD-131');
  const ids=[];for(let page=1;page<=6;page++){const r=await listAdminOrders(db,boss,new URLSearchParams({page:String(page)}));ids.push(...r.orders.map(order=>order.id));}assert.equal(new Set(ids).size,131);
  for(const q of ['OLD-1','RARE-OLD-CAMERA','100%_literal']){const r=await listAdminOrders(db,boss,new URLSearchParams({q,pageSize:'100'}));assert(r.orders.some(order=>order.order_number==='OLD-1'));}
  const filtered=await listAdminOrders(db,boss,new URLSearchParams('from=2026-01-01&to=2026-01-01'));assert.equal(filtered.pagination.total,1);assert.equal(filtered.orders[0].items[0].model,'RARE-OLD-CAMERA');
  assert((await exportOrders(db,boss,new URLSearchParams({q:'100%_literal'}))).includes('OLD-1'));
  assert.equal((await listAdminOrders(db,boss,new URLSearchParams('page=999'))).pagination.page,6);
  for(const query of ['page=-1','pageSize=101','from=2026-02-30','from=2026-12-01&to=2026-01-01','status=BAD',"q="+'a'.repeat(101)])await assert.rejects(listAdminOrders(db,boss,new URLSearchParams(query)),{statusCode:400});
  // Restore existing saved navigation once without resurrecting later user deletions.
  const old=(await listCatalogBrands(db,true)).filter(item=>item.id!=='ezviz');
  await db.run('INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value','catalog_brands_v1',JSON.stringify(old));
  await ensureEzvizSection(db);assert.equal((await listCatalogBrands(db)).filter(item=>item.id==='ezviz').length,1);
  await ensureEzvizSection(db);assert.equal((await listCatalogBrands(db)).filter(item=>item.id==='ezviz').length,1);
  await deleteCatalogBrand(db,boss,'ezviz');await ensureEzvizSection(db);assert.equal((await listCatalogBrands(db)).some(item=>item.id==='ezviz'),false);
});
