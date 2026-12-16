import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {createHash} from 'node:crypto';
import {Box3,Raycaster,Vector3} from '../web/vendor/three.module.js';
import {growMatter,dir} from '../web/living-growth.js';
import {hitEdit} from '../web/edits.js';
import {Archive,initial,normalize} from '../web/archive.js';
import {Engine} from '../web/engine.js';

const digest=r=>{
  const hash=createHash('sha256');
  r.object.traverse(o=>{
    if(!o.isMesh)return;
    for(const key of ['position','bud'])hash.update(Buffer.from(o.geometry.getAttribute(key).array.buffer));
    hash.update(Buffer.from(o.geometry.index.array.buffer));
  });
  return hash.digest('hex');
};
function leafHit(mesh){
  const {attributes:{position},index}=mesh.geometry;
  const p=[0,1,2].map(i=>new Vector3().fromBufferAttribute(position,index.getX(i)));
  const normal=p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0])).normalize();
  const origin=p[0].clone().add(p[1]).add(p[2]).multiplyScalar(1/3).addScaledVector(normal,.0001);
  return new Raycaster(origin,normal.negate(),0,.007).intersectObject(mesh)[0];
}
test('Legacy V7 Đục thân archive: exact ray → Worker → persisted cavity → undo',async()=>{
  const Worker0=globalThis.Worker;
  globalThis.Worker=class {
    constructor(url,options){
      assert.equal(url.href,new URL('../web/worker.js',import.meta.url).href);
      assert.equal(options.type,'module');
      this.thread=new Worker(new URL('./fixtures/form-thread.mjs',import.meta.url));
      this.thread.on('message',data=>this.onmessage({data}));
      this.thread.on('error',e=>this.onerror({preventDefault(){assert.fail(e.stack);}}));
    }
    postMessage(data){this.thread.postMessage(data);}
    terminate(){this.thread.terminate();}
  };
  const engine=new Engine();
  let saved=null;
  const sourceV7=JSON.stringify({id:'tree',variants:{tree:{seed:1731,growth:.95,edits:[]}}});
  const store={getItem:()=>saved??sourceV7,setItem:(_,v)=>{saved=v;}};
  const book=new Archive(store,'?mau=tree&seed=1731');
  const options=book.current;
  const bore=(o,edit)=>({...o,edits:[...o.edits,edit]});
  try{
    const first=await engine.request('tree',options);
    assert.ok(engine.worker,'Worker did not unexpectedly fall back to local generation');
    const native=digest(first),wood=first.object.children[0],leaf=first.object.children[1];
    const core=growMatter('tree',options).base.p[18],out=dir(.21);
    const ray=new Raycaster(core.clone().addScaledVector(out,32),out.clone().negate());
    const hit=ray.intersectObject(first.object,true)[0];
    assert.equal(hit.object,wood);
    const radius=new Box3().setFromObject(first.object,true).getSize(new Vector3()).length()/2;
    const samplePoint=hit.point.clone().addScaledVector(out,-.3).toArray();
    assert.equal(first.stats.hollows,0);
    const original=await first.sample(...samplePoint);
    assert.ok(original.solid);
    const chosenLeaf=leafHit(leaf);
    assert.ok(chosenLeaf);
    const leafEdit=hitEdit('tree','matter',chosenLeaf,radius);
    assert.ok(leafEdit);
    assert.equal(await engine.request('tree',bore(options,leafEdit),{newHollowAbove:0}),null);
    assert.deepEqual(await first.sample(...samplePoint),original,'miss must not invalidate current probe');
    assert.equal(saved,null);
    const edit=hitEdit('tree','matter',hit,radius);
    assert.equal(edit.tool,'matter');
    assert.equal(edit.bud,wood.geometry.getAttribute('bud').getX(hit.face.a));
    const cooked=bore(options,edit),carved=await engine.request('tree',cooked,{newHollowAbove:0});
    assert.equal(carved.stats.hollows,1);
    assert.equal(carved.stats.forks,first.stats.forks);
    assert.ok(carved.stats.core<first.stats.core);
    assert.equal(await first.sample(...samplePoint),null,'successful edit retires old probe');
    assert.equal((await carved.sample(...samplePoint)).solid,false);
    assert.equal((await carved.sample(...core.toArray())).solid,true,'hole does not go through the pith');
    assert.equal(book.commit('tree',cooked,'edit'),true);
    assert.deepEqual(book.undo,options);
    const resumed=new Archive(store,'?mau=tree&seed=1731');
    assert.deepEqual(resumed.current,cooked);
    const replay=await engine.request('tree',resumed.current);
    assert.equal(digest(replay),digest(carved));
    assert.equal(await engine.request('tree',bore(cooked,edit),{newHollowAbove:1}),null);
    assert.equal((await replay.sample(...samplePoint)).solid,false,'duplicate cannot invalidate current probe');
    const healed=await engine.request('tree',resumed.undo);
    resumed.commit('tree',resumed.undo,'undo');
    assert.equal(healed.stats.hollows,0);
    assert.equal(digest(healed),native);
    assert.deepEqual(await healed.sample(...samplePoint),original);
    assert.equal(new Archive(store,'').undo,null);
    const legacy=hitEdit('tree','surface',chosenLeaf,radius);
    assert.ok(!('tool' in legacy),'ordinary tỉa mạch does not become a drill');
    const trimmed=await engine.request('tree',bore(options,legacy));
    assert.equal(trimmed.stats.hollows,0);
    assert.equal(trimmed.stats.organs,first.stats.organs-1);
    assert.deepEqual(normalize({...initial(),edits:[edit]},'plant').edits,[]);
    assert.deepEqual(normalize({...initial(),edits:[{...edit,bud:NaN}]},'tree').edits,[]);
    assert.deepEqual(normalize({...initial(),edits:[legacy]},'tree').edits,[legacy]);
    assert.equal(hitEdit('plant','matter',hit,radius),null);
    assert.equal(engine.waiting.size,0);
    engine.close();
    assert.equal(await engine.request('tree',bore(options,leafEdit),{newHollowAbove:0}),null);
    assert.equal(digest(await engine.request('tree',cooked,{newHollowAbove:0})),digest(carved));
  }finally{
    engine.close();
    if(Worker0===undefined)delete globalThis.Worker;
    else globalThis.Worker=Worker0;
  }
});
