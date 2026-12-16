// Millisecond histograms stay bounded for long phone runs. Frame deltas
// include missed frames and tab stalls within the active session.
export class Distribution {
  constructor(){this.bins=new Uint32Array(2002);this.n=0;this.total=0;this.max=0;}
  push(t){
    if(!Number.isFinite(t)||t<=0)return;
    this.n++;this.total+=t;this.max=Math.max(this.max,t);
    this.bins[Math.min(2001,Math.round(t*10))]++;
  }
  quantile(p){
    if(!this.n)return null;
    let sum=0;for(let i=0;i<this.bins.length;i++){
      sum+=this.bins[i];if(sum>=this.n*p)return i===2001?'>200 ms':i/10;
    }
    return this.max;
  }
  report(){
    return {n:this.n,totalMs:round(this.total),meanMs:this.n?round(this.total/this.n):null,
      p50:this.quantile(.5),p95:this.quantile(.95),p99:this.quantile(.99),maxMs:this.n?round(this.max):null};
  }
}
export const round=x=>Math.round(x*100)/100;
const measures=()=>({frame:new Distribution(),renderer:new Distribution(),update:new Distribution()});
export class Recorder {
  constructor(){this.reset();}
  reset(){
    this.clock=0;this.last=null;this.active=false;this.started=new Date().toISOString();
    this.totals=measures();this.minute=new Distribution();this.minutes=[];this.events=[];
    this.fps=0;this.delta=0;this.frames=0;this.drawn=0;
  }
  log(event,data={}){
    this.events.push({ms:round(this.clock),event,...data});if(this.events.length>300)this.events.shift();
  }
  pause(){this.last=null;this.delta=0;this.frames=0;this.fps=0;}
  tick(ms,update,render){
    this.drawn++;
    if(this.last===null){this.last=ms;return;}
    const delta=ms-this.last;this.last=ms;
    if(delta<=0)return;
    this.delta+=delta;this.frames++;
    if(this.delta>=600){
      this.fps=Math.round(1000*this.frames/this.delta);this.delta=0;this.frames=0;
    }
    if(!this.active)return;
    this.clock+=delta;
    const p=this.totals;
    p.frame.push(delta);p.update.push(update);p.renderer.push(render);
    this.minute.push(delta);
    if(this.minute.total>=60000){
      this.minutes.push({endMs:round(this.clock),fps:round(1000*this.minute.n/this.minute.total),...this.minute.report()});
      if(this.minutes.length>180)this.minutes.shift();
      this.minute=new Distribution();
    }
  }
  report(){
    const p=this.totals;
    return {
      started:this.started,durationSeconds:round(this.clock/1000),fps:this.clock?round(p.frame.n*1000/this.clock):null,
      frameMs:p.frame.report(),renderSubmitCpuMs:p.renderer.report(),updateCpuMs:p.update.report(),
      gpuMs:null,minutes:this.minutes,partialMinute:this.minute.report(),events:this.events
    };
  }
}

