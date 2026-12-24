function scopedWallFinish(wall,side,room){
  const face=wall[side];
  return face.paintByRoom?.[room]||face;
}
function editWallFinish(wall,side,room){
  const face=wall[side];
  if(!room)return face;
  face.paintByRoom??={};
  return face.paintByRoom[room]??={base:face.base,color:face.color,surface:face.surface};
}
function normalizedWallPaint(rows,material){
  return Object.fromEntries(Object.entries(rows||{}).filter(([id,row])=>validId(id)&&row&&typeof row==='object')
    .slice(0,MAX_WALLS*2).map(([id,row])=>[id,{base:material(row.base,['paint','wallpaper']),
      color:visitHex(row.color),surface:row.surface==='smooth'?'smooth':'plaster'}]));
}
function normalizedWallTiles(rows,material,length,height){
  return (Array.isArray(rows)?rows:[]).slice(0,100).flatMap(row=>{
    if(!row||!validId(row.id)||(row.room&&!validId(row.room)))return [];
    const id=material(row.product,['floor']);
    const start=val(row.start,0,0,length),end=val(row.end,0,0,length);
    const low=val(row.low,0,0,height),top=val(row.top,0,0,height);
    return id&&end-start>EPS&&top-low>EPS?[{id:row.id,room:row.room||'',product:id,start,end,low,top}]:[];
  });
}
function applyRoomPaint(room,product,color){
  room.wall=product;
  room.wallColor=color;
  for(const {wall,side} of roomWallFaces(room.id)){
    Object.assign(editWallFinish(wall,side,room.id),{base:'',color:''});
  }
}
function wallSurfacePieces(wall,side,span,holes,rooms=project.rooms){
  const tiles=(wall[side].tiles||[]).filter(tile=>tile.room===span.room);
  const clipped=tiles.map(tile=>({...tile,start:Math.max(span.start,tile.start),end:Math.min(span.end,tile.end),
    low:Math.max(span.bottom,tile.low),top:Math.min(wall.height,tile.top)}))
    .filter(tile=>tile.end-tile.start>EPS&&tile.top-tile.low>EPS);
  const asOpening=tile=>({start:tile.start,width:tile.end-tile.start,sill:tile.low,height:tile.top-tile.low});
  const baseHoles=[...holes,...clipped.map(asOpening)];
  const base=finishZones(wall,side,span,rooms).map(zone=>({...zone,
    pieces:wallPieces(span.start,span.end,zone.low,zone.top,baseHoles),holes:baseHoles}));
  const tiled=clipped.map((tile,index)=>({...tile,id:tile.product,tile:true,
    pieces:wallPieces(tile.start,tile.end,tile.low,tile.top,[...holes,...clipped.slice(index+1).map(asOpening)])}));
  return [...base,...tiled];
}
function selectionWallRoom(wall,side,x=null){
  const spans=layout.faces.get(wall.id)?.[side]||[];
  if(x!==null){
    const hit=spans.find(span=>within(x,span.start,span.end));
    if(hit)return hit.room;
  }
  return spans.find(span=>span.room===visitRoomState.id)?.room||spans.find(span=>span.room)?.room||'';
}
function elevationSpans(wall,side,room=elevation.room){
  return (layout.faces.get(wall.id)?.[side]||[]).filter(span=>span.room===room);
}
function wallRangeInRoom(wall,side,start,end,low=0){
  return elevationSpans(wall,side).some(span=>span.bottom<=low+EPS&&start>=span.start-EPS&&end<=span.end+EPS);
}
function wallTileProducts(){
  const products=new Map(selectableProducts().filter(p=>p.kind==='floor'&&visitTile(p)).map(p=>[p.id,p]));
  for(const group of marketGroups.values()){
    if(!availableInCatalogue(group.id))continue;
    if(group.category==='tile'&&!products.has(group.id))products.set(group.id,marketProduct(group));
  }
  return products;
}
function elevationTileForm(w,side,wcm,h){
  const rows=(w[side].tiles||[]).filter(tile=>tile.room===elevation.room);
  const tile=byId(rows,elevation.tile);
  const products=wallTileProducts();
  const current=products.get(tile?.product)||products.values().next().value;
  const localStart=tile?(side==='A'?cm(tile.start):wcm-cm(tile.end)):0;
  const fields=fieldGrid(
    selectField('Carrelage','product',renderChoices([...products.values()].map(p=>[p.id,p.name]),tile?.product),'span-all')+
    amountField('Bord gauche (cm)','x',rnd(localStart,1))+
    amountField('Bas depuis le sol (cm)','y',tile?rnd(cm(tile.low),1):0)+
    amountField('Largeur (cm)','width',tile?rnd(cm(tile.end-tile.start),1):'')+
    amountField('Hauteur (cm)','height',tile?rnd(cm(tile.top-tile.low),1):''));
  return `<section class="wall-tiles"><h3>Carrelage mural</h3>
    <div class="wall-inline">${button('Nuancier carrelage','wall-tile-palette')}
    ${button('Dessiner un rectangle','elevation-draw-tile',`aria-pressed="${elevation.placing==='tile'}"`)}
    ${rows.map((row,i)=>button('Zone '+(i+1),'elevation-pick-tile',`data-tile="${row.id}" aria-pressed="${row===tile}"`)).join('')}</div>
    <div class="wall-tile-sample">${materialPreview(current)}</div>
    ${form('elevation-tile',fields,submit(tile?'Appliquer les cotes':'Ajouter la zone')+
      (tile?button('Retirer la zone','elevation-remove-tile','class="danger"'):''))}</section>`;
}
function saveElevationTile(w,side,form){
  const product=wallTileProducts().get(form.elements.product.value);
  if(!product)throw Error('Choisis un carrelage.');
  const length=dist(w.a,w.b);
  const x=range(form,'x',0,cm(length),'Bord gauche')/100;
  const low=range(form,'y',0,cm(w.height),'Hauteur du bas')/100;
  const width=range(form,'width',2,cm(length),'Largeur')/100;
  const height=range(form,'height',2,cm(w.height),'Hauteur')/100;
  const start=side==='A'?x:length-x-width;
  const row={id:elevation.tile||uid(),room:elevation.room,product:product.id,start,end:start+width,low,top:low+height};
  if(row.top>w.height+EPS||!wallRangeInRoom(w,side,row.start,row.end,row.low))
    throw Error('Place le rectangle dans une partie du mur de cette pièce.');
  if(!wallPieces(row.start,row.end,row.low,row.top,layout.openings.get(w.id)||[]).length)
    throw Error('La zone se trouve entièrement dans une ouverture.');
  const tiles=w[side].tiles||[];
  if(!elevation.tile&&tiles.length>=100)throw Error('100 zones au maximum par face.');
  if(commit(()=>{
    saveMarketChoice(product);
    w[side].tiles=[...tiles.filter(tile=>tile.id!==row.id),row];
  }))showElevation(w.id,side,'','',row.room,row.id);
}
function bindWallTileDrawing(svg,pos,w,h,wcm,local){
  if(elevation.placing!=='tile')return;
  let start=null;
  const preview=svg.querySelector('[data-tile-preview]');
  const fields=$('wall-float-content').querySelector('[data-form="elevation-tile"]').elements;
  svg.addEventListener('pointerdown',event=>{
    if(event.button!==0)return;
    const point=pos(event);
    const span=elevationSpans(w,elevation.side).find(span=>within(local(point.x)/100,span.start,span.end));
    if(!span)return;
    const ends=[local(cm(span.start)),local(cm(span.end))];
    start={x:point.x,y:clamp(point.y,0,h-cm(span.bottom)),span,left:Math.min(...ends),right:Math.max(...ends)};
    svg.setPointerCapture(event.pointerId);
  });
  const update=event=>{
    if(!start)return;
    const point=pos(event);
    const x=clamp(point.x,start.left,start.right),y=clamp(point.y,0,h-cm(start.span.bottom));
    const bounds={x:Math.min(x,start.x),y:Math.min(y,start.y),width:Math.abs(x-start.x),height:Math.abs(y-start.y)};
    for(const [key,value] of Object.entries(bounds))preview.setAttribute(key,value);
    return bounds;
  };
  svg.addEventListener('pointermove',update);
  svg.addEventListener('pointerup',event=>{
    const box=update(event);
    start=null;
    if(!box||box.width<2||box.height<2){preview.setAttribute('width',0);return;}
    const left=Math.ceil(box.x*10)/10, bottom=Math.ceil((h-box.y-box.height)*10)/10;
    fields.x.value=left;fields.y.value=bottom;
    fields.width.value=Math.floor((box.x+box.width-left)*10)/10;
    fields.height.value=Math.floor((h-box.y-bottom)*10)/10;
    fields.product.focus({preventScroll:true});
  });
  svg.addEventListener('pointercancel',()=>{start=null;preview.setAttribute('width',0);});
}
function closeWallFloat(){
  $('wall-float').hidden=true;
  $('wall-float-content').replaceChildren();
  elevation={wall:'',side:'A',fixture:'',placing:'',room:'',tile:''};
}
function showWallFloat(title,html){
  const panel=$('wall-float');
  $('wall-float-title').textContent=title;
  $('wall-float-content').innerHTML=html;
  panel.hidden=false;
  positionFloatingPanel(panel,panel.getBoundingClientRect().left,panel.getBoundingClientRect().top);
}
