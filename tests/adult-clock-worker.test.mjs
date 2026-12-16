import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker as Thread,isMainThread,parentPort} from 'node:worker_threads';
import {createHash} from 'node:crypto';
import {Archive,forForm} from '../web/archive.js';
import {Engine} from '../web/engine.js';
import {loadAdultFrame} from '../web/adult-frame.js';
import {fragmentOptions} from '../web/fragments.js';
import {withoutPlacements} from '../web/placements.js';
import {clockExtent} from '../web/phases.js';

if(!isMainThread){
  globalThis.self={postMessage:(data,transfer)=>parentPort.postMessage(data,transfer)};
  await import('../web/worker.js');
  parentPort.on('message',data=>self.onmessage({data}));
}else{
  globalThis.Worker=class{
    constructor(url,{type}){
      assert.equal(type,'module');
      assert.equal(url.href,new URL('../web/worker.js',import.meta.url).href);
      this.thread=new Thread(new URL(import.meta.url));
      this.thread.on('message',data=>this.onmessage({data}));
      this.thread.on('error',error=>{this.error=error;this.onerror({preventDefault(){}});});
    }
    postMessage(...x){this.thread.postMessage(...x);}
    terminate(){this.thread.terminate();}
  };
  const meshHash=root=>{
    const hash=createHash('sha256');
    root.traverse(({geometry:g})=>{
      if(!g)return;
      if(g.index)hash.update(g.index.array);
      for(const k of Object.keys(g.attributes).sort())hash.update(k).update(g.attributes[k].array);
    });
    return hash.digest('hex');
  };
  function storage(){
    const memory=new Map();
    let writes=0;
    return {getItem:k=>memory.get(k),setItem(k,v){writes++;memory.set(k,v);},writes:()=>writes};
  }
  for(const [id,start] of [['tree',95],['plant',95],['fantasy',95],['dense',15],['rock',95],['mineral',95],['cliff',95]])
    test(id+' production Worker renders the physical ending without a new adult epoch',async()=>{
      const engine=new Engine(),mem=storage(),book=new Archive(mem,'?mau='+id+'&seed=1731');
      try{
        if(start===15)book.commit(id,{...book.view,growth:.15},'edit');
        const q=book.view,writes=mem.writes(),calls=[];
        async function request(options){
          calls.push(options);
          return engine.request(id,fragmentOptions(id,withoutPlacements(forForm(id,options))),undefined,{deferProbe:true});
        }
        const frame=await loadAdultFrame({id,book,q,kind:'choose',obsolete:()=>false,request});
        assert.ok(engine.worker);
        assert.equal(calls.length,1);
        assert.equal(frame.options.adultStart,undefined);
        assert.equal(frame.verifiedStats,undefined);
        assert.equal(frame.result.stats.evolutionIndefinite,undefined);
        assert.equal(frame.result.stats.phase,start);
        const edge=clockExtent(start,frame.result.stats,q.edits).end;
        assert.equal(edge,frame.result.stats.evolutionEnd);
        assert.ok(Number.isSafeInteger(edge)&&edge>=start);
        frame.result.settle(true);
        const first=await request({...q,growth:edge/100});
        first.settle(true);
        const beyond=await request({...q,growth:(edge+70)/100,previewPhase:edge+70.2});
        assert.equal(beyond.stats.evolutionIndefinite,undefined);
        assert.equal(beyond.stats.previewPhase,edge+70.2);
        assert.equal(meshHash(beyond.object),meshHash(first.object),'terminal morphology unchanged past ending');
        book.commit(id,{...q,growth:edge/100},'seek');
        assert.equal(mem.writes(),writes,'viewing never writes an age');
      }finally{engine.close();}
    });
}
