import {generate} from './generate.js';
import {unpack} from './wire.js';
import {acceptsEdit} from './edits.js';
export class Engine {
  constructor(){
    this.next=0;this.waiting=new Map();this.revision=0;this.worker=null;
    if(typeof Worker!=='function')return;
    try{
      this.worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'});
      this.worker.onerror=e=>{e.preventDefault();this.close();};
      this.worker.onmessage=({data:r})=>{
        const promise=this.waiting.get(r.req);if(!promise)return;
        this.waiting.delete(r.req);
        if(r.kind==='error')promise.reject(Error(r.error));
        else promise.resolve(r.payload??r.result);
      };
    }catch{this.close();}
  }
  ask(data){
    return new Promise((resolve,reject)=>{
      const req=++this.next;
      this.waiting.set(req,{resolve,reject});
      this.worker.postMessage({...data,req});
    });
  }
  async request(id,options,guard,{deferProbe=false}={}){
    const revision=++this.revision;
    if(this.worker){
      try{
        const worker=this.worker;
        const data=await this.ask({kind:'form',id,options,revision,guard,deferProbe});
        if(data===null)return null;
        const r=unpack(data);
        r.sample=(...point)=>this.worker===worker?this.ask({kind:'probe',revision,point}):null;
        if(deferProbe){
          let unsettled=true;
          r.settle=accept=>{
            if(!unsettled)return;
            unsettled=false;
            if(this.worker===worker)worker.postMessage({kind:'settle',revision,accept});
          };
        }
        return r;
      }catch(e){
        console.warn('Chạy trình tạo mẫu trên luồng chính:',e.message);
        this.close();
      }
    }
    const r=generate(id,options);
    return acceptsEdit(id,r,guard)?r:null;
  }
  close(){
    this.worker?.terminate();this.worker=null;
    for(const b of this.waiting.values())b.reject(Error('Bộ xử lý phụ đã đóng.'));
    this.waiting.clear();
  }
}

