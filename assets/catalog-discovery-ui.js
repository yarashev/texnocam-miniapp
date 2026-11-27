(()=>{
 'use strict';
 const state=window.UzCamCatalogState,engine=window.UzCamDiscovery,input=document.getElementById('search');if(!state||!engine||!input)return;
 const make=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
 const filters={},host=make('div');host.className='discovery-filters';host.setAttribute('aria-label','Mahsulot filtrlari');document.getElementById('catalog').append(host);
 let context='';
 const popup=make('div');popup.id='searchSuggestions';popup.className='discovery-suggestions';popup.hidden=true;popup.setAttribute('role','listbox');popup.setAttribute('aria-label','Qidiruv takliflari');
 input.closest('.search').append(popup);input.setAttribute('role','combobox');input.setAttribute('aria-label','Mahsulot qidirish');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-controls',popup.id);input.setAttribute('aria-expanded','false');
 const close=()=>{popup.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');active=-1;};let active=-1;
 function base(){return state.items.filter(p=>(state.activeCategory==='Barchasi'||p.cat===state.activeCategory)&&(state.activeBrand==='Barcha brendlar'||p.brand===state.activeBrand)&&(window.UzCamBrandCatalog?.matches(p)??true));}
 function ensureContext(){const next=[state.activeCategory,state.activeBrand,location.hash].join('|');if(context!==next){for(const key of Object.keys(filters))delete filters[key];context=next;}}
 const change=(key,value)=>{if(value==='')delete filters[key];else filters[key]=value;state.renderProducts();};
 function refresh(){
  ensureContext();const focusLabel=host.contains(document.activeElement)?document.activeElement.getAttribute('aria-label'):null;host.replaceChildren();
  const products=window.UzCamCatalogRanking.rankProducts(base(),{query:input.value});
  const form=make('div');form.className='discovery-fields';
  const label=make('label','Brend'),brands=make('select');brands.setAttribute('aria-label','Natijalarni brend bo‘yicha filtrlash');brands.append(new Option('Barchasi',''));
  for(const b of [...new Set(products.filter(p=>engine.matches(p,{...filters,brand:undefined})).map(p=>p.brand))].sort())brands.append(new Option(b,b));
  if(filters.brand&&![...brands.options].some(o=>o.value===filters.brand))brands.append(new Option(filters.brand,filters.brand));brands.value=filters.brand||'';brands.onchange=()=>change('brand',brands.value);label.append(brands);form.append(label);
  for(const [key,title] of [['minPrice','Narx, dan'],['maxPrice','Narx, gacha']]){const l=make('label',title),v=make('input');v.type='number';v.min='0';v.step='1000';v.inputMode='numeric';v.placeholder='So‘m';v.value=filters[key]??'';v.setAttribute('aria-label',title+' (so‘m)');v.oninput=v.onchange=()=>{if(v.value!==''&&(!Number.isFinite(Number(v.value))||Number(v.value)<0)){v.setCustomValidity('Musbat son kiriting');v.reportValidity();return;}change(key,v.value===''?'':Number(v.value));};l.append(v);form.append(l);}
  const technical=engine.facets(products,state.activeCategory,filters);
  for(const facet of technical){const l=make('label',facet.label),select=make('select');select.setAttribute('aria-label',facet.label);select.append(new Option('Barchasi',''));for(const o of facet.options){const text=window.UzCamTechnical.display(facet.key,o.value==='true'?true:o.value==='false'?false:o.value);select.append(new Option(text+' ('+o.count+')',o.value));}if(filters[facet.key]!==undefined&&![...select.options].some(o=>o.value===String(filters[facet.key])))select.append(new Option(window.UzCamTechnical.display(facet.key,filters[facet.key])+' (0)',String(filters[facet.key])));select.value=String(filters[facet.key]??'');select.onchange=()=>change(facet.key,select.value);l.append(select);form.append(l);}
  const clear=make('button','Filtrlarni tozalash');clear.type='button';clear.onclick=()=>{for(const k of Object.keys(filters))delete filters[k];document.getElementById('priceFilter').value='all';document.getElementById('priceFilter').dispatchEvent(new Event('change'));};form.append(clear);host.append(form);if(focusLabel)[...host.querySelectorAll('[aria-label]')].find(e=>e.getAttribute('aria-label')===focusLabel)?.focus();
  if(engine.keys(state.activeCategory).length&&!technical.length)host.append(make('small','Texnik filtrlar admin tekshirgan ma’lumotlar kiritilgach ko‘rinadi.'));
  if(filters.minPrice!==undefined&&filters.maxPrice!==undefined&&filters.minPrice>filters.maxPrice)host.append(make('p','Boshlang‘ich narx oxirgi narxdan katta. Narx chegaralarini tekshiring.'));
  if(!document.querySelector('#products [data-product-id]')&&Object.keys(filters).length)host.append(make('p','Filtrlarga mos mahsulot yo‘q. Filtrlarni tozalab qayta ko‘ring.'));
 }
 function showProducts(){const app=document.querySelector('.app');if(app.classList.contains('catalog-category-mode')){app.classList.remove('catalog-category-mode');app.classList.add('catalog-products-mode');document.getElementById('cats').hidden=true;document.getElementById('categoryHeading').hidden=true;document.getElementById('backToCategories').hidden=false;document.getElementById('catalogTitle').textContent='Qidiruv natijalari';}}
 function suggest(){
  if(!input.value.trim()){close();return;}showProducts();state.renderProducts();
  const found=window.UzCamCatalogRanking.rankProducts(base().filter(p=>engine.matches(p,filters)),{query:input.value,priceTier:state.priceTier});popup.replaceChildren();active=-1;
  for(const [i,p] of found.slice(0,7).entries()){
   const option=make('button');option.type='button';option.id='searchSuggestion'+i;option.setAttribute('role','option');option.setAttribute('aria-selected','false');
   if(p.image){const image=make('img');image.src=p.image;image.alt='';image.loading='lazy';image.onerror=()=>{image.hidden=true;};option.append(image);}
   const copy=make('span'),title=make('strong',p.model||p.name),price=make('small',p.brand+' · '+Number(p.price).toLocaleString('uz-UZ')+' so‘m');copy.append(title,price);option.append(copy);
   option.onmousedown=e=>e.preventDefault();option.onclick=()=>{input.value=p.model||p.name;showProducts();state.renderProducts();close();document.querySelector('#products [data-product-id="'+Number(p.id)+'"]')?.click();};popup.append(option);
  }
  if(!found.length)popup.append(make('p','Mahsulot topilmadi. Model yoki brendni boshqacha yozing.'));
  popup.hidden=false;input.setAttribute('aria-expanded','true');
 }
 input.addEventListener('input',suggest);input.addEventListener('focus',()=>{if(input.value.trim())suggest();});
 input.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!popup.hidden){e.preventDefault();e.stopPropagation();}close();return;}if(popup.hidden)return;const options=[...popup.querySelectorAll('[role="option"]')];if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(!options.length)return;active=(active+(e.key==='ArrowDown'?1:-1)+options.length)%options.length;options.forEach((o,i)=>o.setAttribute('aria-selected',String(i===active)));input.setAttribute('aria-activedescendant',options[active].id);options[active].scrollIntoView({block:'nearest'});}else if(e.key==='Enter'){e.preventDefault();if(active>=0)options[active]?.click();else{close();showProducts();state.renderProducts();}}else if(e.key==='Tab')close();});
 document.addEventListener('pointerdown',e=>{if(!input.closest('.search').contains(e.target))close();});
 document.addEventListener('click',e=>{if(e.target.closest('[data-cat],[data-brand-section],a[href="#home"],a[href="#catalog"]')){for(const key of Object.keys(filters))delete filters[key];context='';close();}},true);
 window.addEventListener('hashchange',()=>{close();refresh();});
 window.UzCamDiscoveryUI={matches(p){ensureContext();return engine.matches(p,filters);},refresh};refresh();state.renderProducts();
})();
