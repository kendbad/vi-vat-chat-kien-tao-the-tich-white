import test from 'node:test';
import assert from 'node:assert/strict';
import {Navigation} from '../web/navigation.js';
import {PerspectiveCamera,Vector3} from '../web/vendor/three.module.js';

test('arming a direct trim anchors to the last displayed orbit, not pending pan, zoom or drag',()=>{
  const center=new Vector3(2,1,-3),camera=new PerspectiveCamera(38,1.2,.02,80);
  camera.position.set(5,7,6);camera.lookAt(center);
  const n=new Navigation({camera,center,target:center.clone(),radius:3});
  n.step(.016);
  const before=camera.position.clone(),quaternion=camera.quaternion.clone();
  n.rotate(.043,-.05);n.pan(.015,.01);n.zoom(.92);
  n.auto=true;
  n.holdRenderedOrbit();
  for(let i=0;i<7;i++)n.step(.016);
  assert(camera.position.distanceTo(before)<1e-12,'no invisible queued displacement');
  assert(1-Math.abs(camera.quaternion.dot(quaternion))<1e-12);
  assert.equal(n.auto,false);assert.equal(n.frameMoved,true);
  n.rotate(2/704,-1/704);n.step(.016);
  assert(before.distanceTo(camera.position)>1e-4,'new drag moves normally from that pose');
});
