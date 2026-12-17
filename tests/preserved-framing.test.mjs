import test from 'node:test';
import assert from 'node:assert/strict';
import {Navigation} from '../web/navigation.js';
import {compose} from '../web/studio.js';
import {BoxGeometry,Mesh,MeshStandardMaterial,Vector3} from '../web/vendor/three.module.js';

const seed=()=>({object:new Mesh(new BoxGeometry(.5,3.2,.25),new MeshStandardMaterial()),stats:{phase:100}});
const check=(a,b)=>assert(a.every((x,i)=>Math.abs(x-b[i])<1e-10));
test('skipping two unused fits preserves the displayed projection and studio geometry',()=>{
 const aspect=390/704,source=compose(seed(),'plant',aspect),from=new Navigation(source);
 from.rotate(.111,-.08);from.pan(.06,.07);from.zoom(.94);from.step(.016);
 const pose=from.pose(),slow=compose(seed(),'plant',aspect),fast=compose(seed(),'plant',aspect,{fitCamera:false});
 slow.frame(aspect,{w:.7,h:.42,shiftY:-.05,shiftX:.04});
 for(const next of [slow,fast]){
  const n=new Navigation(next);n.restore(pose);n.step(.016);
 }
 check(slow.camera.matrixWorld.elements,fast.camera.matrixWorld.elements);
 check(slow.camera.projectionMatrix.elements,fast.camera.projectionMatrix.elements);
 for(const world of [new Vector3(),new Vector3(.1,1.3,.05),new Vector3(-.1,-1.2,-.1)])
  check(world.clone().project(slow.camera).toArray(),world.clone().project(fast.camera).toArray());
 assert.equal(slow.camera.near,fast.camera.near);assert.equal(slow.camera.far,fast.camera.far);
 assert.deepEqual(slow.model.geometry.attributes.position.array,fast.model.geometry.attributes.position.array);
 assert.deepEqual(slow.frameCenter,fast.frameCenter);
 for(const s of [source,slow,fast])s.dispose();
});
