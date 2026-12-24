function greatestDivisor(a,b){
  while(b){[a,b]=[b,a%b];}
  return a;
}
function comparePurchases(a,b){
  return a.cents-b.cents||a.quantity-b.quantity||a.count-b.count;
}
function singlePackPurchase(offer,needed){
  const count=Math.ceil(needed/offer.pack-1e-8);
  return {cents:Math.round(offer.price*100)*count,quantity:offer.pack*count,count,
    order:[{offer,count}],source:offer.source,stock:offer.stock};
}
function paintPackPurchase(offers,needed){
  const base=offers.map(offer=>singlePackPurchase(offer,needed)).sort(comparePurchases)[0];
  const sizes=offers.map(offer=>Math.round(offer.pack*1000));
  if(sizes.length===1)return base;
  const divisor=sizes.reduce(greatestDivisor);
  const target=Math.ceil(needed*1000/divisor-1e-8);
  const steps=sizes.map(size=>size/divisor);
  const end=target+Math.max(...steps)-1;
  if(end>100000)return base;
  const cents=offers.map(offer=>Math.round(offer.price*100));
  const totals=new Float64Array(end+1).fill(Infinity);
  const counts=new Int32Array(end+1);
  const used=new Int32Array(end+1).fill(-1);
  totals[0]=0;
  let best=-1;
  for(let n=1;n<=end;n++){
    for(let i=0;i<steps.length;i++){
      const before=n-steps[i];
      if(before<0||!Number.isFinite(totals[before]))continue;
      const price=totals[before]+cents[i], count=counts[before]+1;
      if(price<totals[n]||price===totals[n]&&count<counts[n]){
        totals[n]=price;counts[n]=count;used[n]=i;
      }
    }
    if(n>=target&&used[n]>=0&&(best<0||totals[n]<totals[best]))best=n;
  }
  if(best<0)return base;
  const chosen=new Map();
  for(let n=best;n>0;){
    const i=used[n];
    const offer=offers[i];
    chosen.set(offer,(chosen.get(offer)||0)+1);
    n-=steps[i];
  }
  return {cents:totals[best],quantity:best*divisor/1000,count:counts[best],
    order:[...chosen].map(([offer,count])=>({offer,count})),source:offers[0].source,
    stock:[...chosen.keys()].some(offer=>offer.stock==='unknown')?'unknown':offers[0].stock};
}
function planMarketPurchase(offers,needed,category){
  if(!(needed>0)||!Array.isArray(offers))return null;
  const priced=offers.filter(o=>Number.isFinite(o?.price)&&o.price>0&&Number.isFinite(o.pack)&&o.pack>0);
  if(!priced.length)return null;
  const available=priced.filter(o=>o.stock!=='out');
  const pool=available.length?available:priced;
  const shops=new Map();
  for(const offer of pool){
    if(!shops.has(offer.source))shops.set(offer.source,[]);
    shops.get(offer.source).push(offer);
  }
  return [...shops.values()].map(list=>category==='paint'?paintPackPurchase(list,needed):
    list.map(offer=>singlePackPurchase(offer,needed)).sort(comparePurchases)[0]).sort(comparePurchases)[0];
}
