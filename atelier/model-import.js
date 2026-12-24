const supportedModelExtension=/\.(?:glb|gltf|obj)$/i;

function modelFilesForImport(files){
  const all=Array.from(files),models=all.filter(file=>supportedModelExtension.test(file.name));
  if(models.length!==1)throw Error('Sélectionne un seul modèle GLB, glTF ou OBJ avec ses éventuels fichiers associés.');
  if(all.reduce((sum,file)=>sum+file.size,0)>MAX_MODEL_FILES_BYTES)
    throw Error('Les fichiers du modèle dépassent ensemble 48 Mo.');
  const companions=new Map();
  for(const file of all){
    const key=file.name.toLowerCase();
    if(companions.has(key))throw Error('Deux fichiers du modèle portent le même nom.');
    companions.set(key,file);
  }
  return {primary:models[0],companions};
}

function companionFile(path,companions){
  let name;
  try{name=decodeURIComponent(path).split(/[\\/]/).at(-1).toLowerCase();}catch{return null;}
  return companions.get(name)||null;
}

function readGlbJson(bytes){
  if(bytes.byteLength<20)throw Error('Le fichier GLB est incomplet.');
  const view=new DataView(bytes);
  if(view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2||
    view.getUint32(8,true)!==bytes.byteLength||view.getUint32(16,true)!==0x4e4f534a||
    view.getUint32(12,true)>bytes.byteLength-20)throw Error('Choisis un fichier GLB 2.0 valide.');
  return JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,view.getUint32(12,true))));
}

function modelUrlResolver(companions,manager){
  const urls=new Map();
  const resolve=uri=>{
    if(/^data:(?:application\/[-+.\w]+|image\/(?:png|jpeg|webp));base64,[A-Za-z0-9+/=]+$/i.test(uri))return uri;
    const file=companionFile(uri,companions);
    if(!file||/^(?:https?:|file:|blob:|\/)/i.test(uri))
      throw Error('Fichier associé manquant : '+uri.slice(0,100)+'. Sélectionne-le avec le modèle.');
    if(!urls.has(file))urls.set(file,URL.createObjectURL(file));
    return urls.get(file);
  };
  manager.setURLModifier(uri=>uri.startsWith('blob:')?uri:resolve(uri));
  return {resolve,revoke:()=>{for(const url of urls.values())URL.revokeObjectURL(url);}};
}

async function parseGltfFile(primary,manager,resolve){
  const isGlb=primary.name.toLowerCase().endsWith('.glb');
  const data=isGlb?await primary.arrayBuffer():await primary.text();
  const json=isGlb?readGlbJson(data):JSON.parse(data);
  if(json.asset?.version!=='2.0')throw Error('Le fichier doit utiliser glTF 2.0.');
  const required=json.extensionsRequired||[];
  if(required.includes('KHR_draco_mesh_compression')||required.includes('KHR_texture_basisu'))
    throw Error('Ce glTF utilise Draco ou KTX2. Exporte-le en GLB standard avec textures PNG ou JPEG.');
  for(const entry of [...(json.buffers||[]),...(json.images||[])])if(entry.uri)resolve(entry.uri);
  const loader=new assetTools.GLTFLoader(manager);
  if(assetTools.MeshoptDecoder)loader.setMeshoptDecoder(assetTools.MeshoptDecoder);
  const gltf=await new Promise((ok,fail)=>loader.parse(data,'',ok,fail));
  return gltf.scene;
}

async function parseObjFile(primary,companions,manager,fallbackColor){
  const text=await primary.text();
  for(const line of text.split(/\r?\n/)){
    const match=line.match(/^\s*mtllib\s+(.+?)\s*$/);
    if(match&&!companionFile(match[1].replace(/^["']|["']$/g,''),companions))
      throw Error('Sélectionne le fichier de matériaux '+match[1].slice(0,100)+' avec l’OBJ et ses images.');
  }
  const mtlFiles=[...companions.values()].filter(file=>file.name.toLowerCase().endsWith('.mtl'));
  const loader=new assetTools.OBJLoader(manager);
  if(!mtlFiles.length){
    const object=loader.parse(text);
    object.traverse(mesh=>{
      if(!mesh.isMesh||mesh.geometry.attributes.color)return;
      for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
        material.color?.set(fallbackColor).convertSRGBToLinear();
      }
    });
    return object;
  }
  let started=false,finish,issue='';
  const waitImages=new Promise(resolve=>{finish=resolve;});
  manager.onStart=()=>{started=true;};
  manager.onLoad=finish;
  manager.onError=uri=>{issue=uri;};
  const source=(await Promise.all(mtlFiles.map(file=>file.text()))).join('\n');
  loader.setMaterials(new assetTools.MTLLoader(manager).parse(source,''));
  const mesh=loader.parse(text);
  if(started)await waitImages;
  if(issue)throw Error('Une image déclarée par le fichier MTL n’a pas pu être lue.');
  return mesh;
}

function modelTextureData(texture,colorChannel){
  const image=texture.image;
  const width=image?.width,height=image?.height;
  if(!width||!height)return null;
  const canvas=document.createElement('canvas'),ratio=Math.min(1,768/Math.max(width,height));
  canvas.width=Math.max(1,Math.round(width*ratio));canvas.height=Math.max(1,Math.round(height*ratio));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  if(!ctx)return null;
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const src=allowedImage(canvas.toDataURL('image/webp',colorChannel?.89:.91));
  if(!src)throw Error('Une image de texture est trop volumineuse.');
  const chip=document.createElement('canvas');
  chip.width=chip.height=1;
  const small=chip.getContext('2d',{willReadFrequently:true});
  small.drawImage(canvas,0,0,1,1);
  const rgba=small.getImageData(0,0,1,1).data;
  const fallback='#'+Array.from(rgba.slice(0,3),v=>v.toString(16).padStart(2,'0')).join('');
  return {src,fallback,flipY:texture.flipY,wrapS:texture.wrapS,wrapT:texture.wrapT,
    repeat:texture.repeat.toArray(),offset:texture.offset.toArray(),center:texture.center.toArray(),rotation:texture.rotation};
}

function serializeRenderable(model,meters){
  const bounds=new T.Box3().setFromObject(model,true);
  const size=bounds.getSize(new T.Vector3()).toArray();
  if(size.some(n=>!Number.isFinite(n)||n<1e-8))throw Error('Le fichier ne contient pas de volume 3D utilisable.');
  const geoms=[],mats=[],maps=[],parts=[];
  const materials=new Map(),textures=new Map();
  let total=0;
  model.updateMatrixWorld(true);
  function textureIndex(texture,key){
    if(!texture)return -1;
    const hash=texture.uuid;
    if(textures.has(hash))return textures.get(hash);
    const data=modelTextureData(texture,key==='map'||key==='emissiveMap');
    if(!data)throw Error('Une texture du modèle ne peut pas être encodée.');
    const index=maps.push(data)-1;
    textures.set(hash,index);
    return index;
  }
  function materialIndex(material){
    if(materials.has(material))return materials.get(material);
    const roughness=material.roughness??(material.isMeshPhongMaterial?Math.sqrt(2/(Math.max(0,material.shininess)+2)):.66);
    const params={color:(material.color||new T.Color('#bdaea0')).toArray(),roughness,
      metalness:material.metalness??0,opacity:material.opacity??1,side:material.side,transparent:material.transparent,
      alphaTest:material.alphaTest,depthWrite:material.depthWrite,vertexColors:material.vertexColors,basic:material.isMeshBasicMaterial,
      emissive:material.emissive?.toArray(),emissiveIntensity:material.emissiveIntensity,
      normalScale:material.normalScale?.toArray(),bumpScale:material.bumpScale,aoMapIntensity:material.aoMapIntensity};
    for(const key of modelTextureChannels)params[key]=textureIndex(material[key],key);
    const index=mats.push(params)-1;
    materials.set(material,index);
    return index;
  }
  model.traverse(object=>{
    if(!object.isMesh||!object.geometry?.attributes.position)return;
    const g=object.geometry,index=g.index;
    const groups=Array.isArray(object.material)&&g.groups.length?g.groups:[{start:0,count:index?.count||g.attributes.position.count,materialIndex:0}];
    for(const group of groups){
      const material=Array.isArray(object.material)?object.material[group.materialIndex]:object.material;
      if(!material||!group.count)continue;
      if(group.count%3||group.count>1800000)throw Error('Le modèle contient un maillage trop grand ou des faces invalides.');
      const vertices=[],remap=new Map();
      const indices=new Uint32Array(group.count);
      for(let j=0;j<group.count;j++){
        const source=index?index.getX(group.start+j):group.start+j;
        if(!remap.has(source)){remap.set(source,vertices.length);vertices.push(source);}
        indices[j]=remap.get(source);
      }
      if(vertices.length>350000)throw Error('Un maillage contient trop de sommets.');
      const attributes=[['p','position',3],['n','normal',3],['u','uv',2],['u2','uv2',2],['c','color',3]];
      const data={vertices:vertices.length,indices:indices.length,i32:vertices.length>65535};
      for(const [key,name,components] of attributes){
        const source=g.attributes[name];
        if(!source)continue;
        total+=vertices.length*components*4;
        if(total>MAX_MODEL_GEOMETRY_BYTES)throw Error('Le modèle dépasse la limite de géométrie.');
        const packed=new Float32Array(vertices.length*components);
        for(let i=0;i<vertices.length;i++){
          const v=vertices[i],j=i*components;
          packed[j]=source.getX(v);packed[j+1]=source.getY(v);
          if(components===3)packed[j+2]=source.getZ(v);
        }
        if(!packed.every(Number.isFinite))throw Error('Le maillage contient des coordonnées invalides.');
        data[key]=encodeModelArray(packed);
      }
      data.i=encodeModelArray(data.i32?indices:Uint16Array.from(indices));
      parts.push([geoms.push(data)-1,materialIndex(material),object.matrixWorld.toArray()]);
    }
  });
  if(!parts.length)throw Error('Aucun maillage n’a été trouvé dans le fichier.');
  const library=validateModelLibrary({version:2,geoms,mats,maps,models:{objet:[parts,size]}});
  return {library,size:meters&&size.every(n=>n>=.005&&n<=20)?size:null};
}

async function importModelFiles(files,fallbackColor='#b7a89c'){
  if(!assetTools.GLTFLoader||!assetTools.OBJLoader||!assetTools.deflateSync)
    throw Error('Les importateurs 3D sont indisponibles dans cette copie de l’atelier.');
  const {primary,companions}=modelFilesForImport(files);
  const manager=new T.LoadingManager();
  const resolver=modelUrlResolver(companions,manager);
  const isObj=primary.name.toLowerCase().endsWith('.obj');
  try{
    const model=isObj?await parseObjFile(primary,companions,manager,colorOr(fallbackColor)):await parseGltfFile(primary,manager,resolver.resolve);
    return {...serializeRenderable(model,!isObj),filename:primary.name};
  }finally{resolver.revoke();}
}
