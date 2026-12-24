def integrate_previews(s,read):
    def edit(a,b):
        nonlocal s
        if a not in s:raise ValueError(a[:140])
        s=s.replace(a,b,1)
    edit('</style>',read('atelier/catalogue-previews.css')+'</style>')
    for kind,name in [('ikea-model','ikea-models'),('floor-sample','floor-samples')]:
        marker='<script type="application/json" id="builtins">'
        data=read(f'atelier/{name}.json').replace('<',r'\u003c')
        edit(marker,f'<script type="application/json" id="{kind}-data">{data}</script>\n'+marker)
    edit('const seedProducts = new Map','\n'.join(read('atelier/'+name+'.js') for name in
        ('catalogue-previews','floor-palette','ikea-models','catalogue-management','model-assets','render-materials','model-import'))+'\nconst seedProducts = new Map')
    edit("${button(icon('chair')+'Mobilier','furniture-library')}","")
    edit("?['furniture','IKEA Belgique',...furnitureTabs]:[]","?['photoModels','IKEA Belgique',...furnitureTabs]:[]")
    edit("filter:kinds.length===1?kinds[0]:'all'","filter:kinds.length===1&&kinds[0]!=='furniture'?kinds[0]:'all'")
    start=s.index('function furnitureThumb(p){')
    end=s.index('function favoriteProduct(',start)
    s=s[:start]+"function furnitureThumb(p,large=false){return furniturePreview(p,large);}\n"+s[end:]
    edit("p.kind==='furniture'?furnitureThumb(p):swatch(p,true)","p.kind==='furniture'?furnitureThumb(p,true):materialPreview(p)")
    edit("""${ctx.choose?button('Choisir','choose-product',`data-id="${p.id}" class="primary"`):''}""",
         """${ctx.choose?button('Choisir','choose-product',`data-id="${p.id}" class="primary"`):
      p.kind==='furniture'?button('Placer','catalog-place',`data-id="${p.id}" class="primary"`):''}""")
    edit("  if(ctx.filter==='market'){renderMarketCards(ctx);return;}",
         """  if(ctx.tileOnly)$('catalog-tabbar').replaceChildren();
  else if(ctx.kinds.includes('floor')){
    $('catalog-tabbar').insertAdjacentHTML('beforeend',button('Nuancier carrelage','catalogue-tile-palette'));
  }
  if(ctx.filter==='market'){renderMarketCards(ctx);return;}""")
    edit("if(ctx.filter==='IKEA Belgique'){renderIkeaCatalog(ctx);return;}","if(ctx.filter==='IKEA Belgique'){renderIkeaCatalog(ctx);watchCataloguePreviews();return;}")
    edit("  }).join('');\n}\nfunction newProductDialog()","  }).join('');\n  watchCataloguePreviews();\n}\nfunction newProductDialog()")
    edit("if(action==='ikea-choose'){await selectIkeaProduct(id,clicked);return;}",
         """if(action==='ikea-choose'||action==='ikea-place'){await selectIkeaProduct(id,clicked,action==='ikea-place');return;}
  if(action==='ikea-view'){catalogContext.ikeaView=id;catalogContext.ikeaDepartment='all';catalogContext.ikeaLimit=36;renderCatalog();return;}
  if(action==='floor-category'){catalogContext.filter=id;catalogContext.floorLimit=48;renderCatalog();return;}
  if(action==='floor-more'){catalogContext.floorLimit=(catalogContext.floorLimit||48)+48;renderCatalog();return;}
  if(action==='catalog-place'){const p=productOf(id);if(p&&availableInCatalogue(id,p)){closeDialog();placeCatalogueFurniture(p);}return;}
  if(action==='catalogue-tile-palette'){tilePalette(catalogContext.marketUse||'all',catalogContext.choose);return;}
  if(action==='wall-tile-palette'){openWallTilePalette();return;}""")
    start=s.index("  }else if(action==='furniture-library'){")
    end=s.index("  }else if(action==='catalog'||action==='back-catalog'){",start)
    s=s[:start]+"""  }else if(action==='furniture-library'){
    pickCatalog(['furniture'],placeCatalogueFurniture);
"""+s[end:]
    edit("  if(target.id==='catalog-search'&&dialogRoute==='catalog'){",
         """  if(target.matches?.('#wall-float-content [data-form="elevation-tile"] select[name="product"]')){
    const sample=$('wall-float-content').querySelector('.wall-tile-sample');
    if(sample)sample.innerHTML=materialPreview(wallTileProducts().get(target.value));
  }
  if(target.id==='catalog-search'&&dialogRoute==='catalog'){""")
    return s
