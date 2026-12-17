import {cleanSection} from './organ-section.js';
// A score wound is a dated change to attached tissue. Viewing the journal,
// advancing healing, or fading the pointer trail never writes to storage.
import {living} from './catalog.js';
import {validBud,validPhase} from './edits.js';

const duration={tree:20,plant:12,fantasy:16};
export const repeatedStrikes=3;
export const maxWoundPins=48;
const coord=x=>Number.isFinite(x)&&Math.abs(x)<1e7;
const ordinal=n=>Number.isSafeInteger(n)&&n>=0&&n<0x1000000000000;
const numberId=n=>Number.isSafeInteger(n)&&n>0;
const strength=n=>Number.isInteger(n)&&n>=1&&n<repeatedStrikes;
const name=s=>typeof s==='string'&&s.length>0&&s.length<=100;
const healAt=(id,at)=>validPhase(at+duration[id])?at+duration[id]:at;
const stamp=event=>Number.isInteger(event?.at)?event.at:0;

export function cleanWoundTrace(raw){
  if(!name(raw?.part)||!name(raw?.owner)||!validBud(raw.bud)||!coord(raw.width)||raw.width<=0||
     !Array.isArray(raw.pins)||raw.pins.length<2||raw.pins.length>maxWoundPins)return null;
  const pins=[];
  for(const pin of raw.pins){
    if(pin===null){if(pins.length&&pins.at(-1)!==null)pins.push(null);continue;}
    const [keys,u,v]=Array.isArray(pin)?pin:[];
    if(!Array.isArray(keys)||keys.length!==3||!keys.every(ordinal)||new Set(keys).size!==3||
       !Number.isFinite(u)||!Number.isFinite(v)||u<0||v<0||u+v>1+1e-9)return null;
    pins.push([[...keys],u,v]);
  }
  while(pins.at(-1)===null)pins.pop();
  if(!pins.some((p,i)=>p&&pins[i+1]))return null;
  const sectionV1=cleanSection(raw.sectionV1);
  return {part:raw.part,owner:raw.owner,bud:raw.bud,width:raw.width,pins,...sectionV1&&{sectionV1}};
}

export function cleanWounds(raw,id){
  if(!living(id)||!Array.isArray(raw))return [];
  const out=[],groups=new Map();
  let last=0;
  for(const e of raw){
    if(!validPhase(e?.at)||e.at<last||!numberId(e.id))continue;
    if(e.kind==='scar'){
      const trace=cleanWoundTrace(e.trace);
      if(!trace||groups.has(e.id)||!strength(e.hits))continue;
      out.push({kind:'scar',id:e.id,at:e.at,trace,hits:e.hits});
      groups.set(e.id,{last:e.at,hits:e.hits});
    }else{
      const prior=groups.get(e.id);
      if(!prior||prior.severed||e.at>=healAt(id,prior.last))continue;
      if(e.kind==='strike'&&strength(e.hits)&&e.hits>=prior.hits){
        out.push({kind:'strike',id:e.id,at:e.at,hits:e.hits});prior.last=e.at;prior.hits=e.hits;
      }else if(e.kind==='sever'){
        out.push({kind:'sever',id:e.id,at:e.at});prior.severed=true;
      }else continue;
    }
    last=e.at;
  }
  return out;
}

// The current count stays useful until new tissue seals the weak point.
// Color/thickness can evolve continuously during the same simulated span.
export function visibleWounds(id,events,phase){
  if(!living(id)||!Array.isArray(events)||!Number.isFinite(phase))return [];
  const groups=new Map();
  for(const e of events){
    if(e.at>phase)break;
    if(e.kind==='scar')groups.set(e.id,{...e,last:e.at,severed:false});
    else{
      const q=groups.get(e.id);
      if(!q)continue;
      if(e.kind==='strike'){q.last=e.at;q.hits=e.hits;}
      else if(e.kind==='sever'){q.last=e.at;q.severed=true;}
    }
  }
  return [...groups.values()].map(w=>{
    const end=healAt(id,w.last),d=Math.max(0,Math.min(1,(phase-w.last)/Math.max(1,end-w.last)));
    const progress=d*d*(3-2*d);
    return {...w,progress,open:!w.severed&&phase<end,scar:w.severed||phase>=end,healAt:end};
  });
}

// The bounded specimen may stop changing shape but a real local wound can
// still heal. Extend only through actual active healing; no idle size cap
// is raised and no time is manufactured indefinitely.
export function woundMarks(id,events){
  if(!living(id)||!Array.isArray(events))return [];
  const marks=new Set(),latest=new Map();
  for(const e of events){
    marks.add(e.at);
    const old=latest.get(e.id);
    if(old!==undefined&&old<=e.at)marks.add(old);
    if(e.kind==='sever')latest.delete(e.id);
    else latest.set(e.id,healAt(id,e.at));
  }
  for(const end of latest.values())marks.add(end);
  return [...marks].sort((a,b)=>a-b);
}

export function forkWounds(q,at){
  if(!q?.woundV1?.some(e=>e.at>at))return q;
  const woundV1=q.woundV1.filter(e=>e.at<=at);
  if(woundV1.length)return {...q,woundV1};
  const {woundV1:unused,...keep}=q;return keep;
}

// An explicit action may fork from the viewed age. The ordinary geometry
// edits and wound mutations share that rule, but shallow scars do not send
// fake shape cuts to the worker or become fragment ordinals.
export function buildWoundEdit(q,id,{at,trace,existing,hits=1,sever=false}={}){
  if(!living(id)||!validPhase(at)||!strength(hits)||!Array.isArray(q?.edits))return null;
  const before=q.woundV1??[],woundV1=before.filter(e=>e.at<=at);
  const group=visibleWounds(id,woundV1,at).find(w=>w.id===existing);
  let key=existing;
  if(existing!==undefined&&(!group||!group.open))return null;
  if(group){
    if(!sever)woundV1.push({kind:'strike',id:key,at,hits:Math.min(repeatedStrikes-1,group.hits+hits)});
  }else{
    const clean=cleanWoundTrace(trace);
    if(!clean)return null;
    key=before.reduce((max,e)=>Math.max(max,e.id),0)+1;
    if(!numberId(key))return null;
    woundV1.push({kind:'scar',id:key,at,trace:clean,hits});
  }
  if(sever)woundV1.push({kind:'sever',id:key,at});
  const edits=q.edits.filter(e=>stamp(e)<=at);
  const discarded=before.filter(e=>e.at>at).length+q.edits.length-edits.length;
  const placementV1=q.placementV1?.filter(e=>e.at<=at);
  return {key,discarded,options:{...q,growth:at/100,edits,woundV1,...placementV1&&{placementV1}}};
}
