import test from 'node:test';
import assert from 'node:assert/strict';
import {makeForm} from '../web/forms.js';
import {hitEdit} from '../web/edits.js';
import {normalize} from '../web/archive.js';
import {certifySection} from '../web/organ-section.js';

import {range,checkVolume,swipe,sameResult} from './fixtures/leaf-geometry.mjs';
const read=(id,q,frames)=>makeForm(id,{...q,extractDetached:true},frames);

for(const [id,seed,part] of [['plant',6787,'Phiến lá'],['tree',1731,'Lá · dương xỉ'],['fantasy',1731,'Mang lọc']]){
  test(id+': three same-date cuts keep the exact rooted remainder, two sides and accepted cache',()=>{
    const q={growth:1,seed,edits:[],...(id==='tree'?{treeBehavior:'original'}:{})};
    let activeFrame=null;
    const before=read(id,q,{save:f=>{activeFrame=f;}}),base=before.object.getObjectByName(part);
    before.object.updateMatrixWorld(true);
    assert(activeFrame);
    const {bud,fibre}=base.geometry.attributes;
    const owner=bud.getX(id==='tree'?Math.floor(fibre.array.findIndex((x,i)=>i%3===1&&x<0)/3):0);
    const initial=checkVolume(base,owner);
    let host=base;
    for(const [j,t] of [.72,.45,.28].entries()){
      const {line,sectionV1}=swipe(host,owner,t,base,j%2);
      q.edits.push({...hitEdit(id,'surface',line[Math.floor(line.length/2)].hit,30,1),sectionV1});
      const journal=normalize(q,id);
      let nextFrame=null,scope;
      const now=performance.now(),whole=read(id,journal,{previous:activeFrame,
        save:f=>{nextFrame=f;},mark:s=>{scope=s;}});
      const localMs=performance.now()-now;
      assert.equal(scope,'single-leaf');
      assert(nextFrame&&nextFrame.count===j+1&&nextFrame.bytes<=25*1024*1024);
      const since=performance.now(),cold=read(id,journal),coldMs=performance.now()-since;
      sameResult(whole,cold);
      host=whole.object.getObjectByName(part);whole.object.updateMatrixWorld(true);
      assert.equal(whole.stats.sections,j+1);
      assert.equal(whole.detached.length,j+1);
      assert.ok(certifySection(whole,whole.detached.at(-1),{part,bud:owner}));
      const volume=whole.detached.reduce((s,p)=>s+checkVolume(p.object.getObjectByName(part),owner),checkVolume(host,owner));
      assert(Math.abs(volume-initial)/initial<.0003);
      console.log('repeat-local',id,j+1,{localMs,coldRetainedOnlyMs:coldMs,cacheBytes:nextFrame.bytes});
      activeFrame=nextFrame;
      if(j===1){
        // A fresh Worker/view need not be left slow after restoring this
        // exact dated branch. Capture the accepted cold result again.
        const rebuilt=read(id,journal,{save:f=>{activeFrame=f;}});
        assert.equal(activeFrame.count,2);sameResult(whole,rebuilt);
      }
    }
    let updated=false;
    const grown=read(id,normalize({...q,growth:1.08},id),{previous:activeFrame,mark:()=>{updated=true;}});
    assert.equal(grown.stats.sections,3);assert.equal(grown.detached.length,3);
    assert.equal(updated,false,'the cache cannot be applied to another growth date');
  });
}
test('an accepted local cut shifts neighboring leaf ranges but never their owner',()=>{
  const id='plant',q={growth:1,seed:6787,edits:[]};
  let frame=null;
  const initial=read(id,q,{save:v=>{frame=v;}}),base=initial.object.getObjectByName('Phiến lá');
  const buds=Array.from(new Set(base.geometry.attributes.bud.array)),a=buds[0],b=buds[1];
  let host=base;
  for(const owner of [a,b]){
    const {line,sectionV1}=swipe(host,owner,.56,base);
    q.edits.push({...hitEdit(id,'surface',line[Math.floor(line.length/2)].hit,30,1),sectionV1});
    let ran;
    const warm=read(id,q,{previous:frame,save:v=>{frame=v;},mark:v=>{ran=v;}});
    assert.equal(ran,'single-leaf');
    sameResult(warm,read(id,q));
    assert.ok(certifySection(warm,warm.detached.at(-1),{part:'Phiến lá',bud:owner}));
    host=warm.object.getObjectByName('Phiến lá');
  }
  assert.notEqual(a,b);
});
