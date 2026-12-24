const surfaceFinishPresets={
  'floor-oak':'oak_wood_planks','floor-straight':'rectangular_parquet','floor-herring':'herringbone_parquet',
  'floor-rustic':'dark_wooden_planks','floor-ceramic':'large_grey_tiles','floor-stone':'patterned_slate_tiles'
};
const finishSampleIds=new Map();
const finishSampleJobs=new Map();
const finishSampleImages=new Map();
let sampleFrame=0;

function surfaceLook(product){
  if(!product)return {image:'',pattern:'',color:'#e4dfd4',normal:'',roughness:'',repeatX:1,repeatY:1};
  const seed=seedProducts.get(product.id);
  const preset=seed&&product.texture===seed.texture?surfaceFinishPresets[product.id]:'';
  const physical=finishAssets[product.finishKey||preset];
  const alternate=!physical&&product.texture===seed?.texture?finishMaps[product.id]:null;
  const classicParquet=product.id==='floor-qs14'&&product.texture===seed?.texture?fullParquet:'';
  const image=physical?.diffuse||alternate?.image||classicParquet||product.texture||'';
  const useSize=physical&&preset&&!product.finishKey&&
    product.repeatX===seed?.repeatX&&product.repeatY===seed?.repeatY;
  return {
    image,pattern:physical?'':product.graphic||'',tint:!!product.tint&&(!preset||product.tint!==seed?.tint||product.color!==seed?.color),
    color:physical?.color||product.color,normal:physical?.normal||alternate?.normal||'',
    roughness:physical?.roughness||'',relief:alternate?.relief||'',rough:alternate?.rough,
    repeatX:useSize?physical.physical[0]:product.repeatX||1,
    repeatY:useSize?physical.physical[1]:product.repeatY||1,
    physical:!!physical
  };
}

function finishTexture(textureRole,id){
  const asset=finishAssets[id];
  const uri=asset?.[textureRole];
  if(!uri)return null;
  const tex=textureRole==='diffuse'?imageMap(uri,'',asset.color):mappedRelief(uri,textureRole==='normal');
  tex.userData.keep=true;
  return tex;
}

function applyMaterialRelief(material,look,kind){
  if(look.normal){
    material.normalMap=mappedRelief(look.normal,true);
    material.normalScale.set(.56,.56);
  }else if(look.image){
    material.bumpMap=look.relief?mappedRelief(look.relief):material.map;
    material.bumpScale=kind==='wood'?.00155:kind==='wallpaper'?.00042:.00115;
  }
  if(look.roughness)material.roughnessMap=mappedRelief(look.roughness);
}

function surfaceRoughness(product,look){
  if(look.roughness)return 1;
  if(Number.isFinite(look.rough))return look.rough;
  const label=(product?.name||'')+' '+(product?.detail||'');
  if(/poli|vernis brillant|glac[eé]/i.test(label))return .39;
  if(/satin[eé]|vernis/i.test(label))return .53;
  if(product?.kind==='wood')return .62;
  if(product?.kind==='floor')return visitTile(product)?.72:.68;
  return .88;
}

function queueFinishSample(look){
  if(!look.image||!look.pattern)return '';
  const key=textureCacheKey(look.image,look.pattern);
  if(!finishSampleIds.has(key)){
    const id='finition-'+finishSampleIds.size;
    finishSampleIds.set(key,id);
    finishSampleJobs.set(id,look);
  }
  const id=finishSampleIds.get(key);
  if(!sampleFrame)sampleFrame=requestAnimationFrame(watchFinishSamples);
  return id;
}

function installFinishSample(node,src){
  if(node.isConnected&&src)node.style.backgroundImage='url("'+src+'")';
}

function renderFinishSample(node){
  const id=node.dataset.finishSample;
  if(finishSampleImages.has(id)){
    const found=finishSampleImages.get(id);
    if(typeof found==='string')installFinishSample(node,found);
    else found.then(src=>installFinishSample(node,src));
    return;
  }
  const look=finishSampleJobs.get(id);
  if(!look)return;
  const pending=new Promise(resolve=>{
    const image=new Image();
    image.onload=()=>{
      try{
        const tile=floorTexturePattern(image,look.pattern);
        const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
        canvas.width=384;canvas.height=256;
        ctx.drawImage(tile,0,0,canvas.width,canvas.height);
        resolve(canvas.toDataURL('image/webp',.84));
      }catch{resolve('');}
    };
    image.onerror=()=>resolve('');
    image.src=look.image;
  }).then(src=>{
    if(finishSampleImages.size>200)finishSampleImages.delete(finishSampleImages.keys().next().value);
    finishSampleImages.set(id,src);
    return src;
  });
  finishSampleImages.set(id,pending);
  pending.then(src=>installFinishSample(node,src));
}

const sampleObserver=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
  for(const entry of entries){
    if(!entry.isIntersecting)continue;
    sampleObserver.unobserve(entry.target);
    renderFinishSample(entry.target);
  }
}):null;

function watchFinishSamples(){
  sampleFrame=0;
  for(const node of document.querySelectorAll('[data-finish-sample]:not([data-sample-watched])')){
    node.dataset.sampleWatched='true';
    if(sampleObserver)sampleObserver.observe(node);
    else renderFinishSample(node);
  }
}

function surfaceSwatch(product,large){
  if(!product)return '<span class="swatch"></span>';
  const look=surfaceLook(product);
  const picture=look.image||allowedImage(product.image);
  const sample=queueFinishSample(look);
  const ratio=look.repeatX/look.repeatY;
  const scale=large?Math.min(190,Math.max(58,100*ratio)):60;
  const attrs=sample?' data-finish-sample="'+sample+'"':'';
  const src=picture?"background-image:url('"+picture+"');":'';
  const tint=look.tint&&picture?'background-blend-mode:multiply;':'';
  const style=`background-color:${colorOr(look.tint?product.color:look.color)};${src}${tint}background-size:${scale}% auto;`;
  return `<span aria-hidden="true" class="swatch ${picture?'has-finish-image':''}" style="${escapeHtml(style)}"${attrs}></span>`;
}

function physicalJointColor(rgba){
  const light=(.2126*rgba[0]+.7152*rgba[1]+.0722*rgba[2])/255;
  return light>.55?'#a29b90b0':light>.30?'#60594d9c':'#3e3a34a0';
}
