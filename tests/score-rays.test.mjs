import test from 'node:test';
import assert from 'node:assert/strict';
import {BackSide,DoubleSide,Float16BufferAttribute,Float32BufferAttribute,Group,Mesh,MeshBasicMaterial,OrthographicCamera,PerspectiveCamera,Raycaster,Vector2} from '../web/vendor/three.module.js';
import * as subject from '../web/score-rays.js';

const rect={left:13,top:19,width:390,height:844},center=[208,441];
function camera(projection='perspective'){
  const c=projection==='orthographic'?new OrthographicCamera(-1.5,1.5,3.25,-3.25,.6,50):new PerspectiveCamera(48,rect.width/rect.height,.6,50);
  c.position.z=5;c.updateMatrixWorld();return c;
}
function shoot(c,p,r=new Raycaster()){
  r.setFromCamera(new Vector2((p[0]-rect.left)/rect.width*2-1,1-(p[1]-rect.top)/rect.height*2),c);return r;
}
function makeGeo(points,indices){
  const g=new Mesh().geometry;
  g.setAttribute('position',new Float32BufferAttribute(points.flat(),3));
  g.setAttribute('uv',new Float32BufferAttribute(points.flatMap((_,i)=>[i/10,i/10+.2]),2));
  g.setAttribute('uv1',new Float32BufferAttribute(points.flatMap((_,i)=>[i/20,i/20+.1]),2));
  g.setAttribute('bud',new Float32BufferAttribute(points.map((_,i)=>751+i),1));
  if(indices) g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
function face(z=0,x=0,w=1){return [[x-w,-1,z],[x+w,-1,z],[x,1,z]];}
function mesh(z=0,x=0,material=new MeshBasicMaterial(),indexed=true){
  const points=[...face(z,x+30),...face(z,x),...face(z,x-30)];
  return new Mesh(makeGeo(points,indexed?[0,1,2,3,4,5,6,7,8]:null),material);
}
function prepare(c,roots,radius=35){
  for(const root of roots) root.updateMatrixWorld(true);
  assert.equal(typeof subject.prepareScoreRays,'function','expected exact ROI accelerator');
  return subject.prepareScoreRays(c,rect,center,roots,radius);
}
const nearest=(obj,ray)=>ray.intersectObject(obj,true).find(h=>{
  for(let q=h.object;q;q=q.parent) if(!q.visible)return false;
  return true;
})??null;
function check(cache,c,roots,p,r=shoot(c,p)){
  const expected=roots.map(o=>nearest(o,r)),got=cache.hits(r,p);
  assert.ok(Array.isArray(got),'cached screen sample must not fall back');
  assert.deepEqual(got,expected,'preserves every stock hit field and original object by identity');
  for(let i=0;i<got.length;i++) if(got[i]) assert.equal(got[i].object,expected[i].object);
  return got;
}

test('ROI matches stock indexed and non-indexed transformed surface and returns original face, UV, normal and bud',()=>{
  for(const projection of ['perspective','orthographic']){
    const c=camera(projection),group=new Group(),a=mesh(),b=mesh(-.15,0,new MeshBasicMaterial({side:DoubleSide}),false);
    group.position.x=.04;group.rotation.z=.07;group.scale.set(.85,1.1,1.4);group.add(a,b);
    const cache=prepare(c,[group],40);
    assert.equal(cache.triangles,6);
    assert.equal(cache.candidates,2,'discard only certainly irrelevant source triangles');
    const [hit]=check(cache,c,[group],center);
    assert.equal(hit.faceIndex,1);
    assert.equal(hit.object.geometry.getAttribute('bud').getX(hit.face.a),754);
    for(let y=-36;y<=36;y+=9)for(let x=-36;x<=36;x+=9) check(cache,c,[group],[center[0]+x,center[1]+y]);
  }
});

test('real mesh/loose nearest order, hidden ancestors, BackSide group and raycaster near/far/layers are unchanged',()=>{
  const c=camera(),model=new Group(),loose=new Group();
  const m=mesh(0),looseA=mesh(0),hidden=new Group(),tooNear=mesh(2),deep=mesh(-.5);
  hidden.add(tooNear);hidden.visible=false;
  model.add(m,hidden,deep);loose.add(looseA);
  const geom=makeGeo([...face(1,20),...face(1),...face(1)], [0,1,2,3,4,5,6,7,8]);
  geom.addGroup(0,3,0);geom.addGroup(3,3,1);geom.addGroup(6,3,0);geom.setDrawRange(1,8);
  const groups=new Mesh(geom,[new MeshBasicMaterial({side:DoubleSide}),new MeshBasicMaterial({side:BackSide})]);
  groups.layers.set(3);model.add(groups);
  const cache=prepare(c,[model,loose]),r=shoot(c,center);
  const hit=check(cache,c,[model,loose],center,r);
  assert.equal(hit[0].object,m);
  assert.equal(cache.hit(r,center).object,looseA,'the display occluder wins exact ties');
  r.layers.enable(3);
  const [layer]=check(cache,c,[model,loose],center,r);
  assert.equal(layer.object,groups);assert.equal(layer.face.materialIndex,0);assert.equal(layer.faceIndex,2);
  r.near=4.95;r.far=5.2;assert.equal(check(cache,c,[model,loose],center,r)[0].object,m);
  r.near=5.05;r.far=6;assert.equal(check(cache,c,[model,loose],center,r)[0].object,deep);
});

test('a large triangle crossing the viewport cone/eye is not discarded for having no projected point in the ROI',()=>{
  const c=camera(),g=makeGeo([[-.8,-.8,3.8],[.8,-.8,3.8],[0,.7,5.2]],null);
  const o=new Mesh(g,new MeshBasicMaterial({side:DoubleSide}));
  const cache=prepare(c,[o],7);
  assert.ok(check(cache,c,[o],center)[0]);
  assert.equal(cache.candidates,1);
});

test('true misses inside the band, fallback outside it or for an unpaired camera ray',()=>{
  const c=camera(),o=mesh(0,1.8),cache=prepare(c,[o],9);
  assert.equal(cache.hit(shoot(c,center),center),null);
  const p=[center[0]+9.01,center[1]];
  assert.equal(cache.hits(shoot(c,p),p),undefined);
  assert.equal(cache.hits(shoot(c,p),center),undefined);
});

test('stale model, viewport, material, layers or unsupported raycast falls back, never an omitted occluder',()=>{
  const c=camera(),root=new Group(),o=mesh();root.add(o);
  let cache=prepare(c,[root]);
  assert.equal(cache.hits(shoot(c,center),center,{...rect,width:rect.width+1}),undefined);
  root.add(mesh(1.5));assert.equal(cache.hits(shoot(c,center),center),undefined);
  cache=prepare(c,[root]);o.position.x=1;root.updateMatrixWorld();
  assert.equal(cache.hits(shoot(c,center),center),undefined);
  cache=prepare(c,[root]);o.geometry.attributes.position.needsUpdate=true;
  assert.equal(cache.hits(shoot(c,center),center),undefined);
  cache=prepare(c,[root]);c.position.z+=1;c.updateMatrixWorld();
  assert.equal(cache.hits(shoot(c,center),center),undefined);
  cache=prepare(c,[root]);o.material=new MeshBasicMaterial();
  assert.equal(cache.hits(shoot(c,center),center),undefined);
  o.raycast=()=>{};assert.equal(prepare(c,[root]),undefined);
});

test('cached ray witnesses never mutate original geometry, numeric counts or stage',()=>{
  const c=camera(),root=new Group(),a=mesh();root.add(a);
  assert.equal(a.geometry.boundingSphere,null);
  const save=a.geometry.index.array.slice(),cache=prepare(c,[root]);
  assert.equal(cache.hit(shoot(c,center),center).object,a);
  assert.equal(a.geometry.boundingSphere,null);
  assert.deepEqual(a.geometry.index.array,save);
  assert.equal(root.children.length,1);
});

test('half-float native attributes are projected as decoded coordinates without losing the real hit',()=>{
  const c=camera(),g=makeGeo(face(0),[0,1,2]),a=new Float16BufferAttribute(new Uint16Array(9),3);
  for(const [i,v] of face(0).entries())a.setXYZ(i,...v);
  g.setAttribute('position',a);
  const o=new Mesh(g,new MeshBasicMaterial());
  const cache=prepare(c,[o]);
  assert.equal(check(cache,c,[o],center)[0].object,o);
});

test('production portrait rays preserve first-visible tissue, bud, and genuine detached occluders across all four living specimens',async()=>{
  const {readFileSync}=await import('node:fs');
  const {generate}=await import('../web/generate.js');
  const {compose}=await import('../web/studio.js');
  const fixture=JSON.parse(readFileSync(new URL('./fixtures/truc-lien-6787.json',import.meta.url),'utf8'));
  const cut=fixture.find(f=>f.role==='terminal'&&f.edit.at===62).edit;
  const entries=[['tree',1731,[]],['plant',6787,[cut]],['fantasy',1731,[]],['dense',1731,[]]];
  const Vec=(await import('../web/vendor/three.module.js')).Vector3;
  for(const [id,seed,edits] of entries){
    const r=generate(id,{seed,growth:.95,treeBehavior:'original',edits,extractDetached:true});
    const stage=compose(r,id,rect.width/rect.height);
    stage.scene.updateMatrixWorld(true);
    const roots=[stage.model,stage.fragments.layer];
    let visible=0,loose=0;
    for(let k=0;k<roots.length;k++){
      let trueStart=null;
      roots[k].traverseVisible(o=>{
        const p=o.geometry?.attributes.position;
        if(!p||trueStart)return;
        for(let i=0;i<p.count;i+=Math.max(1,Math.floor(p.count/12))){
          const v=new Vec().fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld).project(stage.camera);
          const xy=[rect.left+(v.x+1)*rect.width*.5,rect.top+(1-v.y)*rect.height*.5];
          if(nearest(roots[k],shoot(stage.camera,xy))){trueStart=xy;break;}
        }
      });
      if(!trueStart)continue;
      const cache=subject.prepareScoreRays(stage.camera,rect,trueStart,roots,24);
      assert.ok(cache?.candidates>0);
      assert.ok(cache.candidates<cache.triangles,'removes unrelated real triangles');
      for(const dx of [-7,-3.75,-.2,0,1.6,3.2,6.4]){
        const [a,b]=check(cache,stage.camera,roots,[trueStart[0]+dx,trueStart[1]]);
        if(a)visible++;if(b)loose++;
      }
    }
    assert.ok(visible>0,id+' has true authored visible material');
    if(id==='plant')assert.ok(loose>0,'uses its actually harvested loose geometry');
    stage.dispose();
  }
});
