import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {makeForm} from '../web/forms.js';
import {growMatter,organKey} from '../web/living-growth.js';
import {hitEdit} from '../web/edits.js';
import {Box3,Raycaster,Vector3} from '../web/vendor/three.module.js';

const seed=1731,adultStart=122,stop=189;
const opts=(id,t,more={})=>({seed,growth:Math.floor(t)/100,previewPhase:t,adultStart,...(id==='tree'?{treeBehavior:'original'}:{}),...more});
function signature(q){
  const h=createHash('sha256');
  const witness=(o,key)=>o.traverse(m=>{
    if(!m.geometry)return;h.update(key);h.update(m.name);
    if(m.geometry.index)h.update(m.geometry.index.array);
    for(const k of Object.keys(m.geometry.attributes).sort())h.update(m.geometry.attributes[k].array);
  });
  witness(q.object,'body');witness(q.structure,'structure');
  for(const p of q.detached??[])witness(p.object,p.key);
  return h.digest('hex');
}

for(const id of ['tree','plant','fantasy'])test(id+' cap freezes only archived adult continuation, not earlier frames',()=>{
  for(const t of [48,121.5,137.25,stop]){
    const legacy=makeForm(id,opts(id,t)),
      migrated=makeForm(id,opts(id,t,{finiteAdultEnd:stop}));
    assert.equal(signature(legacy),signature(migrated));
    assert.equal(migrated.stats.evolutionIndefinite??false,false,'history migration cannot still advertise an unbounded future');
    assert.equal(migrated.stats.evolutionEnd,stop);
  }
  const end=signature(makeForm(id,opts(id,stop,{finiteAdultEnd:stop})));
  const far=makeForm(id,opts(id,8700.25,{finiteAdultEnd:stop}));
  assert.equal(signature(far),end,'no continuing automatic adult material beyond the stored finite viewpoint');
  assert.equal(far.stats.pendingMorphology,false);
});
const fixture=JSON.parse(readFileSync(new URL('./fixtures/truc-lien-6787.json',import.meta.url)));
test('Ordinary finite eligible Trúc Liên still recovers after a real earlier flower cut',()=>{
  const p=fixture.find(x=>x.role==='terminal'&&x.edit.at===62).edit;
  const id='plant',q={seed:6787,growth:.62,edits:[p]};
  const a=makeForm(id,q),b=makeForm(id,{...q,growth:1.08}),end=makeForm(id,{...q,growth:4});
  assert.equal(a.stats.evolutionIndefinite??false,false);
  assert.equal(a.stats.evolutionEnd,122);
  assert.equal(b.stats.renewalBlooms,1);
  assert.equal(end.stats.renewalBlooms,1);
});
test('A genuinely new viable cut on a capped historical plant can still grow a finite wound/bloom tail',()=>{
  const id='plant',t=189,base=opts(id,t,{finiteAdultEnd:stop});
  const old=makeForm(id,base),node=growMatter(id,base).base;
  const target=organKey(node,node.organs.find(o=>o.type==='bloom'&&o.i===node.last));
  const radius=new Box3().setFromObject(old.object).getSize(new Vector3()).length()*.5;
  const mesh=old.object.getObjectByName('Cánh hoa · nhị'),g=mesh.geometry,P=g.attributes.position,K=g.attributes.bud,I=g.index.array;
  let cut;
  for(let i=0;i<I.length&&!cut;i+=3){
    if(K.getX(I[i])!==target)continue;
    const a=new Vector3().fromBufferAttribute(P,I[i]),b=new Vector3().fromBufferAttribute(P,I[i+1]),c=new Vector3().fromBufferAttribute(P,I[i+2]);
    const p=a.clone().add(b).add(c).divideScalar(3),n=b.sub(a).cross(c.sub(a)).normalize();
    const hit=new Raycaster(p.clone().addScaledVector(n,.001),n.clone().negate()).intersectObjects(old.object.children)[0];
    const e=hitEdit(id,'surface',hit,radius,t/100);
    if(e?.bud===target)cut=e;
  }
  assert.ok(cut,'first-visible and real stem terminal cut');
  const q={...base,edits:[cut],extractDetached:true},current=makeForm(id,q);
  assert.equal(current.stats.editsApplied,1);
  assert.equal(current.detached?.length,1);
  assert.ok(current.stats.evolutionEnd>stop);
  assert.equal(current.stats.evolutionIndefinite??false,false);
  const end=current.stats.evolutionEnd,a=makeForm(id,{...q,growth:end/100,previewPhase:end});
  const b=makeForm(id,{...q,growth:4,previewPhase:400});
  assert.ok(a.stats.renewalBlooms);
  assert.equal(signature(a),signature(b),'only real finite wound/flower continuation after capped age');
});
