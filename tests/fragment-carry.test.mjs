import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import * as T from '../web/vendor/three.module.js';
import {generate} from '../web/generate.js';
import {Archive} from '../web/archive.js';
import {placementAt} from '../web/placements.js';
import {StageFragments,keepDetachedFraming,rockSupport} from '../web/fragments.js';
import {planFragmentFall,fragmentPose,settleFragment} from '../web/fragment-fall.js';
const identity=[0,0,0,1];
const fresh=(index=1,anchor=[.6,2,.8],at=68)=>{
  const object=new T.Group(),m=new T.Mesh(new T.TetrahedronGeometry(.36),new T.MeshStandardMaterial());
  m.position.fromArray(anchor);object.add(m);
  return {key:`plant:1731:${at}:${index}:axis`,object,at,editIndex:index,anchor};
};
function draw(pieces,more={}){
  return new StageFragments({scene:new T.Scene(),pieces,phase:68,groundY:0,clay:new T.MeshStandardMaterial(),
    plan:planFragmentFall,pose:fragmentPose,settle:settleFragment,...more});
}
const above=p=>new T.Raycaster(new T.Vector3(...p).add(new T.Vector3(0,3,0)),new T.Vector3(0,-1,0));
const recordQ=p=>p.motion.quaternion.toArray();
const recordP=p=>p.motion.position.toArray();
const target=[2.34,3.25,-1.71];

test('a new exact piece remains at its original launch without RAF fall; historical figures are untouched',()=>{
  const old=fresh(0,[-1,1.9,0],57),now=fresh(),reference=draw([fresh(0,old.anchor,57)]);
  const stage=draw([old,now],{animateEditIndex:1,holdEditIndex:1,holdPieceKey:now.key});
  const held=stage.records[1];
  assert.equal(stage.held,held);assert.equal(stage.active.length,0);
  assert.deepEqual(recordP(held),now.anchor);assert.deepEqual(recordQ(held),identity);
  assert.equal(stage.step(25),false);assert.deepEqual(recordP(held),now.anchor);
  assert.deepEqual(recordP(stage.records[0]),recordP(reference.records[0]));
  assert.deepEqual(recordQ(stage.records[0]),recordQ(reference.records[0]));
  const ray=above(now.anchor);
  assert.equal(stage.pickBirth(ray,null,1).record,held);
  assert.equal(stage.pickBirth(ray,null,'wrong'),null);
  assert.equal(stage.pick(ray),null);
  const block=new T.Mesh(new T.BoxGeometry(2,.1,2),new T.MeshStandardMaterial());
  block.position.set(.6,3,.8);block.updateMatrixWorld(true);
  assert.equal(stage.pickBirth(ray,block,now.key),null,'no claimed selection through retained meshes');
  assert.equal(keepDetachedFraming(10,3,stage,1),true);
  stage.setMode('cut');assert.equal(stage.pickBirth(ray,null,1),null);
});

test('carry uses full XYZ and a local release clock; archived x/z reproduces the exact final 3D pose',()=>{
  const old=fresh(0,[-1,1.9,0],57),now=fresh();
  const stage=draw([old,now],{animateEditIndex:0,holdEditIndex:1,holdPieceKey:now.key});
  const [prior,held]=stage.records;
  assert.equal(stage.held,held);assert.equal(stage.active.length,1);
  stage.step(.2);
  const old0=recordP(prior);
  assert.equal(stage.previewCarry(held,target),true);assert.deepEqual(recordP(held),target);
  assert.equal(stage.pickBirth(above(target),null,1),null,'a transported piece is not a new birth');
  assert.equal(stage.previewCarry(held,[2.1,-4,0]),false);
  assert.deepEqual(recordP(held),target);
  const d=stage.dropCarry(held,.2);
  assert.equal(d.moved,true);assert.equal(d.key,now.key);assert.equal(d.editIndex,1);assert.equal(d.at,68);
  assert.deepEqual(recordP(held),target);assert.deepEqual(fragmentPose(held.program,0).position,target);
  assert.equal(stage.dropCarry(held,.2),null,'one release can start only one fall');
  assert.deepEqual(recordP(prior),old0,'older animation is not restarted');
  stage.step(.37);assert.ok(recordP(held)[1]<target[1]);
  assert.deepEqual(recordP(prior),fragmentPose(prior.program,.37).position);
  stage.step(.2+d.duration+1);
  assert.deepEqual(recordP(held),d.position);assert.deepEqual(recordQ(held),d.quaternion);
  const replay=draw([fresh()],{placement:()=>({x:d.x,z:d.z,at:d.at})});
  assert.deepEqual(recordP(replay.records[0]),d.position);assert.deepEqual(recordQ(replay.records[0]),d.quaternion);
  assert.equal(replay.active.length,0);
});

test('no-motion release and canceled carry take unchanged V22 birth paths; stale and ambiguous claims fail closed',()=>{
  const now=fresh(),normal=draw([fresh()],{animateEditIndex:1});
  const loose=draw([now],{animateEditIndex:1,holdEditIndex:1}),h=loose.records[0];
  const d=loose.dropCarry(h,2);
  assert.equal(d.moved,false);
  assert.deepEqual(h.program,normal.records[0].program);
  const cancellation=draw([fresh()],{animateEditIndex:1,holdEditIndex:1}),c=cancellation.records[0];
  assert.ok(cancellation.previewCarry(c,target));
  assert.equal(cancellation.cancelCarry(c,4).moved,false);
  assert.deepEqual(c.program,normal.records[0].program);
  assert.deepEqual(recordP(c),now.anchor);
  const stale=draw([fresh()],{holdEditIndex:1}),other=draw([fresh()],{holdEditIndex:1});
  assert.equal(other.previewCarry(stale.held,target),false);assert.equal(other.dropCarry(stale.held,2),null);
  const shrunk=stale.held;stale.restore();assert.equal(stale.dropCarry(shrunk,2),null);
  const ambiguous=fresh();ambiguous.key+=':other';
  assert.equal(draw([fresh(),ambiguous],{holdEditIndex:1}).held,null);
  assert.equal(draw([fresh()],{holdEditIndex:1,holdPieceKey:'wrong'}).held,null);
  assert.equal(draw([fresh()],{holdEditIndex:1,placement:()=>({x:1,z:2})}).held,null);
  assert.equal(draw([fresh()],{holdEditIndex:1,phase:69}).held,null,'historical births cannot be rearmed by a seek');
});

test('raw retained Dense bed governs carry, exact final rest, and embedded launch rejection',()=>{
  const bed=new T.Mesh(new T.BoxGeometry(2,.7,2),new T.MeshStandardMaterial());
  bed.position.set(2,.9,-.5);
  const raw=bed.geometry.attributes.position.array.slice();
  for(let i=1;i<raw.length;i+=3)raw[i]-=.35; // existing structural layer below the display coat
  const opts={host:bed,solidPoints:raw,holdEditIndex:1};
  const stage=draw([fresh()],opts),h=stage.held;
  assert.ok(h);
  const s=rockSupport(bed,raw);
  assert.ok(Math.abs(s(2,-.5)-.9)<1e-7);
  assert.equal(stage.previewCarry(h,[2,.85,-.5]),false);
  assert.equal(stage.previewCarry(h,[2,2.55,-.5]),true);
  const d=stage.dropCarry(h,1);stage.step(4);
  assert.deepEqual(d.position,recordP(h));assert.deepEqual(d.quaternion,recordQ(h));
  assert.ok(Math.abs(new T.Box3().setFromObject(h.motion,true).min.y-s(2,-.5))<1e-7);
  const later=draw([fresh()],{...opts,placement:()=>d});
  assert.deepEqual(recordP(later.records[0]),d.position);
  assert.deepEqual(recordQ(later.records[0]),d.quaternion);
  const embedded=draw([fresh(1,[2,.67,-.5])],opts);
  assert.equal(embedded.held,null);
});

test('a genuine V22 generated Trúc Liên fragment can be ray-held without manufacturing tissue',()=>{
  const chosen=JSON.parse(readFileSync(new URL('./fixtures/truc-lien-6787.json',import.meta.url)))
    .find(x=>x.role==='terminal'&&x.edit.at===62);
  const q={seed:6787,growth:.62,edits:[chosen.edit],extractDetached:true};
  const result=generate('plant',q);assert.equal(result.detached.length,1);
  const source=result.detached[0];
  const stage=draw(result.detached,{phase:62,holdEditIndex:0,holdPieceKey:source.key});
  const h=stage.held;assert.ok(h);
  const from=new T.Vector3(...chosen.from),aim=new T.Vector3(...chosen.aim).sub(from).normalize();
  result.object.updateMatrixWorld(true);
  assert.equal(stage.pickBirth(new T.Raycaster(from,aim),result.object,source.key)?.record,h);
  assert.equal(h.object,source.object);assert.deepEqual(recordP(h),source.anchor);
  assert.equal(stage.previewCarry(h,[.21,2,-.1]),true);
  const drop=stage.dropCarry(h,1);assert.equal(drop.moved,true);
  assert.equal(stage.records.length,1);
  let bytes=null;const storage={getItem:()=>bytes,setItem:(_,value)=>{bytes=value;}};
  const journal=new Archive(storage,'?mau=plant&seed=6787');
  assert.ok(journal.commit('plant',q,'edit'));
  assert.deepEqual(journal.placeFragment(drop,drop.x,drop.z),{changed:true,saved:true});
  const reopened=new Archive(storage,'?mau=plant');
  const restored=generate('plant',{...reopened.current,extractDetached:true});
  const floor=draw(restored.detached,{phase:62,placement:part=>placementAt(reopened.current,part,62)});
  assert.deepEqual(recordP(floor.records[0]),drop.position);
  assert.deepEqual(recordQ(floor.records[0]),drop.quaternion);
  assert.equal(floor.held,null);assert.equal(floor.active.length,0);
  assert.deepEqual(reopened.undo.edits,[chosen.edit]);
});

test('a changing host cannot make a caught fragment fall, replay motion twice, or transfer its renderer to an old grip',()=>{
  const a=draw([fresh()],{holdEditIndex:1}),start=a.held;
  assert.ok(a.previewCarry(start,target));
  const b=draw([fresh()],{phase:69});b.adoptPresentation(a);
  assert.equal(b.held.key,start.key);assert.notEqual(b.held.object,start.object);
  a.restore();assert.equal(b.step(38),false);
  assert.deepEqual(recordP(b.held),target);
  const drop=b.dropCarry(b.held,38);assert.ok(drop.moved);
  b.step(38.11);
  const c=draw([fresh()],{phase:70});c.adoptPresentation(b);
  assert.equal(c.active.length,1);assert.equal(c.held,null);
  assert.deepEqual(recordP(c.records[0]),recordP(b.records[0]));
  c.step(39+drop.duration);
  assert.deepEqual(recordP(c.records[0]),drop.position);
  const mismatch=draw([fresh(1,[.5,2,.84])],{phase:70});
  mismatch.adoptPresentation(b);
  assert.equal(mismatch.held,null);assert.equal(mismatch.active.length,0);
  const settled=draw([fresh()]);settled.records[0].dragging=true;
  assert.ok(settled.previewPlacement(settled.records[0],.79,1.87));
  const next=draw([fresh()],{phase:71});next.adoptPresentation(settled);
  assert.deepEqual(recordP(next.records[0]),recordP(settled.records[0]));
});

test('an exact end stamp settles even if subtracting the release stamp rounds below duration',()=>{
  const stage=Object.create(StageFragments.prototype);
  stage.pose=(program,at)=>({settled:at>=program.duration});
  stage.paint=(_,pose)=>pose.settled;
  const record={started:.4,program:{duration:.3}};
  const end=record.started+record.program.duration;
  assert(end-record.started<record.program.duration);
  assert.equal(stage.apply(record,end-1e-6),false);
  assert.equal(stage.apply(record,end),true);
});
