import test from 'node:test';
import assert from 'node:assert/strict';
import {BufferGeometry,Float32BufferAttribute,Mesh,MeshBasicMaterial,PerspectiveCamera,Raycaster,Vector2} from '../web/vendor/three.module.js';
import * as mark from '../web/score-surface.js';

const bounds={left:0,top:0,width:393,height:852};
const close=(a,b)=>assert.ok(Math.hypot(...a.map((x,i)=>x-b[i]))<1e-5,JSON.stringify(a)+' vs '+JSON.stringify(b));

test('a real score pin follows actual touched triangle coordinates, not a fixed screen slash',()=>{
  const camera=new PerspectiveCamera(36,393/852,.01,90);
  camera.position.z=3;camera.updateMatrixWorld();
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute([-1,-1,0,1,-1,0,0,1,0],3));
  g.setIndex([0,1,2]);
  const mesh=new Mesh(g,new MeshBasicMaterial()),ray=new Raycaster();
  mesh.updateMatrixWorld();ray.setFromCamera(new Vector2(0,0),camera);
  const hit=ray.intersectObject(mesh)[0];
  assert.ok(hit);
  const pin=mark.surfacePin(hit,[196.5,426],'actual');
  assert.equal(pin.owner,'actual');close(pin.point,[0,0,0]);
  close(mark.projectPin(pin,camera,bounds),[196.5,426]);
  g.getAttribute('position').setX(2,.2);
  const moved=mark.projectPin(pin,camera,bounds);
  assert.ok(moved[0]>226);assert.equal(moved[1],426);
  close(pin.point,[0,0,0]);
  assert.equal(mark.surfacePin({point:hit.point},[196.5,426],'actual'),null);
});

test('after scoring, dwell, moving back along the line, and tiny jitter do not count as an outward pull',()=>{
  const line=[[120,300],[125,300],[130,300]].map(screen=>({screen}));
  const pull=mark.scorePull(line,[130,300],'mouse');
  for(const point of [[130,300],[130,307.99],[120,300],[129,299],[NaN,311]])
    assert.equal(pull(point),false);
  assert.equal(pull([130,308]),true);
  assert.equal(pull([138,300]),true,'beyond the genuine endpoint also separates');
  assert.equal(mark.scorePull([], [0,0], 'mouse'),null);
});

test('an independent phone grip needs genuine additional separation away from the score',()=>{
  const line=[[190,424],[196,426],[202,428]].map(screen=>({screen}));
  const grip=[256.61208385,318.70970658],pull=mark.scorePull(line,grip,'touch');
  assert.equal(pull(grip),false);
  assert.equal(pull([grip[0]-.44*21,grip[1]+.90*21]),false,'towards the scored neck is not outward');
  assert.equal(pull([grip[0]+.44*6,grip[1]-.90*6]),false,'touch jitter');
  assert.equal(pull([grip[0]+18,grip[1]-36]),true);
});
