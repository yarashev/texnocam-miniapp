(()=>{
 'use strict';
 const state=window.UzCamCatalogState,technical=window.UzCamTechnical;if(!state||!technical)return;
 const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
 const money=value=>Number(value||0).toLocaleString('uz-UZ')+' so‘m',key='uzcam-compare-v1';let chosen=[];
 try{const saved=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(saved))chosen=[...new Set(saved.filter(id=>Number.isSafeInteger(id)&&id>0))].slice(0,3);}catch{}
 const notify=text=>{const toast=document.getElementById('toast');if(toast){toast.textContent=text;toast.classList.add('show');setTimeout(()=>toast.classList.remove('show'),1800);}};
 const toolbar=make('div',undefined,'shopping-toolbar'),compare=make('button','Taqqoslash (0/3)'),kit=make('button','Mos to‘plam tuzish');compare.type=kit.type='button';toolbar.append(compare,kit);document.getElementById('catalog')?.append(toolbar);
 if(!toolbar.isConnected)document.getElementById('products')?.before(toolbar);
 const modal=make('section',undefined,'shopping-modal');modal.hidden=true;modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-labelledby','shoppingModalTitle');document.body.append(modal);
 let lastFocus=null,overflow='',currentMode='',backAdded=false;
 const get=id=>state.items.find(product=>Number(product.id)===Number(id));
 function sync(){compare.textContent='Taqqoslash ('+chosen.length+'/3)';try{localStorage.setItem(key,JSON.stringify(chosen));}catch{}document.querySelectorAll('[data-compare-product]').forEach(button=>{const selected=chosen.includes(Number(button.dataset.compareProduct));button.setAttribute('aria-pressed',String(selected));button.textContent=selected?'✓ Taqqoslashda':'⇄ Taqqoslash';});}
 function toggle(id){if(chosen.includes(id))chosen=chosen.filter(value=>value!==id);else{if(chosen.length>=3){notify('Bir vaqtda 3 tagacha kamera taqqoslanadi');return;}chosen.push(id);}sync();if(currentMode==='compare'&&!modal.hidden)showComparison();}
 function close(fromBack=false){modal.hidden=true;modal.replaceChildren();document.body.style.overflow=overflow;lastFocus?.focus();currentMode='';if(backAdded&&!fromBack)window.UzCamTelegramBack?.discard('shopping');backAdded=false;}
 function frame(title,mode){
  if(modal.hidden){lastFocus=document.activeElement;overflow=document.body.style.overflow;document.body.style.overflow='hidden';window.UzCamTelegramBack?.push(()=>close(true),'shopping');backAdded=true;}
  modal.hidden=false;currentMode=mode;const sheet=make('div',undefined,'shopping-sheet'),head=make('header'),heading=make('h2',title);heading.id='shoppingModalTitle';const x=make('button','✕');x.type='button';x.setAttribute('aria-label','Yopish');x.onclick=()=>close();head.append(heading,x);sheet.append(head);modal.replaceChildren(sheet);x.focus();return sheet;
 }
 function isCamera(p){if(p?.technical?.deviceType)return p.technical.deviceType==='camera';return p?.cat==='Kameralar'&&/камера|camera|^CS-(?:C\d|H\d|HB|CB|EB|E\d|LC\d)|^DS-2(?:CD|CV|CE|DE|DF|SF|SE|XS|XE)|^HL-IPC|^DH-(?:IPC|SD)|^DHI-IPC|^NEO-|^Tapo C/i.test(p.model||p.name);}
 function mount(product,host){
  const stock=product.stockAvailable==null?'Buyurtma asosida':product.stockAvailable>0?'Omborda mavjud: '+product.stockAvailable+' dona':'Hozir omborda yo‘q';host.append(make('p',stock,'shopping-stock'));
  if(product.warrantyMonths!=null)host.append(make('p',Number(product.warrantyMonths)>0?'Belgilangan kafolat: '+product.warrantyMonths+' oy. Shartlarni admin bilan aniqlashtiring.':'Alohida kafolat muddati belgilanmagan.','shopping-note'));
  if(isCamera(product)){const button=make('button');button.type='button';button.dataset.compareProduct=String(product.id);button.onclick=()=>toggle(Number(product.id));host.append(button);sync();}
  const button=make('button','Shu mahsulot bilan to‘plam tuzish');button.type='button';button.onclick=()=>showKit(product);host.append(button);
 }
 function showComparison(){
  chosen=chosen.filter(id=>isCamera(get(id)));sync();const products=chosen.map(get),sheet=frame('Kameralarni taqqoslash','compare');
  if(!products.length){sheet.append(make('p','Katalogdagi kameradan yoki mahsulot oynasidan “Taqqoslash” tugmasini bosing.'));return;}
  sheet.append(make('p','Faqat admin tekshirgan texnik qiymatlar ko‘rsatiladi. Bo‘sh qiymat “Yo‘q” degani emas.','shopping-note'));
  const wrapper=make('div',undefined,'shopping-table-wrap'),table=make('table'),header=make('tr');header.append(make('th','Xususiyat'));
  for(const product of products){const cell=make('th'),title=make('strong',product.model||product.name),remove=make('button','Olib tashlash');remove.type='button';remove.setAttribute('aria-label',(product.model||product.name)+' taqqoslashdan olib tashlash');remove.onclick=()=>toggle(Number(product.id));cell.append(title,remove);header.append(cell);}table.append(header);
  const rows=[['Narx',p=>money(p.price)],['Brend',p=>p.brand],['Ombor',p=>p.stockAvailable==null?'Buyurtma asosida':p.stockAvailable+' dona'],...['technology','resolutionMp','nightVision','microphone','wifi','poe','onvif','powerWatts'].map(key=>[technical.fields[key].label,p=>technical.display(key,p.technical?.[key])]),['Kafolat',p=>p.warrantyMonths==null?'Aniqlashtiriladi':p.warrantyMonths+' oy'],['Manbadagi tavsif',p=>(p.specification||p.description||'Kiritilmagan').slice(0,1000)]];
  for(const [title,value] of rows){const row=make('tr');row.append(make('th',title));for(const product of products)row.append(make('td',value(product)));table.append(row);}wrapper.append(table);sheet.append(wrapper);
 }
 const inferredType=p=>p.technical?.deviceType||'accessory';
 function showKit(seed){
  const sheet=frame('Mos to‘plam tuzish','kit');sheet.append(make('p','Qurilma turi admin tomonidan kiritilgan jihozlar ko‘rsatiladi. Kamera, yozuv qurilmasi va yordamchi jihozlarni tanlang. Jihozlar narxi hisoblanadi; yetkazish va usta xizmati alohida.','shopping-note'));
  const controls=[],form=make('div',undefined,'shopping-kit-form');
  for(const [role,label] of [['camera','Kamera'],['recorder','DVR/NVR'],['switch','PoE switch'],['storage','HDD / xotira'],['cable','Kabel']]){
   const field=make('label',label),row=make('div'),select=make('select'),quantity=make('input');select.setAttribute('aria-label',label);quantity.type='number';quantity.min='1';quantity.max='99';quantity.step='1';quantity.value='1';quantity.setAttribute('aria-label',label+' miqdori (katalog birligi)');select.append(new Option('Tanlanmagan',''));
   const options=state.items.filter(p=>inferredType(p)===role).sort((a,b)=>Number(a.price)-Number(b.price));for(const p of options)select.append(new Option((p.model||p.name)+' · '+money(p.price)+(p.stockAvailable===0?' · omborda yo‘q':''),String(p.id)));
   if(!options.length)select.options[0].text='Hali jihoz belgilanmagan';
   if(seed&&inferredType(seed)===role)select.value=String(seed.id);row.append(select,quantity);field.append(row);form.append(field);controls.push({role,select,quantity});
  }
  const result=make('div',undefined,'shopping-kit-result'),ackLabel=make('label',undefined,'shopping-ack'),ack=make('input');ack.type='checkbox';ackLabel.append(ack,document.createTextNode('Moslik to‘liq tasdiqlanmagan bo‘lsa, buyurtmadan oldin admin yoki usta bilan tekshiraman.'));
  const add=make('button','To‘plamni savatga qo‘shish');add.type='button';sheet.append(form,result,ackLabel,add);
  function selection(){return controls.filter(c=>c.select.value).map(c=>{const p=get(c.select.value);return {...p,quantity:Number(c.quantity.value),technical:{deviceType:c.role,...p.technical}};});}
  function render(){
   const lines=selection(),validQuantities=lines.every(p=>Number.isInteger(p.quantity)&&p.quantity>=1&&p.quantity<=99),check=technical.validateKit(lines);if(!validQuantities)check.errors.push('Miqdor 1–99 oralig‘idagi butun son bo‘lsin');
   for(const p of lines)if(p.stockAvailable!=null&&p.quantity>p.stockAvailable)check.errors.push((p.model||p.name)+': omborda yetarli emas');
   result.replaceChildren(make('strong','Jihozlar jami: '+money(lines.reduce((sum,p)=>sum+(validQuantities?p.price*p.quantity:0),0))));
   const status=check.errors.length?'Mos kelmaydi':check.unknown.length?'Usta/admin tekshiruvi kerak':'Kiritilgan asosiy parametrlar mos';result.append(make('p',status));
   for(const message of [...check.errors,...check.unknown])result.append(make('p','• '+message,'shopping-note'));
   if(!check.errors.length&&!check.unknown.length)result.append(make('p','Modelning yakuniy mosligi va montaj sharoitini usta bilan tasdiqlang.','shopping-note'));
   ackLabel.hidden=!check.unknown.length;add.disabled=!!check.errors.length||!!check.unknown.length&&!ack.checked;return lines;
  }
  for(const control of controls){control.select.onchange=()=>{ack.checked=false;render();};control.quantity.oninput=render;}ack.onchange=render;
  add.onclick=()=>{const lines=render();if(add.disabled)return;if(state.addMany(lines.map(p=>({id:Number(p.id),quantity:p.quantity})))){notify('To‘plam savatga qo‘shildi');close();}};render();
 }
 compare.onclick=showComparison;kit.onclick=()=>showKit();
 const products=document.getElementById('products');function improve(){for(const card of products?.querySelectorAll('[data-product-id]')||[]){const product=get(card.dataset.productId);if(!product)continue;if(!card.querySelector('.shopping-stock-card')){const stock=make('p',product.stockAvailable==null?'Buyurtma asosida':product.stockAvailable>0?'Mavjud: '+product.stockAvailable+' dona':'Omborda yo‘q','shopping-stock-card');const price=card.querySelector('.price');if(price)price.after(stock);else card.append(stock);if(product.stockAvailable===0)card.querySelectorAll('[data-add],.add').forEach(button=>{button.disabled=true;button.textContent='Omborda yo‘q';});}if(!isCamera(product)||card.querySelector('[data-compare-product]'))continue;const button=make('button');button.type='button';button.dataset.compareProduct=String(product.id);button.className='shopping-compare-card';button.onclick=event=>{event.stopPropagation();toggle(Number(product.id));};card.append(button);}sync();}
 let queued=false;if(products)new MutationObserver(()=>{if(queued)return;queued=true;queueMicrotask(()=>{queued=false;improve();});}).observe(products,{childList:true});improve();
 // Nested product text mutations must not recursively schedule card work.
 document.addEventListener('keydown',event=>{if(modal.hidden)return;if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();close();}if(event.key==='Tab'){const focusable=[...modal.querySelectorAll('button,input,select,textarea,[tabindex]')].filter(el=>!el.disabled&&el.offsetParent!==null),first=focusable[0],last=focusable.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}}},true);
 const style=make('style');style.textContent='#catalog.section-head{flex-wrap:wrap}.shopping-toolbar{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0;flex-basis:100%}.shopping-toolbar button,.shopping-compare-card,.shopping-modal button,#productDetailPanel .detail-info>button{border:1px solid #bfe4d5;background:#edf9f3;color:#076f55;border-radius:10px;min-height:40px;padding:8px 12px;cursor:pointer}.shopping-stock-card{font-size:12px;color:#527168;margin:6px 0}.shopping-stock{font-weight:700;color:#08785d}.shopping-note{font-size:13px;line-height:1.55;color:#60776e}.shopping-compare-card{margin:8px;align-self:stretch;font-size:12px}.shopping-modal{position:fixed;inset:0;background:#102b3788;z-index:1200;display:flex;align-items:center;justify-content:center;padding:14px;box-sizing:border-box}.shopping-modal[hidden]{display:none}.shopping-sheet{background:white;border-radius:20px;padding:18px;width:min(900px,100%);max-height:90dvh;overflow:auto;box-sizing:border-box}.shopping-sheet>header{display:flex;align-items:center;justify-content:space-between;gap:10px}.shopping-sheet h2{font-size:20px}.shopping-table-wrap{overflow:auto}.shopping-table-wrap table{border-collapse:collapse;width:100%;min-width:460px}.shopping-table-wrap th,.shopping-table-wrap td{border:1px solid #dce9e1;padding:10px;text-align:left;vertical-align:top;font-size:13px;min-width:120px}.shopping-table-wrap th button{display:block;margin-top:8px;font-size:12px}.shopping-kit-form{display:grid;gap:12px}.shopping-kit-form label{display:grid;gap:5px;font-size:14px;font-weight:600}.shopping-kit-form label>div{display:grid;grid-template-columns:minmax(0,1fr) 68px;gap:8px}.shopping-kit-form input,.shopping-kit-form select{width:100%;min-width:0;box-sizing:border-box;padding:10px;border:1px solid #cfe2d8;border-radius:10px}.shopping-ack{display:flex;align-items:flex-start;gap:8px;margin:14px 0;font-size:13px;line-height:1.5}.shopping-ack[hidden]{display:none}.shopping-modal button:disabled{opacity:.5;cursor:not-allowed}.shopping-kit-result{background:#f1f9f5;padding:12px;border-radius:12px;margin-top:14px}';document.head.append(style);
 window.UzCamShopping={mount,toggle,compare:showComparison,kit:showKit};sync();
})();
