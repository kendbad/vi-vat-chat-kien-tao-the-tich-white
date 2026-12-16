// Logical CSS-pixel guide. No DOM, hit testing, time, storage or mutation of a specimen.
const vec2=v=>v?.length===2&&Array.from(v).every(Number.isFinite);
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
export function createCutGuide({center,direction,half,band}={}){
  if(!vec2(center)||!vec2(direction)||![half,band].every(Number.isFinite))return null;
  const d=Math.hypot(...direction);
  if(d<1e-6||half<=0||band<=0)return null;
  const [cx,cy]=center,x=direction[0]/d,y=direction[1]/d;
  const length=clamp(half,14,76),width=clamp(band,4,12);
  const screen=(u,v=0)=>[cx+length*u*x-width*v*y,cy+length*u*y+width*v*x];
  const coordinates=point=>vec2(point)?[(point[0]-cx)*x/length+(point[1]-cy)*y/length,
    (point[1]-cy)*x/width-(point[0]-cx)*y/width]:null;
  return {center:[cx,cy],a:screen(-1),b:screen(1),screen,coordinates,span:2*length,band:width};
}

const END=.82, CENTER=.30, WANDER=.18, EDGE=1.34;
export class CutTrace{
  constructor(guide){this.guide=guide;this.done=false;this.reset();}
  reset(){this.side=0;this.farthest=0;this.through=false;this.ready=false;this.progress=0;}
  tryEndpoint(u){
    if(Math.abs(u)>=END){
      this.side=Math.sign(u);
      this.farthest=1-this.side*u;
    }
  }
  feed(point){
    if(this.done)return false;
    const v=this.guide?.coordinates(point);
    if(!v||Math.abs(v[1])>1||Math.abs(v[0])>EDGE){this.reset();return false;}
    const [u]=v;
    if(!this.side){this.tryEndpoint(u);return false;}
    const advance=1-this.side*u;
    if(advance<this.farthest-WANDER){
      this.reset();this.tryEndpoint(u);return false;
    }
    this.farthest=Math.max(advance,this.farthest);
    this.progress=clamp((this.farthest-(1-END))/(2*END),0,1);
    if(Math.abs(u)<=CENTER)this.through=true;
    // Require a real intermediate sample, never infer a deliberate swipe
    // from only two endpoints or a jump after an unobserved transport frame.
    this.ready=this.through&&this.side*u<=-END;
    return this.ready;
  }
  finish(point){
    if(this.done)return false;
    if(point!==undefined)this.feed(point);
    const accepted=this.ready;
    this.done=true;this.reset();return accepted;
  }
  cancel(){this.done=true;this.reset();}
}

