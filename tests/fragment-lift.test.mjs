import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.module.js';
import {StageFragments} from '../web/fragments.js';
import {fragmentPose,planFragmentFall,planLiftDrop,settleFragment} from '../web/fragment-fall.js';
import {Archive} from '../web/archive.js';
import {placementAt} from '../web/placements.js';
import {generate} from '../web/generate.js';
import {readFileSync} from 'node:fs';

const key='tree:1731:68:0:twig';
function twig(){
  const object=new T.Group(),mesh=new T.Mesh(new T.BoxGeometry(.09,1.7,.15),new T.MeshStandardMaterial());
  mesh.position.set(.15,2,.7);mesh.rotation.set(.18,.23,.19);
  object.add(mesh);
  return {object,key,at:68,editIndex:0,anchor:[.15,1.72,.7]};
}
function stage(overrides={}){
  return new StageFragments({scene:new T.Scene(),pieces:[twig()],phase:68,groundY:0,clay:new T.MeshStandardMaterial(),
    plan:planFragmentFall,pose:fragmentPose,settle:settleFragment,...overrides});
}
const xyz=p=>p.motion.position.toArray(),quat=p=>p.motion.quaternion.toArray();
const low=p=>new T.Box3().setFromObject(p.motion,true).min.y;
const near=(a,b,eps=1e-7)=>assert(Math.abs(a-b)<eps,a+' differs from '+b);
const pose=p=>({position:xyz(p),quaternion:quat(p)});

test('regrasp carries one real tilted object, then releases exactly once under gravity with no cut reset',()=>{
  const s=stage(),r=s.records[0],mesh=r.object.children[0],q=quat(r);
  assert.notDeepEqual(q,[0,0,0,1]);
  assert(s.lift(r));assert(!s.lift(r));
  assert.equal(s.held,r);assert.equal(s.active.length,0);
  const raised=[1.25,2.5,-.27];
  assert(s.previewCarry(r,raised));assert.deepEqual(xyz(r),raised);assert.deepEqual(quat(r),q);
  assert(!s.previewCarry(r,[1,NaN,0]));assert.deepEqual(xyz(r),raised);
  assert(!s.step(47),'no timer makes a held piece fall');
  const d=s.dropCarry(r);
  assert(d.moved);assert.equal(d.key,key);assert.equal(s.held,null);
  assert.deepEqual(xyz(r),raised);assert.deepEqual(quat(r),q);
  assert.equal(s.dropCarry(r),null);assert.equal(s.active.length,1);assert(!s.lift(r));
  for(let i=1;i<31;i++){
    const dt=i*d.duration/31;
    s.step(47+dt);near(xyz(r)[1],raised[1]-.5*9.81*dt*dt);
    assert.equal(xyz(r)[0],raised[0]);assert.equal(xyz(r)[2],raised[2]);
    assert.deepEqual(quat(r),q);assert(low(r)>0);
  }
  assert(s.step(48+d.duration));assert.equal(s.active.length,0);near(low(r),0);
  assert.deepEqual(quat(r),q);assert.deepEqual(xyz(r),d.position);
  assert.equal(s.step(50+d.duration),false);
  assert.equal(s.layer.children.length,1);assert.equal(s.records.length,1);assert.equal(mesh,r.object.children[0]);
  const replay=stage({placement:()=>d});
  assert.deepEqual(quat(replay.records[0]),q);
  xyz(replay.records[0]).forEach((x,i)=>near(x,xyz(r)[i]));
});

test('cancellation, on-ground release and vertical lift do not duplicate records or author horizontal edits',()=>{
  const s=stage(),r=s.records[0],orig=pose(r);
  s.setMode('cut');assert(!s.lift(r));s.setMode('clay');
  assert(!s.lift(stage().records[0]));assert(s.lift(r));
  assert(s.previewCarry(r,[1,3,.8]));assert.equal(s.cancelCarry(r),null);
  assert.deepEqual(pose(r),orig);assert.equal(s.active.length,0);assert(!s.held);
  const [x,,z]=orig.position;
  assert(s.lift(r));assert(s.previewCarry(r,[x,2,z]));
  const drop=s.dropCarry(r);assert(!drop.moved);assert(s.active.length);
  s.step(7);near(low(r),0);assert(s.lift(r));assert(s.previewCarry(r,[x,-3,z]));
  near(low(r),0);assert.equal(s.dropCarry(r).duration,0);
  assert.equal(s.active.length,0);assert(!s.held);assert.equal(s.records.length,1);
});

test('regripped tissue lands on the retained structural bed, not the visible coat or a second floor',()=>{
  const host=new T.Mesh(new T.BoxGeometry(4,.5,4),new T.MeshStandardMaterial());
  host.position.set(4,.9,0);
  const raw=host.geometry.attributes.position.array.slice();
  for(let i=1;i<raw.length;i+=3)raw[i]-=.25;
  const opts={host,solidPoints:raw};
  const s=stage(opts),r=s.records[0],from=pose(r);
  assert(s.lift(r));assert(!s.previewCarry(r,[4,.12,0]));
  assert.deepEqual(pose(r),from,'finger below a ledge cannot teleport a piece onto it');
  assert(s.previewCarry(r,[4,2.3,0]));
  const d=s.dropCarry(r);assert.equal(d.x,4);
  assert(s.step(d.duration/2));assert(low(r)>.9);assert(s.step(d.duration+1));
  near(low(r),.9);
  const restored=stage({...opts,placement:()=>d});
  near(low(restored.records[0]),.9);assert.deepEqual(quat(restored.records[0]),quat(r));
});

test('a live preview may replace the renderer while held and while descending, without re-launching or duplicating',()=>{
  const a=stage(),r=a.records[0];assert(a.lift(r));assert(a.previewCarry(r,[2.1,1.3,-.5]));
  const b=stage({phase:69});b.adoptPresentation(a);a.restore();
  assert.equal(b.held,b.records[0]);assert.notEqual(b.held.object,r.object);
  assert.deepEqual(pose(b.held),pose(r));assert(b.previewCarry(b.held,[2.5,2,-.4]));
  const d=b.dropCarry(b.held,20);b.step(20.1);
  const c=stage({phase:70,placement:()=>d});c.adoptPresentation(b);b.restore();
  assert.equal(c.active.length,1);assert.deepEqual(pose(c.records[0]),pose(b.records[0]));
  c.step(20.2);near(xyz(c.records[0])[1],2-.5*9.81*.2*.2);
  c.step(20+d.duration+1);near(low(c.records[0]),0);assert.equal(c.active.length,0);
  assert.deepEqual(quat(c.records[0]),d.quaternion);
});

test('a real Trúc Liên edit keeps one cut, one landing and exact orientation across reload and undo',()=>{
  const fixture=JSON.parse(readFileSync(new URL('./fixtures/truc-lien-6787.json',import.meta.url)))
    .find(x=>x.role==='terminal'&&x.edit.at===62);
  const q={seed:6787,growth:.62,edits:[fixture.edit]};
  let bytes=null;const store={getItem:()=>bytes,setItem:(_,x)=>{bytes=x;}};
  const book=new Archive(store,'?mau=plant&seed=6787');
  assert(book.commit('plant',q,'edit'));
  const fromArchive=options=>stage({pieces:generate('plant',{...options,extractDetached:true}).detached,
    phase:62,placement:p=>placementAt(options,p,62)});
  const s=fromArchive(book.current),r=s.records[0],q0=quat(r);
  for(const x of [.5,1.1,.77]){
    assert(s.lift(r));assert(s.previewCarry(r,[x,1.3,-x]));
    const d=s.dropCarry(r);assert(book.placeFragment(r,d.x,d.z).saved);
    s.step(s.elapsed+d.duration+.1);near(low(r),0);
  }
  const loaded=new Archive(store,'?mau=plant'),back=fromArchive(loaded.current);
  assert.equal(loaded.current.edits.length,1);assert.equal(loaded.current.placementV1.length,1);
  assert.equal(back.active.length,0);assert.equal(back.records.length,1);assert.equal(back.records[0].key,r.key);
  assert.deepEqual(quat(back.records[0]),q0);xyz(back.records[0]).forEach((x,i)=>near(x,xyz(r)[i]));
  const prior=fromArchive(loaded.undo);near(xyz(prior.records[0])[0],1.1);near(low(prior.records[0]),0);
});

test('analytic drop snapshots inputs and rejects invalid poses',()=>{
  const v={position:[1,3,4],quaternion:[0,0,0,1],contactY:.12};
  const p=planLiftDrop(v),a=fragmentPose(p,.26);
  assert.throws(()=>planLiftDrop({...v,contactY:3.01}));
  assert.throws(()=>planLiftDrop({...v,gravity:0}));
  assert.throws(()=>planLiftDrop({...v,quaternion:[0,0,0,NaN]}));
  v.position[0]=7;v.quaternion[0]=.5;a.position[1]=3;a.quaternion[0]=.2;
  assert.deepEqual(fragmentPose(p,.26),{position:[1,3-.5*9.81*.26*.26,4],quaternion:[0,0,0,1],settled:false});
  assert.equal(fragmentPose(p,p.duration).settled,true);near(fragmentPose(p,Infinity).position[1],.12);
});
