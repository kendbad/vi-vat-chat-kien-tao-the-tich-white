import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.module.js';
import {pack,unpack} from '../web/wire.js';
import {fragmentOptions,StageFragments,rockSupport,keepDetachedFraming} from '../web/fragments.js';

function physicalPiece(key='event-0/piece-0',editIndex=0,at=68){
  const object=new T.Group(),mesh=new T.Mesh(
    new T.TetrahedronGeometry(.4),
    new T.MeshStandardMaterial({color:0x4d8045,roughness:.72})
  );
  mesh.position.set(.7,2,.5);mesh.name='Mô đã tách';object.add(mesh);
  return {key,at,editIndex,anchor:[.7,2,.5],object};
}
function wire(result){
  const {payload,transfers}=pack(result);
  return unpack(structuredClone(payload,{transfer:transfers}));
}
function fakeMotion({points,anchor,groundY,groundAt}){
  const base=groundAt?.(anchor[0],anchor[2]);
  assert(points instanceof Float32Array);
  assert(points.length%3===0&&points.length>=12);
  assert(Number.isFinite(groundY));
  return {duration:1,anchor,y:Number.isFinite(base)?base:groundY};
}
function fakePose(plan,t){
  const [x,y,z]=plan.anchor;
  const tween=Math.min(1,t),settled=tween===1;
  return {position:[x,y+(plan.y-y)*tween,z],quaternion:[0,0,0,1],settled};
}

test('Wire roundtrips exact detached geometry, material, identity and launch transform separately',()=>{
  const p=physicalPiece(),mesh=p.object.children[0];
  const points=[...mesh.geometry.attributes.position.array];
  const support=new Float32Array([1,2,3,4,5,6,7,8,9]);
  const q=wire({object:new T.Group(),detached:[p],fragmentGround:support,stats:{phase:68,detachedOmitted:100}});
  assert.equal(support.byteLength,0);assert.deepEqual([...q.fragmentGround],[1,2,3,4,5,6,7,8,9]);
  assert.equal(q.stats.detachedOmitted,100);
  assert.equal(q.object.children.length,0);
  assert.equal(q.detached.length,1);
  const d=q.detached[0],draw=d.object.children[0];
  assert.equal(d.key,p.key);assert.equal(d.at,68);assert.equal(d.editIndex,0);
  assert.deepEqual(d.anchor,p.anchor);
  assert.deepEqual([...draw.geometry.attributes.position.array],points);
  assert.equal(draw.material.color.getHex(),0x4d8045);
  assert.deepEqual(draw.position.toArray(),[.7,2,.5]);
  assert(!Object.hasOwn(wire({object:new T.Group()}),'detached'));
});

test('Extraction options stay private and enable only active dated tissue actions in four samples',()=>{
  const early={seed:12,growth:.67,edits:[{at:68,bud:1}]};
  for(const id of ['tree','plant','fantasy','dense']){
    assert.equal(fragmentOptions(id,early),early);
    const current={...early,growth:.68};
    assert(!Object.hasOwn(current,'extractDetached'));
    assert.equal(fragmentOptions(id,current).extractDetached,true);
    assert.equal(fragmentOptions(id,{...current,edits:[{bud:2}]}).extractDetached,undefined);
  }
  for(const id of ['rock','cliff','mineral']){
    const current={...early,growth:.68};
    assert.equal(fragmentOptions(id,current),current);
  }
});

test('Live fall once, rewind/drop filtering and fixed settled replays never change the retained sample',()=>{
  const beauty=new T.Group(),scene=new T.Scene(),clay=new T.MeshStandardMaterial();
  const item=physicalPiece(),old=physicalPiece('old',0,57),future=physicalPiece('future',2,75);
  const newer=physicalPiece('live',1,68),geometry=newer.object.children[0].geometry;
  const options={groundY:0,clay,plan:fakeMotion,pose:fakePose,phase:68};
  const f=new StageFragments({scene,pieces:[old,newer,future,newer],...options,animateEditIndex:1});
  scene.add(beauty);
  assert.equal(f.records.length,2);assert.deepEqual(f.records.map(p=>p.key),['old','live']);
  assert(f.bounds.max.y>2&&f.bounds.min.y<0,'camera envelope covers both actual airborne and resting poses');
  assert(keepDetachedFraming(90,10,f,1));
  assert(!keepDetachedFraming(90,89,f,1));
  assert(!keepDetachedFraming(90,10,f,2));
  assert.equal(beauty.children.length,0,'detach from analytical and edit-pick array');
  assert.equal(f.records[0].motion.position.y,0);
  assert.equal(f.records[1].motion.position.y,2);
  assert.equal(f.step(.5),true);
  assert.equal(f.records[1].motion.position.y,1);
  assert.equal(f.step(1),true,'one last draw for landing shadow');
  assert.equal(f.step(2),false,'stable sample does not force perpetual frames');
  assert(!keepDetachedFraming(90,10,f,1),'resting / reduced motion fits the visible combination');
  f.setMode('density');assert.equal(f.layer.visible,false);
  f.setMode('clay');assert.equal(f.layer.visible,true);
  assert.equal(newer.object.children[0].material,clay);
  f.restore();assert.notEqual(newer.object.children[0].material,clay);
  const again=physicalPiece('live',1,68);
  const replay=new StageFragments({scene,pieces:[again],...options});
  assert.deepEqual(replay.records[0].motion.position.toArray(),f.records[1].motion.position.toArray());
  assert.equal(replay.step(1),false);
  const prior=new StageFragments({scene,pieces:[item],...options,phase:67});
  assert.equal(prior.records.length,0);
  assert.equal(newer.object.children[0].geometry,geometry,'render motion never mutates mesh buffers');
});

test('Ground lookup honors actual transformed bed triangles without inventing a bounding-box floor',()=>{
  const host=new T.Mesh(new T.BufferGeometry(),new T.MeshStandardMaterial());
  host.geometry.setAttribute('position',new T.Float32BufferAttribute([0,2,0, 2,4,0, 0,2,2],3));
  host.position.set(3,.5,4);
  const extra=new T.Group();extra.position.y=.5;extra.add(host);
  const sample=rockSupport(extra);
  assert.equal(sample(4,4.25),4);
  assert(Number.isNaN(sample(4.6,5.6)));
  assert(Number.isNaN(sample(4,4.25,3.5)));
});
