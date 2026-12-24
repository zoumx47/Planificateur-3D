const MAX_CATALOGUE_EXCLUSIONS=50000;
const MAX_OBJ_COORDINATES=180000;

function catalogueKey(product){
  if(product.kind!=='furniture')return product.id;
  const ikea=ikeaProductLink(product.url);
  return ikea?'ikea-be-'+ikea.sku:product.id;
}

function availableInCatalogue(id,product=productOf(id)){
  const excluded=project.catalogueExclusions;
  if(!excluded.length)return true;
  return !excluded.includes(id)&&(!product||!excluded.includes(catalogueKey(product)));
}

function selectableProducts(){
  return [...productsFor().values()].filter(product=>availableInCatalogue(product.id,product));
}

function catalogueRemoveButton(id,name,ctx){
  if(ctx.choose)return '';
  const label=escapeHtml('Retirer du catalogue · '+name);
  return button(icon('trash'),'catalogue-remove',`data-id="${id}" class="icon-button" aria-label="${label}" title="${label}"`);
}

function removeCatalogueEntry(id){
  const item=productOf(id);
  const market=marketGroups.get(id);
  const ikea=id.startsWith('ikea-be-')?ikeaIndex().get(id.slice(8)):null;
  const label=item?.name||market?.offers[0]?.name||ikea?.title;
  if(!label||!availableInCatalogue(id,item))return;
  if(project.catalogueExclusions.length>=MAX_CATALOGUE_EXCLUSIONS)throw Error('La limite de retraits du catalogue est atteinte.');
  const key=item?catalogueKey(item):id;
  if(!window.confirm('Retirer « '+label+' » du catalogue et des listes de choix ? Les éléments déjà utilisés sur le plan y resteront.'))return;
  if(commit(()=>{
    project.catalogueExclusions=[...project.catalogueExclusions,key];
    project.favorites=project.favorites.filter(favorite=>availableInCatalogue(favorite));
  },{lightOnly:true})){
    renderCatalog();
    showToast('Produit retiré du catalogue');
  }
}

function normalizedProductMesh(source){
  if(!Array.isArray(source)||source.length<9||source.length>MAX_OBJ_COORDINATES||source.length%9||
     !source.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e7))return [];
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<source.length;i++){
    const axis=i%3;
    min[axis]=Math.min(min[axis],source[i]);
    max[axis]=Math.max(max[axis],source[i]);
  }
  if(min.some((n,i)=>max[i]-n<1e-8))return [];
  return source;
}

const planClearWarnings=[
  ['Supprimer tout le plan ?', 'Les murs, ouvertures, meubles, pièces et fonds seront vidés sur tous les étages du projet actif.'],
  ['Confirmer la suppression du plan', 'Tous les étages seront vidés. Les fiches du catalogue et les autres projets restent disponibles.'],
  ['Dernier avertissement', 'Le plan et ses éléments seront supprimés à la prochaine confirmation.']
];

function showPlanClearWarning(step){
  const [title,message]=planClearWarnings[step];
  openDialog(title,`<p class="lead">${step+1} sur 3</p><p>${message}</p>
    <div class="button-row">${button('Annuler','close-dialog')}
    ${button(step===2?'Supprimer tout le plan':'Continuer','plan-clear-next',`class="danger" data-step="${step}"`)}</div>`,'plan-clear-'+step);
}

function clearCurrentPlan(){
  stopTour();closeWallOptions();closeLightWindow();closePdf();
  backdropToken++;
  resetLevelInterface();
  resetSpatialMeasure();
  const empty=()=>({walls:[],openings:[],rooms:[],items:[],columns:[],background:null});
  if(commit(()=>{
    Object.assign(project,empty());
    for(const level of project.levels)level.data=level.id===project.activeLevelId?null:empty();
  },{geometry:true})){
    closeDialog();
    setTab('plan');
    fitPlan();
    showToast('Plan vidé sur tous les étages');
  }
}
