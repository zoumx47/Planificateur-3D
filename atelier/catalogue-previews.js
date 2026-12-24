const previewProducts=new WeakMap();
const previewSources=new Map();
const previewImages=new Map();
let thumbQueue=[];
let thumbFrame=0;

function previewPhoto(source){
  return source?`<img class="preview-photo" src="${escapeHtml(source)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`:'';
}
function furniturePreview(p,large=false){
  const photo=allowedImage(p.image)||ikeaImageURL(p.image)||allowedImage(catalogThumbnails[p.id]);
  const key=[p.id,p.shape,p.model,p.style,p.width,p.depth,p.height,p.color,p.meshRevision].join('/');
  if(large)previewSources.set(key,p);
  return `<span class="object-preview object-symbol product-preview" style="--preview-color:${colorOr(p.color)}"
    ${large?`data-model-preview="${escapeHtml(key)}"`:''} aria-hidden="true">
    ${icon(lightProduct(p)?'bulb':'chair')}${previewPhoto(photo||previewImages.get(key))}
  </span>`;
}
function materialPreview(p,offer){
  if(!p)return swatch(null);
  const related=offer||(marketGroups.get(p.marketGroup)?.offers||p.marketOffers||[])[0];
  const sample=surfaceLook(p);
  if(['door','window','passage'].includes(p.kind))return `<span class="object-preview opening-preview ${p.kind}"
    style="--sample:${colorOr(p.color)}" aria-hidden="true"><i></i>${previewPhoto(allowedImage(p.image))}</span>`;
  if(!['floor','wood','wallpaper'].includes(p.kind))return swatch(p,true);
  const isTile=visitTile(p);
  const finish=isTile?(related?.mosaic?'mosaic':'tile'):p.kind==='wallpaper'?'wallpaper':'wood';
  return `<span class="object-preview finish-preview ${finish}${sample.image?' has-texture':''}"
    aria-hidden="true" style="--sample:${colorOr(sample.color)}">${swatch(p,true)}</span>`;
}
function thumbnailFor(p){
  const canvas=document.createElement('canvas');
  canvas.width=180;canvas.height=116;
  const ctx=canvas.getContext('2d');
  if(!ctx)return '';
  const countTriangles=node=>{
    let total=0;
    node.traverse(mesh=>{
      if(mesh.isMesh)total+=(mesh.geometry.index?.count||mesh.geometry.attributes.position?.count||0)/3;
    });
    return total;
  };
  const migrated=!productAsset(p)&&!p.mesh?.length&&migratedModel(visitLegacy.defaultVisuals[p.id]||p.id);
  const model=(migrated&&countTriangles(migrated)<=10000?migrated:modelFor(p)).clone(true);
  const size=Math.max(p.width,p.height,p.depth,.01);
  model.scale.set(p.width/size,p.height/size,p.depth/size);
  model.position.y=-p.height/size/2;
  model.updateMatrixWorld(true);
  const camera=new T.PerspectiveCamera();
  camera.position.set(1.7,1.35,2.4);
  camera.lookAt(0,0,0);
  camera.updateMatrixWorld(true);
  const view=new T.Matrix4(),point=new T.Vector3(),faces=[];
  model.traverse(mesh=>{
    const positions=mesh.geometry?.attributes.position;
    if(!mesh.isMesh||!positions)return;
    const material=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;
    const base=material?.color?.clone().convertLinearToSRGB()||new T.Color(p.color);
    view.multiplyMatrices(camera.matrixWorldInverse,mesh.matrixWorld);
    const vertices=Array.from({length:positions.count},(_,i)=>point.fromBufferAttribute(positions,i).applyMatrix4(view).toArray());
    const index=mesh.geometry.index;
    const triangles=index?.count||positions.count;
    for(let i=0;i+2<triangles;i+=3){
      const a=vertices[index?index.getX(i):i],b=vertices[index?index.getX(i+1):i+1],c=vertices[index?index.getX(i+2):i+2];
      if(!a||!b||!c)continue;
      const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2];
      const vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
      const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
      if(nz<=0)continue;
      const light=.63+.42*Math.max(0,(-.3*nx+.65*ny+.55*nz)/Math.hypot(nx,ny,nz));
      faces.push({a,b,c,base,light,z:(a[2]+b[2]+c[2])/3});
    }
  });
  const color=(x,s)=>Math.min(255,Math.round(255*x*s));
  for(const {a,b,c,base,light} of faces.sort((a,b)=>a.z-b.z)){
    ctx.beginPath();
    ctx.moveTo(90+a[0]*80,58-a[1]*80);
    ctx.lineTo(90+b[0]*80,58-b[1]*80);
    ctx.lineTo(90+c[0]*80,58-c[1]*80);
    ctx.closePath();
    ctx.fillStyle=`rgb(${color(base.r,light)},${color(base.g,light)},${color(base.b,light)})`;
    ctx.fill();
  }
  return faces.length?canvas.toDataURL('image/webp',.84):'';
}
function enqueueThumbnail(el){
  const job=previewProducts.get(el);
  if(!job||el.dataset.previewQueued)return;
  el.dataset.previewQueued='true';
  thumbQueue.push(el);
  if(!thumbFrame)thumbFrame=requestAnimationFrame(renderNextThumbnail);
}
function renderNextThumbnail(){
  thumbFrame=0;
  let el;
  do{el=thumbQueue.shift();}while(el&&!el.isConnected);
  if(!el)return;
  const {key,p}=previewProducts.get(el);
  try{
    const url=previewImages.get(key)||thumbnailFor(p);
    if(url&&el.isConnected){
      if(previewImages.size>=240)previewImages.delete(previewImages.keys().next().value);
      previewImages.set(key,url);
      el.insertAdjacentHTML('beforeend',previewPhoto(url));
    }
  }catch{}
  if(thumbQueue.length)thumbFrame=requestAnimationFrame(renderNextThumbnail);
}
const previewObserver=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
  for(const entry of entries){
    if(!entry.isIntersecting)continue;
    previewObserver.unobserve(entry.target);
    enqueueThumbnail(entry.target);
  }
}):null;
function watchCataloguePreviews(){
  previewObserver?.disconnect();
  for(const el of $('catalog-grid').querySelectorAll('[data-model-preview]')){
    const key=el.dataset.modelPreview;
    const p=previewSources.get(key);
    if(!p)continue;
    previewProducts.set(el,{key,p});
    const photo=el.querySelector('img');
    if(photo?.complete&&!photo.naturalWidth)photo.remove();
    if(!el.querySelector('img')){
      if(previewObserver)previewObserver.observe(el);
      else enqueueThumbnail(el);
    }
  }
  previewSources.clear();
}
document.addEventListener('error',event=>{
  const target=event.target;
  if(!target.classList?.contains('preview-photo'))return;
  const preview=target.parentElement;
  target.remove();
  if(preview)enqueueThumbnail(preview);
},true);
function placeCatalogueFurniture(p){
  if(!p||p.kind!=='furniture')return;
  if(project.items.length>=MAX_ITEMS){showToast('Le projet a atteint la limite de meubles.');return;}
  if(tab==='scene'){
    placeInScene=p.id;selection=null;stopTour();measure3D=false;resetSpatialMeasure();refresh(false);
  }else{
    setTab('plan');itemToPlace=p.id;setTool('item');
  }
}
function tilePalette(use='all',choose=null){
  catalogContext={kinds:['floor'],choose,filter:'market',query:'',marketCategory:'tile',
    marketUse:use,tileShelf:use==='all'?'selection':'all',tileOnly:true};
  renderCatalog(true);
}
function openWallTilePalette(){
  const controls=$('wall-float-content');
  const field=controls.querySelector('[data-form="elevation-tile"]')?.elements.product;
  if(!field)return;
  tilePalette('wall',p=>{
    if(!field.isConnected)return;
    if(!Array.from(field.options).some(option=>option.value===p.id)){
      field.add(new Option(p.name,p.id));
    }
    field.value=p.id;
    const sample=controls.querySelector('.wall-tile-sample');
    if(sample)sample.innerHTML=materialPreview(p);
  });
}
