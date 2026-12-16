import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {Box3,Raycaster,Vector3} from '../web/vendor/three.module.js';
import {makeForm} from '../web/forms.js';
import {growMatter} from '../web/living-growth.js';
import {hitEdit} from '../web/edits.js';

const seed=1731,stamp=100;
const options=(raw,edits=[],more={})=>({seed,growth:raw/100,edits,...more});
function hash(body){
  const out=createHash('sha256');
  for(const o of body.children){out.update(o.geometry.attributes.position.array);out.update(o.geometry.index.array);}
  return out.digest('hex');
}
function actualLeaves(id,q,n){
  const r=makeForm(id,q),seen=new Set(),edits=[];
  const radius=new Box3().setFromObject(r.object).getSize(new Vector3()).length()*.5;
  outer:for(const m of r.object.children.slice(1)){
    const g=m.geometry,I=g.index.array,P=g.attributes.position,K=g.attributes.bud;
    for(let j=0;j<I.length;j+=3){
      const bud=K.getX(I[j]);if(seen.has(bud))continue;
      const a=new Vector3().fromBufferAttribute(P,I[j]),b=new Vector3().fromBufferAttribute(P,I[j+1]),c=new Vector3().fromBufferAttribute(P,I[j+2]);
      const p=a.clone().add(b).add(c).divideScalar(3),normal=b.sub(a).cross(c.sub(a)).normalize();
      if(normal.lengthSq()<.1)continue;
      const hit=new Raycaster(p.clone().addScaledVector(normal,id==='plant'?.0006:.001),normal.clone().negate()).intersectObjects(r.object.children)[0];
      const e=hitEdit(id,'surface',hit,radius,q.growth);
      if(e?.bud!==bud)continue;
      seen.add(bud);edits.push(e);if(edits.length===n)break outer;
    }
  }
  assert.equal(edits.length,n,'actual distinct rendered leaves, no invented addresses');
  return edits;
}

for(const id of ['tree','fantasy'])test(id+' keeps beyond sixteen actual organ cuts and their physical fragments',()=>{
  const q={...options(stamp),...(id==='tree'?{treeBehavior:'original'}:{})};
  const picked=actualLeaves(id,q,35);
  const base=makeForm(id,{...q,edits:picked.slice(0,16),extractDetached:true});
  const followed=makeForm(id,{...q,edits:picked,extractDetached:true});
  assert.equal(base.stats.editsApplied,16);
  assert.equal(followed.stats.editsApplied,35,'preserved independent accepted dates must not truncate at 16');
  assert.equal(followed.detached.length,35);
  assert.equal(followed.detached.at(-1).editIndex,34);
  for(let i=0;i<16;i++){
    assert.equal(followed.detached[i].key,base.detached[i].key);
    assert.equal(hash(followed.detached[i].object),hash(base.detached[i].object));
  }
  assert.notEqual(hash(base.object),hash(followed.object));
  const rewind=makeForm(id,{...q,edits:picked,previewPhase:99.95,extractDetached:true});
  assert.equal(rewind.detached.length,0);
  assert.equal(rewind.stats.editsApplied,0);
  const rerender=makeForm(id,{...q,edits:picked,growth:140/100,extractDetached:true});
  assert.equal(rerender.detached.length,35);
  for(let i=0;i<35;i++)assert.equal(hash(followed.detached[i].object),hash(rerender.detached[i].object));
});
