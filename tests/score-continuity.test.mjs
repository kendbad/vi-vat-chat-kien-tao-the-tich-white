import assert from 'node:assert/strict';
import test from 'node:test';
import {Vector2,Vector3,Raycaster} from '../web/vendor/three.module.js';
import {generate} from '../web/generate.js';
import {compose} from '../web/studio.js';
import {surfacePin} from '../web/score-surface.js';

import {proveAdjacentScorePath,scoreEdgeConnected} from '../web/score-continuity.js';

const rect={left:0,top:0,width:393,height:852},bud=3166114283;
const scene=compose(generate('plant',{seed:6787,growth:.62,edits:[]}),
  'plant',rect.width/rect.height), camera=scene.camera,ray=new Raycaster();
camera.position.set(.07187245922134,.93151454696537,.62336849026917);
camera.lookAt(.04682894483225,.83571428571429,-.06973405072406);
camera.updateMatrixWorld(true);
function surface([x,y]){
  ray.setFromCamera(new Vector2(x/rect.width*2-1,1-y/rect.height*2),camera);
  const hit=ray.intersectObject(scene.model,true)[0];
  const owner=hit?.object.geometry.attributes.bud.getX(hit.face.a);
  const pin=surfacePin(hit,[x,y],owner);
  return pin&&{...pin,face:hit.faceIndex};
}
const ratio=(a,b)=>new Vector3(...a.point).distanceTo(new Vector3(...b.point))/
 (2*camera.position.distanceTo(new Vector3(...b.point))*Math.tan(camera.fov*Math.PI/360)/rect.height*
 Math.max(1,Math.hypot(a.screen[0]-b.screen[0],a.screen[1]-b.screen[1])));

test('rescues a visible high-foreshortening stroke across three real petal edges',()=>{
  const a=surface([263.255,290.863]), b=surface([263.255,292.643]);
  assert.deepEqual([a.face,b.face],[1543,1496]);assert.equal(a.owner,bud);assert.equal(b.owner,bud);
  assert.ok(ratio(a,b)>5);
  assert.deepEqual(a.indices.filter(i=>b.indices.includes(i)),[763]);
  const seen=[];
  assert.equal(proveAdjacentScorePath(a,b,camera,rect,xy=>{
    const p=surface(xy);seen.push(p?.face);return p;
  }),true,'a real connected fold must not split a gesture');
  assert.ok(seen.includes(1542)&&seen.includes(1495));
  assert.ok(seen.length<=12,'fallback never floods the touch packet');
});

test('only a true shared edge whose screen crossing is inside the segment counts',()=>{
  const a=surface([263.255,291.9013333333333]), b=surface([263.255,292.643]);
  assert.deepEqual([a.face,b.face],[1495,1496]);assert.equal(a.owner,bud);
  assert.deepEqual(a.indices.filter(i=>b.indices.includes(i)),[739,763]);
  assert.equal(scoreEdgeConnected(a,b,camera,rect),true);
  const short=surface([263.255,291.753]);
  assert.equal(scoreEdgeConnected(surface([263.255,290.863]),short,camera,rect),false,
    'same owner and a shared vertex by themselves do not connect a segment');
});

test('does not rescue a real depth jump to another petal on the same blossom',()=>{
  const a=surface([279,316]),b=surface([279,316.5]);
  assert.deepEqual([a.face,b.face],[1213,200]);assert.equal(a.owner,bud);assert.equal(b.owner,bud);
  assert.ok(ratio(a,b)>30);
  assert.equal(a.indices.filter(i=>b.indices.includes(i)).length,0);
  assert.equal(proveAdjacentScorePath(a,b,camera,rect,surface),false);
  assert.equal(proveAdjacentScorePath(b,a,camera,rect,surface),false);
});

test('a missing midpoint or one owned by another layer does not authorize a bridge',()=>{
  const a=surface([263.255,291.9013333333333]), b=surface([263.255,292.643]);
  assert.equal(proveAdjacentScorePath(a,b,camera,rect,()=>null),false);
  assert.equal(proveAdjacentScorePath(a,b,camera,rect,xy=>({...surface(xy),owner:'elsewhere'})),false);
  assert.equal(proveAdjacentScorePath(a,b,camera,rect,()=>a),false,
    'the solver requires a true hit at each requested coordinate');
});
