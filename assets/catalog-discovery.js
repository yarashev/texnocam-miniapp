(function(root){
 'use strict';
 const definitions={resolutionMp:'Tasvir (MP)',wifi:'Wi-Fi',poe:'PoE',installation:'Joylashuv',channelCount:'Kanal soni',poePorts:'PoE portlari',diskTb:'Hajm (TB)'};
 const groups={'Kameralar':['resolutionMp','wifi','poe','installation'],'DVR/NVR':['channelCount','poePorts'],'Dahua NVR':['channelCount','poePorts'],'Xotira qurilmalari':['diskTb']};
 const value=(p,key)=>p.technical?.[key];
 function matches(p,filters={}){
  const price=Number(p.price??p.price_uzs);
  if(filters.minPrice!==undefined&&price<filters.minPrice||filters.maxPrice!==undefined&&price>filters.maxPrice)return false;
  if(filters.brand&&p.brand!==filters.brand)return false;
  for(const key of Object.keys(definitions))if(filters[key]!==undefined&&filters[key]!==''&&String(value(p,key))!==String(filters[key]))return false;
  return true;
 }
 function facets(products,category,filters={}){
  return (groups[category]||[]).map(key=>{
   const without={...filters};delete without[key];
   const counts=new Map();for(const p of products){const v=value(p,key);if(v===undefined||v===null||!matches(p,without))continue;counts.set(String(v),(counts.get(String(v))||0)+1);}
   return {key,label:definitions[key],options:[...counts].sort((a,b)=>a[0].localeCompare(b[0],undefined,{numeric:true})).map(([value,count])=>({value,count}))};
  }).filter(f=>f.options.length||filters[f.key]!==undefined);
 }
 root.UzCamDiscovery=Object.freeze({matches,facets,keys:category=>groups[category]||[],definitions});
})(globalThis);
