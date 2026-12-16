import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker as Thread,isMainThread,parentPort} from 'node:worker_threads';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Engine} from '../web/engine.js';
import {Archive} from '../web/archive.js';
import {compose} from '../web/studio.js';
import {fragmentOptions,rockSupport,keepDetachedFraming} from '../web/fragments.js';
import {Navigation} from '../web/navigation.js';
import {growMatter,axisKey,dir} from '../web/living-growth.js';
import {hitEdit,editGuard,forkTimeline} from '../web/edits.js';
import {Vector3 as V,Raycaster,Box3} from '../web/vendor/three.module.js';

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

  const plantFixture=JSON.parse(readFileSync(new URL('./fixtures/truc-lien-6787.json',import.meta.url)))
    .find(q=>q.role==='terminal'&&q.edit.at===62);
  function meshHash(root){
    const h=createHash('sha256');
    root.traverse(({geometry:g})=>{
      if(!g)return;
      if(g.index)h.update(g.index.array);
      for(const k of Object.keys(g.attributes).sort())h.update(k).update(g.attributes[k].array);
    });
    return h.digest('hex');
  }
  function action(id,before,options){
    const radius=new Box3().setFromObject(before.object,true).getSize(new V()).length()*.5;
    const ray=(eye,d)=>hitEdit(id,'surface',new Raycaster(eye,d).intersectObject(before.object,true)[0],radius,options.growth);
    if(id==='plant'){
      const eye=new V().fromArray(plantFixture.from);
      const e=ray(eye,new V().fromArray(plantFixture.aim).sub(eye).normalize());
      assert.equal(e.bud,plantFixture.edit.bud);return e;
    }
    if(id==='dense'){
      // Look along the actual surface normal nearest the known tuft. The
      // displayed closest hit, not a stored sphere, becomes the new edit.
      const target=new V(-.490924865,1.424366,-.4367033),P=new V(),A=new V(),B=new V(),C=new V();
      let nearest,normal,min=Infinity;
      before.object.traverse(m=>{
        const g=m.geometry;if(!g||!m.material?.userData?.surface||m.material.userData.lithic)return;
        const a=g.attributes.position,I=g.index;
        for(let j=0;j<I.count;j+=3){
          A.fromBufferAttribute(a,I.getX(j));B.fromBufferAttribute(a,I.getX(j+1));C.fromBufferAttribute(a,I.getX(j+2));
          P.copy(A).add(B).add(C).multiplyScalar(1/3);
          const d=P.distanceToSquared(target);if(d>=min)continue;
          min=d;nearest=P.clone();normal=B.sub(A).cross(C.sub(A)).normalize();
        }
      });
      return ray(nearest.clone().addScaledVector(normal,.05),normal.negate());
    }
    const w=growMatter(id,options);
    const a=id==='tree'?w.base.children.find(c=>c.tag==='bough'):w.base;
    const row=id==='tree'?23:32,p=a.p[row],tangent=a.p[row+1].clone().sub(a.p[row-1]).normalize();
    const buds=new Set([row-2,row-1,row,row+1,row+2].map(i=>axisKey(a,i)));
    for(let j=0;j<32;j++){
      const d=dir(.17+2*Math.PI*j/32);d.addScaledVector(tangent,-d.dot(tangent)).normalize();
      const e=ray(p.clone().addScaledVector(d,Math.max(.12,a.r[row]*4)),d.clone().negate());
      if(e&&buds.has(e.bud))return e;
    }
    return null;
  }
  function samePose(a,b){
    assert.deepEqual(a.position.toArray(),b.position.toArray());
    assert.deepEqual(a.quaternion.toArray(),b.quaternion.toArray());
  }
  function grounded(w,p,id,solidPoints){
    const floor=w.ground.children[0].position.y;
    const host=id==='dense'?rockSupport(w.model.children.find(m=>m.material?.userData?.lithic),solidPoints):null;
    let gap=Infinity;
    p.motion.updateMatrixWorld(true);
    p.motion.traverse(m=>{
      const position=m.geometry?.attributes.position;if(!position)return;
      const v=new V();
      for(let j=0;j<position.count;j++){
        v.fromBufferAttribute(position,j).applyMatrix4(m.matrixWorld);
        const h=host?.(v.x,v.z);
        gap=Math.min(gap,v.y-Math.max(floor,Number.isFinite(h)?h:-Infinity));
      }
    });
    assert(Math.abs(gap)<3e-6,'actual geometry rests on the matching floor or rock, gap='+gap);
  }
  for(const [id,seed,at] of [['tree',1731,100],['plant',6787,62],['fantasy',1731,100],['dense',1731,95]])
    test('real Worker '+id+': exact cut, staged motion, stable support and Archive rewind/Undo',async()=>{
      const worker=new Engine();
      try{
        const opts={seed,growth:at/100,edits:[],...(id==='tree'?{treeBehavior:'original'}:{})};
        const base=await worker.request(id,opts);
        const e=action(id,base,opts);assert(e&&e.at===at);
        const q=forkTimeline(opts,e,id).options,guard=editGuard(id,'surface',base.stats);
        const edited=await worker.request(id,fragmentOptions(id,q),guard);
        assert.equal(edited.detached.length,1);assert(worker.worker);
        if(id==='dense'){
          assert(edited.fragmentGround instanceof Float32Array);
          assert.equal(edited.fragmentGround.length,edited.object.children[0].geometry.attributes.position.array.length);
          assert(edited.fragmentGround.some((x,i)=>x!==edited.object.children[0].geometry.attributes.position.array[i]));
        }else assert.equal(edited.fragmentGround,undefined);
        const cut=edited.detached[0],mesh=meshHash(cut.object),main=meshHash(edited.object);
        const w=compose(edited,id,1.6,{animateEditIndex:0}),p=w.fragments.records[0];
        try{
          assert.equal(cut.editIndex,0);assert.equal(cut.at,at);assert.equal(w.fragments.active.length,1);
          assert.deepEqual(p.motion.position.toArray(),cut.anchor);
          assert(!w.model.getObjectById(cut.object.id));
          assert(w.fragments.step(p.program.duration*.5));
          assert.notDeepEqual(p.motion.position.toArray(),cut.anchor);
          assert(w.fragments.step(p.program.duration));
          assert(!w.fragments.step(p.program.duration+1));
          grounded(w,p,id,edited.fragmentGround);
          assert.equal(meshHash(edited.object),main);
          const plain=await worker.request(id,q);
          assert.equal(meshHash(plain.object),main);
          assert.equal(plain.stats.evolutionEnd,edited.stats.evolutionEnd);
          const memory=new Map();
          const storage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)};
          const save=new Archive(storage,'?mau='+id+'&seed='+seed);
          save.commit(id,q,'edit');
          const bytes=JSON.stringify([...memory]);
          save.commit(id,{...q,growth:(at-1)/100},'seek');
          assert.equal(JSON.stringify([...memory]),bytes);
          const rewind=await worker.request(id,fragmentOptions(id,save.view));
          assert.equal(rewind.detached,undefined);
          const reopened=new Archive(storage);
          assert.deepEqual(reopened.current.edits,[e]);
          // Reopened and later timelines never recreate the fall timer.
          for(const phase of [at,at+37]){
            reopened.commit(id,{...q,growth:phase/100},'seek');
            const data=await worker.request(id,fragmentOptions(id,reopened.view));
            assert.equal(data.detached[0].key,cut.key);
            assert.equal(meshHash(data.detached[0].object),mesh);
            const d=compose(data,id);
            try{
              assert.equal(d.fragments.active.length,0);
              samePose(p.motion,d.fragments.records[0].motion);
              grounded(d,d.fragments.records[0],id,data.fragmentGround);
            }finally{d.dispose();}
          }
          assert.equal(JSON.stringify([...memory]),bytes);
          reopened.commit(id,reopened.undo,'undo');
          const undone=await worker.request(id,fragmentOptions(id,reopened.view));
          assert.equal(undone.detached,undefined);
          assert.equal(reopened.current.edits.length,0);
        }finally{w.dispose();}
      }finally{worker.close();}
    });

  test('an actual whole crown stays in portrait after a cut and when reopened',async()=>{
    const worker=new Engine(),id='tree',q={seed:1731,growth:1,edits:[],treeBehavior:'original'};
    let before,fresh,reopened;
    function coverage(frame,object){
      frame.camera.updateMatrixWorld(true);
      object.updateWorldMatrix(true,true);
      let visible=0,total=0;
      const p=new V();
      object.traverse(m=>{
        const a=m.geometry?.attributes.position;if(!a)return;
        const step=Math.max(1,Math.floor(a.count/16000));
        for(let i=0;i<a.count;i+=step){
          p.fromBufferAttribute(a,i).applyMatrix4(m.matrixWorld).project(frame.camera);total++;
          if(Math.abs(p.x)<=1&&Math.abs(p.y)<=1&&Math.abs(p.z)<=1)visible++;
        }
      });
      return total?visible/total:0;
    }
    try{
      before=compose(await worker.request(id,q),id,.48);
      const eye=new V(17.71588593622529,5.504056178735688,-3.1985514118312826);
      const aim=new V(-1.4792018440997905,11.298591491960106,1.655485446773865);
      const hit=new Raycaster(eye,aim.sub(eye).normalize()).intersectObject(before.model,true)[0];
      const edit=hitEdit(id,'surface',hit,before.radius,1);
      assert.equal(edit.bud,794715510);
      const args=fragmentOptions(id,{...q,edits:[edit]});
      const result=await worker.request(id,args,editGuard(id,'surface',{editsApplied:0}));
      fresh=compose(result,id,.48,{animateEditIndex:0});
      assert(keepDetachedFraming(before.radius,fresh.radius,fresh.fragments,0));
      assert(fresh.frameRadius>1.5*fresh.radius,'retained dimensions and full visible envelope stay distinct');
      const original=new Navigation(before).pose(),nav=new Navigation(fresh),part=fresh.fragments.records[0];
      nav.restore(original);nav.step(1/60);
      assert(fresh.camera.position.distanceTo(original.position)<1e-8);
      assert(coverage(fresh,part.motion)>.98);
      fresh.fragments.step(part.program.duration);
      assert(coverage(fresh,part.motion)>.98);
      reopened=compose(await worker.request(id,args),id,.48);
      assert(coverage(reopened,reopened.fragments.records[0].motion)>.99);
      assert.equal(reopened.fragments.active.length,0);
      assert(worker.worker);
    }finally{before?.dispose();fresh?.dispose();reopened?.dispose();worker.close();}
  });
}
