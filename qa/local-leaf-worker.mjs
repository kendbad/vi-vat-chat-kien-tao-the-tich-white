/** Independent workers for the exact same cut. One settled an immutable
 * baseline; the other explicitly rejected it. The guard and journal stay
 * authoritative, even when the first real leaf split uses a local patch. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
if(!isMainThread){
  globalThis.self={postMessage:(d,t)=>parentPort.postMessage(d,t)};
  await import('../web/worker.js');
  parentPort.on('message',d=>globalThis.self.onmessage({data:d}));
}else{
  const fixtures=JSON.parse(readFileSync(new URL('../tests/fixtures/exact-first-leaf-cuts.json',import.meta.url),'utf8'));
  function geometry(n){
    const g=n.geometry;
    return {type:n.type,name:n.name,matrix:n.matrix,visible:n.visible,geometry:g,
      children:n.children.map(geometry),material:[n.material].flat().map(m=>m?.json&&
        Object.fromEntries(Object.entries(m.json).filter(([k])=>!['uuid','metadata'].includes(k))))};
  }
  function material(r){
    return {object:geometry(r.object),structure:geometry(r.structure),stats:r.stats,
      detached:r.detached.map(({object,...data})=>({...data,object:geometry(object)}))};
  }
  function totalBytes(x,seen=new Set()){
    if(!x||typeof x!=='object')return 0;
    if(ArrayBuffer.isView(x)){
      if(seen.has(x.buffer))return 0;
      seen.add(x.buffer);return x.buffer.byteLength;
    }
    if(seen.has(x))return 0;
    seen.add(x);
    return Object.values(x).reduce((n,v)=>n+totalBytes(v,seen),0);
  }
  async function sample({id,base,cut},accept){
    const worker=new Worker(new URL(import.meta.url));
    const reply=async(req,d)=>{
      const t=performance.now();
      const response=await new Promise((ok,no)=>{
        const onerror=e=>{worker.off('message',onmessage);no(e)};
        const onmessage=m=>{worker.off('error',onerror);ok(m)};
        worker.once('message',onmessage);worker.once('error',onerror);
        worker.postMessage({req,...d});
      });
      assert.equal(response.req,req);
      assert.notEqual(response.kind,'error',response.error);
      return {response,wallMs:performance.now()-t};
    };
    try{
      const first=await reply(1,{kind:'form',id,options:base,revision:1,deferProbe:true});
      assert(first.response.payload);
      worker.postMessage({kind:'settle',revision:1,accept});
      const {response,wallMs}=await reply(2,{kind:'form',id,
        options:{...cut,extractDetached:true},revision:2,guard:{stat:'editsApplied',min:0},deferProbe:true});
      assert(response.payload);
      worker.postMessage({kind:'settle',revision:2,accept:true});
      const [x,y,z]=[cut.edits[0].x,cut.edits[0].y,cut.edits[0].z];
      const probe=(await reply(3,{kind:'probe',revision:2,point:[x,y,z]})).response.result;
      const stale=(await reply(4,{kind:'probe',revision:1,point:[x,y,z]})).response.result;
      assert.equal(stale,null);
      return {payload:response.payload,wallMs,probe,bytes:totalBytes(response.payload)};
    }finally{await worker.terminate();}
  }
  for(const fixture of fixtures){
    const fast=await sample(fixture,true),full=await sample(fixture,false);
    assert.equal(fast.payload.profile.rebuildScope,'single-leaf');
    assert.equal(full.payload.profile.rebuildScope,undefined);
    assert.deepEqual(material(fast.payload),material(full.payload));
    assert.deepEqual(fast.probe,full.probe);
    assert.equal(fast.bytes,full.bytes);
    console.log(JSON.stringify({id:fixture.id,seed:fixture.base.seed,bytes:fast.bytes,
      fullMs:full.payload.profile.formMs,localMs:fast.payload.profile.formMs,
      fullWallMs:full.wallMs,localWallMs:fast.wallMs}));
  }
}
