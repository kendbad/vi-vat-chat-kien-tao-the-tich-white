// Autoplay is only a producer of existing, read-only timeline seeks. Until
// the matching canvas frame is drawn, there is no timer and no next build.
const speeds=[1,2,4],dwell=500;

export class PhasePlayback {
  #playing=false;
  #speed=1;
  #ticket=null;
  #pending=null;
  #scope;
  #phase;
  #read;
  #request;
  #onChange;
  #schedule;
  #cancel;

  constructor({read,request,onChange=()=>{},schedule=setTimeout,cancel=clearTimeout}){
    this.#read=read;this.#request=request;this.#onChange=onChange;
    this.#schedule=schedule;this.#cancel=cancel;
  }
  get playing(){return this.#playing;}
  get pending(){return this.#pending;}
  get speed(){return this.#speed;}
  get canPlay(){return this.#available(this.#read());}

  #available({scope,phase,end,ready}){
    return !!(ready&&scope&&Number.isSafeInteger(phase)&&Number.isSafeInteger(end)&&phase<end);
  }
  #clear(){
    const ticket=this.#ticket;
    this.#ticket=null;
    if(ticket)this.#cancel(ticket.id);
  }
  #arm(){
    this.#clear();
    const ticket={};
    this.#ticket=ticket;
    ticket.id=this.#schedule(()=>{
      if(this.#ticket!==ticket)return;
      this.#ticket=null;
      const current=this.#read();
      if(!this.#available(current)||current.scope!==this.#scope||current.phase!==this.#phase){
        this.pause();return;
      }
      this.#pending=current.phase+1;
      if(!this.#request(this.#pending))this.pause();
    },dwell/this.#speed);
  }
  play(){
    const state=this.#read();
    if(this.#playing||!this.#available(state))return false;
    this.#scope=state.scope;this.#phase=state.phase;this.#playing=true;
    this.#arm();this.#onChange();
    return true;
  }
  pause(){
    const pending=this.#pending!==null;
    this.#clear();this.#pending=null;
    if(this.#playing){this.#playing=false;this.#onChange();}
    return pending;
  }
  setSpeed(speed){
    if(!speeds.includes(speed))return false;
    if(speed===this.#speed)return true;
    this.#speed=speed;
    if(this.#playing&&this.#pending===null)this.#arm();
    this.#onChange();
    return true;
  }
  presented(scope,phase){
    if(!this.#playing||this.#pending!==phase||this.#scope!==scope)return false;
    const state=this.#read();
    if(state.scope!==scope||state.phase!==phase)return false;
    this.#pending=null;this.#phase=phase;
    if(phase>=state.end)this.pause();
    else this.#arm();
    return true;
  }
}
