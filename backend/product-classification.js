const normalize = value => String(value || '').toUpperCase().replace(/\s+/g, ' ').trim();

export function classifyProduct(product) {
  const text = normalize([product.model, product.name].filter(Boolean).join(' '));
  const brand = normalize(product.brand);
  if (/CS-T3-ЛЕНТА|VI-MT227/.test(text)) return 'Quvvat, UPS va aksessuarlar';
  if (/^360-4M-B|^750-[48]D-P/.test(text)) return 'Kameralar';
  if (/КРОНШТ|КОРОБК|СТОЙКА|ШКАФ|ЮНИТ|ГАЙКА|ЗАГЛУШКА|КУЛЕР|ПОЛКА|ЩИТ|ХОМУТ|ИЗОЛЕНТ|ЧУПИК|ШТЕКЕР|СКОТЧ|ГОФРИРОВ|ПЕРЕХОДНИК|DS-1\d{3}ZJ|\bBRACKET\b|SOLAR PANEL|POWER PARTNE|CS-PBC|DS-X30|БЛОК ПИТАН|ГИБКИЙ ПЕРЕХОД/.test(text)) return 'Quvvat, UPS va aksessuarlar';
  if (/EXIT|ДОВОДЧИК|МАГНИТНЫЙ|МЕТАЛЛОДЕТЕКТОР|DS-K3|DS-KSD|DS-TMG|DHI-(VTO|VTH|ASI)|DOMOFON|INTERCOM|DOOR ?PHONE|ACCESS CONTROL|CS-(DP|HP|EP)\d|ПАРКОВК|ПОЛИЦЕЙСК|ЛЕЖАЧ|ЛИЖАЧ|ОГРАНИЧИТЕЛЬ|ДОРОЖНОЕ|ЗАЩИТА УГЛОВ/.test(text)) return 'Domofon va kirish nazorati';
  if (/DS-P[A-Z0-9]|ТРЕВОЖН|ОРИОН ПРО/.test(text)) return 'Signalizatsiya va yong‘in xavfsizligi';
  if (/КНОПКА/.test(text)) return 'Domofon va kirish nazorati';
  if (/DS-D|DS-VE|DS-VP|DS-\d{4}KI|DS-6908|ТЕСТЕР|\bTESTER\b|БАЛОНЧИК|ФОНАР|МЫШКА|ПУЛСОКСИМЕТР/.test(text)) return 'Elektronika';
  if (/\b(DHI-)?NVR[-\d]|\b(DH-?)?XVR[-\d]|\bDS-(71|72|76|77|86|96)\d{2}|\bHL-NVR|\bNEO-N(?:R|\d)|CS-(X5S|R5C)/.test(text)) return brand === 'DAHUA' ? 'Dahua NVR' : 'DVR/NVR';
  if (/\b(DH-|HL-)?IPC[-\d]|\bI?DS-2(CD|CE|CV|DE|DF|SE|SF|TD|XE|XS)|\bDH-SD\d|DHI-ITC|HM-TD|IDS-TCV|E-LPRC|\bNEO-(BS|NS|WS|\d)|\bTAPO C\d|\bCS-(H\d|HB\d|C\d|CB\d|E[BL]?\d|S10|LC3)|\bBABYPHONE|WIFI КАМЕРА|ZKTECO.*КАМЕРА/.test(text)) return 'Kameralar';
  if (/ФЛЕШКА|НАКОПИТЕЛЬ/.test(text)) return 'Xotira qurilmalari';
  if (/ПАТЧ ПАНЕЛ|СКС РОЗЕТКА/.test(text)) return 'Kabel va optika';
  if (/TAPO KE|TAPO (P|L|S|T|H)\d/.test(text)) return 'Aqlli uy';
  if (/(^|\s)(DHI-)?NVR\b|\bDH-?XVR\b|\bDVR\b|\bDS-76\d{2}\b|\bDS-77\d{2}\b/.test(text)) {
    return brand === 'DAHUA' ? 'Dahua NVR' : 'DVR/NVR';
  }
  if (/\bDH-IPC\b|\bIPC-[A-Z0-9]|\bDS-2CD\b|\bDS-2CE\b|\bIP CAMERA\b|\bKAMERA\b|\bCAMERA\b/.test(text)) return 'Kameralar';
  if (/\bDHI-(VTO|VTH|ASI)\b|\bDOMOFON\b|\bINTERCOM\b|\bDOOR ?PHONE\b|\bACCESS CONTROL\b/.test(text)) return 'Domofon va kirish nazorati';
  if (/\bHDD\b|\bSSD\b|\bMICRO ?SD\b|\bMEMORY CARD\b|\bSD CARD\b|\bFLASH DRIVE\b/.test(text)) return 'Xotira qurilmalari';
  if (/\bUTP\b|\bFTP\b|\bPATCH ?CORD\b|\bPIGTAIL\b|\bOPTIC\b|\bFIBER\b|\bRG[- ]?59\b|\bKABEL\b|КАБЕЛ|\bCABLE\b/.test(text)) return 'Kabel va optika';
  if (/\bCPE\b|\bANTENNA\b|\bLITEBEAM\b|\bPOWERBEAM\b|\bROCKET\b|\bSXT\b|\bLHG\b|\bROUTER\b|\bSWI?TCH\b|\bKOMMUTATOR\b|\bDH-PFS\b|\bPOE\b|\bACCESS POINT\b|\bWI-(CPE|LTE|R)\b/.test(text)) return 'Tarmoq uskunalari';
  return '';
}

export async function normalizeProductCategories(db) {
  return db.transaction(async () => {
    if (db.kind === 'postgres') await db.get('SELECT pg_advisory_xact_lock(8256304)');
    const key='catalog_classification_20261127_v2';
    if(await db.get('SELECT 1 FROM settings WHERE key=?',key))return {updated:0};
    const products = await db.all(`SELECT p.id, p.model, p.name, p.brand, p.description, c.name AS category
      FROM products p LEFT JOIN categories c ON c.id = p.category_id
      WHERE p.is_active = 1 AND p.deleted_at IS NULL`);
    const updates = products.map(product => ({ id: product.id, category: classifyProduct(product) }))
      .filter(product => product.category && product.category !== products.find(row => row.id === product.id)?.category);
    for (const category of new Set(updates.map(update => update.category))) {
      await db.run('INSERT INTO categories(name, is_active) VALUES (?, 1) ON CONFLICT(name) DO UPDATE SET is_active = 1', category);
    }
    const categories = new Map((await db.all('SELECT id, name FROM categories')).map(row => [row.name, row.id]));
    for (const update of updates) await db.run('UPDATE products SET category_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', categories.get(update.category), update.id);
    await db.run('INSERT INTO settings(key,value) VALUES (?,?)',key,JSON.stringify({at:new Date().toISOString(),moved:updates.map(p=>({id:p.id,from:products.find(row=>row.id===p.id).category,to:p.category}))}));
    await db.run("INSERT INTO audit_log(action,entity_type,entity_id,details_json) VALUES ('classify','categories',?,?)",key,JSON.stringify({updated:updates.length}));
    return { updated: updates.length };
  });
}
