const APP_AGENT='AtelierPlan/7.10 (catalogue prive sur demande)';
const HOSTS={
  'www.hubo.be':'hubo',
  'www.impermo.be':'impermo',
  'www.brico.be':'brico',
  'www.quick-step.be':'quick-step',
  'www.ikea.com':'ikea'
};
const CATEGORIES=new Set(['paint','parquet','tile','ikea']);
const LISTS={
  'www.hubo.be':new Set(['/sitemap/product-sitemap-index.xml']),
  'www.impermo.be':new Set(['/fr/carrelages-sol/carrelages-sol-en-ceramique-136/','/fr/carrelages-sol/parquets-127/','/fr/carrelages-sol/stratifies-128/','/fr/carrelages-muraux/mosaiques-126/'])
};
const MAX_TEXT=6*1024*1024;
const fixMoney=amount=>Math.round((amount+Number.EPSILON)*100)/100;
const lookupEntity={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',eacute:'é',egrave:'è',agrave:'à',ocirc:'ô',ccedil:'ç',sup2:'²'};
function decodeText(s){
  return String(s??'').replace(/&(#x[\da-f]+|#\d+|[a-z][a-z0-9]+);/gi,(full,key)=>{
    if(key[0]!=='#')return lookupEntity[key.toLowerCase()]??full;
    const value=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));
    return value>0&&value<=0x10ffff?String.fromCodePoint(value):full;
  });
}
function flatText(s){
  return decodeText(String(s??'').replace(/<[^>]*>/g,' ')).replace(/\s+/gu,' ').trim();
}
function tagAttribute(tag,name){
  const found=tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,'i'));
  return found?decodeText(found[1]??found[2]??found[3]):'';
}
function meta(html,key){
  for(const tag of html.matchAll(/<meta\b[^>]+>/gi)){
    if([tagAttribute(tag[0],'name'),tagAttribute(tag[0],'property'),tagAttribute(tag[0],'itemprop')].includes(key))return tagAttribute(tag[0],'content');
  }
  return '';
}
function numberOf(raw){
  if(typeof raw==='number')return Number.isFinite(raw)?raw:null;
  if(typeof raw!=='string')return null;
  let s=raw.trim().replace(/[ \u00a0\u202f]/g,'');
  if(/^\d{1,3}(\.\d{3})+,\d+$/.test(s))s=s.replace(/\./g,'');
  s=s.replace(',','.');
  return /^\d{1,8}(\.\d{1,10})?$/.test(s)?Number(s):null;
}
function amountIn(value,pattern){
  const match=value?.match(pattern);
  return match?numberOf(match[1]):null;
}
function positive(value,min=.01,max=100000){
  const number=numberOf(value);
  return number!==null&&number>=min&&number<=max?number:null;
}
function nominalGTIN(input){
  const raw=String(input??'').trim();
  if(!/^(?:\d{8}|\d{12,14})$/.test(raw))return '';
  const sum=[...raw.slice(0,-1)].reverse().reduce((n,c,i)=>n+Number(c)*(i%2===0?3:1),0);
  return ((10-sum%10)%10)===Number(raw.at(-1))?raw.padStart(14,'0'):'';
}
function merchantURL(raw,type='product'){
  if(typeof raw!=='string'||raw.length>430||/[\x00-\x20]/.test(raw))throw Error('Adresse de fiche invalide.');
  const url=new URL(raw);
  if(url.protocol!=='https:'||!HOSTS[url.hostname]||url.port||url.username||url.password)throw Error('Enseigne non prise en charge.');
  const source=HOSTS[url.hostname];
  const pathname=url.pathname;
  let ok=false;
  if(type==='product'){
    ok=source==='hubo'?/^\/fr\/p\/[^/]+\/(\d{4,9})(?:\/|\.html)?$/.test(pathname):
      source==='ikea'?/^\/be\/fr\/p\/[\w%+-]+-s?\d{8}\/?$/i.test(pathname):
      source==='impermo'?/^\/fr\/carrelages-(?:sol|muraux)\/[\w%+-]+-\d+\/?$/u.test(pathname):
      source==='quick-step'?/^\/fr-be\/(?:sol-stratifie|parquet)\/[\w-]+\/[a-z][a-z0-9]+_[\w%+-]+\/?$/i.test(pathname):
      /^\/fr\/[\w%/+.-]+\/\d{6,10}\/?$/u.test(pathname);
  }else if(type==='robots')ok=pathname==='/robots.txt'||source==='quick-step'&&pathname==='/robots';
  else if(type==='list')ok=LISTS[url.hostname]?.has(pathname)||
    source==='hubo'&&/^\/sitemap\/(?:product\/)?[\w-]*(?:product|produit)[\w-]*\.xml$/i.test(pathname);
  if(!ok||pathname.includes('%2f')||pathname.includes('..'))throw Error('Adresse hors du catalogue pris en charge.');
  url.search='';
  if(source==='impermo'){
    if(type==='product'&&url.hash&&!/^#\/reference-\d{5,9}$/.test(url.hash))throw Error('Variante Impermo invalide.');
  }else url.hash='';
  return {url,source};
}
function tagBlock(page,ref){
  const next=page.match(new RegExp(`(?:^|[;>])\\s*(?:var|let|const)\\s+${ref}\\s*=\\s*(\\{[\\s\\S]*?\\})\\s*;`));
  if(!next)return null;
  try{return JSON.parse(next[1]);}catch{return null;}
}
function schemaProducts(markup){
  const products=[];
  const walk=(o,depth=0)=>{
    if(!o||depth>5||products.length>100)return;
    if(Array.isArray(o)){for(const p of o.slice(0,200))walk(p,depth+1);return;}
    if(typeof o!=='object')return;
    if([o['@type']].flat().some(x=>String(x).split('/').at(-1)==='Product'))products.push(o);
    for(const key of ['@graph','mainEntity','hasVariant'])walk(o[key],depth+1);
  };
  for(const script of markup.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)){
    if(tagAttribute(script[1],'type').toLowerCase()!=='application/ld+json')continue;
    try{walk(JSON.parse(script[2]));}catch{}
  }
  return products;
}
function readOffer(product){
  const offers=[product?.offers].flat().filter(o=>o&&String(o['@type']||'Offer').split('/').at(-1)==='Offer'&&String(o.priceCurrency||'').toUpperCase()==='EUR');
  const normalized=offers.map(o=>({price:positive(o.price,0.01,10000000),stock:commercialStock(o.availability)})).filter(o=>o.price!==null);
  if(!normalized.length||normalized.some(o=>o.price!==normalized[0].price||o.stock!==normalized[0].stock))return null;
  return normalized[0];
}
function commercialStock(stock){
  const clean=String(stock||'').split('/').at(-1).toLowerCase();
  if(clean==='instock')return 'in';
  if(['outofstock','soldout','discontinued'].includes(clean))return 'out';
  return 'unknown';
}
function colorByName(name,category){
  const match=name.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
  if(/graphite|anthracite|noir|charbon|ardoise/.test(match))return '#484849';
  if(/vanille|sable|beige|taupe|chanvre/.test(match))return '#dccbb0';
  if(/blanc|white|calcaire|marbre/.test(match))return /pur|9016|traffic/.test(match)?'#f2f1e9':'#ece9e1';
  if(/vert|olive|sauge/.test(match))return '#929d7d';
  if(/bleu|blue/.test(match))return '#8194a3';
  if(/gris|brume|grey|beton/.test(match))return '#b9b9b4';
  if(/terre|terracotta/.test(match))return '#b57760';
  return category==='parquet'||/aspect bois|imitation parquet/.test(match)?'#b89469':'#d7cdbf';
}
function oneSKU(markup,sku){
  const rows=schemaProducts(markup).filter(p=>String(p.sku).trim()===sku&&p.name);
  if(rows.length!==1)throw Error('La référence exacte n’a pas été confirmée.');
  return rows[0];
}
function coverageFromText(s){
  const last=flatText(s).match(/rendement par (?:litre|l)\s*[:≈±+\-]*\s*([0-9]+(?:[,.][0-9]+)?)\s*m(?:²|2)/i);
  return last?positive(last[1],1,100):null;
}
function paintVolume(title){
  const result=title.match(/(?:^|[^\d+])([0-9]+(?:[,.][0-9]+)?)\s*(ml|litres?|l)\b/i);
  if(!result||/\d\s*\+\s*\d\s*(?:l|litres?)\b/i.test(title))return null;
  const amount=positive(result[1]);
  return !amount?null:(result[2].toLowerCase()==='ml'?amount/1000:amount);
}
function surfacePack(markup,title){
  return positive(amountIn(flatText(markup),/rendement par emballage\s*([0-9]+(?:[,.][0-9]+)?)\s*m(?:²|2)/i),.05,100)||
    positive(amountIn(title,/([0-9]+(?:[,.][0-9]+)?)\s*m(?:²|2)/i),.05,100);
}
function paintInfo(title){
  const shade=title.match(/\bRAL[ -]?(\d{4})\b/i);
  return {
    finish:/extra.?mat|très mat/i.test(title)?'Extra mat':/satin/i.test(title)?'Satiné':/\bmat(?:te)?\b/i.test(title)?'Mat':'',
    shade:shade?'RAL '+shade[1]:/pure white/i.test(title)?'Pure White':/traffic white/i.test(title)?'Traffic White':''
  };
}
const PAINT_FAMILIES={
  '5412271259868':'levis-expert-mur-mat-blanc',
  '5412271259875':'levis-expert-mur-mat-blanc'
};
function hubOffer(markup,url,wanted){
  const sku=url.pathname.match(/\/(\d+)(?:\/|\.html)?$/)?.[1];
  const product=oneSKU(markup,sku);
  const title=flatText(product.name);
  const key=String(product.category||'').toLowerCase();
  const cat=key==='muur-en-plafondverf'?'paint':/laminaat|parket/.test(key)?'parquet':/vloer.*tegel|kerami.*tegel/.test(key)?'tile':'';
  if(!cat||cat!==wanted)throw Error('Cette fiche ne correspond pas au rayon demandé.');
  const coverage=cat==='paint'?coverageFromText(markup):null;
  const pack=cat==='paint'?paintVolume(title):surfacePack(markup,title);
  if(!pack||cat==='paint'&&!coverage)throw Error('Conditionnement ou rendement non confirmé.');
  const offer=readOffer(product);
  if(!offer)throw Error('Prix en euros absent ou ambigu.');
  const gtin=nominalGTIN(product.gtin13||product.gtin||product.gtin14);
  const appearance=cat==='paint'?paintInfo(title):{};
  return [{
    source:'hubo',url:url.href,sku,gtin,mpn:String(product.mpn||''),brand:flatText(product.brand?.name||product.brand||''),
    category:cat,name:title,pack,coverage,price:fixMoney(offer.price),stock:offer.stock,
    family:PAINT_FAMILIES[gtin.slice(1)]||'',...appearance,color:colorByName(title,cat)
  }];
}
function impermoOffers(markup,url,cat){
  if(!['tile','parquet'].includes(cat))throw Error('Ce site ne fournit pas cette catégorie.');
  const rows=tagBlock(markup,'combinations');
  const chosen=url.hash.match(/^#\/reference-(\d+)$/)?.[1];
  if(!rows)throw Error('Les variantes ne sont pas publiées sous une forme exploitable.');
  const result=[];
  for(const variant of Object.values(rows).slice(0,35)){
    const sku=String(variant?.reference||'');
    if(!/^\d{5,9}$/.test(sku)||chosen&&chosen!==sku||String(variant.sales_unit)!=='1'||variant.is_plint)continue;
    const name=flatText(variant.name);
    const catFromName=/carrelage|céramique|carreau|grès|dalle|mosaïque/i.test(name)?'tile':/parquet|stratifié/i.test(name)?'parquet':'';
    if(catFromName!==cat)continue;
    const description=flatText(variant.description);
    const wallOnly=url.pathname.includes('/carrelages-muraux/')||/^.{0,55}carrelage (?:céramique )?mural/i.test(description);
    const both=/sol (?:et|ou|&|\/) mur/i.test(name)||/sol et (?:au |sur le |les )?mur/i.test(description);
    const use=both?'both':wallOnly?'wall':'floor';
    const mosaic=/mosaïque|sur filet|galets/i.test(name);
    const pack=positive(variant.area_per_box,.05,100),price=positive(variant.price_per_box,.01,10000000);
    const perM2=positive(variant.price,.01,10000000);
    if(!pack||!price||!perM2||Math.abs(pack*perM2-price)>.04)continue;
    const w=positive(variant.width,1,1000),d=positive(variant.length,1,1000);
    const leaf=new URL(url);
    leaf.hash='/reference-'+sku;
    const finish=flatText(variant.surface);
    const imageId=String(variant.id_image_color||variant.id_image||'');
    const slug=url.pathname.split('/').filter(Boolean).at(-1)?.replace(/-\d+$/,'');
    const picture=/^\d{3,10}$/.test(imageId)&&slug?'https://www.impermo.be/'+imageId+'-cart_default/'+slug+'.jpg':'';
    result.push({
      source:'impermo',url:leaf.href,sku,category:cat,name,brand:'',mpn:flatText(variant.origart),gtin:'',family:'',
      pack:Number(pack.toFixed(5)),coverage:null,price:fixMoney(price),stock:'unknown',color:colorByName(name,cat),
      use:cat==='tile'?use:'',mosaic,picture,width:w?Math.round(w*10)/1000:null,length:d?Math.round(d*10)/1000:null,finish:finish==='Glanzend'?'Brillant':finish
    });
  }
  if(!result.length)throw Error('Prix au carton ou variante non confirmés.');
  return result;
}
function quickStepOffer(markup,url,cat){
  if(cat!=='parquet')throw Error('Cette fiche est un sol Quick-Step.');
  const sku=url.pathname.split('/').filter(Boolean).at(-1).split('_')[0].toUpperCase();
  const product=oneSKU(markup,sku),offer=readOffer(product);
  const input=markup.match(/<input\b[^>]*data-webid=["']quantity-input["'][^>]*>/i);
  const priceTag=markup.match(/<span\b[^>]*data-webid=["']product-price["'][^>]*>[\s\S]{0,300}?<\/span>/i);
  const pack=input?positive(tagAttribute(input[0],'data-packed-size'),.1,100):null;
  const priceText=flatText(priceTag?.[0]||'');
  const perM2=amountIn(priceText,/([\d.,]+)\s*€\s*\/\s*m(?:²|2)/);
  if(!offer||!pack||perM2===null||Math.abs(perM2-offer.price)>.001)throw Error('Prix ou surface du paquet Quick-Step non confirmés.');
  const row=label=>{
    const value=flatText(markup.match(new RegExp(`<td[^>]*data-webid=["']pdp-spec-row-name["'][^>]*>${label}[\\s\\S]*?<\\/tr>`,'i'))?.[0]||'');
    const mm=amountIn(value,/([\d.,]+)\s*mm\b/i);
    return mm?mm/1000:null;
  };
  return [{
    source:'quick-step',url:url.href,sku,gtin:nominalGTIN(product.gtin13||product.gtin),mpn:sku,brand:'Quick-Step',
    category:cat,name:'Quick-Step '+sku+' · '+flatText(product.name),pack,coverage:null,
    price:fixMoney(perM2*pack),stock:offer.stock,family:'',color:colorByName(product.name,cat),
    width:row('Largeur'),length:row('Longueur')
  }];
}
function ikeaArticle(markup,url){
  const sku=url.pathname.match(/-(s?\d{8})\/?$/i)?.[1]?.toLowerCase();
  const digits=value=>String(value||'').replace(/[^0-9]/g,'');
  const row=schemaProducts(markup).find(product=>digits(product.sku||product.mpn)===digits(sku));
  if(!row||!row.name)throw Error('La référence IKEA Belgique n’a pas été confirmée.');
  const size=value=>{
    const cm=amountIn(String(value||''),/^([\d.,]+)\s*cm$/i);
    return cm?cm/100:null;
  };
  return {details:{sku,name:flatText(row.name),department:flatText(row.category),shade:flatText(row.color),
    width:size(row.width),depth:size(row.depth),height:size(row.height)},offer:readOffer(row)};
}
function ikeaOffer(markup,url){
  const {details,offer}=ikeaArticle(markup,url);
  if(!offer)throw Error('Prix IKEA Belgique en euros absent.');
  return [{...details,source:'ikea',category:'ikea',url:url.href,brand:'IKEA',
    stock:offer.stock,price:fixMoney(offer.price),pack:1}];
}
function parseMerchant(markup,raw,cat){
  const {url,source}=merchantURL(raw);
  if(!CATEGORIES.has(cat))throw Error('Rayon non pris en charge.');
  if(source==='hubo')return hubOffer(markup,url,cat);
  if(source==='impermo')return impermoOffers(markup,url,cat);
  if(source==='quick-step')return quickStepOffer(markup,url,cat);
  if(source==='ikea'&&cat==='ikea')return ikeaOffer(markup,url);
  throw Error('Aucun flux de lecture Brico n’est disponible pour l’instant.');
}
function robotsRules(body){
  const groups=[];
  let group={agents:[],rules:[]},hasAction=false;
  for(const line of body.split(/\r?\n/)){
    const m=line.replace(/#.*$/,'').match(/^\s*(user-agent|allow|disallow)\s*:\s*(.*?)\s*$/i);
    if(!m)continue;
    const key=m[1].toLowerCase(), value=m[2];
    if(key==='user-agent'){
      if(hasAction){groups.push(group);group={agents:[],rules:[]};hasAction=false;}
      group.agents.push(value.toLowerCase());
    }else if(group.agents.length){
      hasAction=true;
      if(value)group.rules.push({allow:key==='allow',pattern:value});
    }
  }
  if(group.agents.length)groups.push(group);
  const targeted=groups.filter(g=>g.agents.some(agent=>agent&&agent!=='*'&&APP_AGENT.toLowerCase().includes(agent)));
  return (targeted.length?targeted:groups.filter(g=>g.agents.includes('*'))).flatMap(g=>g.rules);
}
function robotsAllows(rules,path){
  let longest=0, allowed=true;
  for(const {allow,pattern} of rules){
    const anchored=pattern.endsWith('$');
    const base=anchored?pattern.slice(0,-1):pattern;
    const escaped=base.split('*').map(part=>part.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('.*');
    if(!new RegExp('^'+escaped+(anchored?'$':'')).test(path))continue;
    const length=base.replace(/\*/g,'').length;
    if(length>longest||length===longest&&allow){longest=length;allowed=allow;}
  }
  return allowed;
}
function makeReader(network=fetch){
  const robots=new Map(), slots=new Map(), pages=new Map();
  async function getText(address,type='product'){
    const {url}=merchantURL(address,type);
    const fetchURL=new URL(url);fetchURL.hash='';
    if(!pages.has(fetchURL.href))pages.set(fetchURL.href,read(fetchURL,type));
    return pages.get(fetchURL.href);
  }
  async function read(url,type){
    for(let i=0;i<3;i++){
      if(type!=='robots'){
        const rules=await readRobots(url.origin);
        if(!robotsAllows(rules,url.pathname))throw Error('Lecture indisponible sur cette page.');
      }
      const when=Math.max(Date.now(),slots.get(url.host)||0);
      slots.set(url.host,when+1100);
      if(when>Date.now())await new Promise(r=>setTimeout(r,when-Date.now()));
      let res;
      try{
        res=await network(url.href,{redirect:'manual',signal:AbortSignal.timeout(8500),headers:{
          'User-Agent':APP_AGENT,'Accept':'text/html,application/xhtml+xml,application/xml,text/plain;q=0.9,*/*;q=0.2','Accept-Language':'fr-BE,fr;q=0.8'
        }});
      }catch{throw Error('La fiche marchande n’a pas répondu dans le délai.');}
      if([301,302,303,307,308].includes(res.status)){
        const location=res.headers.get('Location');
        if(!location)throw Error('La fiche a été déplacée.');
        const next=merchantURL(new URL(location,url).href,type).url;
        if(next.hostname!==url.hostname)throw Error('La fiche mène vers un autre site.');
        url=next;
        continue;
      }
      if(type==='robots'&&res.status===404)return '';
      if(!res.ok)throw Error(res.status===429?'Le marchand limite temporairement les lectures.':`Le marchand a répondu HTTP ${res.status}.`);
      const length=Number(res.headers.get('Content-Length'));
      if(length>MAX_TEXT)throw Error('La réponse est trop volumineuse.');
      const reader=res.body?.getReader();
      if(!reader)throw Error('La page est vide.');
      const decoder=new TextDecoder();
      let size=0,text='';
      try{
        while(true){
          const {value,done}=await reader.read();
          if(done)break;
          size+=value.byteLength;
          if(size>MAX_TEXT)throw Error('La réponse est trop volumineuse.');
          text+=decoder.decode(value,{stream:true});
        }
        return text+decoder.decode();
      }finally{await reader.cancel().catch(()=>{});}
    }
    throw Error('Trop de redirections sur la fiche.');
  }
  function readRobots(origin){
    if(!robots.has(origin))robots.set(origin,getText(origin+'/robots.txt','robots').then(robotsRules));
    return robots.get(origin);
  }
  return getText;
}
function xmlLocations(s){
  return [...s.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)].slice(0,17000).map(m=>decodeText(m[1].trim()));
}
function impermoCandidates(markup,cat){
  const found=[];
  for(const tag of markup.matchAll(/<a\b[^>]*>/gi)){
    const href=tagAttribute(tag[0],'href');
    if(!/^https:\/\/www\.impermo\.be\/fr\/carrelages-(?:sol|muraux)\/.*#\/reference-\d+$/.test(href))continue;
    const url=new URL(href);
    url.hash='';
    found.push({url:url.href,category:cat});
  }
  return found.filter((row,i)=>found.findIndex(x=>x.url===row.url)===i);
}
function sourceKey(row){return row.source+'-'+row.sku;}
export {parseMerchant,merchantURL,makeReader,robotsRules,robotsAllows,xmlLocations,impermoCandidates,sourceKey};
