import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker as Thread,isMainThread,parentPort} from 'node:worker_threads';
import {readFileSync} from 'node:fs';
import * as T from '../web/vendor/three.module.js';
import {Engine} from '../web/engine.js';
import {hitEdit,editGuard,forkTimeline} from '../web/edits.js';
import {fragmentOptions} from '../web/fragments.js';
import {denseOrganAtHit} from '../web/dense-target.js';
import {captureScoreGrip,matchScoreGrip} from '../web/score-grip.js';

if(!isMainThread){
  globalThis.self={postMessage:(data,transfer)=>parentPort.postMessage(data,transfer)};
  await import('../web/worker.js');
  parentPort.on('message',data=>self.onmessage({data}));
}else{
  globalThis.Worker=class {
    constructor(url,{type}){
      assert.equal(type,'module');assert.equal(url.href,new URL('../web/worker.js',import.meta.url).href);
      this.thread=new Thread(new URL(import.meta.url));
      this.thread.on('message',data=>this.onmessage({data}));
      this.thread.on('error',error=>{this.error=error;this.onerror({preventDefault(){}});});
    }
    postMessage(...data){this.thread.postMessage(...data);}
    terminate(){this.thread.terminate();}
  };

  const vec=x=>new T.Vector3().fromArray(x),ray=(a,b)=>new T.Raycaster(vec(a),vec(b).sub(vec(a)).normalize());
  const plantCases=JSON.parse(readFileSync(new URL('./fixtures/truc-lien-6787.json',import.meta.url)));
  const twig={from:[28.923641152842865,79.35916978286663,57.145467908637436],aim:[28.832557678222656,79.24908701578775,57.187243143717446],bud:606752487};
  const neck={from:[.05935070202679638,.8836144163398302,.27681721977255597],aim:[.046828944832251175,.8357142857142855,-.06973405072405704],bud:2918018617};
  const moss={from:[.7773661017076101,.7024831776570116,-.19819115515196822],aim:[.7927912274996439,.697603166103363,-.201530322432518]};

  function pick(result,f){
    result.object.updateMatrixWorld(true);
    const R=ray(f.from,f.aim),h=R.intersectObject(result.object,true)[0];
    assert.ok(h,'first ray must actually strike existing tissue');
    return {R,h};
  }
  function score(id,before,opts,hit){
    const size=new T.Box3().setFromObject(before.object).getSize(new T.Vector3()).length()/2;
    const e=hitEdit(id,'surface',hit,size,opts.growth);
    assert.ok(e);
    if(id==='dense'){
      const organ=denseOrganAtHit(hit);assert.ok(organ);e.organ=organ;
    }
    return e;
  }
  async function cut(E,id,before,q,hit){
    const e=score(id,before,q,hit),next=forkTimeline(q,e,id)?.options;
    assert.ok(next);
    const after=await E.request(id,fragmentOptions(id,next),editGuard(id,'surface',before.stats),{deferProbe:true});
    assert.ok(E.worker,'genuine production thread, not fallback');
    assert.equal(after?.detached?.length,1,'genuinely emitted detached result');
    return {e,after,piece:after.detached[0],match:{editIndex:next.edits.length-1,at:e.at}};
  }

  test('the first real flower grip rides its exact tissue when the second hand scores a different supporting neck',async t=>{
    const E=new Engine(),opts={seed:6787,growth:.62,edits:[]};
    try{
      const base=await E.request('plant',opts),first=plantCases.find(x=>x.role==='terminal'&&x.edit.at===62);
      const {R,h}=pick(base,first),support=pick(base,neck);
      assert.equal(score('plant',base,opts,h).bud,3166114283);
      const {e,after,piece,match}=await cut(E,'plant',base,opts,support.h);
      assert.equal(e.bud,neck.bud);
      assert.notEqual(e.bud,score('plant',base,opts,h).bud);
      const grip=captureScoreGrip('plant',h,R,base.object);
      assert.ok(grip,'authentic first visible flower triangle');
      const start=performance.now(),got=matchScoreGrip(grip,after,match);
      if(process.env.GRIP_TIMING)t.diagnostic('node first flower match '+(performance.now()-start).toFixed(3)+'ms');
      assert.deepEqual(got,{key:piece.key,editIndex:match.editIndex,at:match.at,point:h.point.toArray()});
      assert.equal(matchScoreGrip(grip,{...after,detached:[piece,piece]},match),null,'multiple matching records cannot choose silently');
      assert.equal(matchScoreGrip(grip,{...after,object:base.object},match),null,'actual retained tissue wins a tie');
      assert.equal(matchScoreGrip(grip,after,{...match,editIndex:1}),null,'older or different marks never take over the grip');
      assert.equal(matchScoreGrip(grip,{...after,detached:[]},match),null,'no actual released piece means no handoff');
      const moved=piece.object.clone(true);
      moved.position.add(new T.Vector3(.013,.009,-.019));
      assert.equal(matchScoreGrip(grip,{...after,detached:[{...piece,object:moved}]},match),null,'matching bud alone is insufficient');
      after.settle(false);
    }finally{E.close();}
  });

  test('a genuine other Trúc flower does not inherit the held flower, despite matching visual layer and organ type',async()=>{
    const E=new Engine(),opts={seed:6787,growth:1.22,edits:[]},id='plant';
    try{
      const base=await E.request(id,opts);
      const hold=pick(base,plantCases.find(x=>x.role==='terminal'&&x.edit.at===122));
      const other=pick(base,plantCases.find(x=>x.role==='side-organ'&&x.edit.at===122));
      assert.equal(hold.h.object.name,other.h.object.name);
      assert.notEqual(score(id,base,opts,hold.h).bud,score(id,base,opts,other.h).bud);
      const grip=captureScoreGrip(id,hold.h,hold.R,base.object),{after,match}=await cut(E,id,base,opts,other.h);
      assert.ok(grip);
      assert.equal(matchScoreGrip(grip,after,match),null);
      after.settle(false);
    }finally{E.close();}
  });

  test('same-owner real Thiên leaf, with a transformed specimen, preserves the original point in specimen space',async()=>{
    const E=new Engine(),id='tree',opts={seed:1731,growth:1,edits:[],treeBehavior:'original'};
    try{
      const base=await E.request(id,opts),p=pick(base,twig),{e,after,piece,match}=await cut(E,id,base,opts,p.h);
      assert.equal(e.bud,twig.bud);
      base.object.position.set(.32,5,-2.4);
      base.object.rotation.set(.08,.43,-.03);
      base.object.updateMatrixWorld(true);
      const eye=vec(twig.from).applyMatrix4(base.object.matrixWorld),aim=vec(twig.aim).applyMatrix4(base.object.matrixWorld);
      const R=new T.Raycaster(eye,aim.sub(eye).normalize()),h=R.intersectObject(base.object,true)[0];
      assert.ok(h);
      const hold=captureScoreGrip(id,h,R,base.object);
      assert.ok(hold);
      const got=matchScoreGrip(hold,after,match);
      assert.ok(got);
      assert.equal(got.key,piece.key);
      assert.ok(vec(got.point).distanceTo(p.h.point)<1e-10);
      after.settle(false);
    }finally{E.close();}
  });

  test('a real Vân fin stays on the first hand only if its first visible source face departs',async t=>{
    const E=new Engine(),id='fantasy',opts={seed:1731,growth:1,edits:[]};
    try{
      const base=await E.request(id,opts),m=base.object.children.find(o=>o.name==='Mang lọc');
      assert.ok(m);
      const g=m.geometry,P=g.getAttribute('position'),I=g.index,B=g.getAttribute('bud');
      const faces=[];
      for(let f=5;f<I.count/3;f+=17){
        const [a,b,c]=[0,1,2].map(i=>I.getX(3*f+i));
        const key=B.getX(a);
        const p=new T.Vector3().fromBufferAttribute(P,a),q=new T.Vector3().fromBufferAttribute(P,b),r=new T.Vector3().fromBufferAttribute(P,c);
        const normal=q.clone().sub(p).cross(r.clone().sub(p)).normalize();
        if(normal.lengthSq()<.99)continue;
        const aim=p.add(q).add(r).multiplyScalar(1/3);
        faces.push({normal,aim,key,f,weight:aim.y+.1*Math.hypot(aim.x,aim.z)});
      }
      faces.sort((a,b)=>b.weight-a.weight);
      let pin;
      for(const f of faces.slice(0,45)){
        const from=f.aim.clone().addScaledVector(f.normal,.085);
        const R=new T.Raycaster(from,f.aim.clone().sub(from).normalize());
        const h=R.intersectObject(base.object,true)[0];
        if(h?.object!==m||h.faceIndex!==f.f)continue;
        pin={R,h,key:f.key};break;
      }
      assert.ok(pin,'far-to-near first visible genuine fin source');
      const {R,h,key}=pin,{after,piece,match,e}=await cut(E,id,base,opts,h);
      assert.equal(e.bud,key);
      const initial=captureScoreGrip(id,h,R,base.object);
      const start=performance.now(),found=matchScoreGrip(initial,after,match);
      if(process.env.GRIP_TIMING)t.diagnostic('node local match '+(performance.now()-start).toFixed(3)+'ms; fin '+key);
      assert.deepEqual(found,{key:piece.key,editIndex:match.editIndex,at:match.at,point:h.point.toArray()});
      after.settle(false);
    }finally{E.close();}
  });

  test('actual original Bích organ survives binary extraction even with a different detached mesh label',async()=>{
    const E=new Engine(),id='dense',opts={seed:1731,growth:.95,edits:[]};
    try{
      const base=await E.request(id,opts),{R,h}=pick(base,moss),{after,piece,match,e}=await cut(E,id,base,opts,h);
      assert.match(e.organ,/^sprout:old:/);
      assert.notEqual(h.object.name,piece.object.children[0].name);
      const got=matchScoreGrip(captureScoreGrip(id,h,R,base.object),after,match);
      assert.deepEqual(got,{key:piece.key,editIndex:match.editIndex,at:match.at,point:h.point.toArray()});
      after.settle(false);
    }finally{E.close();}
  });
}
