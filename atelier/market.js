const MARKET_NAMES={paint:'Peintures',parquet:'Parquets',tile:'Carrelages et mosaïques'};
const STORE_NAMES={hubo:'Hubo',impermo:'Impermo',brico:'Brico','quick-step':'Quick-Step'};
const REFRESH_LABEL='Démarrer l’actualisation des prix récents';
let marketGroups=new Map();
let marketSnapshot=false;
let marketSnapshotJob=null;
let marketRun=null;
let marketStatus=null;
let marketListingPage=0;

function marketOffersFrom(raw){
  if(!Array.isArray(raw))return [];
  return raw.slice(0,2000).flatMap(o=>{
    if(!o||!Object.hasOwn(STORE_NAMES,o.source)||!Object.hasOwn(MARKET_NAMES,o.category))return [];
    const url=webURL(o.url),pack=val(o.pack,0,.001,10000),price=val(o.price,null,.01,10000000);
    if(!url||!pack||price===null||!/^[a-z0-9-]{1,28}$/i.test(o.sku||''))return [];
    const merchant=new URL(url).hostname;
    if(merchant!==`www.${o.source}.be`)return [];
    return [{
      source:o.source, category:o.category, url, sku:o.sku,
      name:tidy(o.name,120), brand:tidy(o.brand,60), mpn:tidy(o.mpn,60),
      gtin:/^\d{14}$/.test(o.gtin)?o.gtin:'',
      family:tidy(o.family,60), price, pack, at:Number.isFinite(Date.parse(o.at))?new Date(o.at).toISOString():'',
      coverage:val(o.coverage,null,1,100), finish:tidy(o.finish,40), shade:tidy(o.shade,35),
      width:val(o.width,null,.01,10),length:val(o.length,null,.01,10),
      use:['floor','wall','both'].includes(o.use)?o.use:'',mosaic:o.mosaic===true,
      picture:/^https:\/\/www\.impermo\.be\/\d{3,10}-cart_default\/[\w%+-]+\.jpg$/.test(o.picture||'')?o.picture:'',
      color:colorOr(o.color),stock:['in','out','unknown'].includes(o.stock)?o.stock:'unknown'
    }];
  });
}
function marketHash(text){
  let hash=2166136261;
  for(const c of text)hash=Math.imul(hash^c.charCodeAt(0),16777619);
  return (hash>>>0).toString(36);
}
function marketRowKey(o){return o.source+'-'+o.sku;}
function marketFamilyKey(o){
  if(o.family&&o.category==='paint')return `famille-${o.family}-${o.coverage||0}`;
  if(o.gtin)return `ean-${o.gtin}-${o.pack}`;
  const norm=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
  if(norm(o.mpn)&&norm(o.brand))return `ref-${norm(o.brand)}-${norm(o.mpn)}-${o.pack}`;
  return marketRowKey(o);
}
function syncMarketGroups(offers){
  const distinct=new Map();
  for(const offer of marketOffersFrom(offers)){
    const row=marketRowKey(offer),former=distinct.get(row);
    if(!former||former.at<=offer.at)distinct.set(row,offer);
  }
  const groups=new Map();
  for(const offer of distinct.values()){
    const key=offer.category+'-'+marketFamilyKey(offer),id='materiau-be-'+marketHash(key);
    const group=groups.get(id)||{id,category:offer.category,offers:[]};
    group.offers.push(offer);
    groups.set(id,group);
  }
  marketGroups=groups;
}
function marketOffersAll(){
  return [...marketGroups.values()].flatMap(row=>row.offers);
}
function marketLook(offer){
  if(offer.category==='paint')return {color:offer.color,sample:'teinte indicative'};
  return photoFloorLook(offer)||indicativeMarketFloor(offer);
}
function indicativeMarketFloor(offer){
  const woody=offer.category==='parquet'||/imitation parquet|aspect bois/i.test(offer.name);
  const parquet=seedProducts.get('floor-qs14');
  const plain=seedProducts.get(/pierre|ardoise|anthracite/i.test(offer.name)?'floor-stone':'floor-ceramic');
  const base=woody?parquet:plain;
  const parquetLayout=offer.category==='parquet';
  return {color:offer.color,texture:parquetLayout?fullParquet:base?.texture||'',tint:true,graphic:parquetLayout?'planks':'',
    repeatX:(offer.length||(woody?1.27:.6))*(parquetLayout?3:1),
    repeatY:(offer.width||(woody?.19:.6))*(parquetLayout?16:1),sample:'texture indicative'};
}
let tileSelection;
function tileShelf(offer,filter){
  if(filter==='selection'){
    tileSelection??=new Set(JSON.parse($('catalogue-initial').textContent).offers.filter(o=>o.category==='tile').map(marketRowKey));
    return tileSelection.has(marketRowKey(offer));
  }
  if(filter==='mosaic')return offer.mosaic;
  if(filter==='wall')return ['wall','both'].includes(offer.use);
  if(filter==='floor')return ['floor','both'].includes(offer.use);
  return true;
}
function marketProduct(group){
  const first=group.offers.find(x=>x.stock==='in')||group.offers[0];
  const selection=planMarketPurchase(group.offers,first.pack,group.category);
  const best=selection?.order[0]?.offer||first;
  const look=marketLook(group.offers.find(o=>floorSamples[marketRowKey(o)])||first);
  const combined=group.offers.some(x=>x.pack!==first.pack);
  return productDefaults({
    id:group.id,kind:group.category==='paint'?'paint':'floor',marketCategory:group.category,
    marketOffers:group.offers.slice(0,30),marketGroup:group.id,
    name:combined?first.name.replace(/\s\d+(?:[,.]\d+)?\s*(?:l|ml)\b/i,''):first.name,
    article:first.gtin?first.gtin.replace(/^0/,''):first.mpn||first.sku,
    detail:[first.brand,first.finish,first.shade,first.mosaic?'Mosaïque':'',first.use==='wall'?'Mur':first.use==='floor'?'Sol':first.use==='both'?'Sol et mur':'',look.sample].filter(Boolean).join(' · '),
    ...look,pack:best.pack,price:best.price,priceBasis:'pack',quoteBasis:'pack',
    coverage:first.coverage||10,coats:2,waste:10,url:best.url,priceAt:best.at,priceLink:best.url,priceSource:'web'
  });
}
function saveMarketChoice(p){
  if(!p.marketGroup||productOf(p.id))return;
  if(project.products.length>=MAX_PRODUCTS)throw Error('Le projet a atteint la limite de produits enregistrés.');
  writeProduct(p);
}
function extractOfferMarket(p){
  return p.marketOffers?.length&&!p.marketCustomPrice?p.marketOffers:[];
}
function marketAllocation(p,needed){
  const offers=extractOfferMarket(p);
  return offers.length?planMarketPurchase(offers,needed,p.marketCategory):null;
}
function marketOptionSummary(offer){
  const unit=offer.category==='paint'?'L':'m²', size=fmt(offer.pack);
  const packLabel=offer.category==='paint'?'pot':'carton';
  const unitPrice=eur(offer.price/offer.pack);
  return `${eur(offer.price)} / ${packLabel} · ${size} ${unit} · ${unitPrice}/${unit}`;
}
function marketStockLabel(stock){
  return stock==='in'?'Disponible en ligne':stock==='out'?'Indisponible en ligne':'Stock à vérifier';
}
function marketOfferLink(offer,label='Fiche marchande'){
  return `<a href="${escapeHtml(offer.url)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
}
function marketDetail(id,back){
  const saved=productOf(id), group=marketGroups.get(id);
  if(!saved&&!group)return;
  const p=saved||marketProduct(group);
  const offers=marketOffersFrom(group?.offers||p.marketOffers).sort((a,b)=>a.price/a.pack-b.price/b.pack);
  const physical=offers.find(o=>o.width&&o.length);
  const sample=photoPatterns.includes(p.graphic)?'texture issue de la photo produit':'texture indicative';
  const info=p.kind==='paint'?`${fmt(p.coverage)} m²/L par couche · ${p.coats} couches · teinte indicative`:
    `${physical?`Format ${fmt(physical.length*100)} × ${fmt(physical.width*100)} cm · `:''}${sample}`;
  const stockClass=stock=>stock==='out'?' class="muted"':'';
  openDialog(p.name,`<div class="market-offer-heading">${materialPreview(p,offers[0])}<div><p>${escapeHtml(info)}</p>
    <p class="lead">Prix des produits hors livraison et pose.</p></div></div>
    <div class="market-table"><table><thead><tr><th>Enseigne</th><th>Prix et quantité</th><th>Stock et date</th></tr></thead><tbody>
    ${offers.map(offer=>`<tr${stockClass(offer.stock)}><td>${marketOfferLink(offer,STORE_NAMES[offer.source])}</td>
    <td>${marketOptionSummary(offer)}</td><td>${marketStockLabel(offer.stock)}${offer.at?`<small>Lu le ${formatStamp(offer.at)}</small>`:''}</td></tr>`).join('')}
    </tbody></table></div><div class="button-row">${back==='catalog'?button('Revenir au catalogue','market-return'):''}
    ${group&&(!saved||catalogContext?.choose)?button(catalogContext?.choose?'Appliquer cette finition':'Ajouter au projet',
      'market-choose',`class="primary" data-id="${id}"`):''}</div>`,'market-detail',true);
}
function chooseMarketProduct(id){
  if(!availableInCatalogue(id))return;
  const group=marketGroups.get(id);
  if(!group)return;
  const p=productOf(id)||marketProduct(group);
  const callback=catalogContext?.choose;
  if(callback){closeDialog();callback(p);}
  else if(commit(()=>saveMarketChoice(p),{lightOnly:true})){
    showToast('Référence ajoutée au projet.');
    renderCatalog(true);
  }
}
function marketCatalogue(){
  catalogContext={kinds:['paint','floor'],choose:null,filter:'market',query:'',marketCategory:'all'};
  renderCatalog(true);
}
function renderMarketCards(ctx){
  const catalogue=$('catalog-grid');
  const normalize=s=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
  const search=normalize(ctx.query).split(/\s+/).filter(Boolean);
  const allowed=ctx.tileOnly?[['tile',MARKET_NAMES.tile]]:[['all','Tous les rayons'],...Object.entries(MARKET_NAMES).filter(([k])=>ctx.kinds.includes(k==='paint'?'paint':'floor'))];
  if(!allowed.some(([k])=>k===ctx.marketCategory))ctx.marketCategory='all';
  const rows=[...marketGroups.values()].filter(g=>availableInCatalogue(g.id)&&ctx.kinds.includes(g.category==='paint'?'paint':'floor')
    &&(ctx.marketCategory==='all'||g.category===ctx.marketCategory)
    &&(g.category!=='tile'||g.offers.some(o=>tileShelf(o,ctx.tileShelf)))
    &&(g.category!=='tile'||!['floor','wall'].includes(ctx.marketUse)||g.offers.some(o=>
      ctx.marketUse==='floor'?o.use!=='wall':o.use!=='floor'))
    &&search.every(word=>g.offers.some(o=>normalize([o.name,o.brand,o.mpn,o.gtin,o.sku,STORE_NAMES[o.source]].join(' ')).includes(word))))
    .sort((a,b)=>a.offers[0].name.localeCompare(b.offers[0].name,'fr'));
  $('catalog-count').innerHTML=`<div class="market-filters">${allowed.map(([key,label])=>button(label,'market-filter',
    `data-id="${key}" aria-pressed="${ctx.marketCategory===key}"`)).join('')}</div>
    ${ctx.marketCategory==='tile'?'<div class="market-filters">'+[['all','Tous'],['selection','Sélection 40'],['floor','Sol'],...(ctx.marketUse==='floor'?[]:[['wall','Mur']]),['mosaic','Mosaïques']].map(([key,label])=>
      button(label,'market-tile-shelf',`data-id="${key}" aria-pressed="${(ctx.tileShelf||'all')===key}"`)).join('')+'</div>':''}
    <p class="lead">${rows.length?fmt(rows.length)+' références · aperçus indicatifs':'Aucune référence pour cette recherche.'}</p>`;
  const limit=ctx.marketLimit||60;
  catalogue.innerHTML=rows.slice(0,limit).map(g=>{
    const p=marketProduct(g);
    const best=g.offers.filter(o=>o.stock!=='out').sort((a,b)=>a.price/a.pack-b.price/b.pack)[0];
    const foot=best?marketOptionSummary(best):'Indisponible en ligne';
    const available=best?.at?' · '+formatStamp(best.at):'';
    const displayed=productOf(p.id);
    return `<article class="catalog-card market-card">
      ${materialPreview(p,best)}<div><small>${MARKET_NAMES[g.category]} · ${g.offers.length} offre(s)</small>
      <strong class="card-title">${escapeHtml(p.name)}</strong>
      <small>${escapeHtml(p.detail)}${g.category==='paint'?` · ${fmt(p.coverage)} m²/L`:''}</small>
      <div class="market-card-price">${foot}<small>${best?STORE_NAMES[best.source]+available:''}</small></div></div>
      <div class="button-row">${ctx.choose?button('Appliquer','market-choose',`data-id="${p.id}" class="primary"`):
        !displayed?button('Ajouter au projet','market-choose',`data-id="${p.id}"`):''}
        ${button('Voir les offres','market-detail',`data-id="${p.id}"`)}${catalogueRemoveButton(p.id,p.name,ctx)}</div></article>`;
  }).join('')+(rows.length>limit?button('Voir plus de références','market-more','class="market-more"'):'');
  if(!marketSnapshot)void loadMarketSnapshot();
}
function loadMarketSnapshot(){
  if(marketSnapshotJob)return marketSnapshotJob;
  if(marketSnapshot)return Promise.resolve();
  marketSnapshotJob=marketFetch('/api/catalogue').then(reply=>{
    syncMarketGroups([...marketOffersAll(),...(reply.offers||[])]);
    marketSnapshot=true;
    if(dialogRoute==='catalog'&&(catalogContext?.filter==='market'||catalogContext?.floorPalette))renderCatalog();
  }).catch(()=>{
    // Keep the shipped snapshot if the database cannot be reached.
    marketSnapshot=true;
  }).finally(()=>{marketSnapshotJob=null;});
  return marketSnapshotJob;
}
async function marketFetch(route,payload){
  const response=await fetch(route,{
    ...(payload?{method:'POST',headers:{'Content-Type':'application/json','X-Atelier-Plan':'actualisation'},body:JSON.stringify(payload)}:{}),
    credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(28000)
  });
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result)throw Error(result?.message||'Le catalogue en ligne est momentanément inaccessible.');
  return result;
}
function marketPriceBar(){
  const running=marketRun?.project===project.id;
  const summary=marketStatus?.project===project.id?marketStatus:null;
  return `<section class="info-card budget-review-bar">
    <strong>Prix marchands</strong><span>${running?escapeHtml(marketRun.step||'Lecture en cours…'):'Finitions et articles IKEA · Belgique'}</span>
    <div class="button-row">${button(REFRESH_LABEL,'market-refresh',`class="primary"${running?' disabled':''}`)}
    ${summary?button('Voir le récapitulatif','market-report'):''}</div>
    ${summary?`<p class="market-result" role="status">${summary.refreshed} prix vérifié(s) · ${summary.newProducts} nouvelle(s) référence(s) · ${summary.issues.length} à vérifier</p>`:''}</section>`;
}
function projectOfferFingerprint(p){
  return JSON.stringify([p.url,p.article,p.price,p.priceAt,p.pack,p.marketCustomPrice,p.marketOffers.map(o=>[o.sku,o.price,o.pack,o.at])]);
}
function legacyMaterialCategory(p){
  if(p.kind==='paint')return 'paint';
  if(p.kind==='furniture'&&ikeaProductLink(p.url))return 'ikea';
  if(p.kind!=='floor')return '';
  return p.floorType||p.marketCategory||(/carrelage|carreau|céramique|pierre|grès|faïence|mosaïque/i.test(p.name)?'tile':'parquet');
}
function knownMarketURL(url){
  if(!url)return false;
  const host=new URL(url).hostname;
  return Object.keys(STORE_NAMES).some(key=>host===`www.${key}.be`);
}
function legacyMarketTarget(p,category){
  if(category==='ikea'){const target=ikeaProductLink(p.url);return target&&{...target,category};}
  if(!knownMarketURL(p.url))return null;
  const u=new URL(p.url);
  const match=u.hash.match(/^#\/reference-(\d+)$/)||u.pathname.match(/\/(\d{4,9})(?:\/|\.html)?$/);
  const quickStep=u.hostname==='www.quick-step.be'?u.pathname.split('/').filter(Boolean).at(-1).split('_')[0].toUpperCase():'';
  return {url:p.url,category,sku:match?.[1]||quickStep};
}
function nextMarketPrice(p,offers){
  const possible=offers.filter(o=>o.stock!=='out');
  if(!possible.length)return null;
  const chosen=possible.sort((a,b)=>a.price/a.pack-b.price/b.pack)[0];
  const replacement=offers.length&&p.marketGroup?offers:p.marketOffers;
  const previous=p.price!==null&&(p.price!==chosen.price||p.priceBasis!=='pack'||Math.abs(p.pack-chosen.pack)>.001)?
    [{amount:p.price,date:p.priceAt||chosen.at,basis:p.priceBasis,pack:p.pack,url:p.priceLink,source:p.priceSource},...p.priceHistory].slice(0,12):p.priceHistory;
  return {...p,price:chosen.price,priceAt:chosen.at,priceSource:'web',priceLink:chosen.url,priceBasis:'pack',
    quoteBasis:'pack',pack:chosen.pack,priceHistory:previous,marketOffers:replacement};
}
function renderMarketReport(){
  const report=marketStatus?.project===project.id?marketStatus:null;
  if(!report)return;
  openDialog('Récapitulatif des prix',`
    <p><strong>${report.refreshed} prix vérifié(s)</strong> · ${report.newProducts} nouvelle(s) référence(s)</p>
    <p class="lead">Les montants conservent leur date de lecture. Livraison et pose hors calcul.</p>
    ${report.issues.length?`<h3>Fiches à vérifier</h3><ul class="market-issues">${report.issues.map(x=>`<li><strong>${escapeHtml(x.name)}</strong><small>${escapeHtml(x.message)}</small>
      ${x.url?priceSourceLink(x.url,'Voir la fiche'):''}</li>`).join('')}</ul>`:'<p>Toutes les références interrogées ont répondu.</p>'}
    <div class="button-row">${button('Ouvrir le catalogue belge','market-catalogue')}</div>`,'market-report',true);
}
async function refreshMarketPrices(){
  if(marketRun)return;
  const run={project:project.id,step:'Vérification des références du projet…'};
  marketRun=run;
  if(tab==='budget')renderBudget();
  await loadMarketSnapshot();
  if(project.id!==run.project){marketRun=null;return;}
  const old=marketOffersAll();
  const before=new Set(marketGroups.keys());
  const issues=[], projectTargets=new Map(), requested=new Map(), results=new Map();
  let refreshed=0, additions=0, saved=true;
  for(const {product:p} of budgetRows()){
    const category=legacyMaterialCategory(p);
    if(!category||p.existing&&category!=='ikea')continue;
    const related=p.marketGroup?marketGroups.get(p.marketGroup)?.offers||[]:[];
    const available=new Map([...p.marketOffers,...related].map(o=>[marketRowKey(o),o]));
    const targets=p.marketGroup?[...available.values()].slice(0,24).map(o=>({url:o.url,sku:o.sku,category:o.category})):
      [legacyMarketTarget(p,category)].filter(Boolean);
    if(!targets.length){
      issues.push({name:p.name,url:p.url,message:p.url?'Cette fiche est hors des enseignes prises en charge. Dernier prix conservé.':'Ajoute un lien marchand ou choisis une référence du catalogue belge.'});
      continue;
    }
    const keys=[];
    for(const entry of targets){
      const key='prix-'+marketHash(entry.url+'/'+entry.sku);
      requested.set(key,{...entry,key});keys.push(key);
    }
    projectTargets.set(p.id,{keys,snapshot:projectOfferFingerprint(p),p});
  }
  if(tab==='budget')renderBudget();
  try{
    const readBatch=async list=>{
      for(let i=0;i<list.length;i+=7){
        if(project.id!==run.project)break;
        const chunk=list.slice(i,i+7);
        try{
          const reply=await marketFetch('/api/prix-recents',{targets:chunk});
          if(!reply.saved)saved=false;
          for(const row of reply.outcomes||[])results.set(row.key,row);
        }catch(error){for(const row of chunk)results.set(row.key,{key:row.key,offers:[],message:error.message});}
      }
    };
    await readBatch([...requested.values()]);
    if(project.id!==run.project)return;
    run.step='Recherche de nouvelles références dans les rayons…';
    if(tab==='budget')renderBudget();
    try{
      const discovery=await marketFetch('/api/decouverte',{page:marketListingPage});
      marketListingPage++;
      for(const group of discovery.groups||[])if(group.error)issues.push({name:STORE_NAMES[group.source]||'Catalogue',
        message:`Rayon ${MARKET_NAMES[group.group]||''} · ${group.error}`});
      const discover=(discovery.candidates||[]).filter(o=>typeof o.url==='string').slice(0,10)
        .map(x=>({...x,key:'rayon-'+marketHash(x.url)}));
      await readBatch(discover);
      for(const row of discover){
        const outcome=results.get(row.key);
        if(outcome?.message)issues.push({name:STORE_NAMES[row.source]||'Catalogue',url:row.url,message:outcome.message});
      }
    }catch(error){issues.push({name:'Catalogue belge',message:error.message});}
    if(project.id!==run.project)return;
    const fresh=[...results.values()].flatMap(o=>o.offers||[]);
    syncMarketGroups([...old,...fresh]);marketSnapshot=true;
    additions=[...marketGroups.keys()].filter(k=>!before.has(k)).length;
    const updates=[];
    for(const [id,target] of projectTargets){
      const p=productOf(id);
      if(!p||projectOfferFingerprint(p)!==target.snapshot){
        issues.push({name:target.p.name,message:'La fiche a été modifiée pendant la lecture. Prix conservé.'});
        continue;
      }
      const attempts=target.keys.map(k=>results.get(k)).filter(Boolean);
      const ikea=legacyMaterialCategory(p)==='ikea';
      let offers=ikea?attempts.flatMap(o=>o.offers).filter(o=>o.source==='ikea'&&o.sku===ikeaProductLink(p.url)?.sku):marketOffersFrom(attempts.flatMap(o=>o.offers));
      for(const a of attempts.filter(o=>o.message)){
        issues.push({name:p.name,url:requested.get(a.key)?.url,message:a.message+' Dernier prix conservé pour cette offre.'});
      }
      if(p.marketCustomPrice){
        if(!offers.length)continue;
        issues.push({name:p.name,url:p.url,message:'Un tarif personnalisé est actif sur cette fiche.'});
        continue;
      }
      if(!p.marketGroup&&p.pack&&!offers.every(o=>Math.abs(p.pack-o.pack)<.015)){
        issues.push({name:p.name,url:p.url,message:'Le conditionnement publié diffère de la fiche du projet. Dernier prix conservé.'});
        continue;
      }
      if(p.marketGroup){
        if(!offers.some(o=>o.stock!=='out')){
          issues.push({name:p.name,url:p.url,message:'Aucun prix récent exploitable pour cette référence.'});
          continue;
        }
        // Keep a failed offer in the catalogue, but never let it win a fresh purchase computation.
        offers=offers.filter((o,i,rows)=>rows.findIndex(x=>marketRowKey(x)===marketRowKey(o))===i);
      }
      const next=ikea?nextIkeaPrice(p,offers[0]):nextMarketPrice(p,offers);
      if(next){updates.push(next);refreshed++;}
    }
    const newCustom=updates.filter(p=>!byId(project.products,p.id)).length;
    if(updates.length&&project.products.length+newCustom>MAX_PRODUCTS){
      refreshed=0;issues.push({name:'Projet',message:'Limite de fiches atteinte. Prix du projet conservés.'});
    }else if(updates.length&&!commit(()=>{for(const p of updates)writeProduct(p);},{lightOnly:true})){refreshed=0;}
    if(!saved)issues.push({name:'Catalogue en ligne',message:'Les résultats sont visibles dans cette session. La sauvegarde en ligne a échoué.'});
    marketStatus={project:run.project,refreshed,newProducts:additions,issues};
  }catch(error){
    if(project.id===run.project)marketStatus={project:run.project,refreshed:0,newProducts:0,issues:[{name:'Actualisation',message:error.message||'La collecte a échoué.'}]};
  }finally{
    marketRun=null;
    if(project.id===run.project){
      if(tab==='budget')renderBudget();
      if(dialogRoute==='catalog'&&catalogContext?.filter==='market')renderCatalog();
      if(tab==='budget'&&!modal.open)renderMarketReport();
    }
  }
}

function nextIkeaPrice(p,offer){
  if(!offer||offer.stock==='out'||!Number.isFinite(offer.price))return null;
  const previous=p.price!==null&&p.price!==offer.price?
    [{amount:p.price,date:p.priceAt||offer.at,basis:p.priceBasis,pack:p.pack,url:p.priceLink,source:p.priceSource},...p.priceHistory].slice(0,12):p.priceHistory;
  return {...p,price:offer.price,priceAt:offer.at,priceBasis:'unit',quoteBasis:'unit',priceSource:'web',
    priceLink:offer.url,priceHistory:previous};
}
