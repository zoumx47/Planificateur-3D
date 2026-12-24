const furnitureAssets=globalThis.ATELIER_MODELES||{};
const finishAssets=globalThis.ATELIER_MATIERES||{};
const assetTools=globalThis.ATELIER_IMPORTATEURS||{};
const MAX_MODEL_FILES_BYTES=48*1024*1024;
const MAX_MODEL_GEOMETRY_BYTES=96*1024*1024;
const IDENTITY_MATRIX=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
const modelTextureChannels=['map','alphaMap','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap','bumpMap'];
const modelLibraries=new WeakMap();
const dataBuffer=/^[A-Za-z0-9+/]+={0,2}$/;

function packedAttributes(value,indices=false){
  if(typeof value==='string')return dataBuffer.test(value)&&value.length<=16*1024*1024;
  return Array.isArray(value)&&value.length<=2500000&&
    value.every(indices?n=>Number.isSafeInteger(n)&&n>=0:n=>Number.isFinite(n));
}

function validateModelLibrary(raw){
  if(!raw||typeof raw!=='object')return null;
  const {geoms,mats,maps,models,version}=raw;
  if(!Array.isArray(geoms)||!Array.isArray(mats)||!Array.isArray(maps)||
    geoms.length>4096||mats.length>4096||maps.length>768||
    !models||typeof models!=='object'||Array.isArray(models))throw Error('Le fichier contient des modèles 3D invalides.');
  let bytes=0;
  for(const g of geoms){
    if(!g||!packedAttributes(g.p)||['n','u','u2','c','i'].some(key=>g[key]!=null&&!packedAttributes(g[key],key==='i'))){
      throw Error('Les coordonnées d’un modèle 3D sont illisibles.');
    }
    const fields=['p','n','u','u2','c','i'];
    if(typeof g.p==='string'){
      const vertices=g.vertices,indices=g.indices??0;
      if(!Number.isSafeInteger(vertices)||vertices<3||vertices>350000||
        !Number.isSafeInteger(indices)||indices<0||indices>1800000||indices%3||
        (indices===0&&vertices%3)||g.p.length>MAX_MODEL_GEOMETRY_BYTES)throw Error('Le maillage importé dépasse la taille prise en charge.');
      bytes+=vertices*4*(3+(g.n?3:0)+(g.u?2:0)+(g.u2?2:0)+(g.c?3:0))+indices*4;
    }else bytes+=fields.reduce((n,key)=>n+(g[key]?.length||0)*4,0);
    if(bytes>MAX_MODEL_GEOMETRY_BYTES)throw Error('Le projet contient trop de données de géométrie.');
  }
  for(const m of maps){
    if(!m||!allowedImage(m.src))throw Error('Le fichier contient une image de texture invalide.');
  }
  if(mats.some(m=>!m||!Array.isArray(m.color)||m.color.length!==3||!m.color.every(Number.isFinite)))
    throw Error('Le fichier contient un matériau 3D invalide.');
  const definitions=Object.entries(models);
  if(definitions.length>900)throw Error('Le fichier contient trop de modèles 3D.');
  for(const [id,definition] of definitions){
    const [parts,size]=Array.isArray(definition)?definition:[];
    if(!validId(id)||!Array.isArray(parts)||!parts.length||parts.length>600||
      !Array.isArray(size)||size.length!==3||size.some(n=>!Number.isFinite(n)||n<=0)||
      parts.some(part=>{
        const [g,m,matrix]=Array.isArray(part)?part:[];
        return !Number.isSafeInteger(g)||!geoms[g]||!Number.isSafeInteger(m)||!mats[m]||
          !Array.isArray(matrix)||matrix.length!==16||!matrix.every(n=>Number.isFinite(n)&&Math.abs(n)<1e8);
      })){
      throw Error('La structure d’un objet 3D est invalide.');
    }
  }
  return {version:version===2?2:1,geoms,mats,maps,models};
}

function encodedBytes(value){
  const decoded=atob(value),out=new Uint8Array(decoded.length);
  for(let i=0;i<decoded.length;i++)out[i]=decoded.charCodeAt(i);
  return out;
}

function encodeModelArray(array){
  const deflate=assetTools.deflateSync;
  const data=deflate(new Uint8Array(array.buffer,array.byteOffset,array.byteLength),{level:6});
  let binary='';
  for(let i=0;i<data.length;i+=16000)binary+=String.fromCharCode(...data.subarray(i,i+16000));
  return btoa(binary);
}

function decodeModelArray(value,type,count){
  if(typeof value!=='string')return type.from(value);
  const buffer=new Uint8Array(count*type.BYTES_PER_ELEMENT);
  const output=assetTools.inflateSync(encodedBytes(value),{out:buffer});
  if(output.byteLength!==buffer.byteLength)throw Error('Un attribut du modèle 3D est incomplet.');
  return new type(buffer.buffer);
}

function modelCache(library){
  let record=modelLibraries.get(library);
  if(!record){
    record={geoms:new Map(),mats:new Map(),maps:new Map(),models:new Map()};
    modelLibraries.set(library,record);
  }
  return record;
}

function cachedAssetGeometry(library,index){
  const cache=modelCache(library).geoms;
  if(cache.has(index))return cache.get(index);
  const src=library.geoms[index],g=new T.BufferGeometry();
  const packed=typeof src.p==='string';
  const attr=(name,key,size)=>{
    if(!src[key])return;
    const type=key==='n'&&src.n16?Int16Array:Float32Array;
    const values=decodeModelArray(src[key],type,packed?src.vertices*size:src[key].length);
    g.setAttribute(name,new T.BufferAttribute(values,size,type===Int16Array));
  };
  attr('position','p',3);attr('normal','n',3);attr('uv','u',2);attr('uv2','u2',2);attr('color','c',3);
  if(src.i){
    const type=!packed||src.i32?Uint32Array:Uint16Array;
    g.setIndex(new T.BufferAttribute(decodeModelArray(src.i,type,src.indices??src.i.length),1));
  }
  if(!src.n)g.computeVertexNormals();
  g.userData.keep=true;
  cache.set(index,g);
  return g;
}

function texturePlaceholder(color){
  const low=new Uint8Array(4);
  const rgb=new T.Color(color);
  low.set([Math.round(rgb.r*255),Math.round(rgb.g*255),Math.round(rgb.b*255),255]);
  return {data:low,width:1,height:1};
}

function bindTextureImage(texture,source,transform){
  const image=new Image();
  image.onload=()=>{
    texture.image=transform?transform(image):image;
    texture.needsUpdate=true;
    schedule3D();
  };
  image.onerror=()=>schedule3D();
  image.src=source;
}

function cachedAssetMap(library,index,role){
  const src=library.maps[index];
  if(!src)return null;
  const cache=modelCache(library).maps;
  const colored=role==='map'||role==='emissiveMap';
  const key=index+':'+(colored?'srgb':role);
  if(cache.has(key))return cache.get(key);
  const fallback=colored?src.fallback||'#aa9d8c':role==='normalMap'?'#8080ff':role==='alphaMap'?'#ffffff':'#bcbcbc';
  const tex=new T.Texture(texturePlaceholder(fallback));
  tex.encoding=colored?T.sRGBEncoding:T.LinearEncoding;
  tex.flipY=src.flipY!==false;
  tex.wrapS=[T.RepeatWrapping,T.MirroredRepeatWrapping].includes(src.wrapS)?src.wrapS:T.ClampToEdgeWrapping;
  tex.wrapT=[T.RepeatWrapping,T.MirroredRepeatWrapping].includes(src.wrapT)?src.wrapT:T.ClampToEdgeWrapping;
  if(Array.isArray(src.repeat))tex.repeat.fromArray(src.repeat);
  if(Array.isArray(src.offset))tex.offset.fromArray(src.offset);
  if(Array.isArray(src.center))tex.center.fromArray(src.center);
  if(Number.isFinite(src.rotation))tex.rotation=src.rotation;
  tex.anisotropy=Math.min(8,renderer?.capabilities.getMaxAnisotropy()||4);
  // A canvas keeps the fallback valid on both WebGL versions while the image decodes.
  if(typeof document!=='undefined'){
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    canvas.width=canvas.height=2;
    if(ctx){
      ctx.fillStyle=fallback;
      ctx.fillRect(0,0,2,2);
      tex.image=canvas;
    }
  }
  tex.needsUpdate=true;
  tex.userData.keep=true;
  bindTextureImage(tex,src.src);
  cache.set(key,tex);
  return tex;
}

function cachedAssetMaterial(library,index){
  const cache=modelCache(library).mats;
  if(cache.has(index))return cache.get(index);
  const src=library.mats[index];
  const options={color:new T.Color().fromArray(src.color),side:[T.BackSide,T.DoubleSide].includes(src.side)?src.side:T.FrontSide,
    opacity:val(src.opacity,1,0,1),transparent:src.transparent===true,depthWrite:src.depthWrite!==false,
    alphaTest:val(src.alphaTest,0,0,1),vertexColors:src.vertexColors===true,map:cachedAssetMap(library,src.map,'map'),
    alphaMap:cachedAssetMap(library,src.alphaMap,'alphaMap')};
  const m=src.basic?new T.MeshBasicMaterial(options):new T.MeshStandardMaterial({...options,
    roughness:val(src.roughness,.64,0,1),metalness:val(src.metalness,0,0,1),
    emissive:new T.Color().fromArray(Array.isArray(src.emissive)?src.emissive:[0,0,0]),
    emissiveIntensity:val(src.emissiveIntensity,1,0,10)*((src.assetMaterialVersion??library.version)===2?1:.35)
  });
  if(!src.basic){
    for(const key of modelTextureChannels.slice(2))m[key]=cachedAssetMap(library,src[key],key);
    if(Array.isArray(src.normalScale))m.normalScale.fromArray(src.normalScale);
    m.bumpScale=val(src.bumpScale,.001,-1,1);
    m.aoMapIntensity=val(src.aoMapIntensity,1,0,2);
  }
  m.userData.keep=true;
  m.userData.surfaceDefined=true;
  m.userData.legacyName=src.name||'';
  m.userData.legacyFinish=(src.assetMaterialVersion??library.version)!==2;
  cache.set(index,m);
  return m;
}

function storedModel(library,id){
  if(!library||!Object.hasOwn(library.models,id))return null;
  const cache=modelCache(library).models;
  if(cache.has(id))return cache.get(id);
  const [parts,size,version=library.version]=library.models[id];
  const model=new T.Group(),body=new T.Group();
  model.add(body);
  for(const [g,m,matrix] of parts){
    const material=cachedAssetMaterial(library,m);
    const geometry=cachedAssetGeometry(library,g);
    if(material.aoMap&&!geometry.attributes.uv2&&geometry.attributes.uv)geometry.setAttribute('uv2',geometry.attributes.uv);
    const mesh=new T.Mesh(geometry,material);
    mesh.matrixAutoUpdate=false;
    mesh.matrix.fromArray(matrix);
    mesh.castShadow=!material.transparent;
    mesh.receiveShadow=true;
    body.add(mesh);
  }
  if(version===2){
    body.updateMatrixWorld(true);
    const bounds=new T.Box3().setFromObject(body,true),center=bounds.getCenter(new T.Vector3());
    body.position.set(-center.x/size[0],-bounds.min.y/size[1],-center.z/size[2]);
  }
  body.scale.set(1/size[0],1/size[1],1/size[2]);
  cache.set(id,model);
  return model;
}

function productAsset(product){
  return product.modelAsset||furnitureAssets[product.assetKey]?.asset||null;
}

function additionalProducts(){
  return [...Object.values(furnitureAssets).map(row=>row.product),...Object.values(finishAssets).flatMap(row=>row.product?[row.product]:[])];
}

function legacyVisualKeys(p){
  const items=[...p.items,...p.levels.flatMap(level=>level.data?.items||[])];
  return new Set(items.flatMap(item=>{
    const id=item.visual||visitLegacy.defaultVisuals[item.product];
    return id?[id,id+'-alternate']:[];
  }));
}

function portableVisualAssets(p){
  const libraries=[p.visualAssets,migrationAssets].filter(Boolean);
  if(!libraries.length)return undefined;
  const registry={version:1,geoms:[],mats:[],maps:[],models:{}};
  const indices=new Map(libraries.map(library=>[library,{geoms:new Map(),mats:new Map(),maps:new Map()}]));
  function add(library,kind,index,transform){
    if(!library[kind][index])return -1;
    const cache=indices.get(library)[kind];
    if(!cache.has(index))cache.set(index,registry[kind].push(transform(library[kind][index]))-1);
    return cache.get(index);
  }
  const transferMap=(library,index)=>add(library,'maps',index,entry=>entry);
  const transferMaterial=(library,index)=>add(library,'mats',index,entry=>{
    const record={...entry};
    for(const prop of modelTextureChannels)record[prop]=transferMap(library,entry[prop]);
    if(library.version===2)record.assetMaterialVersion=2;
    return record;
  });
  for(const id of legacyVisualKeys(p)){
    const library=libraries.find(source=>Object.hasOwn(source.models,id));
    if(!library)continue;
    const [parts,size,version]=library.models[id];
    registry.models[id]=[parts.map(([g,m,matrix])=>[
      add(library,'geoms',g,geometry=>geometry),transferMaterial(library,m),matrix
    ]),size,version||library.version||1];
  }
  return Object.keys(registry.models).length?registry:undefined;
}

function portableProject(p){
  const root={...p,visualAssets:portableVisualAssets(p)};
  const seen=new Set(p.products.map(item=>item.id)),used=new Set();
  const read=value=>{
    if(typeof value==='string'){if(seedProducts.has(value))used.add(value);return;}
    if(Array.isArray(value)){for(const entry of value)read(entry);return;}
    if(value&&typeof value==='object')for(const entry of Object.values(value))read(entry);
  };
  read([p.walls,p.rooms,p.items,p.openings,p.levels]);
  root.products=[...p.products];
  for(const id of used)if(!seen.has(id))root.products.push(seedProducts.get(id));
  return root;
}
