import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Box3,BoxGeometry,Group,Mesh,MeshBasicMaterial,Raycaster,Scene,Vector3} from '../web/vendor/three.module.js';
import {Inspection} from '../web/inspection.js';
import {pinchIsBlank} from '../web/pinch-background.js';

const v=(x,y,z)=>new Vector3(x,y,z);
const at=(x=0,y=0)=>new Raycaster(v(x,y,4),v(0,0,-1));
const fixture=()=>{
  const scene=new Scene(),model=new Group(),layer=new Group(),structure=new Group();
  const body=new Mesh(new BoxGeometry(2,2,2),new MeshBasicMaterial());
  model.add(body);scene.add(model,layer);
  scene.updateMatrixWorld(true);
  const box=new Box3().setFromObject(model);
  const inspection=new Inspection({scene,model,structure,box,center:v(0,0,0),radius:2,id:'tree',result:{}});
  return {scene,model,inspection,fragments:{layer},body};
};
test('actual visible material in either root blocks pinch, but fully hidden geometry is not background occupation',()=>{
  const s=fixture();
  assert.equal(pinchIsBlank(at(),s),false);
  assert.equal(pinchIsBlank(at(1.5),s),true);
  const loose=new Mesh(new BoxGeometry(.5,.5,.5),new MeshBasicMaterial());loose.position.x=1.5;
  s.fragments.layer.add(loose);s.scene.updateMatrixWorld(true);
  assert.equal(pinchIsBlank(at(1.5),s),false);
  s.fragments.layer.visible=false;
  assert.equal(pinchIsBlank(at(1.5),s),true);
  s.body.material.visible=false;
  assert.equal(pinchIsBlank(at(),s),true);
});
test('a real filled section cap blocks pinch, not the invisible remainder of its stencil quad',()=>{
  const s=fixture();s.inspection.apply('cut',.5);s.scene.updateMatrixWorld(true);
  assert.equal(pinchIsBlank(at(),s),false,'the front face is clipped here; the actual interior is visible');
  assert.equal(pinchIsBlank(at(1.5),s),true,'same cap quad, but no solid material');
});
test('both existing zoom controls remain available in compact views',()=>{
  const css=readFileSync('web/style.css','utf8'),html=readFileSync('web/index.html','utf8');
  assert.match(html,/aria-label="Phóng to"[^>]*id="zoomIn"/);
  assert.match(html,/aria-label="Thu nhỏ"[^>]*id="zoomOut"/);
  assert.doesNotMatch(css,/#zoomIn\s*,\s*#zoomOut\s*\{[^}]*display\s*:\s*none/);
});
