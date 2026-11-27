(()=>{
 'use strict';
 const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
 const initData=()=>window.Telegram?.WebApp?.initData||'';
 async function request(url,body={}){const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,initData:initData()})}),data=await response.json();if(!response.ok)throw Error(data.error||'Amal bajarilmadi');return data;}
 const labels={preparing:'Tayyorlanmoqda',shipped:'Jo‘natildi',delivered:'Yetkazildi',open:'Qabul qilindi',reviewing:'Ko‘rib chiqilmoqda',resolved:'Hal qilindi',rejected:'Rad etildi'};
 async function photoData(file){
  if(!file)return undefined;if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8*1024*1024)throw Error('JPG, PNG yoki WEBP foto tanlang, 8 MB gacha.');
  const url=URL.createObjectURL(file);try{const image=await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('Foto o‘qilmadi'));img.src=url;});const ratio=Math.min(1,1280/Math.max(image.width,image.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.width*ratio));canvas.height=Math.max(1,Math.round(image.height*ratio));canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);const encoded=canvas.toDataURL('image/jpeg',.78).split(',')[1];if(encoded.length>2800000)throw Error('Foto juda katta. Kichikroq foto tanlang.');return {base64:encoded};}finally{URL.revokeObjectURL(url);}
 }
 function mount(host,order){
  const toggle=make('button','📦 Yetkazish va kafolat','order-care-toggle'),section=make('section',undefined,'order-care-section');toggle.type='button';toggle.setAttribute('aria-expanded','false');section.hidden=true;host.append(toggle,section);
  async function load(){
   section.replaceChildren(make('p','Yuklanmoqda…'));
   try{
    const data=await request('/api/customer/orders/'+order.id+'/care'),delivery=data.fulfillment;
    section.replaceChildren(make('h3','Yetkazish'),make('p',labels[delivery.status]));
    if(order.payment_status!=='confirmed')section.append(make('p','Yetkazish to‘lov tasdiqlangandan keyin boshlanadi.'));
    if(delivery.carrier)section.append(make('p','Tashuvchi: '+delivery.carrier));
    if(delivery.tracking_number){const track=make('p');track.append(make('span','Trek raqami: '),make('strong',delivery.tracking_number));section.append(track);}
    if(delivery.estimated_date)section.append(make('p','Taxminiy yetkazish: '+delivery.estimated_date));
    section.append(make('p','Holatni UzCam admini yangilaydi.','order-care-note'),make('h3','Kafolat va murojaatlar'));
    for(const item of data.items){if(!item.product_id)continue;const months=item.warranty_months;section.append(make('p',(item.model||item.name)+': '+(months===null?'kafolat muddati admin bilan aniqlashtiriladi':Number(months)===0?'alohida kafolat muddati belgilanmagan':months+' oy kafolat — shartlar admin tomonidan tekshiriladi')));}
    if(!data.warranties.length)section.append(make('p','Hozircha murojaat yo‘q.'));
    for(const item of data.warranties){const article=make('article',undefined,'order-care-request'),product=data.items.find(p=>Number(p.product_id)===Number(item.product_id));article.append(make('strong',product?.model||'Mahsulot'),make('p',labels[item.status]),make('p',item.description));if(item.resolution)article.append(make('p','Admin javobi: '+item.resolution));
     if(item.photo_type){const view=make('button','Biriktirilgan foto');view.type='button';view.onclick=async()=>{view.disabled=true;try{const photo=await request('/api/customer/warranties/'+item.id+'/photo'),image=make('img');image.alt='Murojaatingiz fotosurati';image.src='data:'+photo.type+';base64,'+photo.base64;article.append(image);view.remove();}catch(error){view.disabled=false;article.append(make('p',error.message));}};article.append(view);}section.append(article);
    }
    if(data.canRequest){
     const form=make('form',undefined,'order-care-form'),productLabel=make('label','Mahsulot'),product=make('select');product.required=true;
     for(const item of data.items){if(!item.product_id||data.warranties.some(w=>Number(w.product_id)===Number(item.product_id)&&['open','reviewing'].includes(w.status)))continue;product.append(new Option(item.model||item.name,String(item.product_id)));}productLabel.append(product);
     if(product.options.length){const issueLabel=make('label','Muammo turi'),issue=make('select');for(const [value,text] of Object.entries({defect:'Mahsulot nosoz',wrong_item:'Boshqa mahsulot kelgan',missing_item:'Buyurtma to‘liq emas',other:'Boshqa masala'}))issue.append(new Option(text,value));issueLabel.append(issue);
      const descriptionLabel=make('label','Muammoni qisqacha yozing'),description=make('textarea');description.rows=3;description.required=true;description.maxLength=1000;descriptionLabel.append(description);
      const photoLabel=make('label','Foto (ixtiyoriy)'),photo=make('input');photo.type='file';photo.accept='image/jpeg,image/png,image/webp';photoLabel.append(photo);
      const send=make('button','Murojaat yuborish'),status=make('p',undefined,'order-care-note');send.type='submit';const key=crypto.randomUUID();
      form.append(productLabel,issueLabel,descriptionLabel,photoLabel,make('p','Foto yuborilganda siqiladi. Murojaatni admin ko‘rib chiqadi; pul avtomatik qaytarilmaydi.','order-care-note'),send,status);
      form.onsubmit=async event=>{event.preventDefault();send.disabled=true;status.textContent='Yuborilmoqda…';try{await request('/api/customer/orders/'+order.id+'/warranties',{requestId:key,productId:Number(product.value),issueType:issue.value,description:description.value,photo:await photoData(photo.files[0])});await load();}catch(error){status.textContent=error.message;send.disabled=false;}};section.append(form);
     }
    }else section.append(make('p','Mahsulot bo‘yicha murojaat yetkazish tasdiqlangandan keyin ochiladi. Boshqa savol uchun bot orqali admin bilan bog‘laning.','order-care-note'));
    const refresh=make('button','Holatni yangilash');refresh.type='button';refresh.onclick=load;section.append(refresh);
   }catch(error){section.replaceChildren(make('p',error.message));const retry=make('button','Qayta yuklash');retry.type='button';retry.onclick=load;section.append(retry);}
  }
  toggle.onclick=()=>{section.hidden=!section.hidden;toggle.setAttribute('aria-expanded',String(!section.hidden));if(!section.hidden)void load();};
 }
 const style=make('style');style.textContent='.order-care-toggle{width:100%;margin-top:12px;background:#e8f7f2;color:#08785e}.order-care-section{padding:12px;margin-top:10px;border:1px solid #dcece5;border-radius:12px;overflow-wrap:anywhere}.order-care-section[hidden]{display:none}.order-care-section h3{font-size:15px}.order-care-section p{font-size:13px}.order-care-note{color:#62776e;line-height:1.5}.order-care-request{background:#f6faf8;padding:10px;border-radius:10px;margin-bottom:10px}.order-care-request img{max-width:100%;max-height:320px}.order-care-form{display:grid;gap:10px;margin:14px 0}.order-care-form label{display:grid;gap:5px;font-size:13px}.order-care-form input,.order-care-form select,.order-care-form textarea{width:100%;min-width:0;box-sizing:border-box;padding:10px;border:1px solid #dce7e2;border-radius:9px}.order-care-section button{min-height:40px;border:1px solid #c7e6da;border-radius:9px;padding:9px 12px;background:#e9f8f2;color:#07684f;cursor:pointer}';document.head.append(style);
 window.UzCamOrderCare={mount};
})();
