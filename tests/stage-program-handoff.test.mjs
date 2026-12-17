import test from 'node:test';
import assert from 'node:assert/strict';
import {compose} from '../web/studio.js';
import {BoxGeometry,DataTexture,Mesh,MeshStandardMaterial} from '../web/vendor/three.module.js';

test('discard geometry and texture immediately, defer only old material refs for one draw',()=>{
  const texture=new DataTexture(new Uint8Array([42,51,62,255]),1,1),material=new MeshStandardMaterial({map:texture});
  const geometry=new BoxGeometry(.3,1.1,.2);
  const object=new Mesh(geometry,material),stage=compose({object,stats:{phase:100}},'plant',.6);
  stage.setMode('clay');
  const counts={geometry:0,material:0,texture:0,clay:0};
  for(const [key,source] of Object.entries({geometry,material,texture,clay:stage.inspection.mat.clay}))
    source.addEventListener('dispose',()=>counts[key]++);
  const release=stage.dispose({retainPrograms:true});
  assert.deepEqual(counts,{geometry:1,texture:1,material:0,clay:0});
  assert.equal(stage.dispose(),undefined,'an already retired snapshot cannot invalidate programs twice');
  release();release();
  assert.deepEqual(counts,{geometry:1,texture:1,material:1,clay:1});
});
