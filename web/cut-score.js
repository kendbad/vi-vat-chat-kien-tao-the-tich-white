
/**
 * A deliberate score on a frozen, visible surface. This logic owns neither
 * a timer nor a mesh. The caller supplies first-hit, same-owner witnesses
 * and serializes pointer lifetime and geometry/camera revision. Locking
 * only records the score; a separate deliberate pull may request a cut.
 */
const MARK_STEP=1, TRANSPORT_STEP=2, VISIBLE_STEP=.45, RETURN_SLOP=1.5;
const MAX_SEGMENT=96, MAX_AIR_SEGMENT=180, PROOF_STEP=3.2;
const MAX_WITNESSES=256, MAX_VISIBLE_WITNESSES=1200, MAX_MOVES=128;
const point=p=>p?.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
const snapshot=(w,screen)=>Object.freeze({...w,screen:Object.freeze([screen[0],screen[1]])});

export class SurfaceScore {
  #state='active';
  #witness;
  #witnessing=false;
  #ownerKnown=false;
  #owner;
  #preservePrefix;
  #clipped=false;
  #contact=null;
  #seeking=false;
  #airOrigin=false;
  #airPoint=null;
  #segmentCuts;
  #start=null;
  #latest=null;
  #points=[];
  #mark=null;
  #actualMoves=0;
  #moves=0;
  #checked=0;
  #threshold;

  constructor(start,witness,{kind='mouse',preservePrefix=false,airStart=false,segmentCuts}={}){
    if(!start||typeof start!=='object'||!point(start.screen)||typeof witness!=='function'){
      this.cancel();return;
    }
    this.#seeking=this.#airOrigin=airStart&&start.air===true;
    if(this.#seeking)this.#airPoint=[...start.screen];
    else{
      this.#startAt(snapshot(start,start.screen));
      this.#ownerKnown=Object.hasOwn(start,'owner');this.#owner=start.owner;
    }
    this.#witness=witness;this.#preservePrefix=preservePrefix;this.#segmentCuts=segmentCuts;
    this.#threshold=kind==='touch'?6:5;
  }

  get cancelled(){return this.#state==='cancelled';}
  get locked(){return this.#state==='locked';}
  get clipped(){return this.#clipped;}
  get contact(){return this.#contact;}
  get canLock(){
    return this.#state==='active'&&!!this.#start&&this.#actualMoves>=(this.#airOrigin?1:2)&&
      distance(this.#start.screen,this.#latest.screen)>=this.#threshold;
  }
  get latest(){return this.#latest;}
  // The position of a press is not a stroke. Once a real movement makes
  // a stroke visible, include its first anchor and all intervening rays.
  get line(){return this.#actualMoves?this.#points.slice():[];}

  #startAt(pin){
    this.#start=this.#latest=pin;
    this.#points=[pin];this.#mark=this.#contact=pin.screen;
  }
  #markMove(){
    if(this.#latest&&distance(this.#latest.screen,this.#mark)>=MARK_STEP){
      this.#actualMoves=Math.min(2,this.#actualMoves+1);
      this.#mark=this.#latest.screen;
    }
  }
  #read(screen,previous,allowAir=false){
    let hit;
    this.#witnessing=true;
    try {hit=this.#witness([...screen],previous);}
    catch {this.cancel();}
    finally {this.#witnessing=false;}
    if(this.#state!=='active'||!hit||!point(hit.screen)||!same(hit.screen,screen))return null;
    if(hit.air===true)return allowAir?snapshot(hit,screen):null;
    return !this.#ownerKnown||Object.is(hit.owner,this.#owner)?snapshot(hit,screen):null;
  }
  #leaveSurface(){
    if(!this.#preservePrefix||this.#state!=='active')return this.cancel();
    this.#markMove();
    this.#contact=null;
    if(this.canLock)this.#clipped=true;
    else{
      // A rejected short trace may start cleanly again, but not on a
      // different owner or with any chord to the old points.
      this.#start=this.#latest=this.#mark=null;this.#points=[];
      this.#actualMoves=this.#moves=this.#checked=0;
    }
    return true;
  }
  move(screen){
    if(this.#state!=='active')return false;
    if(this.#witnessing||!point(screen))return this.cancel();
    const to=[screen[0],screen[1]];
    if(this.#clipped){
      // A verified prefix no longer grows across a boundary. Returning
      // to its actual end can re-enable holding, never extend the line.
      const hit=distance(to,this.#latest.screen)<=RETURN_SLOP?this.#read(to,this.#latest):null;
      this.#contact=hit?.screen??null;
      return this.#state==='active';
    }
    if(!this.#start&&!this.#seeking){
      const hit=this.#read(to,null);
      if(hit)this.#startAt(hit);
      return this.#state==='active';
    }
    const from=this.#seeking?this.#airPoint:this.#latest.screen;
    if(same(from,to))return true;
    const travel=distance(from,to);
    const step=this.#segmentCuts?PROOF_STEP:this.#preservePrefix?VISIBLE_STEP:TRANSPORT_STEP;
    const steps=Math.ceil(travel/step),limit=this.#preservePrefix?MAX_VISIBLE_WITNESSES:MAX_WITNESSES;
    if(travel>(this.#seeking?MAX_AIR_SEGMENT:MAX_SEGMENT)||++this.#moves>MAX_MOVES)
      return this.#seeking?this.cancel():this.#leaveSurface();
    const at=t=>t===1?to:[from[0]+(to[0]-from[0])*t,from[1]+(to[1]-from[1])*t];
    for(let i=1;i<=steps;i++){
      const a=at((i-1)/steps),b=at(i/steps);
      let cuts=[];
      if(this.#segmentCuts){
        try{cuts=this.#segmentCuts(a,b);}catch{return this.cancel();}
        if(!Array.isArray(cuts)||!cuts.every(t=>Number.isFinite(t)&&t>0&&t<1))
          return this.#seeking?this.cancel():this.#leaveSurface();
      }
      for(const t of [...new Set(cuts)].sort((u,v)=>u-v).concat(1)){
        if(++this.#checked>limit)return this.#seeking?this.cancel():this.#leaveSurface();
        const xy=t===1?b:[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
        const pin=this.#read(xy,this.#latest,this.#seeking);
        if(!pin){
          if(this.#seeking)return this.cancel();
          if(this.#state==='active'&&this.#preservePrefix&&this.#segmentCuts&&this.#latest?.restartAfterRidge){
            // A glancing ridge can end a tiny invalid prefix partway
            // through one input packet. Retry this exact ray as a fresh
            // contact on the same owner, not a chord across that step.
            // A lockable prefix still wins. Keep all sample/move budgets.
            this.#markMove();
            if(!this.canLock&&++this.#checked<=limit){
              const fresh=this.#read(xy,null);
              if(fresh){this.#actualMoves=0;this.#startAt(fresh);continue;}
            }
          }
          return this.#leaveSurface();
        }
        if(this.#seeking){
          if(pin.air===true){this.#airPoint=pin.screen;continue;}
          this.#seeking=false;this.#ownerKnown=Object.hasOwn(pin,'owner');this.#owner=pin.owner;
          this.#startAt(pin);
        }else{
          this.#latest=pin;this.#points.push(pin);
        }
      }
    }
    if(this.#seeking)return true;
    // Intermediate hits are evidence for this motion, not extra
    // authored pointer motions in their own right.
    this.#contact=this.#latest.screen;this.#markMove();
    return true;
  }

  // This is an explicit second input, never a clock check nor a request
  // to change the mesh. Locking early consumes this incomplete gesture.
  lock(){
    if(this.#state!=='active')return null;
    if(this.#witnessing||!this.canLock){this.cancel();return null;}
    const line=this.line,end=this.#latest;
    this.#state='locked';this.#witness=null;
    return {line,end};
  }

  cancel(){
    if(this.#state==='active'){
      this.#state='cancelled';this.#witness=null;
      this.#latest=this.#contact=null;this.#points=[];this.#actualMoves=0;
    }
    return false;
  }
}
