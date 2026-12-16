import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Box3,Raycaster,Vector3 } from '../web/vendor/three.module.js';
import { makeForm } from '../web/forms.js';
import { growMatter,axisKey,organKey } from '../web/living-growth.js';
import { hitEdit } from '../web/edits.js';

function opts(id,t,{seed=1731,start=122,edits=[],preview}={}){
  return {seed,growth:t/100,...(start===null?{}:{adultStart:start}),edits,
    ...(preview===undefined?{}:{previewPhase:preview}),...(id==='tree'?{treeBehavior:'original'}:{})};
}
function view(id,t,q){return makeForm(id,opts(id,t,q));}
function hash(r){
  const h=createHash('sha256');
  for(const m of r.object.children){
    h.update(m.geometry.index.array);
    for(const a of Object.values(m.geometry.attributes))h.update(a.array);
  }
  return h.digest('hex');
}
const triangles=r=>r.object.children.reduce((s,m)=>s+(m.geometry.index?.count??0)/3,0);
const keys=r=>new Set(r.object.children.slice(1).flatMap(m=>Array.from(m.geometry.attributes.bud.array)));
function rayCut(id,raw,m,q,i){
  const a=growMatter(id,q).base,p=a.p[i],radius=new Box3().setFromObject(m.object).getSize(new Vector3()).length()*.5;
  for(let j=0;j<32;j++){
    const d=new Vector3(Math.cos(j*.196),.013,Math.sin(j*.196)).normalize();
    const eye=p.clone().addScaledVector(d,id==='tree'?70:id==='plant'?.18:2);
    const hit=new Raycaster(eye,d.clone().negate()).intersectObjects(m.object.children)[0];
    const e=hitEdit(id,'surface',hit,radius,raw/100);
    if(e?.bud===axisKey(a,i))return e;
  }
  return null;
}
for(const id of ['tree','plant','fantasy'])test(id+' adult continuation is distinct, repeatable, exact before its immutable epoch',()=>{
  const before=view(id,95,{start:null}),full=view(id,122,{start:null});
  assert.equal(hash(view(id,95)),hash(before));
  assert.equal(hash(view(id,122)),hash(full));
  assert.equal(full.stats.adultEligible,true);
  const grown=view(id,1_024),late=view(id,1_024,{preview:1024.5}),far=view(id,110_024);
  assert.equal(grown.stats.evolutionIndefinite,true);
  assert.equal(grown.stats.adultStart,122);
  assert.notEqual(hash(grown),hash(full),'active age changes actual solid geometry');
  assert.notEqual(hash(grown),hash(late),'fractional later age genuinely grows');
  assert.notEqual(hash(grown),hash(far),'far age never reaches an artificial final pose');
  assert.equal(hash(grown),hash(view(id,1_024)),'direct jump = repeated replay');
  assert.ok(triangles(grown)<triangles(full)*1.65,'bounded adult cohorts');
  assert.ok(triangles(far)<triangles(full)*1.65,'work is not linear in age');
  assert.ok(far.stats.volume>0);
});
test('Trúc Liên truly makes and retires distinct adult flowering cohorts, not the old clipped bông',()=>{
  const seed=6787,start=122;
  const original=JSON.parse(readFileSync(new URL('./fixtures/truc-lien-6787.json',import.meta.url)))[0].edit;
  const edits=[original],prior=view('plant',88,{seed,start:null,edits}),legacy=view('plant',88,{seed,start,edits});
  assert.equal(hash(prior),hash(legacy));assert.ok(!keys(legacy).has(original.bud));
  const tested=[],priorKeys=keys(view('plant',122,{seed,start,edits}));
  for(let t=150;t<280;t+=7){
    const r=view('plant',t,{seed,start,edits});
    assert.equal(r.stats.editsApplied,1);
    assert.ok(!keys(r).has(original.bud));
    if(r.stats.adultBlooms)tested.push({phase:t,new:[...keys(r)].filter(k=>!priorKeys.has(k))});
  }
  assert.ok(tested.length>=3);
  assert.ok(new Set(tested.flatMap(q=>q.new)).size>=3,'genuine separately authored cohort identifiers');
  assert.notDeepEqual(tested[0].new,tested.at(-1).new);
});
test('Rootless mature Trúc Liên stops new growth; the actual action and pre-cut living phase remain replayable',()=>{
  const id='plant',start=122,raw=168,q=opts(id,raw,{start});
  const existing=makeForm(id,q),cut=rayCut(id,raw,existing,q,1);
  assert.ok(cut,'real basal first-hit ray');
  const earlier=view(id,raw-1,{start,edits:[cut]}),a=view(id,raw,{start,edits:[cut]}),dead=view(id,240,{start,edits:[cut]});
  assert.equal(a.stats.editsApplied,1);
  assert.equal(a.stats.adultHaltedAt,raw);
  assert.equal(dead.stats.evolutionIndefinite??false,false);
  assert.equal(earlier.stats.editsApplied,0);
  assert.equal(hash(earlier),hash(view(id,raw-1,{start})));
  assert.equal(hash(dead),hash(view(id,540,{start,edits:[cut]})));
});
test('Vân San Hô grows new late filter fins on its own calcified host, not woody limbs',()=>{
  const id='fantasy',old=keys(view(id,122)),newFins=new Set();
  for(let t=130;t<210;t+=9){
    const r=view(id,t);
    assert.ok(r.stats.evolutionIndefinite);
    if(r.stats.adultFins)for(const x of keys(r))if(!old.has(x))newFins.add(x);
  }
  assert.ok(newFins.size>=4);
  const w=growMatter(id,opts(id,170));
  assert.equal(w.base.tag,'keel');assert.ok(!w.base.children.some(x=>x.tag==='trunk'||x.tag==='bough'));
});

test('Cut a new mature lứa hoa visibly, then retain its exact discarded tissue and calendar',()=>{
  const id='plant',seed=1731,raw=145,start=122,q=opts(id,raw,{start,seed});
  const w=growMatter(id,q),before=makeForm(id,q),body=w.base.children.find(c=>c.organs.some(o=>o.adultCohort));
  const newKey=organKey(body,body.organs.find(o=>o.adultCohort));
  const mesh=before.object.getObjectByName('Cánh hoa · nhị'),g=mesh.geometry;
  const I=g.index.array,P=g.attributes.position,K=g.attributes.bud;
  const radius=new Box3().setFromObject(before.object).getSize(new Vector3()).length()*.5;
  let cut;
  for(let j=0;j<I.length&&!cut;j+=3){
    if(K.getX(I[j])!==newKey||K.getX(I[j+1])!==newKey||K.getX(I[j+2])!==newKey)continue;
    const a=new Vector3().fromBufferAttribute(P,I[j]),b=new Vector3().fromBufferAttribute(P,I[j+1]),c=new Vector3().fromBufferAttribute(P,I[j+2]);
    const mid=a.clone().add(b).add(c).divideScalar(3),n=b.sub(a).cross(c.sub(a)).normalize();
    const hit=new Raycaster(mid.clone().addScaledVector(n,.015),n.clone().negate()).intersectObjects(before.object.children)[0];
    const e=hitEdit(id,'surface',hit,radius,raw/100);
    if(e?.bud===newKey)cut=e;
  }
  assert.ok(cut,'start with genuine first-visible cut on late model tissue');
  const after=makeForm(id,{...q,edits:[cut],extractDetached:true});
  assert.equal(after.stats.editsApplied,1);
  assert.equal(after.stats.adultStart,start);
  assert.ok(!keys(after).has(newKey));
  assert.equal(after.detached?.length,1);
  const detachedHash=r=>hash({object:r.detached[0].object});
  const later=makeForm(id,{...q,growth:2.45,edits:[cut],extractDetached:true});
  assert.equal(later.detached?.length,1);
  assert.equal(detachedHash(after),detachedHash(later));
  assert.ok(!keys(later).has(newKey),'removed flower not resurrected as a future cohort');
  assert.ok(later.stats.evolutionIndefinite);
  assert.equal(hash(view(id,raw-1,{start,seed,edits:[cut]})),hash(view(id,raw-1,{start,seed})));
});
test('Mature branches remain distinct wood when their leaf generation rolls',()=>{
  const gene=q=>growMatter('tree',opts('tree',q,{start:122}));
  const inspect=w=>w.base.children.flatMap(a=>a.children).filter(a=>a.adultCohort==='wood');
  const a=inspect(gene(166)),b=inspect(gene(263)),c=inspect(gene(100_000));
  assert.equal(a.length,4);
  assert.deepEqual(a.map(o=>o.seed),b.map(o=>o.seed));
  assert.deepEqual(b.map(o=>o.seed),c.map(o=>o.seed));
  const length=x=>x.p[0].distanceTo(x.p[x.last]);
  for(let i=0;i<a.length;i++){
    assert.ok(length(a[i])<length(b[i])&&length(b[i])<length(c[i]));
  }
});
