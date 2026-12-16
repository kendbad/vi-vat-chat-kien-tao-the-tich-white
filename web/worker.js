import {generate} from './generate.js';
import {pack} from './wire.js';
import {acceptsEdit} from './edits.js';
let sample,staged,revision=-1;
self.onmessage=({data:d})=>{
  try{
    if(d.kind==='probe'){
      const result=d.revision===revision?(sample?.(...d.point)??null):null;
      self.postMessage({kind:'probe',req:d.req,result});return;
    }
    if(d.kind==='settle'){
      if(staged?.revision===d.revision){
        if(d.accept){revision=staged.revision;sample=staged.sample;}
        staged=null;
      }
      return;
    }
    // Keep at most one candidate, and preserve the committed probe until
    // the UI installs or drops a phase preview.
    staged=null;
    if(!d.guard&&!d.deferProbe)sample=null;
    const r=generate(d.id,d.options);
    // Do not invalidate the displayed specimen's probe on a rejected edit.
    if(!acceptsEdit(d.id,r,d.guard)){
      self.postMessage({kind:'form',req:d.req,result:null});return;
    }
    const {payload,transfers}=pack(r);
    if(d.deferProbe)staged={revision:d.revision,sample:r.sample};
    else{revision=d.revision;sample=r.sample;}
    self.postMessage({kind:'form',req:d.req,payload},transfers);
  }catch(err){self.postMessage({kind:'error',req:d.req,error:String(err?.message||err)});}
};

