def integrate_catalogues(s,read):
    def edit(a,b):
        nonlocal s
        if a not in s:raise ValueError(a[:140])
        s=s.replace(a,b,1)
    edit('<script type="application/json" id="catalogue-initial">',
         ''.join('<script type="application/json" id="ikea-'+name+'-data">'+read('atelier/ikea-'+name+'.json').replace('<',r'\u003c')+'</script>'
                 for name in ('index','known'))+'<script type="application/json" id="catalogue-initial">')
    edit('const seedProducts = new Map',read('atelier/ikea.js')+'\nconst seedProducts = new Map')
    edit('image:allowedImage(entry.image),','image:allowedImage(entry.image)||ikeaImageURL(entry.image),')
    edit("function furnitureThumb(p){\n  const src=allowedImage(p.image||catalogThumbnails[p.id]);",
         """function ikeaImageURL(raw){
  const u=webURL(raw);
  return /^https:\\/\\/www\\.ikea\\.com\\/be\\/fr\\/images\\/products\\/[\\w%-]+\\.jpg(?:\\?f=s)?$/.test(u)?u:'';
}
function furnitureThumb(p){
  const src=allowedImage(p.image||catalogThumbnails[p.id])||ikeaImageURL(p.image);""")
    edit("?['furniture',...furnitureTabs]:[]", "?['furniture','IKEA Belgique',...furnitureTabs]:[]")
    edit('<img src="${escapeHtml(src)}" alt="" loading="lazy">','<img src="${escapeHtml(src)}" alt="" loading="lazy" referrerpolicy="no-referrer">')
    edit("  if(ctx.filter==='market'){renderMarketCards(ctx);return;}",
         "  if(ctx.filter==='market'){renderMarketCards(ctx);return;}\n  if(ctx.filter==='IKEA Belgique'){renderIkeaCatalog(ctx);return;}")
    edit("  if(action==='catalog-tab'){catalogContext.filter=", """  if(action==='ikea-filter'){catalogContext.ikeaDepartment=id;catalogContext.ikeaLimit=36;renderCatalog();return;}
  if(action==='ikea-more'){catalogContext.ikeaLimit=(catalogContext.ikeaLimit||36)+36;renderCatalog();return;}
  if(action==='ikea-choose'){await selectIkeaProduct(id,clicked);return;}
  if(action==='market-tile-shelf'){catalogContext.tileShelf=id;catalogContext.marketLimit=60;renderCatalog();return;}
  if(action==='catalog-tab'){catalogContext.filter=""")
    edit("else if(action==='market-filter'){catalogContext.marketCategory=id;", "else if(action==='market-filter'){catalogContext.tileShelf='all';catalogContext.marketCategory=id;")
    edit("return product&&(/carrelage|carreau|céramique|pierre|grès|faïence/i.test(product.name)||product.graphic==='tiles');",
         "if(product?.floorType)return product.floorType==='tile';\n  return product&&(product.marketCategory==='tile'||/carrelage|carreau|céramique|pierre|grès|faïence|mosaïque/i.test(product.name)||product.graphic==='tiles');")
    return s
