import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {PGlite} from '@electric-sql/pglite';
import {createSqliteDatabase,createPostgresDatabase} from '../backend/database-adapters.js';
import {initializePostgres} from '../backend/postgres-initialize.js';
import {classifyProduct,normalizeProductCategories} from '../backend/product-classification.js';
import {createProductManager} from '../backend/product-manager.js';
import '../assets/catalog-ranking.js';
import '../assets/catalog-discovery.js';

test('search handles Uzbek/Russian aliases, typos and exact model priority without fuzzy model digits',()=>{
 const products=[{id:1,model:'DS-2CD1043G2',name:'IP kamera',cat:'Kameralar',brand:'Hikvision',price:500,spec:'4MP Wi-Fi'}, {id:2,model:'DS-2CD1043G3',name:'IP kamera',cat:'Kameralar',brand:'Hikvision',price:100,spec:'4MP'}, {id:3,model:'NEO-1',name:'Kamera',brand:'NeoCam',price:200}];
 const rank=query=>globalThis.UzCamCatalogRanking.rankProducts(products,{query});
 for(const query of ['hikvizon','хиквижн','камера','camera','hikvison'])assert.ok(rank(query).some(p=>p.id===1),query);
 assert.equal(rank('DS2CD1043G2')[0].id,1);assert.equal(rank('DS2CD1043G9').length,0);assert.equal(rank('4 mp wi fi')[0].id,1);assert.equal(rank('neacom')[0]?.id,3);
});
test('facets combine filters, count matching values and distinguish false from unknown',()=>{
 const products=[{brand:'A',price:100,technical:{resolutionMp:4,wifi:false}}, {brand:'B',price:200,technical:{resolutionMp:8,wifi:true}}, {brand:'A',price:300,technical:{}}];
 const d=globalThis.UzCamDiscovery;
 assert.deepEqual(products.filter(p=>d.matches(p,{wifi:'false'})),[products[0]]);
 assert.equal(products.filter(p=>d.matches(p,{minPrice:150,maxPrice:250,brand:'B'})).length,1);
 assert.deepEqual(d.facets(products,'Kameralar',{brand:'A'}).find(f=>f.key==='wifi').options,[{value:'false',count:1}]);
 assert.equal(d.facets(products,'DVR/NVR').length,0);assert.equal(d.facets(products,'Kameralar').some(f=>f.key==='poe'),false);
});
test('classification uses the product itself rather than compatible devices mentioned in descriptions',()=>{
 for(const model of ['201D Герметичная коробка','Кронштейн для NVR','CS-PBC8 Solar panel','DS-1280ZJ-S'])assert.equal(classifyProduct({model,description:'IP camera PoE DVR HDD',category:'Kameralar'}),'Quvvat, UPS va aksessuarlar');
 assert.equal(classifyProduct({model:'Кнопка EXIT метал',category:'Kameralar'}),'Domofon va kirish nazorati');
 assert.equal(classifyProduct({model:'DS-2CD3641G2-IZS',description:'PoE HDD',category:'Tarmoq uskunalari'}),'Kameralar');
 assert.equal(classifyProduct({model:'DH-XVR1B04-I',brand:'Dahua',description:'HDD'}),'Dahua NVR');
 assert.equal(classifyProduct({model:'Unknown',description:'Camera compatible'}),'');
});
for(const kind of ['sqlite','postgres'])test(kind+': classification runs once and bulk category edits are atomic and survive normalization',async t=>{
 let db;if(kind==='sqlite'){const sql=new DatabaseSync(':memory:');sql.exec(fs.readFileSync(new URL('../backend/schema.sql',import.meta.url),'utf8'));sql.exec('ALTER TABLE products ADD COLUMN deleted_at TEXT');db=createSqliteDatabase(sql);}else{const pg=new PGlite();await pg.waitReady;const query=async(sql,params=[])=>{const r=params.length?await pg.query(sql,params):(await pg.exec(sql)).at(-1);return {rows:r?.rows||[],rowCount:r?.affectedRows??0};};db=createPostgresDatabase({query,connect:async()=>({query,release(){}}),end:()=>pg.close()});await initializePostgres(db);}t.after(()=>db.close());
 await db.run("INSERT INTO users(id,telegram_id,role) VALUES (9000991,'9000991','super_admin')");
 for(const name of ['Kameralar','Elektronika'])await db.run('INSERT INTO categories(name) VALUES (?) ON CONFLICT(name) DO NOTHING',name);
 const camera=await db.get("SELECT id FROM categories WHERE name='Kameralar'");
 await db.run("INSERT INTO products(id,model,name,brand,category_id,sale_price_uzs) VALUES (9000991,'DS-2CD1043G2','Test','Test',?,100)",camera.id);
 await db.run("INSERT INTO products(id,model,name,brand,category_id,sale_price_uzs) VALUES (9000992,'Кнопка EXIT метал LOCAL','Кнопка EXIT метал','Test',?,200)",camera.id);
 await normalizeProductCategories(db);assert.equal((await db.get('SELECT c.name FROM products p JOIN categories c ON c.id=p.category_id WHERE p.id=9000992')).name,'Domofon va kirish nazorati');
 const {bulkCategory}=createProductManager(db),actor={id:9000991,role:'super_admin'};
 await assert.rejects(()=>bulkCategory({id:9000991,role:'worker'},{ids:[9000991],category:'Elektronika'}),/Admin/);
 await assert.rejects(()=>bulkCategory(actor,{ids:[9000991,9000993],category:'Elektronika'}),/mavjud emas/);
 assert.equal((await db.get('SELECT category_id FROM products WHERE id=9000991')).category_id,camera.id);
 await assert.rejects(()=>bulkCategory(actor,{ids:[9000991,9000991],category:'Elektronika'}),/1–100/);
 assert.equal((await bulkCategory(actor,{ids:[9000991],category:'Elektronika'})).updated,1);
 assert.equal((await normalizeProductCategories(db)).updated,0);
 assert.equal((await db.get('SELECT c.name FROM products p JOIN categories c ON c.id=p.category_id WHERE p.id=9000991')).name,'Elektronika');
});
