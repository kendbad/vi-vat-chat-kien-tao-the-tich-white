import {cleanSection} from './organ-section.js';
import {catalogue,find,living} from './catalog.js';
import {validBud,validPhase,firstPhase,legacyViewEnd,agePhase,treeTool,eventLimit,initialAge} from './edits.js';
import {normalizePlacements,nextPlacement} from './placements.js';
import {validDenseOrganKey} from './dense-target.js';
import {cleanWounds} from './wounds.js';
const key='vmm.formlab.1'; // preserve verified local V1 and V2 material edits
const seedOk=s=>Number.isInteger(s)&&s>0&&s<=999999999;
export const initial=(id='tree',seed=1731)=>({seed,growth:initialAge(id,seed),edits:[],
  ...(id==='tree'?{treeBehavior:'original'}:{})});
export const legacyTree=(id,q)=>id==='tree'&&q?.treeBehavior!=='original'&&!!q?.edits?.length;
// Old empty documents can be viewed in restored form without changing even
// their saved data. A recorded edited tree always uses its original solver.
export function forForm(id,q){
  if(!q)return q;
  const current=id==='tree'&&!legacyTree(id,q)&&q.treeBehavior!=='original'?
    {...q,treeBehavior:'original'}:q;
  const policy=adultPolicy(id,current);
  return withAdultPolicy(current,policy?.finiteAdultEnd===null?null:policy);
}
const editOk=e=>e&&[e.x,e.y,e.z,e.r].every(n=>Number.isFinite(n)&&Math.abs(n)<1e7)&&e.r>0;
const openLife=new Set(['tree','plant','fantasy','dense']);
const canHaveAdult=(id,q)=>!!q&&openLife.has(id)&&seedOk(q.seed)&&!legacyTree(id,q)&&
  (id!=='tree'||!(Array.isArray(q.edits)&&q.edits.some(e=>treeTool(e?.tool))));
const sameAdultTrack=(id,a,b)=>canHaveAdult(id,a)&&canHaveAdult(id,b)&&a.seed===b.seed;

// V18 stored the original adult epoch but not its compatibility horizon.
// Derive this once from valid, durable history. Explicit null permanently
// retires an unused old marker; a future ordinary edit must not revive it.
function adultPolicy(id,q){
  if(!canHaveAdult(id,q)||!validPhase(q.adultStart))return null;
  const {adultStart}=q;
  if(Object.hasOwn(q,'finiteAdultEnd')){
    const at=q.finiteAdultEnd;
    return {adultStart,finiteAdultEnd:validPhase(at)&&at>adultStart?at:null};
  }
  let at=adultStart;
  const edits=[];
  for(const item of Array.isArray(q.edits)?q.edits:[]){
    const e=cleanEdit(item,id);
    if(!e)continue;
    edits.push(e);
    if(validPhase(e.at))at=Math.max(at,e.at);
    if(edits.length>=eventLimit(id))break;
  }
  for(const p of normalizePlacements(q.placementV1,id,q.seed,edits))at=Math.max(at,p.at);
  return {adultStart,finiteAdultEnd:at>adultStart?at:null};
}
export function legacyAdult(id,q){
  return Number.isSafeInteger(adultPolicy(id,q)?.finiteAdultEnd);
}
function withAdultPolicy(q,policy){
  if(!q||(q.adultStart===policy?.adultStart&&q.finiteAdultEnd===policy?.finiteAdultEnd))return q;
  const {adultStart,finiteAdultEnd,...recipe}=q;
  return policy?{...recipe,...policy}:recipe;
}

function cleanEdit(e,id){
  if(!editOk(e))return null;
  const tool=treeTool(e.tool)?e.tool:undefined;
  const hasPhase=Object.hasOwn(e,'at'),hasOrgan=Object.hasOwn(e,'organ');
  if(hasOrgan&&(id!=='dense'||!hasPhase||e.tool!==undefined||!validDenseOrganKey(e.organ)))return null;
  if(tool&&(id!=='tree'||!validBud(e.bud)))return null;
  if(hasPhase&&(!validPhase(e.at,id)||(living(id)&&!validBud(e.bud))))return null;
  if((tool==='crosscut'||tool==='bore-through')&&!hasPhase)return null;
  const {x,y,z,r}=e,edit={x,y,z,r};
  if(validBud(e.bud))edit.bud=e.bud;
  if(tool)edit.tool=tool;
  if(hasPhase)edit.at=e.at;
  if(hasOrgan)edit.organ=e.organ;
  // Never downgrade an invalid local section into a whole-organ deletion.
  if(Object.hasOwn(e,'sectionV1')){
    const site=cleanSection(e.sectionV1);
    if(!living(id)||!hasPhase||tool||!site)return null;
    edit.sectionV1=site;
  }
  return edit;
}
export function normalize(q,id='tree'){
  const seed=seedOk(q?.seed)?q.seed:1731;
  const base=initial(id,seed);
  if(!q)return base;
  const edits=[],limit=eventLimit(id);
  if(Array.isArray(q.edits))for(const e of q.edits){
    const accepted=cleanEdit(e,id);
    if(accepted)edits.push(accepted);
    if(edits.length>=limit)break;
  }
  const placementV1=legacyTree(id,{...q,edits})?[]:normalizePlacements(q.placementV1,id,seed,edits);
  const woundV1=cleanWounds(q.woundV1,id);
  const savedAt=agePhase(q.growth);
  // A newer persistent cursor beyond the old domain must be a recorded
  // intervention's date. Viewing farther than that is always ephemeral.
  const savedGrowth=Number.isFinite(q.growth)&&q.growth>=firstPhase/100&&validPhase(savedAt)&&
    (q.growth<=legacyViewEnd(id)/100||edits.some(e=>e.at===savedAt)||placementV1.some(p=>p.at===savedAt)||woundV1.some(e=>e.at===savedAt));
  const original=id==='tree'&&q.treeBehavior==='original'&&!edits.some(e=>e.tool);
  const normalized={
    seed,
    growth:savedGrowth?q.growth:base.growth,
    edits,
    ...(woundV1.length?{woundV1}:{}),
    ...(placementV1.length?{placementV1}:{}),
    ...(original?{treeBehavior:'original'}:{})
  };
  const policy=adultPolicy(id,{
    ...normalized,adultStart:q.adultStart,
    ...(Object.hasOwn(q,'finiteAdultEnd')?{finiteAdultEnd:q.finiteAdultEnd}:{})
  });
  return withAdultPolicy(normalized,policy);
}
function keepHistory(id,entries){
  if(!openLife.has(id))return entries.slice(-24);
  // Preserve the previous undo window and one replaced current document
  // for each protected archive, separately from newer ordinary actions.
  let before=25,archived=25,after=24;
  return entries.slice().reverse().filter(q=>legacyTree(id,q)?before-->0:
    legacyAdult(id,q)?archived-->0:after-->0).reverse();
}

export function load(storage,search=''){
  const qs=new URLSearchParams(search);
  let bag={};try{bag=JSON.parse(storage?.getItem(key)||'{}')||{};}catch{}
  const id=find(qs.get('mau'))?.id||find(bag.id)?.id||'tree';
  const variants=Object.fromEntries(catalogue.map(({id})=>[id,normalize(bag.variants?.[id],id)]));
  const histories=Object.fromEntries(catalogue.map(({id})=>{
    const snapshots=bag.histories?.[id]??(id==='tree'?bag.treeUndo:undefined);
    return [id,Array.isArray(snapshots)?keepHistory(id,snapshots.filter(Boolean).map(q=>normalize(q,id))):[]];
  }));
  const seed=Number(qs.get('seed'));
  if(seedOk(seed)&&variants[id].seed!==seed){
    if(bag.variants?.[id]&&(id==='tree'||validPhase(variants[id].adultStart)||
       histories[id].some(q=>legacyAdult(id,q))))
      histories[id]=keepHistory(id,[...histories[id],variants[id]]);
    else histories[id]=[];
    variants[id]=initial(id,seed);
  }
  return {version:2,id,variants,histories};
}
export function save(storage,state){
  if(!storage)return false;
  try{storage.setItem(key,JSON.stringify(state));return true;}catch{return false;}
}
export class Archive {
  constructor(storage,search){
    this.storage=storage;
    this.bag=load(storage,search);
    this.cursors={};
  }
  get id(){return this.bag.id;}
  get current(){return this.bag.variants[this.id];}
  get canPrune(){return !legacyTree(this.id,this.current);}
  viewFor(id){
    const original=forForm(id,this.bag.variants[id]);
    return this.cursors[id]!==undefined?{...original,growth:this.cursors[id]}:original;
  }
  get view(){return this.viewFor(this.id);}
  get undo(){
    const history=this.bag.histories[this.id];
    const prior=history?.at(-1)||
      (this.current.edits.length?{...this.current,edits:this.current.edits.slice(0,-1)}:null);
    return sameAdultTrack(this.id,this.current,prior)?
      withAdultPolicy(prior,adultPolicy(this.id,this.current)??adultPolicy(this.id,prior)):prior;
  }
  // Keep the old API safe for callers while automatic adult adoption is
  // disabled for every live variant. Loading a real archive is separate.
  adultRecipe(){return null;}
  adoptAdultStart(id){return {changed:false,saved:false,reason:this.id===id?'ineligible':'stale'};}
  placeFragment(fragment,x,z){
    if(!this.canPrune)return {changed:false,saved:false,reason:'legacy'};
    const phase=agePhase(this.view.growth);
    const {placementV1,reason}=nextPlacement(this.current,this.id,fragment,phase,x,z);
    if(reason)return {changed:false,saved:false,reason};
    const saved=this.commit(this.id,{...this.current,growth:phase/100,placementV1},'placement');
    return {changed:true,saved};
  }
  commit(id,options,kind){
    if(!find(id))throw Error('Mẫu không tồn tại.');
    if(kind==='seek'){
      if(this.id!==id||options?.seed!==this.current.seed)throw Error('Mốc xem không khớp mẫu.');
      const growth=options.growth,phase=agePhase(growth);
      if(!Number.isFinite(growth)||growth<firstPhase/100||!validPhase(phase))
        throw Error('Mốc xem không hợp lệ.');
      this.cursors[id]=phase/100;
      return undefined; // A view does not write an age, event or undo history.
    }
    const normalized=normalize(options,id),q=this.bag.histories[id],old=this.bag.variants[id];
    const prior=kind==='undo'&&this.id===id?this.undo:null;
    const held=sameAdultTrack(id,old,normalized)?adultPolicy(id,old):null;
    const restored=sameAdultTrack(id,prior,normalized)?adultPolicy(id,prior):null;
    const next=withAdultPolicy(normalized,held??restored);
    if(kind==='undo')q.pop();
    else if(this.id===id&&(kind==='edit'||kind==='placement')){
      if(!this.canPrune&&(next.seed===this.current.seed||next.treeBehavior!=='original'||next.edits.length))
        throw Error('Lịch cũ chỉ xem và hoàn tác. Chọn biến thể mới để tỉa.');
      this.bag.histories[id]=keepHistory(id,[...q,this.current]);
    }
    this.bag.id=id;
    if(kind!=='choose'||next.seed!==old.seed){
      this.bag.variants[id]=next;
      delete this.cursors[id];
    }
    return save(this.storage,this.bag);
  }
}
