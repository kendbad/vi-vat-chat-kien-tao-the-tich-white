import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.module.js';
import {makeForm} from '../web/forms.js';
import {hitEdit} from '../web/edits.js';
import {normalize} from '../web/archive.js';
import {certifySection} from '../web/organ-section.js';
import {captureScoreGrip,matchScoreGrip} from '../web/score-grip.js';

import {range,checkVolume,swipe,sameResult} from './fixtures/leaf-geometry.mjs';
const read=(id,q,frames)=>makeForm(id,{...q,extractDetached:true},frames);

for(const [id,seed,part] of [['plant',6787,'Phiến lá'],['fantasy',1731,'Mang lọc'],['tree',1731,'Lá · dương xỉ']]){
  test(id+': original folded blade is physically divided, still attached on one side, conserved and replayable',()=>{
    const q={growth:1,seed,edits:[],...(id==='tree'?{treeBehavior:'original'}:{})};
    let frame=null;
    const init=performance.now(),before=read(id,q,{save:v=>{frame=v;}}),initialMs=performance.now()-init;
    const host=before.object.getObjectByName(part);before.object.updateMatrixWorld(true);
    assert(frame&&frame.bytes<=25*1024*1024,'bounded accepted raw frame');
    const {bud,fibre}=host.geometry.attributes;
    const owner=bud.getX(id==='tree'?Math.floor(fibre.array.findIndex((x,i)=>i%3===1&&x<0)/3):0);
    const old=range(host,owner),volume=checkVolume(host,owner);
    const {line,sectionV1,grips}=swipe(host,owner);
    const hit=line[Math.floor(line.length/2)].hit;
    const e={...hitEdit(id,'surface',hit,30,1),sectionV1};
    const opts=normalize({...q,edits:[e]},id);
    assert.deepEqual(opts.edits,[e]);
    assert.equal(normalize({...q,edits:[{...e,sectionV1:{...sectionV1,edges:[]}}]},id).edits.length,0);
    let scope;
    const start=performance.now(),after=read(id,opts,{previous:frame,mark:s=>{scope=s;}}),
      localMs=performance.now()-start,baseline=performance.now(),reference=read(id,opts),cold=performance.now()-baseline;
    assert.equal(scope,'single-leaf','targeted viewport-independent path');
    sameResult(after,reference);
    for(const p of [old.points[0],old.points.at(-1),hit.point,new T.Vector3(1000,1000,1000)])
      assert.deepEqual(after.sample(p.x,p.y,p.z),reference.sample(p.x,p.y,p.z));
    console.log('same-phase leaf reuse',id,{initialMs,coldRetainedOnlyMs:cold,cachedMs:localMs,rawBytes:frame.bytes});
    assert.deepEqual(after.detachedIssues,[]);
    assert.equal(after.stats.sections,1);assert.equal(after.stats.unresolvedSections,undefined);
    assert.equal(after.detached.length,1);
    const released=after.detached[0],stored=after.object.getObjectByName(part),piece=released.object.getObjectByName(part);
    const base=range(stored,owner),tip=range(piece,owner);
    assert.deepEqual(base.points[0],old.points[0]);assert.ok(!tip.points.some(p=>p.equals(old.points[0])));
    const oldTip=old.pos(old.ids.find(i=>old.fibre.getY(i)>.99));
    assert.ok(tip.points.some(p=>p.equals(oldTip))&&!base.points.some(p=>p.equals(oldTip)));
    assert.ok(certifySection(after,released,{part,bud:owner}));
    assert.equal(after.stats.organs,before.stats.organs);
    const captured=checkVolume(stored,owner)+checkVolume(piece,owner);
    assert.ok(Math.abs(captured-volume)<volume*.0003,'volume is not discarded or doubled');
    assert.equal(grips.length,2);
    // Check the same isolated draw range as the source, including all
    // retained faces in front of the cut, without unrelated foreground.
    stored.geometry.setDrawRange(base.start,base.end-base.start);
    for(const {height,hit,ray} of grips){
      const grip=captureScoreGrip(id,hit,ray,before.object);
      const match=matchScoreGrip(grip,{...after,object:stored},{at:100,editIndex:0,clipped:true});
      assert.equal(!!match,height>.5,'only the held side of the actual cut transfers to the moving fragment');
    }
    stored.geometry.setDrawRange(0,Infinity);
    let reusedLater;
    const mature=read(id,{...opts,growth:1.08},{previous:frame,mark:s=>{reusedLater=s;}});
    assert.equal(reusedLater,undefined,'new growth must regenerate the authoritative specimen');
    assert.equal(mature.stats.sections,1);assert.equal(mature.stats.unresolvedSections,undefined);
    const replay=mature.detached[0].object.getObjectByName(part);
    assert.deepEqual(piece.geometry.attributes.position.array,replay.geometry.attributes.position.array);
    assert.deepEqual(piece.geometry.index.array,replay.geometry.index.array);
    if(id==='tree'){
      // At a petiole, the full blade departs with the distal stem.
      const stemCut=swipe(host,owner,'petiole');
      const first=read(id,{...q,edits:[{...e,sectionV1:stemCut.sectionV1}]});
      assert.equal(first.stats.sections,1);
      const held=range(first.object.getObjectByName(part),owner);
      const free=range(first.detached[0].object.getObjectByName(part),owner);
      assert.ok(free.points.some(p=>p.equals(oldTip)));
      assert.ok(held.ids.every(i=>held.fibre.getY(i)<0));
    }
  });
}
