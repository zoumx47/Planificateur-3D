import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import worker,{huboCandidates,mergedOffers} from '../dist/server/index.js';
import {parseMerchant,merchantURL,makeReader,robotsRules,robotsAllows,impermoCandidates} from '../worker/merchants.mjs';

const hub='https://www.hubo.be/fr/p/levis-peinture-murale-interieur-mat-4l-blanc/536129/';
const tile='https://www.impermo.be/fr/carrelages-sol/dinant-1733#/reference-142095';
const paint=`<script type="application/ld+json">${JSON.stringify({
  '@type':'Product',name:'Levis peinture murale intérieur mat 4l blanc',sku:'536129',gtin:'5412271256966',
  brand:{name:'Levis'},category:'muur-en-plafondverf',offers:{'@type':'Offer',price:'80.99',priceCurrency:'EUR',availability:'InStock'}
})}</script><span>Rendement par Litre</span><span>11 m²</span>`;
const ceramic=`<script>var combinations={"31296":{"reference":"142095","price":19.99,"price_per_box":29.2578,"area_per_box":"1.46410000","sales_unit":"1","name":"Carrelage en céramique Dinant Dark","width":"60.50","length":"60.50"},"123":{"reference":"146259","sales_unit":"1","price":19.99,"price_per_box":28.79,"area_per_box":"1.44","name":"Carrelage Naos Poli","description":"Ce carrelage céramique mural de 30 x 60 cm"}};</script>`;

test('les montants sont liés à la bonne référence et au conditionnement',()=>{
  const [a]=parseMerchant(paint,hub,'paint');
  assert.deepEqual([a.sku,a.pack,a.coverage,a.price,a.stock,a.gtin],['536129',4,11,80.99,'in','05412271256966']);
  const [b]=parseMerchant(ceramic,tile,'tile');
  assert.deepEqual([b.sku,b.pack,b.price,b.width],['142095',1.4641,29.26,.605]);
  assert.equal(parseMerchant(ceramic,tile.replace('142095','146259'),'tile')[0].use,'wall');
  assert.throws(()=>parseMerchant(paint.replace('EUR','USD'),hub,'paint'));
  assert.throws(()=>parseMerchant(paint,hub.replace('536129','536128'),'paint'));
});

test('le tarif fabricant du parquet en place devient un prix par paquet',async()=>{
 const url='https://www.quick-step.be/fr-be/sol-stratifie/impressive/im1848_chene-classique-naturel';
 const markup='<script type="application/ld+json">'+JSON.stringify({
  '@type':'Product',name:'Chêne classique naturel',sku:'IM1848',offers:{'@type':'Offer',price:32.95,priceCurrency:'EUR',availability:'InStock'}
 })+'</script><span data-webid="product-price">32,95 <span>€/m&#178;</span></span>'+
 '<input data-packed-size="1,835" data-webid="quantity-input">'+
 '<tr><td data-webid="pdp-spec-row-name">Largeur</td><td>190 mm</td></tr>';
 const reader=makeReader(async address=>{
  const {pathname}=new URL(address);
  if(pathname==='/robots.txt')return new Response(null,{status:307,headers:{Location:'/robots'}});
  if(pathname==='/robots')return new Response('User-agent: *\nDisallow: /services');
  assert.equal(address,url);
  return new Response(markup);
 });
 const [offer]=parseMerchant(await reader(url),url,'parquet');
 assert.deepEqual([offer.sku,offer.price,offer.pack,offer.width],['IM1848',60.46,1.835,.19]);
 assert.throws(()=>parseMerchant(markup.replace('€/m&#178;','€/paquet'),url,'parquet'));
});

test('la collecte respecte les rayons, les robots et les limites de destination',()=>{
 const rules=robotsRules('User-agent: *\nDisallow: /fr/p/\nAllow: /fr/p/fiche/12345/\nDisallow: /fr/secret$');
 assert.equal(robotsAllows(rules,'/fr/p/fiche/12345/'),true);
 assert.equal(robotsAllows(rules,'/fr/p/fiche/98765/'),false);
 assert.equal(robotsAllows(rules,'/fr/secret-autre'),true);
 assert.throws(()=>merchantURL('https://www.hubo.be@localhost/fr/p/faux/12345/'));
 assert.throws(()=>merchantURL('https://www.hubo.be/fr/client/mes-donnees/'));
 assert.equal(huboCandidates(`<loc>${hub}</loc><loc>${hub.replace('/fr/','/nl/')}</loc>`,'paint').length,1);
 assert.equal(impermoCandidates(`<a href="${tile}"></a><a href="${tile.replace('142095','142096')}"></a>`,'tile').length,1);
});

test('les pots sont combinés par enseigne et les cartons restent entiers',async()=>{
 const code=await fs.readFile(new URL('../atelier/purchase.js',import.meta.url),'utf8');
 const context=vm.createContext({});
 const solve=vm.runInContext(code+'\nplanMarketPurchase',context);
 const offers=[
  {price:42,pack:2.5,source:'hubo',stock:'in'},
  {price:70,pack:5,source:'hubo',stock:'in'},
  {price:1,pack:2.5,source:'hubo',stock:'out'},
  {price:49,pack:5,source:'brico',stock:'in'},
  {price:70,pack:2.5,source:'brico',stock:'in'}
 ];
 const paint=solve(offers,7.3,'paint');
 assert.equal(paint.source,'brico');
 assert.equal(paint.cents,9800);
 assert.equal(paint.quantity,10);
 const mix=solve(offers.slice(0,3),7.3,'paint');
 assert.equal(mix.cents,11200);
 assert.equal(mix.quantity,7.5);
 assert.equal(mix.order.length,2);
 const floor=solve([{price:29.26,pack:1.4641,source:'impermo',stock:'unknown'}],10,'tile');
 assert.equal(floor.count,7);
 assert.equal(floor.cents,20482);
});

test('le catalogue est consultable sans contacter un marchand, le bouton suffit à actualiser',async()=>{
 const captured=globalThis.fetch;
 let calls=0,published=null;
 globalThis.fetch=async input=>{
   calls++;
   const url=new URL(input);
   if(url.pathname==='/robots.txt')return new Response('User-agent: *\nAllow: /');
   if(input===hub)return new Response(paint);
   return new Response('blocked',{status:403});
 };
 const env={
  ASSETS:{fetch:async()=>Response.json({offers:[]})},
  CATALOGUE:{get:async()=>published?{json:async()=>published,etag:'saved'}:null,
    put:async(k,v)=>{published=JSON.parse(v);return {etag:'saved'};}}
 };
 try{
   const url='https://atelier.test';
   const initial=await (await worker.fetch(new Request(url+'/api/catalogue'),env)).json();
   assert.deepEqual(initial.offers,[]);
   assert.equal(calls,0);
   const payload={targets:[{key:'test',url:hub,category:'paint',sku:'536129'}]};
   const disallowed=await worker.fetch(new Request(url+'/api/prix-recents',{method:'POST',
    headers:{origin:'https://elsewhere.test','content-type':'application/json','x-atelier-plan':'actualisation'},body:JSON.stringify(payload)}),env);
   assert.equal(disallowed.status,403);
   assert.equal(calls,0);
   const update=await worker.fetch(new Request(url+'/api/prix-recents',{method:'POST',
    headers:{origin:url,'content-type':'application/json','x-atelier-plan':'actualisation'},body:JSON.stringify(payload)}),env);
   const good=await update.json();
   assert.equal(good.outcomes[0].offers[0].price,80.99);
   assert.equal(good.saved,true);
   const check=await (await worker.fetch(new Request(url+'/api/catalogue'),env)).json();
   assert.equal(check.offers.length,1);
   assert.equal(calls,2);
   const old={...check.offers[0],at:'2000-01-01T00:00:00.000Z',price:1};
   assert.equal(mergedOffers(check.offers,[old])[0].price,80.99);
 }finally{globalThis.fetch=captured;}
});

test('la version de départ contient les trois rayons et un seul déclencheur',async()=>{
 const base=await fs.readFile(new URL('../dist/client/index.html',import.meta.url),'utf8');
 const seed=await fs.readFile(new URL('../atelier/catalogue-initial.json',import.meta.url),'utf8');
 const {offers}=JSON.parse(seed);
 assert.ok(offers.length>=25);
 for(const category of ['paint','tile','parquet'])assert.ok(offers.some(row=>row.category===category));
 assert.equal((base.match(/Démarrer l’actualisation des prix récents/g)||[]).length,1);
 for(const old of ['refresh-price','review-due','refresh-selected','download-helper','helperMode()','scanPrices('])assert.ok(!base.includes(old));
});

test('une fiche IKEA belge est lue avec le bon article, la bonne unité et ses dimensions',()=>{
 const url='https://www.ikea.com/be/fr/p/billy-bibliotheque-blanc-00263850/';
 const markup='<script type="application/ld+json">'+JSON.stringify({
  '@type':'Product',name:'BILLY Bibliothèque',sku:'002.638.50',category:'Bibliothèques',width:'80 cm',height:'202 cm',depth:'28 cm',
  offers:{'@type':'Offer',price:'49.99',priceCurrency:'EUR',availability:'https://schema.org/InStock'}
 })+'</script>';
 const [offer]=parseMerchant(markup,url,'ikea');
 assert.deepEqual([offer.sku,offer.price,offer.pack,offer.width,offer.depth,offer.height],['00263850',49.99,1,.8,.28,2.02]);
 assert.throws(()=>parseMerchant(markup,url.replace('00263850','00263859'),'ikea'));
 assert.throws(()=>merchantURL(url.replace('/be/fr/', '/fr/fr/')));
});

test('le nuancier livré contient 40 variantes et l’index IKEA couvre les références directes et combinées',async()=>{
 const seed=JSON.parse(await fs.readFile(new URL('../atelier/catalogue-initial.json',import.meta.url),'utf8'));
 const tiles=seed.offers.filter(o=>o.category==='tile');
 assert.equal(tiles.length,40);
 assert.ok(tiles.some(o=>o.mosaic&&o.use==='wall'));
 assert.ok(tiles.some(o=>o.use==='floor'||o.use==='both'));
 const ikea=JSON.parse(await fs.readFile(new URL('../atelier/ikea-index.json',import.meta.url),'utf8'));
 assert.ok(ikea.length>=20000);
 assert.equal(ikea.length,new Set(ikea.map(row=>row[0])).size);
 assert.ok(ikea.some(([sku])=>sku==='00263850'));
 assert.ok(ikea.some(([sku])=>sku.startsWith('s')));
});
