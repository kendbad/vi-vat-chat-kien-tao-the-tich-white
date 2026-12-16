import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import {Raycaster,Vector3,MeshStandardMaterial} from '../web/vendor/three.module.js';
import {generate} from '../web/generate.js';

const entry=new URL('../web/tissue-touch.js',import.meta.url);
const get=async()=>{
  assert.ok(existsSync(entry),'retained organic pieces need a real local deformation API');
  return (await import(entry.href)).beginTissueTouch;
};
const pos=m=>m.geometry.attributes.position;
const norm=m=>m.geometry.attributes.normal;
function checksumRoles(o){return o.children.map(m=>[m,m.position.clone(),pos(m).array.slice(),norm(m).array.slice()]);}
function actualHit(group,mesh){
  const g=mesh.geometry,I=g.index.array,P=pos(mesh);
  for(let i=Math.floor(I.length/9)*3;i<I.length;i+=3){
    const a=new Vector3().fromBufferAttribute(P,I[i]),b=new Vector3().fromBufferAttribute(P,I[i+1]),c=new Vector3().fromBufferAttribute(P,I[i+2]);
    const point=a.clone().add(b).add(c).divideScalar(3),n=b.sub(a).cross(c.sub(a)).normalize();
    if(n.lengthSq()<.1)continue;
    const hit=new Raycaster(point.clone().addScaledVector(n,1e-4),n.clone().negate()).intersectObjects(group.children)[0];
    if(hit?.object===mesh)return hit;
  }
  assert.fail('Could not acquire first-visible sample in '+mesh.name);
}
const delta=new Vector3(.81,-.644,-.7);
const cases=[['tree',1,'leaf'],['plant',2,'flower'],['fantasy',1,'fin'],['dense',2,'fern']];
for(const [id,index,kind] of cases)test(id+' first-visible '+kind+' bends locally, then restores exactly',async()=>{
  const begin=await get(),r=generate(id,{seed:1731,growth:.95,edits:[]}),m=r.object.children[index];
  const before=checksumRoles(r.object),g=m.geometry,baseBounds=g.boundingSphere.clone(),hit=actualHit(r.object,m);
  const t=begin(id,hit);
  assert.ok(t&&t.kind===kind);
  assert.ok(t.vertices<14000&&t.vertices>3);
  const deltaWorld=delta.clone().multiplyScalar(t.reach*.35);
  assert.equal(t.move(deltaWorld),true);
  assert.equal(t.move(deltaWorld.clone()),false,'unchanged absolute drag does not upload again');
  assert.equal(t.move(deltaWorld.clone().multiplyScalar(1800)),true,'large drag is bounded and still produces finite normals');
  assert.ok(norm(m).array.every(Number.isFinite));
  let changed=0,changedNormal=0;
  for(const [b,origin,p,n] of before){
    assert.ok(b.position.equals(origin),'no whole specimen/mesh movement');
    for(let i=0;i<p.length;i++){
      if(pos(b).array[i]!==p[i]){
        assert.equal(b,m,'cannot bend other tissues or underlying rock');
        if(id!=='dense')assert.equal(g.attributes.bud.getX(Math.floor(i/3)),t.owner);
        changed++;
      }
      if(norm(b).array[i]!==n[i]){
        assert.equal(b,m);
        changedNormal++;
      }
    }
  }
  assert.ok(changed>5&&changed<pos(m).count*3*.25);
  assert.ok(changedNormal>3);
  assert.ok(t.restore());
  assert.equal(t.restore(),false);
  assert.equal(t.move(deltaWorld),false);
  for(const [b,,p,n] of before){
    assert.deepEqual(pos(b).array,p);
    assert.deepEqual(norm(b).array,n);
  }
  assert.ok(g.boundingSphere.center.equals(baseBounds.center));
  assert.equal(g.boundingSphere.radius,baseBounds.radius);
});
test('Lithic substrate and mature trunk resist touch instead of moving the specimen',async()=>{
  const begin=await get();
  for(const id of ['cliff','mineral','dense','tree']){
    const q=generate(id,{seed:1731,growth:.95,edits:[]});
    const model=q.object,mesh=model.children[0],before=pos(mesh).array.slice();
    let hit;
    if(id==='tree'){
      const a=new Vector3(30,10,.5),d=new Vector3(0,10,.5).sub(a).normalize();
      hit=new Raycaster(a,d).intersectObjects(model.children).find(h=>h.object===mesh&&h.point.y<20);
      assert.ok(hit);
    }else hit=actualHit(model,mesh);
    const t=begin(id,hit);
    if(t){
      assert.equal(t.kind,'rigid');
      assert.equal(t.move(delta),false);
      t.restore();
    }
    assert.deepEqual(pos(mesh).array,before);
  }
});

test('Neutral/density material swaps preserve true layer identities and never bend the trunk or limestone',async()=>{
  const begin=await get();
  for(const [id,i,kind] of [['tree',1,'leaf'],['dense',2,'fern']]){
    const r=generate(id,{seed:1731,growth:.95,edits:[]});
    const m=r.object.children[i],solid=r.object.children[0];
    const a=actualHit(r.object,m),immutable=pos(solid).array.slice();
    const solidHit={...a,object:solid};
    m.material=new MeshStandardMaterial();
    solid.material=new MeshStandardMaterial();
    const t=begin(id,a);
    assert.equal(t.kind,kind);
    assert.equal(begin(id,solidHit)?.kind??'none',id==='tree'?'rigid':'none');
    assert.ok(t.move(new Vector3(.17,.26,-.37).multiplyScalar(t.reach)));
    assert.ok(t.restore());
    assert.deepEqual(pos(solid).array,immutable);
  }
});
