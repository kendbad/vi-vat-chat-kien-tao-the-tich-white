// Trúc Liên's roots and their soil contact are two distinct facts. A living
// juvenile corm may carry the terminal bud before it can feed it. The bud's
// growth clock counts fed intervals only, not the age of a pruning mark.
export const PLANT_ROOT_MATURE_TICK=100
const firstTick=15, windows=new Map()

export function plantRootWindows(options,structural,legacy,probe){
  const key=JSON.stringify([options.seed??1731,options.moisture,options.wind,
    structural.map(e=>[e.at,e.axis,e.i,e.bud,e.memory]),
    legacy.map(e=>[e.x,e.y,e.z,e.r,e.bud,e.tool])])
  if(windows.has(key))return windows.get(key)
  // At tick 100 the root envelope stops growing. Beyond that, another
  // accepted structural action is the only way to alter its soil contact.
  const ticks=Array.from({length:PLANT_ROOT_MATURE_TICK-firstTick+1},(_,i)=>i+firstTick)
  ticks.push(...new Set(structural.filter(e=>e.at>PLANT_ROOT_MATURE_TICK).map(e=>e.at)))
  const result=[]
  let opened
  for(const t of ticks){
    const live=probe(t)
    if(live&&opened===undefined)opened=t
    if(!live&&opened!==undefined){result.push([opened,t]);opened=undefined}
  }
  if(opened!==undefined)result.push([opened,Infinity])
  windows.set(key,result)
  if(windows.size>48)windows.delete(windows.keys().next().value)
  return result
}

export function plantFeeding(w,at,phase,span){
  const intervals=w.plantRootWindows??[],stop=w.renewalStoppedAt??Infinity
  let elapsed=0,possible=0,last=at
  for(const [open,close] of intervals){
    const s=Math.max(open,at),e=Math.min(close,stop)
    if(e<=s)continue
    elapsed+=Math.max(0,Math.min(phase,e)-s)
    const need=span-possible
    possible+=e-s
    last=s+Math.min(e-s,need)
    if(possible>=span)break
  }
  return {elapsed,possible,end:last,awaiting:!intervals.some(([s,e])=>s<=phase&&phase<Math.min(e,stop))}
}
