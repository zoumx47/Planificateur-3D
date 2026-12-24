from pathlib import Path
import json
import re
import shutil

root = Path(__file__).parent
read = lambda name: (root / name).read_text()
s = read('atelier/atelier-base.html')

def edit(a, b):
    global s
    if a not in s:
        raise ValueError(f'Repère non trouvé : {a[:110]}')
    s = s.replace(a, b, 1)

def cut(a, b, replacement=''):
    global s
    i = s.index(a)
    j = s.index(b, i)
    s = s[:i] + replacement + s[j:]

seed = read('atelier/catalogue-initial.json')
edit('</style>', read('atelier/styles.css') + '</style>')
s = re.sub(r'<script type="application/octet-stream" id="local-helper">.*?</script>', '', s, flags=re.S)
edit('<script type="application/json" id="builtins">',
     '<script type="application/json" id="catalogue-initial">' + seed.replace('<', r'\u003c') +
     '</script>\n<script type="application/json" id="builtins">')
edit('const seedProducts = new Map', read('atelier/purchase.js') + '\n' + read('atelier/market.js') + '\nconst seedProducts = new Map')
edit("priceHistory:savedPriceHistory(entry.priceHistory), existing:", """priceHistory:savedPriceHistory(entry.priceHistory),
    marketGroup:validId(entry.marketGroup)?entry.marketGroup:'',marketCategory:['paint','parquet','tile'].includes(entry.marketCategory)?entry.marketCategory:'',
    marketOffers:marketOffersFrom(Array.isArray(entry.marketOffers)?entry.marketOffers.slice(0,30):[]),
    marketCustomPrice:entry.marketCustomPrice===true,existing:""")
edit('const refreshing=new Set();\n', '')
cut('function priceNumber(value){', 'const PRICE_MAX_AGE_DAYS=30;')
edit('let priceReview=null;\n','')
cut('function budgetReview(){','function priceSourceLink(')
cut('function budgetPriceReviewBar(){','function rememberedPriceLabel(')
cut('function reviewRow(row){', 'function budgetVisible(){')
cut('function priceHelp(){', 'async function rasterize(')
edit('    const billable=p.priceBasis', '    const purchase=marketAllocation(p,needed);\n    const billable=p.priceBasis')
edit('return {...row,unit,calculated,needed,packs,quantity,cost};',
     '''return purchase?{...row,unit,calculated,needed,packs:purchase.count,quantity:purchase.quantity,cost:purchase.cents/100,purchase}:
    {...row,unit,calculated,needed,packs,quantity,cost};''')
edit("${button(icon('link')+'Actualisation des prix','price-help')}", "${button('Catalogue belge','market-catalogue')}")
edit("${budgetPriceReviewBar()}", "${marketPriceBar()}")
s = re.sub(r"\$\{button\(icon\('rotate'\)\+'Vérifier la sélection','refresh-selected',[^\n]+?\)\}", '', s)
s = re.sub(r"\$\{p\.url\?button\(icon\('rotate'\)(?:\+'[^']*')?,'refresh-price',[^\n]+?\):''\}", '', s)
edit("${helperMode()?'Assistant local actif. ':''}", '')
edit('  const checked=selectedBudget.has(row.id);', '''  const checked=selectedBudget.has(row.id);
  const purchase=row.purchase;
  const order=purchase?purchase.order.map(o=>o.count+' × '+fmt(o.offer.pack)+' '+row.unit).join(' + '):'';
  const orderInfo=purchase?'<small class="market-budget-detail">'+order+' · '+STORE_NAMES[purchase.source]+' · '+marketStockLabel(purchase.stock)+'</small>':'';''')
edit("<td><strong>${fmt(row.needed)} ${unit}</strong>${detail?`<small>${detail}</small>`:''}</td>",
     "<td><strong>${fmt(row.needed)} ${unit}</strong>${detail?`<small>${detail}</small>`:''}${orderInfo}</td>")
edit("<td>${price}${p.priceAt?", "<td>${purchase&&purchase.order.length>1?'Formats combinés':price}${p.priceAt?")
edit("${history}\n    ${button", "${history}${p.marketOffers.length?button('Offres','market-budget-detail',`data-id=\"${p.id}\"`):''}\n    ${button")
edit("    p.name,kindsByName[p.kind],p.existing?'Existant':'À prévoir',n(row.needed),row.unit,n(row.quantity),n(row.packs),n(p.price),",
     "    p.name,kindsByName[p.kind],p.existing?'Existant':'À prévoir',n(row.needed),row.unit,n(row.quantity),n(row.packs),row.purchase?.order.length>1?'':n(p.price),")
edit("    p.priceBasis==='pack'?'Conditionnement':row.unit,n(row.cost)", "    row.purchase?.order.length>1?'Formats combinés':p.priceBasis==='pack'?'Conditionnement':row.unit,n(row.cost)")
edit("  $('catalog-tabbar').innerHTML=catalogTabs(ctx);", """  $('catalog-tabbar').innerHTML=catalogTabs(ctx)+
    (ctx.kinds.some(k=>k==='floor'||k==='paint')?'<div class="button-row">'+button('Catalogue belge','market-tab',`aria-pressed="${ctx.filter==='market'}"`)+(ctx.filter==='market'?button('Catalogue du projet','market-local'):'')+'</div>':'');
  if(ctx.filter==='market'){renderMarketCards(ctx);return;}""")
edit("    if(target)commit(()=>entry[2](target)(p));", "    if(target)commit(()=>{saveMarketChoice(p);entry[2](target)(p);});")
edit("if(commit(()=>{if(wood)editVisitWoodFace", "if(commit(()=>{saveMarketChoice(p);if(wood)editVisitWoodFace")
edit("  }else if(name==='review-apply'){applyPriceReview(form);\n", '')
edit("    const values={...current,id,kind,name:label,article:", "    const values={...current,id,kind,name:label,marketCustomPrice:!!current?.marketGroup&&(!!current.marketCustomPrice||changed||current.pack!==pack||current.url!==url),article:")
cut("  else if(action==='price-help')", "  else if(action==='review-history')", """  else if(action==='market-refresh')await refreshMarketPrices();
  else if(action==='market-report')renderMarketReport();
  else if(action==='market-catalogue')marketCatalogue();
  else if(action==='market-tab'){catalogContext.filter='market';renderCatalog();}
  else if(action==='market-local'){catalogContext.filter=catalogContext.kinds.length===1?catalogContext.kinds[0]:'all';renderCatalog();}
  else if(action==='market-filter'){catalogContext.marketCategory=id;catalogContext.marketLimit=60;renderCatalog();}
  else if(action==='market-more'){catalogContext.marketLimit=(catalogContext.marketLimit||60)+60;renderCatalog();}
  else if(action==='market-detail')marketDetail(id,'catalog');
  else if(action==='market-budget-detail')marketDetail(id,'budget');
  else if(action==='market-return')renderCatalog(true);
  else if(action==='market-choose')chooseMarketProduct(id);
""")
edit('async function boot(){', "async function boot(){\n  syncMarketGroups(JSON.parse($('catalogue-initial').textContent).offers);")
for old in ['refresh-price','review-due','refresh-selected','download-helper','helperMode()','scanPrices(']:
    if old in s:
        raise ValueError('Ancien déclencheur encore présent : '+old+' '+s[s.find(old)-130:s.find(old)+125])
from wall_build import integrate_walls
s = integrate_walls(s, read)
from catalogue_build import integrate_catalogues
s = integrate_catalogues(s, read)
from previews_build import integrate_previews
s = integrate_previews(s, read)
dist = root / 'dist'
for directory in ['client', 'server', '.openai']:
    (dist / directory).mkdir(parents=True, exist_ok=True)
asset_source=root/'atelier/assets3d'
asset_dest=dist/'client/assets3d'
asset_dest.mkdir(exist_ok=True)
asset_names=['importateurs.js','matieres.js',*(f'mobilier-{i:02}.js' for i in range(1,7))]
for name in [*asset_names,'CREDITS-ASSETS.md','LICENSES.txt']:
    shutil.copyfile(asset_source/name,asset_dest/name)
loader=''.join(f'<script src="assets3d/{name}"></script>\n' for name in asset_names)
edit('<script type="application/json" id="visit-legacy">',loader+'<script type="application/json" id="visit-legacy">')
(dist / 'client/index.html').write_text(s)
(dist / 'client/catalogue-initial.json').write_text(seed)
(dist / 'server/index.js').write_text(
    'const INITIAL_CATALOGUE='+json.dumps(json.loads(seed)['offers'], ensure_ascii=False)+';\n'
    + read('worker/merchants.mjs')+'\n'+read('worker/worker.mjs'))
(dist / 'server/wrangler.json').write_text(json.dumps({
    'main':'index.js','compatibility_date':'2026-12-01',
    'assets':{'directory':'../client','binding':'ASSETS','run_worker_first':['/api/*']}
}, indent=2))
if (root / '.openai/hosting.json').exists():
    (dist / '.openai/hosting.json').write_text(read('.openai/hosting.json'))
print('Atelier:', len(s.encode()), 'octets')
