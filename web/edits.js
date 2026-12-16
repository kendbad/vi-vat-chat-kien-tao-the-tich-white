// Translate a rendered hit into a material event. The solver, not the
// interface, resolves the trunk/branch lineage and wound feasibility.
const scales={tree:.046,plant:.1,fantasy:.08,rock:.129,cliff:.115,mineral:.113,dense:.125};
import {living} from './catalog.js';
const operations=new Set(['matter','crosscut','bore-through']);
const guardStats={surface:'editsApplied',matter:'hollows',crosscut:'crosscuts','bore-through':'throughBores'};
export const firstPhase=15;
// Only for reading previously saved cursor ages. It never bounds the
// physics, playable slider or the date of a newly accepted intervention.
export const legacyViewEnd=id=>living(id)?140:100;
// A model can reject a physically invalid action, but no Lab A family
// has a lifetime cut/excavation count. Cache and Undo budgets are separate.
export const eventLimit=id=>Object.hasOwn(scales,id)?Infinity:0;
export const validBud=n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff;
export const agePhase=growth=>Math.round(growth*100);
export const validPhase=n=>Number.isSafeInteger(n)&&n>=firstPhase&&agePhase(n/100)===n;
export const treeTool=t=>operations.has(t);

// Mature default stays familiar. Other seeds open at deterministic stages
// along their own history, never at the last phase viewed on another seed.
export function initialAge(id,seed){
  if(seed===1731)return .95;
  const salt=Object.keys(scales).indexOf(id)+1;
  let key=Math.imul((seed>>>0)^Math.imul(salt,0x2c7926f5),0x85ebca6b);
  key=Math.imul(key^(key>>>13),0xc2b2ae35);
  return (19+(((key^(key>>>16))>>>0)%(living(id)?91:82)))/100;
}
export function hitEdit(id,tool,hit,radius,age){
  const point=hit?.point,scale=scales[id];
  if(!point||!scale||!(radius>0)||!Number.isFinite(radius))return null;
  if(tool!=='surface'&&(!treeTool(tool)||id!=='tree'))return null;
  const {x,y,z}=point;
  if(![x,y,z].every(Number.isFinite))return null;
  const r=tool==='bore-through'?Math.min(3.65,Math.max(.45,.14*radius)):radius*scale;
  const edit={x,y,z,r};
  const bud=hit.face&&hit.object?.geometry?.getAttribute('bud')?.getX(hit.face.a);
  if(validBud(bud))edit.bud=bud;
  if(treeTool(tool)){
    if(!validBud(bud))return null;
    edit.tool=tool;
  }
  if(age!==undefined){
    const at=agePhase(age);
    // New actions must name an exact existing tip or socket. Legacy actions
    // keep their fallback only when previously saved without a phase.
    if(!validPhase(at,id)||(living(id)&&!validBud(bud)))return null;
    edit.at=at;
  }
  return edit;
}
export function forkTimeline(options,edit,id='tree'){
  if(!validPhase(edit.at,id)||agePhase(options.growth)!==edit.at)return null;
  const keep=options.edits.filter(e=>e.at===undefined||e.at<=edit.at);
  if(keep.length>=eventLimit(id))return null;
  return {options:{...options,edits:[...keep,edit]},discarded:options.edits.length-keep.length};
}
export function editGuard(id,tool,last){
  if(id!=='tree'&&tool!=='surface')return undefined;
  if(id==='dense'&&signature(last?.editSignature))
    return {stat:'editSignature',previous:last.editSignature};
  const stat=guardStats[tool];
  return stat?{stat,min:last?.[stat]??0}:undefined;
}
const signature=x=>typeof x==='string'&&x.length>0||Number.isSafeInteger(x);
export function acceptsEdit(id,result,guard){
  if(!guard)return true;
  if(guard.stat==='editSignature'){
    const next=result.stats?.editSignature;
    return id==='dense'&&signature(guard.previous)&&signature(next)&&next!==guard.previous;
  }
  const stat=guard.stat??'hollows';
  const count=guard.min??guard.newHollowAbove; // V2 helpers keep working
  return (stat==='editsApplied'||id==='tree')&&Object.values(guardStats).includes(stat)&&
    Number.isInteger(count)&&count>=0&&result.stats?.[stat]>count;
}
