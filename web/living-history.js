// Lab A living specimens. Stage the small graph at each accepted event
// phase, then replay those exact lineages into the requested view. No guesses
// in a stamped action, no dependence on view/renderer and no live clock.
const finitePoint=e=>e&&[e.x,e.y,e.z,e.r].every(Number.isFinite)&&e.r>0
export const STEM_SCAR_SPAN=38, BORE_RIM_SPAN=36
// Dates are durable raw ticks, not a render slider range. Safe-integer
// limits exist only to represent a date, not to stop specimen development.
export const phaseOf=x=>Math.max(0,Math.min(Number.MAX_SAFE_INTEGER,Math.round((Number.isFinite(x)?x:1)*100)))
// Playback alone may inspect within a date. It cannot author a new date or
// advance a stamped event via half-tick rounding.
export const previewTick=x=>Number.isFinite(x)&&x>=15&&x<=Number.MAX_SAFE_INTEGER?x:null
const validPhase=x=>Number.isSafeInteger(x)&&x>=15
const validKey=x=>Number.isInteger(x)&&x>=0&&x<=0xffffffff
const tools=[undefined,'matter','crosscut','bore-through']
const youngStatus=(at)=>at==null?'not-scheduled':'pending'

// No count cap is a biological rule. Apply every valid accepted living
// action in its original order; tools can still reject unsupported cuts.
const livingFamilies=new Set(['tree','plant','fantasy'])
export function livingJournal(id,edits){
  return livingFamilies.has(id)&&Array.isArray(edits)?edits:[]
}
export function preserveLiving(options,{id,baseline,prune,target,stamp,apply,natural,canContinue,canRenewAfter,keepAdultSupport,prepare,observeCut}){
  const preview=previewTick(options.previewPhase),phase=preview??phaseOf(options.growth)
  const seeded=natural(options)
  const status={phase:Math.floor(phase),...(preview===null?{}:{previewPhase:preview}),
    naturalAt:seeded?.at??null,naturalState:youngStatus(seeded?.at),naturalEvents:0}
  let history=livingJournal(id,options.edits).map((e,id)=>({e,id})).filter(({e})=>finitePoint(e))
  const legacy=history.filter(({e})=>e.at==null&&(!e.tool||e.tool==='matter')).map(({e})=>e)
  history=history.filter(({e})=>validPhase(e.at)&&validKey(e.bud)&&tools.includes(e.tool))
    .map(({e,id})=>({e,at:e.at,id,source:'manual'}))
  if(seeded)history.push({...seeded,id:-1,source:'weather'})
  // A human edit at the same tick precedes the background branch break;
  // the selected branch cannot fall twice at that tick.
  history.sort((a,b)=>a.at-b.at||(a.source==='weather')-(b.source==='weather')||a.id-b.id)
  let haltedAt,renewalStoppedAt,adultHaltedAt
  const before=(tick)=>{
    // The archive clock still moves after tissue loses its source. The
    // specimen's biological clock, including its original wood, does not.
    const livingTick=Math.min(tick,haltedAt??tick)
    const viewTime=preview!==null&&livingTick===preview?preview:undefined
    const growth=preview===null&&livingTick===phase?options.growth:livingTick/100
    const world=baseline(growth,viewTime,Math.min(livingTick,adultHaltedAt??livingTick))
    if(adultHaltedAt!==undefined)world.adultHaltedAt=adultHaltedAt
    if(haltedAt!==undefined)world.growthHaltedAt=haltedAt
    if(renewalStoppedAt!==undefined)world.renewalStoppedAt=renewalStoppedAt
    for(const old of legacy)prune(world,old)
    prepare?.(world,log,legacy)
    for(const event of log)apply(world,event,tick)
    return world
  }
  const log=[]
  let stage=-1,working
  for(const action of history){
    if(action.at>phase)break
    if(stage!==action.at){stage=action.at;working=before(stage)}
    const hit=target(working.base,action.e.bud)
    const event=hit&&stamp(working,action,hit)
    if(!event){
      if(action.source==='weather')status.naturalState='skipped'
      continue
    }
    const mark=observeCut?.(working,hit,event,action.id)
    if(!apply(working,event,stage)){
      if(action.source==='weather')status.naturalState='skipped'
      continue
    }
    mark?.()
    log.push(event)
    if(haltedAt===undefined&&canContinue?.(working,event)===false){
      haltedAt=stage
      working.growthHaltedAt=haltedAt
    }
    if(renewalStoppedAt===undefined&&canRenewAfter?.(working,event)===false){
      renewalStoppedAt=stage
      working.renewalStoppedAt=stage
    }
    if(adultHaltedAt===undefined&&keepAdultSupport?.(working,event)===false){
      adultHaltedAt=stage;working.adultHaltedAt=stage
    }
    if(action.source==='weather'){status.naturalState='applied';status.naturalEvents=1}
  }
  // Same tick working state already has the newest effect and exact phase.
  const view=(stage===phase&&!prepare?working:before(phase))
  Object.assign(view,status)
  if(options.planningEvolution)view.chronology=log
  return view
}

