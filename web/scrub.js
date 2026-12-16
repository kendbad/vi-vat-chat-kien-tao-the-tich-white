// Only the latest slider destination may install its prepared geometry.
// A matching in-flight stage can be reused, without a second Worker build.
export class PhaseSeekQueue {
  constructor(){
    this.goal=null;
    this.active=null;
    this.order=0;
  }
  get target(){return this.goal?.phase??(this.permits(this.active)?this.active.phase:null);}
  request(id,phase,ready=true){
    this.order++;
    this.goal={id,phase,ready};
    return this.goal;
  }
  ready(ticket){
    if(this.goal!==ticket)return false;
    ticket.ready=true;
    return true;
  }
  take(id,shown){
    if(this.active||!this.goal?.ready)return null;
    const g=this.goal;
    if(g.id!==id||g.phase===shown){this.goal=null;return null;}
    this.goal=null;
    return this.active={id,phase:g.phase,order:this.order};
  }
  permits(job){
    return !!job&&this.active===job&&(job.order===this.order||(
      this.goal?.id===job.id&&this.goal.phase===job.phase
    ));
  }
  finish(job){if(this.active===job)this.active=null;}
  cancel(){this.goal=null;this.order++;}
}
