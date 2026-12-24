const STORAGE_KEY='catalogue-be-v1.json';
const STATUS_LABELS={hubo:'Hubo',impermo:'Impermo',brico:'Brico','quick-step':'Quick-Step',ikea:'IKEA'};
const OFFER_CACHE_LIMIT=2400;
const STARTER_PATH='/catalogue-initial.json';
const MARKET_DISCOVERY=[
  {id:'hubo-paint',category:'paint',source:'hubo'},
  {id:'hubo-parquet',category:'parquet',source:'hubo'},
  {id:'impermo-mosaic',category:'tile',source:'impermo',url:'https://www.impermo.be/fr/carrelages-muraux/mosaiques-126/'},
  {id:'impermo-tile',category:'tile',source:'impermo',url:'https://www.impermo.be/fr/carrelages-sol/carrelages-sol-en-ceramique-136/'},
  {id:'impermo-parquet',category:'parquet',source:'impermo',url:'https://www.impermo.be/fr/carrelages-sol/parquets-127/'}
];
function responseJson(value,status=200){
  return Response.json(value,{status,headers:{
    'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'
  }});
}
async function requestBody(request){
  const max=14000;
  if(Number(request.headers.get('Content-Length')||0)>max)throw Error('La sélection dépasse la taille maximale.');
  const stream=request.body?.getReader();
  if(!stream)throw Error('Requête vide.');
  const decoder=new TextDecoder();
  let length=0,body='';
  try{
    while(true){
      const {value,done}=await stream.read();
      if(done)break;
      length+=value.byteLength;
      if(length>max)throw Error('La sélection dépasse la taille maximale.');
      body+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(body+decoder.decode());
  }finally{await stream.cancel().catch(()=>{});}
}
async function starterCatalogue(env,url){
  if(env.ASSETS){
    const fromAssets=await env.ASSETS.fetch(new Request(new URL(STARTER_PATH,url)));
    if(fromAssets.ok){
      const seed=await fromAssets.json();
      return Array.isArray(seed.offers)?seed.offers:[];
    }
  }
  return typeof INITIAL_CATALOGUE!=='undefined'?INITIAL_CATALOGUE:[];
}
async function readCatalogue(bucket){
  const info=bucket?await bucket.get(STORAGE_KEY):null;
  if(!info)return {offers:[], etag:null};
  const data=await info.json();
  return {offers:Array.isArray(data.offers)?data.offers:[],etag:info.etag};
}
function mergedOffers(...groups){
  const values=new Map();
  for(const rows of groups){
    for(const row of rows){
      const key=sourceKey(row), old=values.get(key);
      if(!old||old.at<=row.at)values.set(key,row);
    }
  }
  return [...values.values()].sort((a,b)=>b.at.localeCompare(a.at)).slice(0,OFFER_CACHE_LIMIT);
}
async function writeCatalogue(bucket,offers){
  if(!offers.length)return true;
  if(!bucket)return false;
  for(let i=0;i<4;i++){
    const current=await readCatalogue(bucket);
    const data={offers:mergedOffers(current.offers,offers)};
    const onlyIf=current.etag?{etagMatches:current.etag}:{etagDoesNotMatch:'*'};
    const updated=await bucket.put(STORAGE_KEY,JSON.stringify(data),{onlyIf,httpMetadata:{contentType:'application/json'}});
    if(updated)return true;
  }
  return false;
}
function validTasks(body){
  if(!body||typeof body!=='object'||!Array.isArray(body.targets)||body.targets.length>10)
    throw Error('Sélection de références invalide.');
  return body.targets.map((task,i)=>{
    const url=typeof task?.url==='string'?task.url:'';
    const category=typeof task?.category==='string'?task.category:'';
    const sku=typeof task?.sku==='string'?task.sku.slice(0,40):'';
    const key=typeof task?.key==='string'&&/^[a-z0-9_-]{1,120}$/i.test(task.key)?task.key:String(i);
    return {key,url,category,sku};
  });
}
async function refreshOffers(body,env,url){
  const tasks=validTasks(body);
  const reader=makeReader();
  const outcomes=await Promise.all(tasks.map(async task=>{
    try{
      const merchant=merchantURL(task.url);
      if(merchant.source==='brico')throw Error('Brico n’a pas rendu sa fiche accessible à la collecte.');
      if(!CATEGORIES.has(task.category))throw Error('Rayon non pris en charge.');
      const page=await reader(merchant.url.href);
      const parsed=parseMerchant(page,merchant.url.href,task.category);
      const offers=parsed.filter(offer=>!task.sku||offer.sku===task.sku);
      if(!offers.length)throw Error('La référence a changé ou n’a pas été retrouvée.');
      const at=new Date().toISOString();
      return {key:task.key,offers:offers.map(offer=>({...offer,at}))};
    }catch(error){return {key:task.key,offers:[],message:error.message};}
  }));
  const offers=outcomes.flatMap(record=>record.offers);
  if(body.persist===false)return {outcomes,saved:true};
  let saved=false;
  try{saved=await writeCatalogue(env.CATALOGUE,offers);}catch{}
  return {outcomes,saved};
}
function huboCandidates(text,category){
  const productCategory=category==='paint'?/peinture[^/]*(?:murale|mur-et-plafond|mur-plafond)/i:
    /(?:sol-stratifie|parquet-stratifie|parquet-multicouche|parquet-massif)/i;
  const bySku=new Map();
  for(const candidate of xmlLocations(text)){
    if(!candidate.startsWith('https://www.hubo.be/fr/p/')||!productCategory.test(candidate))continue;
    try{
      const matched=merchantURL(candidate);
      bySku.set(matched.url.pathname.match(/\/(\d+)(?:\/|\.html)?$/)?.[1],{url:matched.url.href,category,source:'hubo'});
    }catch{}
  }
  return [...bySku.values()];
}
async function discoverCandidates(body,env,requestURL){
  if(!body||typeof body!=='object')throw Error('Position d’import invalide.');
  const page=Number.isInteger(body.page)&&body.page>=0&&body.page<2000?body.page:0;
  const reader=makeReader();
  const [known,seed]=await Promise.all([readCatalogue(env.CATALOGUE).catch(()=>({offers:[]})),starterCatalogue(env,requestURL).catch(()=>[])]);
  const covered=new Set([...known.offers,...seed].flatMap(row=>{
    try{const u=merchantURL(row.url).url;u.hash='';return [u.href];}catch{return [];}
  }));
  let huboText='', huboPage=-1, huboError='';
  const hubo=(async()=>{
    try{
      const index=await reader('https://www.hubo.be/sitemap/product-sitemap-index.xml','list');
      const pages=xmlLocations(index).filter(url=>/^https:\/\/www\.hubo\.be\/sitemap\/product\/product-sitemap-\d+\.xml$/.test(url));
      if(!pages.length)throw Error('Le plan du catalogue n’a pas été publié.');
      huboPage=page%pages.length;
      huboText=await reader(pages[huboPage],'list');
    }catch(error){huboError=error.message;}
  })();
  const rows=await Promise.all(MARKET_DISCOVERY.map(async group=>{
    try{
      let found;
      if(group.url)found=impermoCandidates(await reader(group.url,'list'),group.category);
      else{
        await hubo;
        if(huboError)throw Error(huboError);
        found=huboCandidates(huboText,group.category);
      }
      const novel=found.filter(row=>!covered.has(row.url));
      const count=group.url?2:3;
      return {id:group.id,source:group.source,group:group.category,count:novel.length,
        candidates:novel.slice(0,count).map(row=>({...row,source:group.source}))};
    }catch(error){return {id:group.id,source:group.source,group:group.category,candidates:[],error:error.message};}
  }));
  return {page:huboPage,groups:rows,candidates:rows.flatMap(row=>row.candidates),
    sources:Object.entries(STATUS_LABELS).map(([id,name])=>({id,name,available:id!=='brico'}))};
}
async function runApi(request,env){
  const url=new URL(request.url);
  if(url.pathname==='/api/catalogue'&&request.method==='GET'){
    const [seed,current]=await Promise.all([starterCatalogue(env,url),readCatalogue(env.CATALOGUE).catch(()=>({offers:[]}))]);
    return responseJson({offers:mergedOffers(seed,current.offers),sources:STATUS_LABELS});
  }
  if(request.method!=='POST'||!['/api/prix-recents','/api/decouverte','/api/ikea-dimensions'].includes(url.pathname))return responseJson({message:'Adresse indisponible.'},404);
  if(request.headers.get('Origin')!==url.origin||request.headers.get('X-Atelier-Plan')!=='actualisation'||
    !request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))
    return responseJson({message:'Ouvre l’atelier pour lancer cette opération.'},403);
  const body=await requestBody(request);
  if(url.pathname==='/api/ikea-dimensions'){
    const seller=merchantURL(body?.url);
    if(seller.source!=='ikea')throw Error('Choisis une référence IKEA Belgique.');
    const page=await makeReader()(seller.url.href);
    return responseJson(ikeaArticle(page,seller.url).details);
  }
  return responseJson(url.pathname==='/api/decouverte'?await discoverCandidates(body,env,url):await refreshOffers(body,env,url));
}
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(!url.pathname.startsWith('/api/')){
      if(env.ASSETS)return env.ASSETS.fetch(request);
      return new Response('Atelier Plan. Chargement de l’interface indisponible.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
    }
    try{return await runApi(request,env);}
    catch(error){return responseJson({message:error instanceof SyntaxError?'Les données reçues sont illisibles.':error.message},400);}
  }
};
export {huboCandidates,mergedOffers};
