// Each specimen derives its final viewpoint from its own molecular/structural
// rules and the complete accepted history. No renderer, scene clock, age
// percentage, or equality of two consecutive mid-development frames is used.
import {growMatter,plannedWeather,smooth,LATERAL_BLOOM_SPANS,adultViable} from './living-growth.js'
import {adultEpoch,boundedAdultEnd} from './living-adult.js'
import {STEM_SCAR_SPAN,BORE_RIM_SPAN,livingJournal} from './living-history.js'
import {TREE_REGENERATION_SPAN} from './living-resprout.js'
import {INDUCED_SPANS} from './living-induced.js'
import {PLANT_ROOT_MATURE_TICK} from './living-plant-rooting.js'
import {skinGrowth} from './living-skin.js'

const datesEnd=new Map()
const BODY_END=100,START=15
// Upper proof bounds follow continuous laws. The actual material may settle
// earlier, e.g. no damp stalk, a removed root, or an eliminated terminal bud.
const WEATHER_SHOOT_BOUND=39
function upperProofTick(id,opts,edits){
  const oldest=id==='plant'?LATERAL_BLOOM_SPANS.at(-1):BODY_END
  let tick=oldest
  if(id==='tree'&&!edits.some(e=>e?.at==null)){
    const storm=plannedWeather(opts.seed??1731)
    if(storm!==null)tick=Math.max(tick,storm+WEATHER_SHOOT_BOUND)
  }
  for(const e of edits)if(e&&Number.isSafeInteger(e.at)&&e.at>=START){
    const due=id==='tree'&&opts.treeBehavior==='original'?e.at+INDUCED_SPANS.tree:e.at+Math.max(
      INDUCED_SPANS[id]??0,
      e.tool==='matter'||e.tool==='bore-through'?BORE_RIM_SPAN:STEM_SCAR_SPAN,
      id==='tree'?TREE_REGENERATION_SPAN:0)
    const rootedDue=id==='plant'?PLANT_ROOT_MATURE_TICK+INDUCED_SPANS.plant:0
    tick=Math.max(tick,due,rootedDue)
  }
  return Math.min(Number.MAX_SAFE_INTEGER,tick)
}
const sameVec=(a,b)=>a.x===b.x&&a.y===b.y&&a.z===b.z
const progress=(t,span)=>smooth(t/span)
function sameAxis(a,b){
  if((a.lateralRenewal||a.inducedStalk)&&a.recovery!==b.recovery)return false
  if(a.seed!==b.seed||a.last!==b.last||a.cut!==b.cut||a.base!==b.base||a.ring!==b.ring||
    a.juvenile!==b.juvenile||a.replacement?.maturity!==b.replacement?.maturity||
    a.graft?.collar!==b.graft?.collar||a.children.length!==b.children.length||a.organs.length!==b.organs.length)return false
  if(!!a.trauma!==!!b.trauma||a.trauma&&progress(a.trauma.duration,STEM_SCAR_SPAN)!==
    progress(b.trauma.duration,STEM_SCAR_SPAN))return false
  for(let i=0;i<=a.last;i++)if(a.r[i]!==b.r[i]||!sameVec(a.p[i],b.p[i]))return false
  for(let i=0;i<a.organs.length;i++){
    const u=a.organs[i],v=b.organs[i]
    if(u.sections?.some(({elapsed},i)=>Math.min(14,elapsed)!==Math.min(14,v.sections?.[i]?.elapsed)))return false
    for(const k of ['type','i','a','len','w','turn','phase','age','side'])
      if(u[k]!==v[k])return false
  }
  for(let i=0;i<a.children.length;i++)if(!sameAxis(a.children[i],b.children[i]))return false
  return true
}
function sameShape(a,b,visible){
  if(!sameAxis(a.base,b.base))return false
  const keep=e=>e.at==null||visible.has(e.serial)
  const aa=a.wounds.filter(keep),bb=b.wounds.filter(keep)
  if(aa.length!==bb.length)return false
  for(let i=0;i<aa.length;i++){
    const u=aa[i],v=bb[i]
    if(u.i!==v.i||u.r!==v.r||u.through!==v.through||!sameVec(u.p,v.p)||
      progress(u.elapsed??0,BORE_RIM_SPAN)!==progress(v.elapsed??0,BORE_RIM_SPAN))return false
  }
  return true
}
export function livingEvolutionForecast(id,opts={}){
  const edits=livingJournal(id,opts.edits).filter(e=>e&&[e.x,e.y,e.z,e.r].every(Number.isFinite)&&e.r>0)
  const epoch=adultEpoch(opts.adultStart),adultEnd=boundedAdultEnd(opts.finiteAdultEnd,epoch)
  const key=JSON.stringify([id,opts.seed??1731,opts.moisture,opts.wind,opts.treeBehavior,epoch,adultEnd,
    edits.map(e=>[e.at,e.bud,e.tool,e.x,e.y,e.z,e.r,e.sectionV1])])
  const found=datesEnd.get(key)
  if(found!==undefined)return found
  const proof=Math.max(upperProofTick(id,opts,edits),epoch??0,adultEnd??0)
  const simulate=t=>growMatter(id,{...opts,growth:t/100,previewPhase:undefined,planningEvolution:true})
  const settled=simulate(proof)
  const {growthHaltedAt:halt,chronology=[]}=settled
  let due=Math.min(BODY_END,halt??BODY_END),lastEdit=START
  // Only genuine apertures count. A buried/blocked historical marker
  // that never opens the surface cannot buy extra phases.
  const open=settled.wounds.length?skinGrowth(settled,()=>{}).apertureEvents:[]
  const visible=new Set(open.map(e=>e.serial))
  for(const e of open)due=Math.max(due,e.at+BORE_RIM_SPAN)
  for(const e of chronology)if(e.role!=='matter'&&e.role!=='bore-through'||visible.has(e.serial))
    lastEdit=Math.max(lastEdit,e.at)
  let donors=null
  const verifiedDonor=(a,o)=>{
    if(!donors)donors=new Set(skinGrowth(settled,()=>{}).nodes)
    return donors.has(a)
  }
  const visit=a=>{
    if(a.trauma)due=Math.max(due,a.trauma.phase+STEM_SCAR_SPAN)
    if(a.regrowthEndsAt&&(!(a.lateralRenewal||a.inducedStalk)||verifiedDonor(a)))
      due=Math.max(due,Math.min(a.regrowthEndsAt,halt??Infinity))
    if(a.replacement)due=Math.max(due,Math.min(a.replacement.phase+TREE_REGENERATION_SPAN,halt??Infinity))
    for(const o of a.organs)if(o.sections?.length)due=Math.max(due,lastEdit+14)
    for(const o of a.organs)if(o.endsAt&&(!o.induced||verifiedDonor(a)))due=Math.max(due,o.endsAt)
    a.children.forEach(visit)
  }
  visit(settled.base)
  // Preserve the real adult history up to its fixed compatibility mark;
  // if its support already died, the clamped anatomy settled sooner.
  const lastAdult=adultEnd===null?START:
    Math.max(START,Math.min(adultEnd,settled.adultHaltedAt??Infinity,halt??Infinity))
  if(epoch!==null&&lastAdult>epoch)lastEdit=Math.max(lastEdit,lastAdult)
  due=Math.min(proof,Math.max(due,lastEdit))
  // Scan the finished tail backwards from a proven fully saturated state.
  // This trims a settled shape, not an early pause before a later event.
  const endPose=due===proof?settled:simulate(due)
  while(due>lastEdit&&sameShape(simulate(due-1),endPose,visible))due--
  // The old finite development proof is retained independently. Adult
  // succession grants an open future only with a connected living host.
  const eligible=adultViable(settled)
  const result={end:due,eligible,indefinite:epoch!==null&&adultEnd===null&&eligible}
  datesEnd.set(key,result)
  if(datesEnd.size>48)datesEnd.delete(datesEnd.keys().next().value)
  return result
}
export const livingEvolutionHorizon=(id,opts)=>livingEvolutionForecast(id,opts).end
