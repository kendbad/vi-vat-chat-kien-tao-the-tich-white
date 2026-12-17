// A free screen-space stroke and a material witness are deliberately
// independent. An air segment shows intent, never conducts damage.
const STEP=2.8,MAX_MOVES=180,MAX_VISITS=2200,MIN_CONTACT=1.3,CLEAR_CONTACT=6;
const finite=p=>p?.length===2&&p.every(Number.isFinite);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const interpolate=(a,b,t)=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
const saved=p=>Object.freeze({...p,screen:Object.freeze([...p.screen])});

export class SweptScore {
  constructor(start,sample,{kind='mouse',segmentCuts,maxSpan=320}={}){
    this.raw=finite(start)?[[...start]]:[];
    this.sample=typeof sample==='function'?sample:null;
    this.segmentCuts=segmentCuts;
    this.maxSpan=Number.isFinite(maxSpan)?Math.max(320,maxSpan):320;
    this.threshold=kind==='touch'?9:7;
    this.line=[];this.selected=null;this.best=null;this.bestArc=0;this.visits=0;this.arc=0;this.maxTravel=0;
    this.active=!!this.raw.length&&!!this.sample;
    if(this.active)this.read(start);
  }
  get pointer(){return this.raw.at(-1);}
  get selection(){
    if(!this.active||this.maxTravel<this.threshold)return null;
    const line=this.selected??(this.arc>=MIN_CONTACT&&this.arc>=this.bestArc?this.line:this.best);
    return line?.length>1?{line,end:line.at(-1)}:null;
  }
  get canLock(){return !!this.selection;}
  closeRun(){
    if(!this.selected&&this.arc>=MIN_CONTACT&&this.line.length>1){
      // A incidental edge shorter than a deliberate contact stays a
      // fallback, so it cannot steal a swipe across the larger trunk.
      if(this.arc>=CLEAR_CONTACT)this.selected=this.line;
      else if(this.arc>this.bestArc){this.best=this.line;this.bestArc=this.arc;}
    }
    this.line=[];this.arc=0;
  }
  read(p){
    if(this.selected||this.visits++>=MAX_VISITS)return;
    const last=this.line.at(-1);
    let hit=this.sample(p,undefined,last);
    if(!hit||hit.air||!finite(hit.screen)||distance(hit.screen,p)>1e-7||
       last&&last.owner!==hit.owner){
      // Resolve a new actual first-visible piece on this same ray. It
      // cannot continue/bridge the previous (possibly tiny) prefix.
      this.closeRun();
      if(this.selected||!last)return;
      hit=this.sample(p);
    }
    if(!hit||hit.air||!finite(hit.screen)||distance(hit.screen,p)>1e-7)return;
    const prior=this.line.at(-1),step=prior?distance(prior.screen,p):0;
    if(prior&&!step)return;
    this.arc+=step;
    this.line.push(saved(hit));
  }
  move(point){
    if(!this.active||!finite(point))return false;
    const from=this.pointer,to=[...point],span=distance(from,to);
    if(!span)return true;
    // Limit work on unusually long/broken input, not the number of
    // strokes or wounds during the life of a sample.
    if(this.raw.length===MAX_MOVES||span>this.maxSpan)return this.cancel();
    this.raw.push(to);
    this.maxTravel=Math.max(this.maxTravel,distance(this.raw[0],to));
    if(this.selected||this.visits>=MAX_VISITS)return true;
    const steps=Math.ceil(span/STEP);
    try{
      for(let i=1;i<=steps&&!this.selected&&this.visits<MAX_VISITS;i++){
        const a=interpolate(from,to,(i-1)/steps),b=interpolate(from,to,i/steps);
        const cuts=this.segmentCuts?this.segmentCuts(a,b):[];
        if(!Array.isArray(cuts)||!cuts.every(t=>Number.isFinite(t)&&t>0&&t<1)){
          this.closeRun();continue; // An uncertified interval contains no wound.
        }
        // Sample interior intervals as well as crossings. A boundary ray
        // can legally see the other face, but does not skip a real span.
        const marks=[...new Set(cuts)].sort((x,y)=>x-y).concat(1);
        let t0=0;
        for(const t of marks){
          if(t-t0>.02)this.read(interpolate(a,b,(t0+t)*.5));
          this.read(t===1?b:interpolate(a,b,t));t0=t;
        }
      }
    }catch{return this.cancel();}
    return true;
  }
  nearContact(radius){
    const end=this.selection?.end?.screen;
    return !!end&&distance(end,this.pointer)<=radius;
  }
  finish(){
    const found=this.selection;
    this.active=false;this.line=[];this.selected=null;this.best=null;this.sample=null;
    return found;
  }
  cancel(){this.finish();return false;}
}
