const IKEA_ORIGIN='https://www.ikea.com/be/fr/';
let ikeaIndexCache=null;
const ikeaLabels={
  seating:'Assises',storage:'Rangements',tables:'Tables et bureaux',beds:'Lits et literie',
  lights:'Luminaires',textiles:'Textiles',kitchen:'Cuisine et bain',other:'Autres articles'
};
const ikeaKnownRows=new Map(JSON.parse($('ikea-known-data').textContent).map(row=>[row.sku,row]));
const ikeaModelRows=new Map(JSON.parse($('ikea-model-data').textContent).map(row=>[row.sku,row]));
function ikeaDepartment(name){
  if(/lamp|applique|luminaire|plafonnier|ampoule|suspension/i.test(name))return 'lights';
  if(/(?:^|\W)(?:lit|matelas|sommier|literie)(?:\W|$)/i.test(name))return 'beds';
  if(/chaise|fauteuil|tabouret|canap|siège|pouf|banc|banquette/i.test(name))return 'seating';
  if(/armoire|penderie|commode|biblioth|étag|etag|rangement|vitrine|caisson|coffre|buffet/i.test(name))return 'storage';
  if(/\btable\b|bureau|console/i.test(name))return 'tables';
  if(/tapis|rideau|plaid|housse|couette|oreiller|serviette|tissu/i.test(name))return 'textiles';
  if(/evier|cuisine|douche|vaisselle|mitigeur|lavabo|bain|assiette|casserole/i.test(name))return 'kitchen';
  return 'other';
}
function ikeaIndex(){
  if(ikeaIndexCache)return ikeaIndexCache;
  const indexed=JSON.parse($('ikea-index-data').textContent);
  ikeaIndexCache=new Map(indexed.map(([sku,slug,image])=>{
    const model=ikeaModelRows.get(sku);
    const known=ikeaKnownRows.get(sku);
    const checked=model?{...known,...model}:known;
    const title=checked?.name||slug.replaceAll('-',' ').replace(/^\S+/,part=>part.toUpperCase());
    const row={sku,slug,image,title,checked,model,department:ikeaDepartment(title),
      search:(title+' '+slug+' '+sku).normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase(),
      url:IKEA_ORIGIN+'p/'+slug+'-'+sku+'/'};
    return [sku,row];
  }));
  return ikeaIndexCache;
}
function ikeaThumb(image){
  return /^[\w%-]+\.jpg$/.test(image||'')?IKEA_ORIGIN+'images/products/'+image+'?f=s':'';
}
function ikeaEntry(row){
  const saved=productOf('ikea-be-'+row.sku);
  const model=row.model?'ikea-'+row.model.family:'';
  if(saved&&model&&['','box'].includes(saved.model)){
    const oldDimensions=ikeaKnownRows.get(row.sku);
    const sizes={width:.8,depth:.45,height:.8};
    for(const key of Object.keys(sizes)){
      sizes[key]=saved[key]===(oldDimensions?.[key]??sizes[key])?row.model[key]:saved[key];
    }
    return {...saved,...sizes,model,detail:saved.detail.replace(/Dimensions à vérifier · aperçu 3D indicatif|Dimensions IKEA · aperçu 3D indicatif/,'Modèle 3D · dimensions IKEA')};
  }
  if(saved)return saved;
  const data=row.checked||row.details;
  const shade=(data?.shade||row.title||row.slug).toLowerCase();
  const color=/noir|anthracite/.test(shade)?'#343434':/blanc/.test(shade)?'#eeeae0':/gris/.test(shade)?'#8d9090':
    /bleu/.test(shade)?'#647b94':/vert/.test(shade)?'#6b7b65':/rouge|bordeaux/.test(shade)?'#934c42':
    /jaune/.test(shade)?'#b79448':/pin|bouleau|frêne/.test(shade)?'#d5b48a':/beige|chene|chêne/.test(shade)?'#ba9a73':'#a19182';
  const shape={seating:/canap/i.test(row.title)?'sofa':/fauteuil/i.test(row.title)?'arm':'chair',
    tables:'table',beds:'bed',storage:'storage',lights:'lamp',textiles:/tapis/i.test(row.title)?'rug':'box'}[row.department]||'box';
  return productDefaults({
    kind:'furniture',id:'ikea-be-'+row.sku,article:row.sku,name:data?.name||row.title,
    detail:[data?.department||ikeaLabels[row.department],model?'Modèle 3D · dimensions IKEA':
      data?.width&&data?.height&&data?.depth?'Dimensions IKEA · forme générique':'Dimensions à vérifier · forme générique'].join(' · '),
    shape,model:model||(['sofa','arm','chair','bed','table','lamp','storage','rug'].includes(shape)?'':'box'),
    width:data?.width,depth:data?.depth,height:data?.height,color,
    image:ikeaThumb(row.image),url:row.url,price:row.checked?.price??null,priceAt:row.checked?.at||'',
    priceLink:row.checked?row.url:'',priceSource:row.checked?'web':'manual',quoteBasis:'unit',priceBasis:'unit'
  });
}
function renderIkeaCatalog(ctx){
  const filter=ctx.ikeaDepartment||'all';
  const showModels=ctx.ikeaView!=='all';
  const query=ctx.query.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
  const words=query.replace(/(\d{3})[.\s](\d{3})[.\s](\d{2})/g,'$1$2$3').split(/\s+/).filter(Boolean);
  const rows=[...ikeaIndex().values()].filter(row=>availableInCatalogue('ikea-be-'+row.sku,null)&&(!showModels||row.model)&&
    (filter==='all'||filter===row.department)&&words.every(w=>row.search.includes(w)));
  if(showModels)rows.sort((a,b)=>a.title.localeCompare(b.title,'fr'));
  const departments=showModels?Object.entries(ikeaLabels).filter(([id])=>
    [...ikeaModelRows.keys()].some(sku=>ikeaIndex().get(sku)?.department===id)):Object.entries(ikeaLabels);
  const limit=ctx.ikeaLimit||36;
  $('catalog-count').innerHTML=`<div class="market-filters">${[['models','Modèles 3D'],['all','Toutes les références']].map(([key,label])=>
    button(label,'ikea-view',`data-id="${key}" aria-pressed="${showModels===(key==='models')}"`)).join('')}</div>
    <div class="market-filters">${[['all','Tous les rayons'],...departments].map(([key,label])=>
    button(label,'ikea-filter',`data-id="${key}" aria-pressed="${filter===key}"`)).join('')}</div>
    <p class="lead">${rows.length?`${fmt(rows.length)} ${showModels?'modèles 3D à placer':'références IKEA Belgique'}`:'Aucun résultat.'}</p>`;
  $('catalog-grid').innerHTML=rows.slice(0,limit).map(row=>{
    const p=ikeaEntry(row);
    const current=productOf(p.id);
    return `<article class="catalog-card furniture">${furnitureThumb(showModels?{...p,image:''}:p,true)}<div>
      <strong class="card-title">${escapeHtml(p.name)}</strong><small>${escapeHtml(row.sku)} · ${escapeHtml(ikeaLabels[row.department])}</small>
      <small>${row.model?`${[p.width,p.depth,p.height].map(n=>fmt(cm(n))).join(' × ')} cm · modèle 3D`:'Forme générique'}</small>
      <small>${p.price===null?'Prix à actualiser':eur(p.price)+(p.priceAt?' · '+formatStamp(p.priceAt):'')}</small></div>
      <div class="button-row">${button(ctx.choose?(row.model?'Placer en 3D':'Utiliser cet article'):current?'Déjà dans le projet':'Ajouter au projet',
      'ikea-choose',`data-id="${row.sku}" ${current&&!ctx.choose?'disabled':''}`)}
      ${!ctx.choose?button(row.model?'Placer en 3D':'Placer','ikea-place',`data-id="${row.sku}" class="primary"`):''}<a href="${escapeHtml(row.url)}" target="_blank" rel="noopener noreferrer">Fiche IKEA</a>${catalogueRemoveButton(p.id,p.name,ctx)}</div>
      </article>`;
  }).join('')+(rows.length>limit?button('Voir plus de références','ikea-more'):'');
}
async function selectIkeaProduct(sku,button,place=false){
  if(!availableInCatalogue('ikea-be-'+sku))return;
  const row=ikeaIndex().get(sku);
  if(!row)return;
  const active=project.id,context=catalogContext;
  if(!row.checked&&!row.details&&!productOf('ikea-be-'+sku)&&location.protocol!=='file:'){
    button.disabled=true;
    button.textContent='Lecture des dimensions…';
    try{
      const data=await marketFetch('/api/ikea-dimensions',{url:row.url});
      if(data?.sku===sku)row.details=data;
    }catch{}
    finally{button.disabled=false;button.textContent=context.choose?'Utiliser cet article':place?'Placer':'Ajouter au projet';}
    if(active!==project.id||context!==catalogContext||dialogRoute!=='catalog')return;
  }
  const p=ikeaEntry(row);
  const saved=productOf(p.id);
  if(!saved||saved.model!==p.model){
    if(!saved&&project.products.length>=MAX_PRODUCTS)throw Error('Le projet a atteint la limite de produits enregistrés.');
    if(!commit(()=>writeProduct(p),{lightOnly:true}))return;
  }
  if(catalogContext.choose){
    const select=catalogContext.choose;
    closeDialog();
    select(productOf(p.id));
  }else if(place){closeDialog();placeCatalogueFurniture(productOf(p.id));}
  else renderCatalog();
}
function ikeaProductLink(url){
  if(!url)return null;
  const u=new URL(url);
  const sku=u.pathname.match(/-(s?\d{8})\/?$/i)?.[1];
  return u.origin==='https://www.ikea.com'&&/^\/be\/(?:fr|nl|en)\/p\//.test(u.pathname)&&sku
    ?{sku:sku.toLowerCase(),url:ikeaIndex().get(sku.toLowerCase())?.url||IKEA_ORIGIN+'p/'+u.pathname.split('/')[4]+'/'}:null;
}
