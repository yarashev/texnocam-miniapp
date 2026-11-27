(()=>{
 'use strict';
 const $=id=>document.getElementById(id),form=$('productForm'),fields=window.UzCamTechnical.fields;
 const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el};
 const stock=make('fieldset');stock.append(make('legend','Ombor va kafolat'));
 const row=make('div',undefined,'form-row'),quantityLabel=make('label','Omborda jami (dona)','field'),quantity=make('input');quantity.id='productStockQuantity';quantity.type='number';quantity.min='0';quantity.max='10000000';quantity.step='1';quantityLabel.append(quantity);
 const warrantyLabel=make('label','Kafolat muddati (oy, ixtiyoriy)','field'),warranty=make('input');warranty.id='productWarrantyMonths';warranty.type='number';warranty.min='0';warranty.max='120';warranty.step='1';warranty.placeholder='Belgilanmagan';warrantyLabel.append(warranty);row.append(quantityLabel,warrantyLabel);stock.append(row);
 const unknownLabel=make('label',undefined,'check'),unknown=make('input');unknown.type='checkbox';unknown.id='productStockUnknown';unknownLabel.append(unknown,document.createTextNode(' Soni kiritilmagan — buyurtma asosida'));stock.append(unknownLabel);
 const notice=make('p',undefined,'muted');stock.append(notice);
 const specs=make('details'),summary=make('summary','Taqqoslash va mos to‘plam uchun texnik ma’lumotlar');specs.append(summary,make('p','Faqat tekshirilgan qiymatlarni kiriting. Bo‘sh maydon moslik tasdig‘i hisoblanmaydi.','muted'));
 const grid=make('div',undefined,'form-row'),controls={};
 for(const [key,rule] of Object.entries(fields)){
  const label=make('label',rule.label,'field'),input=make(rule.values||rule.boolean?'select':'input');input.id='technical-'+key;
  if(rule.values||rule.boolean){input.append(new Option('Belgilanmagan',''));for(const [value,text] of Object.entries(rule.values||{true:'Bor',false:'Yo‘q'}))input.append(new Option(text,value));}
  else{input.type='number';input.min=rule.integer?'1':'0.01';input.max=String(rule.max);input.step=rule.integer?'1':'any';}
  label.append(input);grid.append(label);controls[key]={input,label};
 }
 specs.append(grid);form.querySelector('.computed-price').before(stock,specs);
 const byType={camera:['technology','resolutionMp','installation','nightVision','microphone','wifi','poe','onvif','powerWatts'],recorder:['technology','onvif','channelCount','maxResolutionMp','poePorts','poeBudgetWatts','sataBays','maxDiskTb'],switch:['poePorts','poeBudgetWatts'],storage:['storageType','diskTb'],cable:['cableType'],accessory:[]};
 function visibleFields(){const type=controls.deviceType.input.value;for(const [key,entry] of Object.entries(controls)){entry.label.hidden=key!=='deviceType'&&!(byType[type]||[]).includes(key);entry.input.disabled=entry.label.hidden;}}
 controls.deviceType.input.onchange=visibleFields;unknown.onchange=()=>{quantity.disabled=unknown.checked;quantity.required=!unknown.checked;};
 window.UzCamCommerceAdmin={
  open(current){quantity.value=current?.stock_quantity??(current?'':'0');unknown.checked=!!current&&current.stock_quantity==null;unknown.onchange();warranty.value=current?.warranty_months??'';notice.textContent='Band: '+(current?.stock_reserved||0)+' dona. Sotishga mavjud: '+(current?.stock_available??'buyurtma asosida')+'. Sotilgan dona to‘lov tasdiqlanganda ayriladi.';for(const [key,entry] of Object.entries(controls))entry.input.value=current?.technical?.[key]===undefined?'':String(current.technical[key]);visibleFields();specs.open=false;},
  body(current){const technical={};for(const [key,{input,label}] of Object.entries(controls)){if(label.hidden||input.value==='')continue;technical[key]=fields[key].boolean?input.value==='true':fields[key].values?input.value:Number(input.value);}return {stockQuantity:unknown.checked?null:Number(quantity.value),inventoryVersion:current?.inventory_version||0,warrantyMonths:warranty.value===''?null:Number(warranty.value),technical};}
 };
 const style=make('style');style.textContent='#productForm fieldset{border:1px solid #e0e8ec;border-radius:14px;margin:16px 0;padding:14px}#productForm details{margin:14px 0}#productForm details summary{cursor:pointer;font-weight:700}#productForm [hidden]{display:none!important}.care-form{display:grid;gap:12px}.care-form input,.care-form select,.care-form textarea{width:100%;box-sizing:border-box}.order-care-dialog{width:min(620px,calc(100vw - 28px));max-height:88dvh;border:0;border-radius:18px;padding:20px}.order-care-dialog::backdrop{background:#10253c88}.care-request{border:1px solid #dbe6e2;border-radius:12px;padding:12px;margin-top:12px}.care-request img{max-width:100%;max-height:300px}.care-status{white-space:pre-wrap;color:#375b51}.care-actions{display:flex;gap:8px;flex-wrap:wrap}';document.head.append(style);
 const dialog=make('dialog');dialog.className='order-care-dialog';dialog.setAttribute('aria-labelledby','orderCareTitle');document.body.append(dialog);
 async function api(url,method='GET',body){const response=await fetch(url,{method,cache:'no-store',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined}),data=await response.json();if(!response.ok)throw Error(data.error||'Amal bajarilmadi');return data;}
 const requestNames={open:'Yangi murojaat',reviewing:'Ko‘rib chiqilmoqda',resolved:'Hal qilindi',rejected:'Rad etildi'};
 function input(labelText,value,type='text'){const label=make('label',labelText,'field'),el=make('input');el.type=type;el.value=value||'';label.append(el);return {label,el};}
 async function openCare(id){
  dialog.replaceChildren(make('p','Yuklanmoqda…'));if(!dialog.open)dialog.showModal();
  try{
   const data=await api('/api/admin/orders/'+id+'/care'),title=make('h2',data.order.order_number+' — yetkazish va kafolat');title.id='orderCareTitle';const close=make('button','Yopish','btn');close.onclick=()=>dialog.close();dialog.replaceChildren(title,close);
   const canManage=window.UzCamAdminCompletion?.can('orders.manage')===true,delivery=data.fulfillment,form=make('form',undefined,'care-form');
   form.append(make('h3','Yetkazish'));
   const state=make('select');state.setAttribute('aria-label','Yetkazish holati');for(const [value,text] of Object.entries({preparing:'Tayyorlanmoqda',shipped:'Jo‘natildi',delivered:'Yetkazildi'}))state.append(new Option(text,value));state.value=delivery.status;
   const carrier=input('Tashuvchi (masalan: BTS)',delivery.carrier),track=input('Trek raqami',delivery.tracking_number),date=input('Taxminiy yetkazish sanasi',delivery.estimated_date,'date');carrier.el.maxLength=80;track.el.maxLength=100;
   const save=make('button','Yetkazishni saqlash','btn primary'),status=make('p',undefined,'care-status');save.type='submit';save.disabled=!canManage||data.order.payment_status!=='confirmed'||data.order.status==='cancelled';form.append(state,carrier.label,track.label,date.label,save,status);dialog.append(form);
   form.onsubmit=async event=>{event.preventDefault();save.disabled=true;try{await api('/api/admin/orders/'+id+'/delivery','PUT',{status:state.value,carrier:carrier.el.value,trackingNumber:track.el.value,estimatedDate:date.el.value,version:delivery.version});await openCare(id);toast('Yetkazish saqlandi. Mijozga xabar navbatga qo‘shildi.');}catch(error){status.textContent=error.message;save.disabled=false;}};
   dialog.append(make('h3','Kafolat murojaatlari'));
   if(!data.warranties.length)dialog.append(make('p','Murojaat yo‘q.'));
   for(const item of data.warranties){const card=make('article',undefined,'care-request'),model=data.items.find(p=>Number(p.product_id)===Number(item.product_id));card.append(make('strong',model?.model||'Mahsulot #'+item.product_id),make('p',requestNames[item.status]),make('p',item.description));if(item.resolution)card.append(make('p','Javob: '+item.resolution));
    if(item.photo_type){const button=make('button','Biriktirilgan fotoni ko‘rish','btn');button.type='button';button.onclick=async()=>{button.disabled=true;try{const photo=await api('/api/admin/warranties/'+item.id+'/photo'),image=make('img');image.alt='Murojaat fotosurati';image.src='data:'+photo.type+';base64,'+photo.base64;card.append(image);button.remove();}catch(error){toast(error.message);button.disabled=false;}};card.append(button);}
    if(canManage&&['open','reviewing'].includes(item.status)){const replyForm=make('form',undefined,'care-form'),select=make('select');select.setAttribute('aria-label','Murojaat holati');for(const value of ['reviewing','resolved','rejected'])select.append(new Option(requestNames[value],value));const reply=make('textarea');reply.required=true;reply.maxLength=1000;reply.rows=3;reply.placeholder='Mijozga javob';reply.setAttribute('aria-label','Mijozga javob');const send=make('button','Javobni saqlash','btn primary'),note=make('p',undefined,'care-status');replyForm.append(select,reply,send,note);replyForm.onsubmit=async event=>{event.preventDefault();send.disabled=true;try{await api('/api/admin/warranties/'+item.id,'PATCH',{status:select.value,resolution:reply.value,version:item.version});await openCare(id);toast('Mijozga javob saqlandi.');}catch(error){note.textContent=error.message;send.disabled=false;}};card.append(replyForm);}
    dialog.append(card);
   }
  }catch(error){dialog.replaceChildren(make('p',error.message));const close=make('button','Yopish','btn');close.onclick=()=>dialog.close();dialog.append(close);}
 }
 document.addEventListener('click',event=>{const button=event.target.closest('[data-order-care]');if(button)void openCare(Number(button.dataset.orderCare));});
})();
