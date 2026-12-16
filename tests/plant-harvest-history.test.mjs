import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {Box3,Raycaster,Vector3} from '../web/vendor/three.module.js';
import {makeForm} from '../web/forms.js';
import {growMatter} from '../web/living-growth.js';
import {hitEdit} from '../web/edits.js';

const seed=76157,stamp=122;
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
test('Trúc Liên seed76157 harvest 17+ is applied, falls, rewinds and remains the exact selected tissue',()=>{
  const id='plant',edits=actualLeaves(id,options(stamp),18);
  const prior=makeForm(id,options(stamp,edits.slice(0,16),{extractDetached:true}));
  const next=makeForm(id,options(stamp,edits,{extractDetached:true}));
  assert.equal(prior.stats.editsApplied,16);
  assert.equal(next.stats.editsApplied,18,'plant biology may not silently truncate journal to 16');
  assert.equal(next.detached.length,18);
  assert.equal(next.detached[16].editIndex,16);
  assert.equal(next.detached[17].editIndex,17);
  assert.equal(hash(next.detached[0].object),hash(prior.detached[0].object),'appending a cut must not retarget previous pieces');
  assert.notEqual(hash(prior.object),hash(next.object));
  const before=makeForm(id,options(stamp,edits,{previewPhase:stamp-.1,extractDetached:true}));
  assert.equal(before.stats.editsApplied,0);
  assert.equal(before.detached.length,0);
  assert.equal(hash(before.object),hash(makeForm(id,options(stamp,[],{previewPhase:stamp-.1})).object));
  assert.equal(hash(next.object),hash(makeForm(id,options(stamp,edits)).object),'extracting physical pieces is optional presentation');
});
test('Other living families now retain their accepted edits too',()=>{
  const id='fantasy',edits=actualLeaves(id,options(100),18);
  const graph=growMatter(id,options(100,edits,{planningEvolution:true}));
  assert.equal(graph.chronology.length,18);
});
