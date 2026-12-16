// End-to-end headless proof for the shipped timeline. The real Worker is
// connected via Node worker_threads. Rays, model buffers and edit guards are
// production modules. This is not a browser/touch/FPS benchmark.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Worker as NodeWorker} from 'node:worker_threads';
import {Engine} from '../web/engine.js';
import {Archive,initial} from '../web/archive.js';
import {hitEdit,editGuard,forkTimeline} from '../web/edits.js';
import {compose} from '../web/studio.js';
import {catalogue} from '../web/catalog.js';
import {growMatter,dir} from '../web/living-growth.js';
import {Box3,Raycaster} from '../web/vendor/three.module.js';

function shape(r){
  const hash=createHash('sha256');
  r.object.traverse(o=>{
    if(!o.isMesh)return;
    hash.update(Buffer.from(o.geometry.attributes.position.array.buffer));
    if(o.geometry.index)hash.update(Buffer.from(o.geometry.index.array.buffer));
  });
  return hash.digest('hex');
}
function genomeProbe(){let data=null,writes=0;return {
  getItem:()=>data,setItem:(_k,v)=>{data=v;writes++},writes:()=>writes
};}
function rayOperations(id,r,phase){
  const s=compose(r,id,1.6),ray=new Raycaster(),actions=[];
  try{
    for(const y of [-.17,-.33,0,.22,.4,-.45]){
      for(const x of [0,.10,-.10,.27,-.27,.40,-.40]){
        ray.setFromCamera({x,y},s.camera);
        const hit=ray.intersectObject(r.object,true)[0];
        const e=hitEdit(id,'surface',hit,s.radius,phase/100);
        if(e)actions.push(e);
      }
    }
  }finally{
    // compose attaches a studio wrapper; the result is not drawn here, so its
    // native geometry remains directly readable for the audit.
    s.dispose();
  }
  return actions;
}
const SavedWorker=globalThis.Worker;
globalThis.Worker=class{
  constructor(url,{type}){
    assert.equal(url.href,new URL('../web/worker.js',import.meta.url).href);
    assert.equal(type,'module');
    this.thread=new NodeWorker(new URL('../tests/fixtures/form-thread.mjs',import.meta.url));
    this.thread.on('message',data=>this.onmessage({data}));
    this.thread.on('error',error=>{
      console.error(error);this.onerror({preventDefault(){}});
    });
  }
  postMessage(...args){this.thread.postMessage(...args);}
  terminate(){this.thread.terminate();}
};
const engine=new Engine();
const enabled=process.argv[2]?.split(',')??catalogue.map(x=>x.id);
try{
  for(const id of enabled){
    const phase=69,storage=genomeProbe(),archive=new Archive(storage,'?mau='+id);
    const context=initial(id,1731);
    const before=await engine.request(id,{...context,growth:.15});
    const center=await engine.request(id,{...context,growth:phase/100});
    assert.ok(engine.worker,'unexpected generator fallback');
    assert.notEqual(shape(before),shape(center),id+' shows real early-stage shape');
    const guard=editGuard(id,'surface',center.stats);
    let edit,edited,tries=0;
    for(const e of rayOperations(id,center,phase)){
      const options={...context,growth:phase/100,edits:[e]};
      edited=await engine.request(id,options,guard);
      tries++;
      if(edited){edit=e;break;}
      if(tries>=12)break;
    }
    assert.ok(edit&&edited,id+' accepted a real cause at a ray hit');
    assert.notEqual(shape(center),shape(edited),id+' action changes geometry');
    const options={...context,growth:phase/100,edits:[edit]};
    archive.commit(id,options,'edit');
    const persisted=storage.getItem(),writes=storage.writes();
    let below,above;
    for(const at of [phase-1,phase,phase+19,phase]){
      const view={...archive.current,growth:at/100};
      const found=await engine.request(id,view);
      archive.commit(id,view,'seek');
      if(at<phase)below=found;
      if(at>phase)above=found;
      if(at===phase)assert.equal(shape(found),shape(edited),id+' shows identical result when revisiting event');
      assert.equal(storage.writes(),writes,'seeks are display-only');
      assert.equal(storage.getItem(),persisted);
    }
    assert.equal(shape(below),shape(await engine.request(id,{...context,growth:(phase-1)/100})),
      id+' before event matches no-cut baseline');
    assert.notEqual(shape(above),shape(edited),id+' proceeds to another physical state');
    const recreated=new Archive(storage,'?mau='+id+'&seed=1731');
    assert.deepEqual(recreated.current,options,'source chronology restored by reload');
    const later={...options,edits:[edit,{...edit,at:88}]};
    recreated.commit(id,later,'edit');
    recreated.commit(id,later,'seek');
    const fork=forkTimeline(recreated.view,edit,id);
    assert.equal(fork.discarded,1);
    recreated.commit(id,fork.options,'edit');
    const reload=new Archive(storage,'?mau='+id);
    assert.deepEqual(reload.undo,later);
    reload.commit(id,reload.undo,'undo');
    assert.deepEqual(new Archive(storage,'?mau='+id).current,later);
    console.log(id,JSON.stringify({phase,tries,before:shape(below).slice(0,12),
      edited:shape(edited).slice(0,12),continued:shape(above).slice(0,12),editsApplied:edited.stats.editsApplied}));
  }
  if(enabled.includes('tree')){
    const {treeBehavior,...q}=initial('tree'); // statically archived V7 crosscut, not a new classic edit.
    const base=await engine.request('tree',q),studio=compose(base,'tree');
    const anatomy=growMatter('tree',q).base.p[36],out=dir(.21);
    const ray=new Raycaster(anatomy.clone().addScaledVector(out,24),out.clone().negate());
    const hit=ray.intersectObject(base.object,true)[0];
    const edit=hitEdit('tree','crosscut',hit,studio.radius,.95);
    const cutOptions={...q,edits:[edit]};
    const cut=await engine.request('tree',cutOptions,editGuard('tree','crosscut',base.stats));
    assert.equal(cut.stats.crosscuts,1);
    assert.equal(cut.stats.shoots,0);
    assert.equal(shape(await engine.request('tree',{...cutOptions,growth:.94})),
      shape(await engine.request('tree',{...q,growth:.94})));
    const grown=await engine.request('tree',{...cutOptions,growth:1.14});
    assert.equal(grown.stats.crosscuts,1);assert.ok(grown.stats.shoots>0);
    const freshBounds=new Box3().setFromObject(grown.object,true);
    assert.ok(freshBounds.max.y<studio.box.max.y*.6,'severed old apex did not regrow in place');
    assert.ok(grown.stats.core<base.stats.core,'the still-heavy root base never restores the old crown mass');
    studio.dispose();
    console.log('tree crosscut','before intact, cut at 95, '+grown.stats.shoots+' new shoots at 114');
  }
  assert.equal(engine.waiting.size,0);
}finally{
  engine.close();
  if(SavedWorker===undefined)delete globalThis.Worker;
  else globalThis.Worker=SavedWorker;
}
