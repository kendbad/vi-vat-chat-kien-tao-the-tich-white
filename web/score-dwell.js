// Optional two-finger detach hold. Only the app can supply a valid score or
// authorize a cut. This clock measures a still endpoint, not a gesture result.
export const scoreHoldMs=420,scoreHoldSlop=2;
const finite=p=>p?.length===2&&p.every(Number.isFinite);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

export class ScoreDwell {
  constructor({now=()=>performance.now(),schedule=(f,ms)=>setTimeout(f,ms),clear=id=>clearTimeout(id),duration=scoreHoldMs}={}){
    Object.assign(this,{now,schedule,clear,duration});
    this.job=null;
  }
  get pending(){return this.job!==null;}
  cancel(){
    if(!this.job)return false;
    this.clear(this.job.timer);this.job=null;return true;
  }
  update(token,point,onHold){
    if(!token||!finite(point)||typeof onHold!=='function'){this.cancel();return false;}
    if(this.job?.token===token&&distance(point,this.job.point)<=scoreHoldSlop)return true;
    this.cancel();
    const job=this.job={token,point:[...point],until:this.now()+this.duration};
    const finish=()=>{
      if(this.job!==job)return;
      const left=job.until-this.now();
      if(left>0){job.timer=this.schedule(finish,Math.ceil(left));return;}
      this.job=null;onHold(job);
    };
    job.timer=this.schedule(finish,this.duration);
    return true;
  }
}
