/** Real worker_threads and production module worker protocol; no DOM hook.
 * Use the same authored blade, intersect it three times, then prove the
 * accepted/declined Worker cache responds exactly like a fresh rebuild. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import {makeForm} from '../web/forms.js';
import {hitEdit} from '../web/edits.js';
import {normalize} from '../web/archive.js';
import {swipe} from '../tests/fixtures/leaf-geometry.mjs';
if(!isMainThread){
  globalThis.self={postMessage:(d,t)=>parentPort.postMessage(d,t)};
  await import('../web/worker.js');
  parentPort.on('message',d=>globalThis.self.onmessage({data:d}));
}else{
  const families=[['plant',6787,'Phiến lá'],['tree',1731,'Lá · dương xỉ'],['fantasy',1731,'Mang lọc']];
  function fixture(id,seed,part){
    const opts={growth:1,seed,edits:[],...(id==='tree'?{treeBehavior:'original'}:{})};
    let host=makeForm(id,opts).object.getObjectByName(part);
    const base=host,journal=[],{bud,fibre}=base.geometry.attributes;
    const owner=bud.getX(id==='tree'?Math.floor(fibre.array.findIndex((v,i)=>i%3===1&&v<0)/3):0);
    for(const [i,at] of [.72,.45,.28].entries()){
      const {line,sectionV1}=swipe(host,owner,at,base,i%2);
      const edit={...hitEdit(id,'surface',line[Math.floor(line.length/2)].hit,30,1),sectionV1};
      journal.push(normalize({...opts,edits:[...(journal.at(-1)?.edits??[]),edit]},id));
      host=makeForm(id,journal.at(-1)).object.getObjectByName(part);
    }
    return {id,base:opts,journal};
  }
  function hashPayload(payload){
    const h=createHash('sha256'); let bytes=0;const seen=new Set();
    function node(v){
      if(ArrayBuffer.isView(v)){
        const part=Buffer.from(v.buffer,v.byteOffset,v.byteLength);
        h.update(v.constructor.name+':'+part.length+':').update(part);
        if(!seen.has(v.buffer)){seen.add(v.buffer);bytes+=v.buffer.byteLength;}
      }else if(v&&typeof v==='object'){
        h.update(Array.isArray(v)?'[':'{');
        for(const [key,x] of (Array.isArray(v)?Object.entries(v):Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0))){
          // Transport-only UUIDs never influence light or tissue.
          if(key==='uuid'||key==='metadata')continue;
          h.update(JSON.stringify(key)+':');node(x);h.update(',');
        }
        h.update(Array.isArray(v)?']':'}');
      }else h.update(JSON.stringify(v)??'undefined');
    }
    const {profile,...material}=payload;
    node(material);
    return {hash:h.digest('hex'),bytes,scope:profile?.rebuildScope,formMs:profile?.formMs};
  }
  async function run({id,base,journal},accept){
    const worker=new Worker(new URL(import.meta.url));
    let next=0,revision=1;
    const reply=d=>new Promise((resolve,reject)=>{
      const req=++next;
      const onerror=e=>{worker.off('message',onmessage);reject(e)};
      const onmessage=m=>{
        worker.off('error',onerror);
        if(m.req!==req||m.kind==='error')reject(Error(m.error??'Response out of order'));
        else resolve(m);
      };
      worker.once('message',onmessage);worker.once('error',onerror);worker.postMessage({req,...d});
    });
    const form=options=>reply({kind:'form',id,options,revision,deferProbe:true});
    const settle=ok=>worker.postMessage({kind:'settle',revision,accept:ok});
    try{
      assert((await form(base)).payload);settle(accept);
      const cases=[];
      for(const [i,opts] of journal.entries()){
        revision++;
        const run=()=>form({...opts,extractDetached:true});
        if(accept&&i===1){
          // UI can reject a candidate after receiving its geometry (e.g.
          // grip no longer valid). The committed probe/cache must survive.
          const aborted=await run();
          assert.equal(aborted.payload.profile.rebuildScope,'single-leaf');
          settle(false);
          const p=opts.edits.at(-1);
          assert.notEqual((await reply({kind:'probe',revision:revision-1,point:[p.x,p.y,p.z]})).result,null);
          assert.equal((await reply({kind:'probe',revision,point:[p.x,p.y,p.z]})).result,null);
          revision++;
        }
        const page=await run();
        assert.equal(page.payload.stats.sections,i+1);
        assert.equal(page.payload.detached.length,i+1);
        const commit=accept||i===journal.length-1;
        settle(commit);
        const clean=hashPayload(page.payload),p=opts.edits.at(-1);
        const probe=commit?(await reply({kind:'probe',revision,point:[p.x,p.y,p.z]})).result:null;
        if(commit)assert(probe);
        cases.push({...clean,probe});
      }
      return cases;
    }finally{await worker.terminate();}
  }
  for(const [id,seed,part] of families){
    const data=fixture(id,seed,part),fast=await run(data,true),full=await run(data,false);
    for(let i=0;i<fast.length;i++){
      assert.equal(fast[i].scope,'single-leaf');assert.equal(full[i].scope,undefined);
      assert.equal(fast[i].hash,full[i].hash,id+' wire after edit '+(i+1));
      assert.equal(fast[i].bytes,full[i].bytes);
      if(full[i].probe)assert.deepEqual(fast[i].probe,full[i].probe);
      console.log(JSON.stringify({id,edit:i+1,bytes:fast[i].bytes,
        sameWire:fast[i].hash,localMs:fast[i].formMs,fullMs:full[i].formMs}));
    }
  }
}
