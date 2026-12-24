function ikeaModelDefinition(product){
  if(!product.model.startsWith('ikea-'))return null;
  const family=product.model.slice(5);
  return Object.hasOwn(ikeaModelBuilders,family)?ikeaModelBuilders[family]:null;
}

function buildIkeaModel(group,product,w,d,h,build){
  const wood=/bois|bouleau|plaqué|frêne|chêne|pin\b|noyer/i.test(product.name);
  const frame=finish(product.color,wood?'wood':'plain');
  const cushion=finish(product.color,'cloth');
  const dark=paint('#353332',.53,.22);
  const lightWood=finish('#b99565','wood');
  const panel=(x,y,z,width,height,depth,mat=frame)=>box(group,mat,x,y,z,width,height,depth);
  const solid=(x,y,z,width,height,depth,mat=cushion)=>{
    const r=Math.min(width,height,depth)*.16;
    const x0=-width/2+r,x1=width/2-r,y0=-height/2+r,y1=height/2-r;
    const profile=new T.Shape();
    profile.moveTo(x0,y0);profile.lineTo(x1,y0);profile.lineTo(x1,y1);profile.lineTo(x0,y1);profile.closePath();
    return geo(group,new T.ExtrudeGeometry(profile,{depth:depth-2*r,bevelEnabled:true,
      bevelThickness:r,bevelSize:r,bevelSegments:3,steps:1}),mat,x,y,z-depth/2+r);
  };
  const beam=(a,b,width,depth,mat=frame)=>{
    const start=new V(...a),end=new V(...b),delta=end.sub(start),mid=start.clone().addScaledVector(delta,.5);
    const mesh=panel(mid.x,mid.y,mid.z,width,delta.length(),depth,mat);
    mesh.quaternion.setFromUnitVectors(new V(0,1,0),delta.normalize());
    return mesh;
  };
  const legs=(top,width,inset=.09,mat=frame,splay=0)=>{
    for(const x of [-1,1])for(const z of [-1,1]){
      const a=w*(.5-inset)*x,b=d*(.5-inset)*z;
      beam([a+splay*x,0,b+splay*z],[a,top,b],width,width,mat);
    }
  };
  build({group,product,w,d,h,frame,cushion,dark,lightWood,panel,solid,beam,legs});
}

function ikeaShelves({w,d,h,panel},cubeGrid){
  const t=cubeGrid?3.5:1.9;
  const cols=cubeGrid?Math.max(1,Math.round((w-t)/36)):Math.max(1,Math.round(w/80));
  const rows=cubeGrid?Math.max(1,Math.round((h-t)/36)):h>220?7:h>145?6:3;
  const base=cubeGrid?t:7;
  if(!cubeGrid)panel(0,h/2,-d/2+.5,w-2*t,h,1);
  for(let col=0;col<=cols;col++)panel((w-t)*(col/cols-.5),h/2,0,t,h,d);
  for(let row=0;row<=rows;row++){
    const y=base-t/2+(h-base)*(row/rows);
    panel(0,y,0,w-2*t,t,d);
  }
}

function ikeaDrawers({group,product,w,d,h,frame,dark,panel,legs}){
  const count=Number(product.name.match(/(\d+)\s+tiroirs/i)?.[1])||3;
  const rows=count===8?[4,2,2]:count===6?[2,2,2]:Array.from({length:count},()=>1);
  const base=h*.125, top=h-2.6,t=1.9;
  legs(base,3.8,.07);
  for(const x of [-w/2+t,w/2-t])panel(x,(base+top)/2,0,2*t,top-base,d-2);
  panel(0,top+1.3,0,w,2.6,d);
  panel(0,(base+top)/2,-d/2+1,w-2*t,top-base,1.3);
  const step=(top-base)/rows.length;
  rows.forEach((cols,row)=>{
    const cell=(w-2*t)/cols,y=top-(row+.5)*step;
    for(let i=0;i<cols;i++){
      const x=(i+.5-cols/2)*cell;
      panel(x,y,d/2-1,cell-.5,step-.55,2,frame);
      for(const grip of cell>46?[-.21,.21]:[0]){
        cy(group,dark,x+grip*cell,y+step*.15,d/2+.65,1.05,1.9).rotation.x=Math.PI/2;
      }
    }
  });
}

function ikeaBesta({product,w,d,h,frame,panel,legs}){
  const bays=Math.max(1,Math.round(w/60)),top=h-1.6,base=Math.min(h*.18,10),t=1.8;
  const bay=(w-t)/bays;
  legs(base,4,.075,frame);
  for(const y of [base,top])panel(0,y,0,w,3.2,d);
  panel(0,(top+base)/2,-d/2+1,w,top-base,1.2);
  for(let i=0;i<=bays;i++)panel((i-bays/2)*bay,(top+base)/2,0,t,top-base,d);
  const unit=product.name.toLowerCase();
  for(let i=0;i<bays;i++){
    const x=(i+.5-bays/2)*bay;
    if(/avec portes|tiroirs|lappviken|sindvik|selsviken/.test(unit)){
      panel(x,(top+base)/2,d/2+.15,bay-.45,top-base-3.5,1.55);
      if(/sindvik/.test(unit))panel(x,(top+base)/2,d/2+.95,bay*.79,(top-base)*.64,.18,gl);
    }else{
      panel(x,(top+base)/2,1,bay-t,1.7,d-3);
    }
  }
}

function ikeaTable({group,product,w,d,h,frame,dark,panel,solid,legs},kind){
  if(kind==='norden'){
    const mid=Math.min(32,w*.35),leaf=(w-mid)/2;
    panel(0,h-1,0,mid-.2,2,d);
    for(const x of [-1,1]){
      panel(x*(mid+leaf)/2,h-1,0,leaf-.25,2,d);
      panel(x*(mid/2-1.8),h*.46,0,3.4,h*.92,d-10);
      panel(x*w*.38,h*.46,(x>0?1:-1)*d*.32,3.2,h*.92,3.8);
      panel(x*w*.22,h*.19,(x>0?1:-1)*d*.32,w*.37,3.5,2.4);
    }
    for(const side of [-1,1])for(let row=0;row<3;row++){
      const y=h*(.34+row*.16);
      panel(0,y,side*d*.476,mid-3,h*.15,2);
      panel(0,y+1,side*d*.5,4,.7,1,dark);
    }
    return;
  }
  const top=kind==='lack'?Math.min(5,h*.12):2.5;
  const round=kind==='lisabo'&&Math.abs(w-d)<.1;
  if(round)cy(group,frame,0,h-top/2,0,w/2,top);
  else if(kind==='lisabo')solid(0,h-top/2,0,w,top,d,frame);
  else panel(0,h-top/2,0,w,top,d);
  if(kind==='trotten'||kind==='mittzon'){
    const stand=kind==='mittzon'?frame:dark;
    for(const x of [-w*.39,w*.39]){
      panel(x,(h-top)/2,0,5,h-top,4.2,stand);
      panel(x,1.7,0,5.6,3.4,d*.82,stand);
    }
    panel(0,h-top-3,0,w*.85,4,5,stand);
    return;
  }
  const support=kind==='lack'?Math.min(w,d)*.085:kind==='lisabo'?3.8:3.2;
  if(kind==='micke'){
    panel(w*.48,(h-top)/2,0,2.3,h-top,d);
    panel(-w*.48,(h-top)/2,0,2.3,h-top,d);
    panel(-w*.115,h-9,d/2-1,w*.71,12,2);
    if(w>95){
      panel(w*.34,(h-top)/2,d/2-1,w*.26,h-top-9,2);
      panel(w*.26,h*.60,d/2+.1,.9,5,1.1,dark);
    }
    panel(-w*.09,h-10,d/2+.2,7,.8,.8,dark);
    return;
  }
  legs(h-top,support,kind==='lack'?.057:round?.19:.104,frame,kind==='lisabo'?3.1:0);
  if(kind==='lack'&&/table basse/i.test(product.name)&&w>63)panel(0,h*.32,0,w*.82,2.2,d*.83);
}

function ikeaSofa({product,w,d,h,frame,dark,solid,legs},family){
  const seatCount=Number(product.name.match(/([23])\s*places/i)?.[1])||2;
  const arm=w*(family==='kivik'?.16:family==='klippan'?.085:.112);
  const seat=h*(family==='kivik'?.49:.54),base=Math.max(4,h*.08);
  const leg=family==='kivik'?3.1:5.5;
  legs(base,leg,.09,family==='ektorp'?frame:dark);
  solid(0,(seat+base)/2-h*.05,0,w,seat-base-h*.1,d*.96);
  const seatWidth=(w-2*arm)/seatCount;
  for(let i=0;i<seatCount;i++){
    const x=(i+.5-seatCount/2)*seatWidth;
    solid(x,seat-h*.06,d*.065,seatWidth-.6,h*.17,d*.72);
    const back=solid(x,h*.75,-d*.347,seatWidth-.55,h*.45,d*.24);
    back.rotation.x=-.13;
  }
  solid(0,h*.65,-d*.45,w-2.5,h*.51,d*.12);
  for(const side of [-1,1]){
    const x=side*(w-arm)/2;
    solid(x,seat*.84,0,arm,seat*.99,d*.95);
    const y=seat+(family==='kivik'?2:h*.12);
    if(family==='ektorp')solid(x,y,d*.018,arm*1.16,h*.23,d*.89);
    else solid(x,y,0,arm,h*.18,d*.94);
  }
}

const ikeaModelBuilders={
  billy:spec=>ikeaShelves(spec,false),
  kallax:spec=>ikeaShelves(spec,true),
  hemnes:ikeaDrawers,
  besta:ikeaBesta,
  lack:spec=>ikeaTable(spec,'lack'),
  norden:spec=>ikeaTable(spec,'norden'),
  lisabo:spec=>ikeaTable(spec,'lisabo'),
  micke:spec=>ikeaTable(spec,'micke'),
  trotten:spec=>ikeaTable(spec,'trotten'),
  mittzon:spec=>ikeaTable(spec,'mittzon'),
  klippan:spec=>ikeaSofa(spec,'klippan'),
  ektorp:spec=>ikeaSofa(spec,'ektorp'),
  vimle:spec=>ikeaSofa(spec,'vimle'),
  kivik:spec=>ikeaSofa(spec,'kivik'),
  poang({w,d,h,lightWood,beam,solid}){
    for(const x of [-w*.455,w*.455]){
      const base=[[x,2,-d*.47],[x,2,d*.26],[x,h*.59,d*.36],[x,h*.58,-d*.30]];
      for(let i=1;i<base.length;i++)beam(base[i-1],base[i],2.7,4.3,lightWood);
      beam([x,h*.40,d*.43],[x,h*.88,-d*.45],2.5,3.8,lightWood);
    }
    solid(0,h*.408,d*.13,w*.81,h*.095,d*.57).rotation.x=.12;
    solid(0,h*.678,-d*.28,w*.78,h*.58,d*.12).rotation.x=-.37;
    solid(0,h*.912,-d*.407,w*.62,h*.133,d*.133).rotation.x=-.37;
  },
  strandmon({w,d,h,frame,solid,legs}){
    legs(h*.137,3.6,.105,frame,2.7);
    solid(0,h*.29,d*.015,w*.97,h*.32,d*.94);
    solid(0,h*.43,d*.062,w*.73,h*.16,d*.75);
    solid(0,h*.69,-d*.345,w*.82,h*.62,d*.26).rotation.x=-.12;
    for(const x of [-w*.437,w*.437]){
      solid(x,h*.49,d*.033,w*.16,h*.22,d*.90);
      solid(x,h*.775,-d*.30,w*.19,h*.31,d*.36).rotation.x=-.15;
    }
  },
  stefan({w,d,h,frame,panel,beam,legs}){
    const seat=h*.53;
    legs(seat,3.1,.075);
    panel(0,seat,0,w,2.8,d*.86);
    for(const x of [-w*.432,w*.432])beam([x,seat,-d*.34],[x,h,-d*.47],3.1,3.1);
    for(const y of [.77,.92])panel(0,h*y,-d*(.29+y*.14),w*.86,5,2,frame);
  },
  janinge({group,w,d,h,frame,dark,solid}){
    cy(group,dark,0,1.5,0,Math.min(w,d)*.47,3);
    cy(group,steel,0,h*.42,0,2.7,h*.80);
    cy(group,steel,0,h*.31,d*.22,d*.19,2.1);
    solid(0,h*.81,0,w*.94,h*.095,d*.86,frame);
    solid(0,h*.898,-d*.37,w*.78,h*.19,d*.15,frame).rotation.x=-.16;
  },
  tarva({w,d,h,frame,panel,solid,legs}){
    const side=h*.36;
    legs(side,5.4,.03);
    for(const x of [-w*.485,w*.485])panel(x,side,0,3.7,12,d);
    panel(0,side,d*.481,w,12,3.7);
    for(const x of [-w*.46,w*.46])panel(x,h/2,-d*.48,5,h,5,frame);
    for(const y of [.56,.73,.92])panel(0,h*y,-d*.48,w,7,3.8,frame);
    const mattress=solid(0,side+11,0,w-8,20,d-9,paint('#ece7db',.89));
    mattress.receiveShadow=true;
  }
};
