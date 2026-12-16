import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.module.js';
import {StageFragments} from '../web/fragments.js';
import {planFragmentFall,fragmentPose,settleFragment} from '../web/fragment-fall.js';

function piece(key='tree:1731:68:0:test'){
  const object=new T.Group(),m=new T.Mesh(new T.TetrahedronGeometry(.4),new T.MeshStandardMaterial());
  m.position.set(.7,2,.5);object.add(m);
  return {key,object,at:68,editIndex:0,anchor:[.7,2,.5]};
}
function make(pieces,more={}){
  const scene=new T.Scene(),clay=new T.MeshStandardMaterial();
  return new StageFragments({scene,pieces,phase:68,groundY:0,clay,
    plan:planFragmentFall,pose:fragmentPose,settle:settleFragment,...more});
}
function vminY(o){
  o.updateWorldMatrix(true,true);
  return new T.Box3().setFromObject(o,true).min.y;
}

test('same real tissue pointer hits, moves on plane preserving orientation, and restores with no duplicate',()=>{
  const original=piece(),s=make([original]),item=s.records[0],before=item.motion.position.clone();
  const q=item.motion.quaternion.clone(),geom=original.object.children[0].geometry;
  const eye=before.clone().add(new T.Vector3(0,2,0)),ray=new T.Raycaster(eye,new T.Vector3(0,-1,0));
  assert.equal(s.pick(ray)?.record,item);
  const hides=new T.Mesh(new T.BoxGeometry(2,.1,2),new T.MeshStandardMaterial());
  hides.position.y=1;hides.updateMatrixWorld(true);
  assert.equal(s.pick(ray,hides),null,'never grab through the retained body');
  assert(s.previewPlacement(item,2.37,-1.77));
  assert(item.motion.quaternion.equals(q));
  assert.deepEqual([item.motion.position.x,item.motion.position.z],[2.37,-1.77]);
  assert(Math.abs(vminY(original.object))<1e-6);
  assert.equal(original.object.children[0].geometry,geom);
  assert.equal(s.layer.children.length,1);assert.equal(s.records.length,1);
  s.restorePreview(item,before);
  assert(item.motion.position.equals(before));
});

test('persistent placement is installed once on reload; airborne and hidden pieces cannot be grabbed',()=>{
  const loaded=make([piece()],{placement:()=>({x:1.75,z:2.3,at:68})}),item=loaded.records[0];
  assert.deepEqual([item.motion.position.x,item.motion.position.z],[1.75,2.3]);
  assert(Math.abs(vminY(item.motion))<1e-6);
  const same=make([piece()],{placement:()=>({x:1.75,z:2.3,at:68})});
  assert.deepEqual(same.records[0].motion.position.toArray(),item.motion.position.toArray());
  assert(same.records[0].motion.quaternion.equals(item.motion.quaternion));
  const ray=new T.Raycaster(item.motion.position.clone().add(new T.Vector3(0,2,0)),new T.Vector3(0,-1,0));
  loaded.setMode('cut');assert.equal(loaded.pick(ray),null);
  const air=make([piece()],{animateEditIndex:0});assert(air.active.length);
  assert.equal(air.pick(ray),null);assert(!air.previewPlacement(air.records[0],1,1));
  assert.equal(make([piece()],{phase:67,placement:()=>({x:1.75,z:2.3,at:68})}).records.length,0);
});
