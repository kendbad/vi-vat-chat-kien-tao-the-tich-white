
/**
 * A deliberate score on a frozen, visible surface. This logic owns neither
 * a timer nor a mesh. The caller supplies first-hit, same-owner witnesses
 * and serializes pointer lifetime and geometry/camera revision. Locking
 * only records the score; a separate deliberate pull may request a cut.
 */
const MARK_STEP=1, TRANSPORT_STEP=2;
const MAX_SEGMENT=96, MAX_WITNESSES=256, MAX_MOVES=128;
const point=p=>p?.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
const snapshot=(w,screen)=>Object.freeze({...w,screen:Object.freeze([screen[0],screen[1]])});

export class SurfaceScore {
  #state='active';
  #witness;
  #witnessing=false;
  #ownerKnown=false;
  #start=null;
  #latest=null;
  #points=[];
  #mark=null;
  #actualMoves=0;
  #moves=0;
  #checked=0;
  #threshold;

  constructor(start,witness,{kind='mouse'}={}){
    if(!start||typeof start!=='object'||!point(start.screen)||typeof witness!=='function'){
      this.cancel();return;
    }
    this.#start=this.#latest=snapshot(start,start.screen);
    this.#points.push(this.#start);
    this.#ownerKnown=Object.hasOwn(start,'owner');
    this.#witness=witness;
    this.#mark=this.#start.screen;
    this.#threshold=kind==='touch'?6:5;
  }

  get cancelled(){return this.#state==='cancelled';}
  get locked(){return this.#state==='locked';}
  get canLock(){
    return this.#state==='active'&&this.#actualMoves>=2&&
      distance(this.#start.screen,this.#latest.screen)>=this.#threshold;
  }
  get latest(){return this.#latest;}
  // The position of a press is not a stroke. Once a real movement makes
  // a stroke visible, include its first anchor and all intervening rays.
  get line(){return this.#actualMoves?this.#points.slice():[];}

  move(screen){
    if(this.#state!=='active')return false;
    if(this.#witnessing||!point(screen))return this.cancel();
    const from=this.#latest.screen,to=[screen[0],screen[1]];
    if(same(from,to))return true;
    const travel=distance(from,to),steps=Math.ceil(travel/TRANSPORT_STEP);
    if(travel>MAX_SEGMENT||this.#checked+steps>MAX_WITNESSES||++this.#moves>MAX_MOVES)
      return this.cancel();
    for(let i=1;i<=steps;i++){
      const t=i/steps;
      const xy=i===steps?to:[from[0]+(to[0]-from[0])*t,from[1]+(to[1]-from[1])*t];
      // Preserve the requested coordinates even if a ray helper reuses
      // its argument as scratch. Every linked point must be its own hit.
      let newHit;
      this.#witnessing=true;
      try {newHit=this.#witness(xy.slice(),this.#latest);}
      catch {return this.cancel();}
      finally {this.#witnessing=false;}
      if(this.#state!=='active')return false;
      this.#checked++;
      if(!newHit||typeof newHit!=='object'||!point(newHit.screen)||!same(newHit.screen,xy)||
         this.#ownerKnown&&!Object.is(newHit.owner,this.#start.owner))return this.cancel();
      this.#latest=snapshot(newHit,xy);
      this.#points.push(this.#latest);
    }
    // Intermediate rays ensure continuity; they are never counted as
    // extra pointer movements or as a way to arm from one big jump.
    if(distance(to,this.#mark)>=MARK_STEP){
      this.#actualMoves=Math.min(2,this.#actualMoves+1);
      this.#mark=this.#latest.screen;
    }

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
      this.#latest=null;this.#points=[];this.#actualMoves=0;
    }
    return false;
  }
}
