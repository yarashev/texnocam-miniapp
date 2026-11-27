(function(root){
  'use strict';
  const fields={
    deviceType:{label:'Qurilma turi',values:{camera:'Kamera',recorder:'DVR/NVR',switch:'PoE switch',storage:'Xotira',cable:'Kabel',accessory:'Boshqa'}},
    installation:{label:'Joylashuv',values:{indoor:'Ichki',outdoor:'Tashqi',both:'Ichki va tashqi'}},
    technology:{label:'Tizim turi',values:{ip:'IP',analog:'Analog',standalone:'Mustaqil Wi-Fi kamera'}},
    resolutionMp:{label:'Tasvir (MP)',max:64},nightVision:{label:'Tungi tasvir',values:{ir:'Infraqizil',color:'Rangli',hybrid:'Gibrid'}},
    microphone:{label:'Mikrofon',boolean:true},wifi:{label:'Wi-Fi',boolean:true},poe:{label:'PoE',boolean:true},onvif:{label:'ONVIF',boolean:true},
    powerWatts:{label:'Kamera quvvati (W)',max:500},channelCount:{label:'DVR/NVR kanallari',max:256,integer:true},maxResolutionMp:{label:'DVR/NVR eng katta MP',max:64},
    poePorts:{label:'PoE portlari',max:256,integer:true},poeBudgetWatts:{label:'PoE quvvat zaxirasi (W)',max:10000},
    sataBays:{label:'HDD joylari',max:32,integer:true},maxDiskTb:{label:'Bitta HDD uchun eng katta TB',max:100},diskTb:{label:'Xotira hajmi (TB)',max:100},
    storageType:{label:'Xotira turi',values:{hdd:'HDD',microsd:'microSD'}},cableType:{label:'Kabel turi',values:{cat5e:'CAT5e',cat6:'CAT6',coax:'Koaksial',power:'Quvvat'}}
  };
  function normalize(input={}){
    if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Texnik ma’lumot formati noto‘g‘ri');
    const out={};for(const [key,value] of Object.entries(input)){
      const rule=fields[key];if(!rule)throw Error('Noma’lum texnik maydon');
      if(value===null||value==='')continue;
      if(rule.values){if(!Object.hasOwn(rule.values,value))throw Error(rule.label+' qiymatini tanlang');out[key]=value;}
      else if(rule.boolean){if(typeof value!=='boolean')throw Error(rule.label+' qiymatini belgilang');out[key]=value;}
      else{const number=Number(value);if(!Number.isFinite(number)||number<=0||number>rule.max||rule.integer&&!Number.isInteger(number))throw Error(rule.label+' qiymatini tekshiring');out[key]=number;}
    }return out;
  }
  const display=(key,value)=>value===undefined||value===null?'Kiritilmagan':fields[key]?.values?.[value]||(typeof value==='boolean'?(value?'Bor':'Yo‘q'):String(value));
  function validateKit(lines){
    const cameras=lines.filter(line=>line.technical?.deviceType==='camera'),recorders=lines.filter(line=>line.technical?.deviceType==='recorder'),switches=lines.filter(line=>line.technical?.deviceType==='switch'),disks=lines.filter(line=>line.technical?.deviceType==='storage'),cables=lines.filter(line=>line.technical?.deviceType==='cable');
    const errors=[],unknown=[];const requireField=(p,key)=>{if(p.technical[key]===undefined){unknown.push((p.model||p.name)+': '+fields[key].label+' kiritilmagan');return false}return true};
    if(!cameras.length)errors.push('Kamida bitta kamera tanlang');
    if(lines.some(line=>!line.technical?.deviceType))unknown.push('Ayrim mahsulotlarning qurilma turi kiritilmagan');
    const total=cameras.reduce((sum,p)=>sum+p.quantity,0);
    if(recorders.length>1||recorders.some(p=>p.quantity!==1))errors.push('Bitta DVR/NVR tanlang');
    const recorder=recorders[0];
    if(!recorder&&cameras.some(p=>p.technical.technology!=='standalone'))unknown.push('Yozuv qurilmasi tanlanmagan');
    for(const camera of cameras){if(camera.technical.technology==='ip'){requireField(camera,'poe');requireField(camera,'wifi');if(camera.technical.poe===false)unknown.push(camera.model+': alohida quvvat adapterini tekshiring');}if(camera.technical.technology==='analog')unknown.push(camera.model+': analog signal formatini usta tekshirishi kerak');}
    if(recorder){
      if(requireField(recorder,'channelCount')&&recorder.technical.channelCount<total)errors.push('DVR/NVR kanal soni kameralar soniga yetmaydi');
      for(const camera of cameras){
        if(requireField(camera,'technology')&&requireField(recorder,'technology')&&camera.technical.technology!==recorder.technical.technology)errors.push(camera.model+': tizim turi DVR/NVR bilan mos emas');
        if(requireField(camera,'resolutionMp')&&requireField(recorder,'maxResolutionMp')&&camera.technical.resolutionMp>recorder.technical.maxResolutionMp)errors.push(camera.model+': tasvir o‘lchami DVR/NVR chegarasidan katta');
        if(camera.technical.technology==='ip'&&!(camera.technical.onvif===true&&recorder.technical.onvif===true))unknown.push(camera.model+': yozuv protokoli bo‘yicha moslikni usta tekshirishi kerak');
      }
    }
    const poeCameras=cameras.filter(p=>p.technical.poe===true),poeCount=poeCameras.reduce((n,p)=>n+p.quantity,0),sources=[...recorders,...switches];
    if(poeCount){
      const ports=sources.reduce((n,p)=>n+(p.technical.poePorts||0)*p.quantity,0);if(ports<poeCount)errors.push('PoE portlari tanlangan PoE kameralar uchun yetarli emas');
      const knownPower=poeCameras.every(p=>requireField(p,'powerWatts')),knownBudget=sources.filter(p=>p.technical.poePorts).every(p=>requireField(p,'poeBudgetWatts'));
      if(knownPower&&knownBudget&&poeCameras.reduce((n,p)=>n+p.technical.powerWatts*p.quantity,0)>sources.reduce((n,p)=>n+(p.technical.poeBudgetWatts||0)*p.quantity,0))errors.push('Kameralar uchun PoE quvvat zaxirasi yetarli emas');
    }
    if(cameras.some(p=>p.technical.technology==='ip'&&p.technical.wifi!==true)&&!cables.some(p=>['cat5e','cat6'].includes(p.technical.cableType)))unknown.push('IP kameralar uchun tarmoq kabeli tanlanmagan');
    if(cameras.some(p=>p.technical.technology==='analog')&&!cables.some(p=>p.technical.cableType==='coax'))unknown.push('Analog kameralar uchun koaksial kabel tanlanmagan');
    if(recorder){const hdds=disks.filter(p=>p.technical.storageType==='hdd');if(!hdds.length)unknown.push('DVR/NVR uchun HDD tanlanmagan');
      if(hdds.length&&requireField(recorder,'sataBays')&&hdds.reduce((n,p)=>n+p.quantity,0)>recorder.technical.sataBays)errors.push('HDD soni DVR/NVR joylaridan ko‘p');
      for(const disk of hdds)if(requireField(disk,'diskTb')&&requireField(recorder,'maxDiskTb')&&disk.technical.diskTb>recorder.technical.maxDiskTb)errors.push(disk.model+': HDD hajmi DVR/NVR chegarasidan katta');
    }
    for(const camera of cameras)if(camera.technical.technology==='standalone')unknown.push(camera.model+': microSD yoki bulut yozuvi alohida tekshirilsin');
    return {status:errors.length?'incompatible':unknown.length?'review':'compatible',errors:[...new Set(errors)],unknown:[...new Set(unknown)],cameraCount:total};
  }
  root.UzCamTechnical={fields,normalize,display,validateKit};
})(globalThis);
