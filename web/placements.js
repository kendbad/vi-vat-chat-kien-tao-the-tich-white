// A placed fragment is a timeline note about one historical cut. The
// model keeps its original stamp and rest pose; no mesh or pose is saved.
import {validPhase,validBud,eventLimit} from './edits.js';
import {validDenseOrganKey} from './dense-target.js';

const eligible=new Set(['tree','plant','fantasy','dense']);
const token=/^[A-Za-z0-9_:-]{1,120}$/;
const coordinate=n=>Number.isFinite(n)&&Math.abs(n)<1e7;
export const maxPlacements=64;

function cutIdentity(edit){
  if(!edit||!validPhase(edit.at)||![edit.x,edit.y,edit.z,edit.r].every(coordinate)||!(edit.r>0)||
     !(edit.tool===undefined||edit.tool==='crosscut'))return null;
  const signature=[edit.x,edit.y,edit.z,edit.r,edit.at,edit.bud??null,edit.tool??null];
  if(Object.hasOwn(edit,'organ')){
    if(edit.tool!==undefined||!validDenseOrganKey(edit.organ))return null;
    signature.push(edit.organ);
  }
  return JSON.stringify(signature);
}
function validSeed(seed){
  return Number.isInteger(seed)&&seed>0&&seed<=999999999;
}
function describe(q,fragment,id){
  if(!validSeed(q?.seed)||typeof fragment?.key!=='string'||fragment.key.length>170||
     !validPhase(fragment.at)||!Number.isSafeInteger(fragment.editIndex)||
     !Array.isArray(q.edits)||fragment.editIndex<0||fragment.editIndex>=q.edits.length)return null;
  const [family,seed,date,index,...suffix]=fragment.key.split(':');
  const stable=suffix.join(':');
  if(!eligible.has(family)||(id!==undefined&&family!==id)||fragment.editIndex>=eventLimit(family)||
     seed!==String(q.seed)||
     date!==String(fragment.at)||index!==String(fragment.editIndex)||!token.test(stable))return null;
  const e=q.edits?.[fragment.editIndex];
  if(e?.at!==fragment.at||(family!=='dense'&&!validBud(e.bud))||
     (Object.hasOwn(e,'organ')&&(family!=='dense'||stable!==e.organ)))return null;
  const cut=cutIdentity(e);
  return cut?{piece:[family,seed,date,stable].join(':'),cut,at:e.at}:null;
}

export function normalizePlacements(placements,id,seed,edits){
  if(!Array.isArray(placements)||!eligible.has(id)||!validSeed(seed))return [];
  const cutDates=new Map();
  for(const e of Array.isArray(edits)?edits:[]){
    if(id!=='dense'&&!validBud(e?.bud))continue;
    const cut=cutIdentity(e);
    if(cut)cutDates.set(cut,{at:e.at,organ:e.organ});
  }
  const clean=new Map();
  for(const p of placements){
    if(!p||typeof p.piece!=='string'||p.piece.length>160||
       !validPhase(p.at)||!coordinate(p.x)||!coordinate(p.z))continue;
    const mark=cutDates.get(p.cut),at=mark?.at,prefix=id+':'+seed+':'+at+':';
    const suffix=p.piece.slice(prefix.length);
    if(at===undefined||p.at<at||!p.piece.startsWith(prefix)||!token.test(suffix)||
       (mark.organ!==undefined&&(id!=='dense'||suffix!==mark.organ)))continue;
    const same=JSON.stringify([p.piece,p.cut,p.at]);
    clean.set(same,{piece:p.piece,cut:p.cut,at:p.at,x:p.x,z:p.z});
  }
  // Capacity applies to a new operation, not to loading an archive; do
  // not silently discard a past valid placement when opening a document.
  return [...clean.values()];
}

export function placementAt(q,fragment,phase){
  const mark=describe(q,fragment);
  if(!mark||!validPhase(phase)||phase<mark.at)return null;
  let found=null;
  for(const p of Array.isArray(q.placementV1)?q.placementV1:[]){
    if(p?.piece===mark.piece&&p.cut===mark.cut&&validPhase(p.at)&&
       p.at>=mark.at&&p.at<=phase&&(!found||p.at>=found.at)&&coordinate(p.x)&&coordinate(p.z))
      found=p;
  }
  return found?{at:found.at,x:found.x,z:found.z}:null;
}

export function nextPlacement(q,id,fragment,phase,x,z){
  const mark=describe(q,fragment,id);
  if(!mark||!validPhase(phase)||!coordinate(x)||!coordinate(z))return {reason:'invalid'};
  if(phase<mark.at)return {reason:'not-visible'};
  const prior=placementAt(q,fragment,phase);
  const history=q.placementV1??[],same=p=>p.piece===mark.piece&&p.cut===mark.cut;
  if(prior?.x===x&&prior.z===z&&!history.some(p=>same(p)&&p.at>phase))
    return {reason:'unchanged'};
  const retained=history.filter(p=>!same(p)||p.at<phase);
  if(retained.length>=maxPlacements)return {reason:'limit'};
  return {placementV1:[...retained,{...mark,at:phase,x,z}]};
}

export function withoutPlacements(options){
  if(!options||!Object.hasOwn(options,'placementV1'))return options;
  const {placementV1,...geometry}=options;
  return geometry;
}
