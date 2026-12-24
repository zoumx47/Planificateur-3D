def integrate_walls(s, read):
    def edit(a,b):
        nonlocal s
        if a not in s: raise ValueError(a[:160])
        s=s.replace(a,b,1)

    edit('</style>',read('atelier/wall-finishes.css')+'</style>')
    edit('<div id="wall-options"', '''<section id="wall-float" class="light-window" aria-labelledby="wall-float-title" hidden>
      <div id="wall-float-head" class="light-window-head"><h2 id="wall-float-title">Options du mur</h2>
      <button type="button" class="icon-button" data-action="close-wall-float" aria-label="Fermer les options du mur">×</button></div>
      <div id="wall-float-content"></div></section>
    <div id="wall-options"''')
    edit('function finishZones(',read('atelier/wall-finishes.js')+'\nfunction finishZones(')
    edit('const face=wall[side];\n  const room=byId(rooms,span.room);','const face=scopedWallFinish(wall,side,span.room);\n  const room=byId(rooms,span.room);')
    edit('woodByRoom:normalizedVisitWood(side?.woodByRoom,mat,h)','woodByRoom:normalizedVisitWood(side?.woodByRoom,mat,h),\n      paintByRoom:normalizedWallPaint(side?.paintByRoom,mat),\n      tiles:normalizedWallTiles(side?.tiles,mat,dist(cleanPoint(wall.a),cleanPoint(wall.b)),h)')
    edit('  wall.fixtures=installed.filter', '''  for(const side of ['A','B']){
    const tiles=wall[side].tiles||[];
    next[side].tiles=tiles.filter(tile=>tile.end>actualCut+EPS)
      .map(tile=>({...tile,start:Math.max(0,tile.start-actualCut),end:tile.end-actualCut}));
    wall[side].tiles=tiles.filter(tile=>tile.start<actualCut-EPS)
      .map(tile=>({...tile,end:Math.min(tile.end,actualCut)}));
  }
  wall.fixtures=installed.filter''')
    edit('for(const zone of finishZones(wall,side,span)){','for(const zone of wallSurfacePieces(wall,side,span,holes)){')
    edit('const key=zone.id+\'/\'+span.room;\n        const finish=wall[side];','const key=zone.id+\'/\'+span.room+\'/\'+!!zone.tile;\n        const finish=scopedWallFinish(wall,side,span.room);')
    edit("const shouldPaint=!wood&&", "const shouldPaint=!zone.tile&&!wood&&")
    edit("""        const pieces=wallPieces(span.start,span.end,zone.low,zone.top,holes);
        facadeQuads(g,pieces,material,prod,side,offset,{type:'wall',id:wall.id,side});
        if(wood)decorStrips(g,wall,side,{...span,...zone},material,prod,holes);""",
         """        facadeQuads(g,zone.pieces,material,prod,side,offset,{type:'wall',id:wall.id,side,room:span.room});
        if(wood)decorStrips(g,wall,side,{...span,...zone},material,prod,zone.holes);""")
    edit("""for(const zone of finishZones(wall,side,span,floor.rooms)){
            const area=pieceArea(wallPieces(span.start,span.end,zone.low,zone.top,openings));""",
         """for(const zone of wallSurfacePieces(wall,side,span,openings,floor.rooms)){
            const area=pieceArea(zone.pieces);""")
    edit("if(target?.type==='fixture'){showElevation(target.wall,target.side,target.id);return;}","if(target?.type==='fixture'){const wall=byId(project.walls,target.wall);\n      showElevation(target.wall,target.side,target.id,'',selectionWallRoom(wall,target.side,byId(wall.fixtures,target.id)?.x??null));return;}")
    edit("if(target?.type==='wall'&&cameraMode==='walk'){showElevation(target.id,target.side);return;}","if(target?.type==='wall'){showElevation(target.id,target.side,'','',target.room);return;}")
    edit("if(action==='open-elevation'){showElevation(id,side);return;}", "if(action==='close-wall-float'){closeWallFloat();return;}\n  if(action==='open-elevation'){showElevation(id,side,'','',clicked.dataset.room);return;}")
    edit("    if(!lightWindow.hidden){closeLightWindow();return;}","    if(!modal.open&&!$('wall-float').hidden){closeWallFloat();return;}\n    if(!lightWindow.hidden){closeLightWindow();return;}")
    edit("  tab=next;\n","  closeWallFloat();\n  tab=next;\n")
    edit("function resetLevelInterface(){","function resetLevelInterface(){\n  closeWallFloat();")
    edit("function selectVisitRoom(id){\n  if(!projectRoom(id))return;","function selectVisitRoom(id){\n  if(!projectRoom(id))return;\n  closeWallFloat();")
    edit("function restoreHistory(from,to){","function restoreHistory(from,to){\n  closeWallFloat();")
    edit("  const face=w[side],trim=visitWoodFace(w,side,visitWallRoom(w,side));",
         "  const room=visitWallRoom(w,side);\n  const face=scopedWallFinish(w,side,room),trim=visitWoodFace(w,side,room);")
    edit("obj=>p=>{obj.wall=p.id;obj.wallColor='';}","obj=>p=>applyRoomPaint(obj,p.id,'')")
    edit("obj=>p=>{obj[side].base=p.id;obj[side].color='';}","obj=>p=>Object.assign(editWallFinish(obj,side,visitWallRoom(obj,side)),{base:p.id,color:''})")
    edit("else {w[side].base='';w[side].color='';}","else Object.assign(editWallFinish(w,side,visitWallRoom(w,side)),{base:'',color:''});")
    start=s.index('function visitPaint(room,color,clear=false){')
    end=s.index('function resetVisitRoom',start)
    s=s[:start]+'''function visitPaint(room,color,clear=false){
  const product=productOf(room.wall)?.kind==='wallpaper'?DEFAULT_PAINT:room.wall;
  applyRoomPaint(room,product,color);
  if(clear){room.trim=color;room.warm=35;}
}
'''+s[end:]
    edit('if(wall[side].woodByRoom)delete wall[side].woodByRoom[record.id];',
         '''if(wall[side].woodByRoom)delete wall[side].woodByRoom[record.id];
      if(wall[side].paintByRoom)delete wall[side].paintByRoom[record.id];
      wall[side].tiles=(wall[side].tiles||[]).filter(tile=>tile.room!==record.id);''')
    # Preserve the selected room when switching between elevation edits.
    start=s.index('function faceFallback(')
    end=s.index('function normalizedFixtures',start)
    s=s[:start]+s[end:]
    edit("function showElevation(id,side='A',fixture='',placing=''){",
         "function showElevation(id,side='A',fixture='',placing='',room, tile=''){")
    edit("""  selection={type:'wall',id,side};
  elevation={wall:id,side,fixture,placing};
  const wcm=cm(dist(w.a,w.b)),h=cm(w.height),face=w[side],color=faceColor(w,side);""",
         """  const same=elevation.wall===id&&elevation.side===side;
  room??=same?elevation.room:selectionWallRoom(w,side);
  selection={type:'wall',id,side,room};
  elevation={wall:id,side,fixture,placing,room,tile};
  const wcm=cm(dist(w.a,w.b)),h=cm(w.height),face=scopedWallFinish(w,side,room);
  const record=projectRoom(room);
  const color=face.color||(!face.base&&record?.wallColor)||productOf(face.base||record?.wall)?.color||'#efede6';
  const portion=elevationSpans(w,side,room);
  const belongs=f=>portion.some(span=>within(f.x,span.start,span.end));""")
    edit("filter(f=>!f.hidden&&f.side===side);\n  const hidden=(w.fixtures||[]).filter(f=>f.hidden&&f.side===side);",
         "filter(f=>!f.hidden&&f.side===side&&belongs(f));\n  const hidden=(w.fixtures||[]).filter(f=>f.hidden&&f.side===side&&belongs(f));")
    edit("const trim=visitWoodFace(w,side,visitWallRoom(w,side));\n  const wood=", "const trim=visitWoodFace(w,side,room);\n  const wood=")
    edit('  const openings=holes.map(o=>{','  const openings=holes.filter(o=>wallRangeInRoom(w,side,o.start,o.start+o.width,o.sill)).map(o=>{')
    edit("const sideControls=['A','B'].map(s=>button(escapeHtml(elevationSideLabel(w,s)),'elevation-side',`data-side=\"${s}\" aria-pressed=\"${side===s}\"`)).join('');",
         """const sideControls=room?'<p class="lead">'+escapeHtml(record?.name||'Pièce')+'</p>':
    ['A','B'].map(s=>button(escapeHtml(elevationSideLabel(w,s)),'elevation-side',`data-side="${s}" aria-pressed="${side===s}"`)).join('');
  const rect=(a,b,low,top)=>`x="${Math.min(local(cm(a)),local(cm(b)))}" y="${h-cm(top)}" width="${cm(b-a)}" height="${cm(top-low)}"`;
  const clip=portion.map(s=>`<rect ${rect(s.start,s.end,s.bottom,w.height)}/>`).join('');
  const tiles=portion.flatMap(s=>wallSurfacePieces(w,side,s,holes).filter(zone=>zone.tile)).map(zone=>
    zone.pieces.map(([a,b,low,top])=>`<rect ${rect(a,b,low,top)} fill="${escapeHtml(productOf(zone.id)?.color||'#d7cdbf')}" stroke="#fff" stroke-width=".7"/>`).join('')).join('');
  const y=$('wall-float-content').scrollTop;""")
    edit("openDialog('Vue de face · Mur '+(project.walls.indexOf(w)+1),`", "showWallFloat('Vue de face · Mur '+(project.walls.indexOf(w)+1),`")
    edit("${placing?'Clique sur une zone pleine pour placer '+fixtureLabels[placing].toLowerCase()+'.':",
         "${placing==='tile'?'Glisse sur le mur pour tracer le rectangle.':placing?'Clique sur une zone pleine pour placer '+fixtureLabels[placing].toLowerCase()+'.':")
    edit('<svg id="elevation-view" viewBox=', '<svg id="elevation-view" data-drawing="${placing}" viewBox=')
    edit("""      <rect width="${wcm}" height="${h}" fill="${escapeHtml(color)}"/>${bg}
      <rect width="${wcm}" height="${h}" fill="url(#wall-grid)" pointer-events="none"/>${openings}${marks}""",
         """      <defs><clipPath id="wall-room-clip">${clip}</clipPath></defs>
      <rect width="${wcm}" height="${h}" fill="#c6ceca"/>
      <g clip-path="url(#wall-room-clip)">
        <rect width="${wcm}" height="${h}" fill="${escapeHtml(color)}"/>${bg}${tiles}
        <rect width="${wcm}" height="${h}" fill="url(#wall-grid)" pointer-events="none"/>${openings}${marks}
      </g>
      <rect data-tile-preview width="0" height="0" fill="#438e7960" stroke="#12664e" stroke-width="1" pointer-events="none"/>""")
    edit("""</div>${fixtureForm}${openingForm}`, 'elevation',true);
  bindElevation(w,h,wcm,local);""",
         """</div>${fixtureForm}${openingForm}${elevationTileForm(w,side,wcm,h)}`);
  $('wall-float-content').scrollTop=y;
  bindElevation(w,h,wcm,local);
  if(placing==='tile')$('elevation-view').scrollIntoView({block:'nearest'});""")
    edit('  if(!fixtureFits(w,f,layout.openings.get(w.id)||[]))',
         "  if(!wallRangeInRoom(w,f.side,f.x-plateSize/2,f.x+plateSize/2,f.y-plateSize/2)||!fixtureFits(w,f,layout.openings.get(w.id)||[]))")
    edit("  const fixtureList=$('elevation-fixtures');","  if(elevation.placing==='tile'){bindWallTileDrawing(svg,pos,w,h,wcm,local);return;}\n  const fixtureList=$('elevation-fixtures');")
    edit("const open=id=>{closeDialog();selection=", "const open=id=>{closeWallFloat();selection=")
    edit("const {side,fixture,placing}=elevation,face=w[side];",
         "const {side,fixture,placing,room,tile}=elevation;")
    edit("if(action==='elevation-side')showElevation(w.id,clicked.dataset.side);",
         """if(action==='elevation-side')showElevation(w.id,clicked.dataset.side,'','',selectionWallRoom(w,clicked.dataset.side));
  else if(action==='elevation-draw-tile')showElevation(w.id,side,'',placing==='tile'?'':'tile',room,'');
  else if(action==='elevation-pick-tile')showElevation(w.id,side,'','',room,clicked.dataset.tile);
  else if(action==='elevation-remove-tile'&&tile){
    if(commit(()=>{w[side].tiles=w[side].tiles.filter(row=>row.id!==tile||row.room!==room);}))showElevation(w.id,side);
  }""")
    edit("if(action==='elevation-color-reset')face.color='';else editVisitWoodFace(w,side,visitWallRoom(w,side)).wood='';",
         "if(action==='elevation-color-reset')editWallFinish(w,side,room).color='';else editVisitWoodFace(w,side,room).wood='';")
    edit("if(wood)editVisitWoodFace(w,side,visitWallRoom(w,side)).wood=p.id;else{face.base=p.id;face.color='';}",
         "if(wood)editVisitWoodFace(w,side,room).wood=p.id;else Object.assign(editWallFinish(w,side,room),{base:p.id,color:''});")
    edit("const {side,fixture}=elevation,face=w[side],length=dist(w.a,w.b);",
         """const {side,fixture,room}=elevation,length=dist(w.a,w.b);
  if(name==='elevation-tile'){saveElevationTile(w,side,form);return;}""")
    edit("const material=productOf(face.base||faceFallback(w,side));\n    if(commit(()=>{",
         "const material=productOf(scopedWallFinish(w,side,room).base||projectRoom(room)?.wall);\n    if(commit(()=>{\n      const face=editWallFinish(w,side,room);")
    edit("    const room=visitWallRoom(w,side);\n    const woodHeight=", "    const woodHeight=")
    edit("    if(commit(()=>project.openings.push(o),{geometry:true}))showElevation", """    if(!wallRangeInRoom(w,side,o.start,o.start+o.width,o.sill))throw Error('Place l’ouverture dans la portion de mur de cette pièce.');
    if(commit(()=>project.openings.push(o),{geometry:true}))showElevation""")
    edit("function editVisitWoodFace(wall,side,roomId){","function editVisitWoodFace(wall,side,roomId){")
    start=s.index('  const spans=layout.faces.get(wall.id)[side];',s.index('function editVisitWoodFace'))
    end=s.index('  face.woodByRoom??=',start)
    s=s[:start]+s[end:]
    edit('function positionLightWindow(x,y){\n  lightWindow.style.right=', 'function positionLightWindow(x,y){positionFloatingPanel(lightWindow,x,y);}\nfunction positionFloatingPanel(panel,x,y){\n  panel.style.right=')
    start=s.index('  const w=lightWindow.offsetWidth')
    end=s.index('async function boot()',start)
    s=s[:start]+'''  const w=panel.offsetWidth,h=panel.offsetHeight;
  panel.style.left=clamp(x,4,Math.max(4,innerWidth-w-4))+'px';
  panel.style.top=clamp(y,4,Math.max(4,innerHeight-h-4))+'px';
}
function bindFloatingPanel(panel,handle){
  let drag=null;
  handle.addEventListener('pointerdown',event=>{
    if(event.button!==0||event.target.closest('button'))return;
    const r=panel.getBoundingClientRect();
    drag={id:event.pointerId,x:event.clientX-r.left,y:event.clientY-r.top};
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointermove',event=>{
    if(drag?.id===event.pointerId)positionFloatingPanel(panel,event.clientX-drag.x,event.clientY-drag.y);
  });
  handle.addEventListener('lostpointercapture',()=>{drag=null;});
  window.addEventListener('resize',()=>{
    if(panel.hidden)return;
    const r=panel.getBoundingClientRect();
    positionFloatingPanel(panel,r.left,r.top);
  });
}
bindFloatingPanel(lightWindow,$('light-window-head'));
bindFloatingPanel($('wall-float'),$('wall-float-head'));

'''+s[end:]
    edit("${selectedWall?wallPanel(selectedWall,selection.side||'A'):''}","")
    edit("  const selectedWall=selection?.type==='wall'&&byId(project.walls,selection.id);\n","")
    edit("'open-elevation',editId('wall',wall.id,side))","'open-elevation',editId('wall',wall.id,side)+' data-room=\"'+id+'\"')")
    edit("    selection=target;\n    if(cameraMode", "    closeWallFloat();\n    selection=target;\n    if(cameraMode")
    edit("  selection=null;renderInspector();stageHint();schedule3D();\n}","  closeWallFloat();selection=null;renderInspector();stageHint();schedule3D();\n}")
    edit("  openDialog(wall?'Caractéristiques du mur':'Prochain mur',form", "  showWallFloat(wall?'Caractéristiques du mur':'Prochain mur',form")
    edit(",'wall-options');\n}", ");\n}")
    edit("    closeDialog();\n    if(wall&&tool==='walls'){","    closeWallFloat();\n    if(wall&&tool==='walls'){")
    return s
