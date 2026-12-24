import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {createContext,runInContext} from 'node:vm';

const html=await readFile(new URL('../dist/client/index.html',import.meta.url),'utf8');
const surfaces=html.slice(html.indexOf('function scopedWallFinish('),html.indexOf('function newWall('));
const cuts=html.slice(html.indexOf('function wallPieces('),html.indexOf('function scopedWallFinish('));
const rooms=[{id:'sejour',wall:'blanc'},{id:'cuisine',wall:'vert'}];
const wall={height:3,A:{base:'ancienne',color:'#ffffff',wood:''},B:{base:'vert',color:'#112211',wood:''}};
const fixture=createContext({
  wall,rooms,EPS:.0001,clamp:(x,a,b)=>Math.max(a,Math.min(x,b)),
  heightOverlap:(a,b,c,d)=>a<d&&b>c,
  byId:(items,id)=>items.find(item=>item.id===id),
  visitWoodFace:(wall,side)=>wall[side],
  wallFaces:[{wall,side:'A'}],
});
runInContext(cuts+surfaces+'\nfunction roomWallFaces(){return wallFaces;}',fixture);
const evaluate=source=>runInContext(source,fixture);

test('la peinture de pièce remplace sa portion sans toucher les autres pièces ou faces',()=>{
  evaluate("applyRoomPaint(rooms[0],'lin','#efeadc')");
  assert.equal(wall.A.base,'ancienne');
  assert.equal(wall.B.base,'vert');
  assert.equal(evaluate("finishZones(wall,'A',{room:'sejour',bottom:0},rooms)[0].id"),'lin');
  assert.equal(evaluate("finishZones(wall,'A',{room:'cuisine',bottom:0},rooms)[0].id"),'ancienne');
});

test('la zone de carrelage déduit les ouvertures et ne double pas la surface peinte',()=>{
  wall.A.tiles=[{id:'test',product:'mosaique',room:'sejour',start:.5,end:2,low:0,top:2}];
  const result=evaluate(`wallSurfacePieces(wall,'A',{room:'sejour',start:0,end:3,bottom:0},
    [{start:1,width:1,sill:0,height:2}],rooms).map(zone=>pieceArea(zone.pieces))`);
  assert.deepEqual(Array.from(result),[6,1]);
  assert.equal(evaluate("wallSurfacePieces(wall,'A',{room:'cuisine',start:0,end:3,bottom:0},[],rooms).length"),1);
});
