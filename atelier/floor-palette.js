const floorSamples=JSON.parse($('floor-sample-data').textContent);
const photoPatterns=['tile-photo','board-photo','chevron-photo','sample-field'];

function photoFloorLook(offer){
  const sample=floorSamples[marketRowKey(offer)];
  if(!sample)return null;
  const length=offer.length||(offer.category==='tile'?.60:1.28);
  const width=offer.width||(offer.category==='tile'?.60:.19);
  const scale={
    'tile-photo':[1,1], 'board-photo':[2,6],
    'chevron-photo':[Math.SQRT2*2,Math.SQRT2*8], 'sample-field':sample.scale||[1,1]
  }[sample.pattern];
  return {texture:sample.image,color:offer.color,tint:false,graphic:sample.pattern,
    repeatX:length*scale[0],repeatY:width*scale[1],sample:'Texture issue de la photo produit'};
}

function textureCacheKey(source,pattern){
  return pattern?pattern+':'+source:source;
}

function floorSampleBacking(image){
  const thumbnail=document.createElement('canvas'),ctx=thumbnail.getContext('2d',{willReadFrequently:true});
  thumbnail.width=thumbnail.height=12;
  ctx.drawImage(image,0,0,12,12);
  const bytes=ctx.getImageData(0,0,12,12).data;
  const sum=[0,0,0];
  let total=0,translucent=false;
  for(let i=0;i<bytes.length;i+=4){
    const alpha=bytes[i+3]/255;
    if(alpha<.99)translucent=true;
    for(let channel=0;channel<3;channel++)sum[channel]+=bytes[i+channel]*alpha;
    total+=alpha;
  }
  return {translucent,color:total?'rgb('+sum.map(value=>Math.round(value/total)).join(',')+')':'#b2a593'};
}

function floorTexturePattern(image,pattern){
  if(pattern==='planks')return assemblePlanks(image);
  if(!photoPatterns.includes(pattern))return image;
  const backing=floorSampleBacking(image);
  if(pattern==='sample-field'&&!backing.translucent)return image;
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  if(pattern==='tile-photo'||pattern==='sample-field'){
    canvas.width=image.naturalWidth||image.width;
    canvas.height=image.naturalHeight||image.height;
    ctx.fillStyle=backing.color;
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0);
    if(pattern==='tile-photo'){
      const swatch=ctx.getImageData(Math.floor(canvas.width/2),Math.floor(canvas.height/2),1,1).data;
      ctx.fillStyle=physicalJointColor(swatch);
      ctx.fillRect(0,0,Math.max(1,canvas.width*.0045),canvas.height);
      ctx.fillRect(0,0,canvas.width,Math.max(1,canvas.height*.0045));
    }
    return canvas;
  }
  const chevron=pattern==='chevron-photo';
  const boardWidth=chevron?180:450,boardHeight=64;
  const cols=chevron?4:2,rows=chevron?8:6;
  canvas.width=cols*boardWidth;canvas.height=rows*boardHeight;
  ctx.fillStyle=backing.color;
  ctx.fillRect(0,0,canvas.width,canvas.height);
  for(let row=-2;row<=rows+1;row++){
    const period=(row+rows)%rows;
    const offset=chevron?0:period*173%boardWidth;
    for(let col=-1;col<cols;col++){
      const alternate=(col+cols)%2===0;
      ctx.save();
      ctx.translate(col*boardWidth+offset,row*boardHeight);
      if(chevron)ctx.transform(1,alternate?.48:-.48,0,1,0,alternate?0:boardWidth*.48);
      if((period+col+20)%2===1){
        ctx.translate(boardWidth,0);
        ctx.scale(-1,1);
      }
      ctx.drawImage(image,0,0,boardWidth,boardHeight);
      ctx.fillStyle=period%3===0?'rgba(75,43,23,.06)':'rgba(255,244,227,.025)';
      ctx.fillRect(0,0,boardWidth,boardHeight);
      ctx.fillStyle='rgba(68,53,40,.34)';
      ctx.fillRect(0,0,boardWidth,1.3);
      ctx.fillRect(0,0,1.2,boardHeight);
      ctx.restore();
    }
  }
  return canvas;
}

function floorCategory(product){
  return product?.floorType||product?.marketCategory||(visitTile(product)?'tile':'parquet');
}

function floorTileDimensions(product){
  const offer=product?.marketOffers?.find(o=>o.width&&o.length);
  const surface=surfaceLook(product);
  return offer?[offer.length,offer.width]:[surface.repeatX,surface.repeatY];
}

function usableOnFloor(offer){
  return offer.use!=='wall'&&!/^carreaux? muraux?\b/i.test(offer.name);
}

function updateSavedFloorTexture(product){
  if(product.kind!=='floor'||!product.marketOffers.length)return product;
  const offers=product.marketOffers;
  const photo=offers.find(o=>floorSamples[marketRowKey(o)]);
  if(!photo)return product;
  const savedSample=floorSamples[marketRowKey(photo)];
  if(!product.tint){
    return savedSample.replaces&&marketHash(product.texture)===savedSample.replaces?
      {...product,texture:savedSample.image}:product;
  }
  const original=indicativeMarketFloor(offers.find(o=>o.stock==='in')||offers[0]);
  if(!['color','texture','graphic','repeatX','repeatY'].every(key=>product[key]===original[key]))return product;
  const {sample,...look}=photoFloorLook(photo);
  return {...product,...look,detail:product.detail.replace('texture indicative',sample)};
}

function openRoomFloorPalette(roomId){
  const room=projectRoom(roomId);
  if(!room)return;
  catalogContext={
    kinds:['floor'],floorPalette:true,filter:floorCategory(productOf(room.floor)),query:'',roomId,
    choose:product=>{
      const target=projectRoom(roomId);
      if(target)commit(()=>{
        saveMarketChoice(product);
        Object.assign(target,{floor:product.id,tileX:null,tileZ:null});
      });
    }
  };
  renderCatalog(true);
}

function renderFloorPalette(ctx){
  const search=ctx.query.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim().split(/\s+/).filter(Boolean);
  const matches=(...parts)=>{
    const label=parts.join(' ').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
    return search.every(word=>label.includes(word));
  };
  const selected=projectRoom(ctx.roomId)?.floor;
  const existing=productsFor();
  const local=selectableProducts().filter(p=>p.kind==='floor'&&floorCategory(p)===ctx.filter&&
    (!p.marketOffers.length||p.marketOffers.some(usableOnFloor))&&matches(p.name,p.article,p.detail,p.url))
    .map(p=>({id:p.id,name:p.name,product:p,photo:!!surfaceLook(p).image}));
  const merchant=[...marketGroups.values()].filter(g=>availableInCatalogue(g.id)&&g.category===ctx.filter&&!existing.has(g.id)&&
    g.offers.some(o=>usableOnFloor(o)&&matches(o.name,o.sku,o.brand,o.mpn,STORE_NAMES[o.source])))
    .map(g=>({id:g.id,name:g.offers[0].name,group:g,photo:g.offers.some(o=>!!floorSamples[marketRowKey(o)])}));
  const rows=[...local,...merchant].sort((a,b)=>
    Number(b.id===selected)-Number(a.id===selected)||Number(!!b.product?.finishKey)-Number(!!a.product?.finishKey)||Number(b.photo)-Number(a.photo)||a.name.localeCompare(b.name,'fr'));
  $('catalog-tabbar').innerHTML=`<nav class="catalog-tabs floor-categories" aria-label="Revêtements de sol">${[['tile','Carrelage'],['parquet','Parquet']].map(([key,label])=>
    button(label,'floor-category',`data-id="${key}" aria-pressed="${ctx.filter===key}"`)).join('')}</nav>`;
  $('catalog-count').textContent=rows.length?fmt(rows.length)+' revêtements':'Aucun revêtement trouvé.';
  const limit=ctx.floorLimit||48;
  $('catalog-grid').innerHTML=rows.slice(0,limit).map(({id,group,product,photo})=>{
    const p=product||marketProduct(group);
    const offer=p.marketOffers.find(o=>o.width&&o.length);
    const size=offer?`${fmt(cm(offer.length))} × ${fmt(cm(offer.width))} cm`:'';
    const price=p.price===null?'':p.priceBasis==='pack'&&p.pack?eur(p.price/p.pack)+'/m²':eur(p.price)+'/m²';
    const detail=[size,price,p.marketGroup?(photo?'Photo produit':'Texture indicative'):''].filter(Boolean).join(' · ');
    return `<article class="catalog-card market-card floor-card">
      ${materialPreview(p,offer)}<div><strong class="card-title">${escapeHtml(p.name)}</strong>
      <small>${escapeHtml(detail)}</small></div>
      <div class="button-row">${button(id===selected?'Appliqué':'Appliquer',group?'market-choose':'choose-product',
        `class="primary" data-id="${id}" ${id===selected?'disabled':''}`)}
      ${p.marketGroup?button('Voir les offres','market-detail',`data-id="${id}"`):
        button('Modifier','edit-product',`data-id="${id}"`)}</div></article>`;
  }).join('')+(rows.length>limit?button('Afficher plus','floor-more','class="market-more"'):'');
  if(!marketSnapshot)void loadMarketSnapshot();
}
