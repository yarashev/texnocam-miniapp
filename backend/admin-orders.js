import { can } from './admin-completion.js';

const fail=message=>{throw Object.assign(new Error(message),{statusCode:400})};
export function orderFilters(params){
  const args=[],where=['1=1'];
  const status=params.get('status'),delivery=params.get('delivery'),q=String(params.get('q')||'').trim();
  if(q.length>100)fail('Qidiruv 100 belgidan oshmasin');
  if(status){if(!['pending','proof_submitted','confirmed','rejected','refunded'].includes(status))fail('To‘lov holati noto‘g‘ri');where.push('o.payment_status=?');args.push(status);}
  if(delivery){if(!['address','bts'].includes(delivery))fail('Yetkazish turi noto‘g‘ri');where.push('o.delivery_method=?');args.push(delivery);}
  for(const [key,op] of [['from','>='],['to','<']]){
    const date=params.get(key);if(!date)continue;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)fail('Sana noto‘g‘ri');
    where.push(`o.created_at ${op} ?`);args.push(key==='to'?new Date(Date.parse(date)+86400000).toISOString().slice(0,10):date);
  }
  if(params.get('from')&&params.get('to')&&params.get('from')>params.get('to'))fail('Sana oralig‘ini tekshiring');
  if(q){
    const fields=['o.order_number','u.full_name','u.username','o.delivery_phone','o.delivery_address'];
    where.push('('+fields.map(field=>`LOWER(COALESCE(${field},'')) LIKE ? ESCAPE '!'`).join(' OR ')+" OR EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id=o.id AND (LOWER(oi.model_snapshot) LIKE ? ESCAPE '!' OR LOWER(oi.name_snapshot) LIKE ? ESCAPE '!')))");
    args.push(...Array(7).fill('%'+q.toLowerCase().replace(/[!%_]/g,'!$&')+'%'));
  }
  return {where:where.join(' AND '),args};
}

export async function listAdminOrders(db,actor,params){
  if(!can(actor,'orders.read'))throw Object.assign(new Error('Buyurtmalarni ko‘rishga ruxsat yo‘q'),{statusCode:403});
  const integer=(key,fallback,max)=>{const raw=params.get(key);if(raw===null)return fallback;if(!/^\d+$/.test(raw)||Number(raw)<1||!Number.isSafeInteger(Number(raw))||Number(raw)>max)fail('Sahifa parametri noto‘g‘ri');return Number(raw)};
  const requestedPage=integer('page',1,1000000),pageSize=integer('pageSize',25,100),{where,args}=orderFilters(params);
  const joins='FROM orders o JOIN users u ON u.id=o.customer_id';
  const total=Number((await db.get(`SELECT COUNT(*) AS total ${joins} WHERE ${where}`,...args)).total);
  const totalPages=Math.max(1,Math.ceil(total/pageSize)),page=Math.min(requestedPage,totalPages);
  const rows=await db.all(`SELECT o.id,o.order_number,o.status,o.payment_status,o.delivery_method,o.recipient_name,o.delivery_phone,o.delivery_address,o.total_uzs,o.created_at,u.full_name,u.telegram_id,u.username,p.status AS payment_record_status ${joins} LEFT JOIN payments p ON p.order_id=o.id WHERE ${where} ORDER BY o.created_at DESC,o.id DESC LIMIT ? OFFSET ?`,...args,pageSize,(page-1)*pageSize);
  const items=rows.length?await db.all('SELECT order_id,model_snapshot AS model,name_snapshot AS name,quantity,unit_price_uzs,line_total_uzs FROM order_items WHERE order_id IN ('+rows.map(()=>'?').join(',')+') ORDER BY id',...rows.map(row=>row.id)):[];
  const byOrder=new Map();for(const item of items){if(!byOrder.has(item.order_id))byOrder.set(item.order_id,[]);byOrder.get(item.order_id).push(item);}
  return {orders:rows.map(row=>({...row,items:byOrder.get(row.id)||[]})),pagination:{page,pageSize,total,totalPages}};
}
