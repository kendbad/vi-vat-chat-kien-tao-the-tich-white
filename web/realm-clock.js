// Pure signed clock for Phát: cursor units are the existing raw specimen
// phases, while time is caller-supplied monotonic milliseconds. No timers,
// storage changes, frame interpolation, or implied maximum specimen age.
export const RATE_POSITION_MAX=91;
export const DEFAULT_RATE_POSITION=4;
export const RATE_LIMIT=200;
export const BASE_PHASES_PER_SECOND=2;
// Seconds per development phase at 1×. This is the Lab's natural-time
// scale (not a claim about botanical age); slower heartwood, faster herbs.
// The signed slider is always a real multiple, including reverse and zero.
const phaseSeconds=Object.freeze({tree:20,plant:8,fantasy:12,dense:10});
export const specimenCadence=id=>Object.hasOwn(phaseSeconds,id)?1/phaseSeconds[id]:BASE_PHASES_PER_SECOND;
export const PHASE_BEFORE_MARK=1/1024;
const KNEE=24,LINEAR=4,KNEE_RATE=KNEE/LINEAR;
const LOG_SPREAD=Math.log(RATE_LIMIT/KNEE_RATE);
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));

export function rateFromPosition(position){
  if(!Number.isFinite(position))return 0;
  const sign=Math.sign(position),a=clamp(Math.round(Math.abs(position)),0,RATE_POSITION_MAX);
  if(!a)return 0;
  if(a===RATE_POSITION_MAX)return sign*RATE_LIMIT;
  const amp=a<=KNEE?a/LINEAR:KNEE_RATE*Math.exp((a-KNEE)/(RATE_POSITION_MAX-KNEE)*LOG_SPREAD);
  return sign*amp;
}

export function positionFromRate(rate){
  if(!Number.isFinite(rate))return 0;
  const a=clamp(Math.abs(rate),0,RATE_LIMIT);
  const raw=a<=KNEE_RATE?a*LINEAR:
    KNEE+(RATE_POSITION_MAX-KNEE)*Math.log(a/KNEE_RATE)/LOG_SPREAD;
  const tick=Math.round(raw);
  return tick?Math.sign(rate)*tick:0;
}

const limb=new DataView(new ArrayBuffer(8));
function phaseBefore(e){
  const before=e-PHASE_BEFORE_MARK;
  if(before<e)return before;
  // Beyond the precision of the ordinary small offset, use the nearest
  // representable previous value rather than retrying the event itself.
  limb.setFloat64(0,e);
  limb.setBigUint64(0,limb.getBigUint64(0)-1n);
  return limb.getFloat64(0);
}
const stamp=e=>typeof e==='number'?e:(e?.at??e?.phase);
const inRange=(min,max)=>Number.isFinite(min)&&
  (Number.isFinite(max)||max===Infinity)&&max>=min;

/** One renderable target. A returned phase is not consumed until rendered. */
export function nextRealmPhase({shown,goal,min=15,max=Infinity,events=[],minStep=.25}){
  if(!Number.isFinite(shown)||!Number.isFinite(goal)||!inRange(min,max))return null;
  if(shown<min||shown>max)return clamp(shown,min,max);
  const end=clamp(goal,min,max);
  if(end===shown)return null;
  const forward=end>shown;
  let next=forward?Infinity:-Infinity;
  for(const item of events??[]){
    const e=stamp(item);
    if(!Number.isSafeInteger(e)||e<min||e>max)continue;
    if(forward){
      if(e>shown&&e<=end)next=Math.min(next,e);
    }else{
      if(e===shown){
        // A journal change is present exactly at e. Give reverse playback
        // a real, strictly earlier sample before passing the next event.
        return Math.max(end,min,phaseBefore(e));
      }
      if(e<shown&&e>=end)next=Math.max(next,e);
    }
  }
  if(Number.isFinite(next))return next;
  if(end===min||end===max)return end;
  const step=Number.isFinite(minStep)?Math.max(0,minStep):.25;
  // Throttle work without snapping the real playhead to old key mốc.
  return Math.abs(end-shown)>=step?end:null;
}

export class RealmClock {
  constructor({phase=15,rate=1,now=0}={}){
    this.held=false;
    this.rate=0;
    this.reanchor(phase,now);
    this.setRate(rate,phase,now);
  }
  reanchor(shown,now){
    if(!Number.isFinite(shown)||!Number.isFinite(now))
      throw new RangeError('Mốc hoặc đồng hồ Phát không hợp lệ.');
    this.origin=shown;this.started=now;
    return shown;
  }
  setRate(rate,shown,now){
    if(!Number.isFinite(rate))throw new RangeError('Tốc độ Phát không hợp lệ.');
    // Switch direction/speed around the last accepted rendered sample,
    // not the speculative target of a slow worker request.
    this.reanchor(shown,now);
    this.rate=rate===0?0:clamp(rate,-RATE_LIMIT,RATE_LIMIT);
    return this.rate;
  }
  hold(shown,now){
    this.reanchor(shown,now);
    this.held=true;
  }
  resume(shown,now){
    this.reanchor(shown,now);
    this.held=false;
  }
  phaseAt(now,{min=15,max=Infinity,species}={}){
    if(!Number.isFinite(now)||!inRange(min,max))
      throw new RangeError('Phạm vi mốc Phát không hợp lệ.');
    const elapsed=this.held?0:Math.max(0,now-this.started)/1000;
    return clamp(this.origin+specimenCadence(species)*this.rate*elapsed,min,max);
  }
  target({now,shown,min=15,max=Infinity,events=[],minStep,species}){
    if(this.held||this.rate===0)return null;
    return nextRealmPhase({shown,goal:this.phaseAt(now,{min,max,species}),min,max,events,
      minStep:minStep??Math.min(.25,Math.abs(this.rate)*.25)});
  }
}
