/** Exercise the unmodified worker entry point via a real Node worker_threads
 * boundary. No renderer, DOM, browser or access to storage. */
import assert from 'node:assert/strict';
import { Worker, isMainThread,parentPort } from 'node:worker_threads';
import { Engine } from '../web/engine.js';
import { ids,incision } from './sample.mjs';
import { compose } from '../web/studio.js';

if(!isMainThread){
  globalThis.self={postMessage:(data,transfer)=>parentPort.postMessage(data,transfer)};
  await import('../web/worker.js');
  parentPort.on('message',data=>globalThis.self.onmessage({data}));
} else {
  const original=globalThis.Worker;
  globalThis.Worker=class {
    constructor(url,{type}){
      assert.equal(type,'module');
      assert.equal(url.href,new URL('../web/worker.js',import.meta.url).href);
      this.handle=new Worker(new URL(import.meta.url));
      this.handle.on('message',data=>this.onmessage({data}));
      this.handle.on('error',error=>{console.error(error);this.onerror({preventDefault(){}});});
    }
    postMessage(...args){this.handle.postMessage(...args);}
    terminate(){this.handle.terminate();}
  };
  const engine=new Engine();
  let latest;
  const params={seed:1731,growth:.95,edits:[]};
  try{
    for(const id of ids){
      const r=await engine.request(id,params);
      assert(engine.worker,'Unexpected fallback to main thread');
      if(latest)assert.equal(await latest.sample(0,0,0),null,'Stale probe was answered by the wrong revision');
      latest=r;
      const w=compose(r,id,1.6),probe=incision(w,()=>({solid:true}));
      const samples=[probe,{x:9*w.radius,y:0,z:0}];
      const returned=await Promise.all(samples.map(({x,y,z})=>r.sample(x,y,z)));
      assert(returned[0]&&returned[1]&&!returned[1].solid);
      assert(returned.every(s=>Number.isFinite(s.density)));
      assert.equal(engine.waiting.size,0,'Unresolved messages');
      console.log(id,'worker data received; exterior probe OK');
      w.dispose();
    }
    const first=await engine.request('rock',params);
    const w=compose(first,'rock',1.6);
    const p=incision(w,()=>({solid:true}));
    const point=[p.x,p.y,p.z];
    assert((await first.sample(...point)).solid);
    const cut=await engine.request('rock',{...params,edits:[p]});
    const workerProbe=await cut.sample(...point);
    assert(!workerProbe.solid);
    assert.equal(await first.sample(...point),null);
    assert(cut.stats.removed>0);
    w.dispose();
    engine.close();
    const direct=await engine.request('rock',{...params,edits:[p]});
    assert.deepEqual(direct.sample(...point),workerProbe);
    assert(!direct.sample(...point).solid);
    assert.equal(direct.stats.removed,cut.stats.removed,'Worker transfer lost edit volume');
    console.log('Worker revision, excavation, fallback and cleanup OK');
  } finally {
    engine.close();
    if(original===undefined)delete globalThis.Worker;
    else globalThis.Worker=original;
  }
}
