import test from 'node:test';
import assert from 'node:assert/strict';
import {Box3} from '../web/vendor/three.module.js';
import {generateDense} from '../web/dense.js';
import {pack,unpack} from '../web/wire.js';

const seed=1731,adultStart=284;
const plant=(phase,opts={})=>generateDense({seed,growth:phase/100,adultStart,...opts});
const juveniles=r=>r.ecology.roots.filter(q=>q.kind==='Chồi kế sinh');

test('Bích Tuyền preserves original morphology until the immutable adult epoch',()=>{
  for(const phase of [15,95,132,adultStart]){
    const old=plant(phase,{adultStart:undefined}),on=plant(phase);
    assert.equal(old.stats.editSignature,on.stats.editSignature);
    assert.equal(old.stats.volume,on.stats.volume);
    assert.equal(on.stats.adultOrgans,0);
  }
  const scar={x:.9297112786,y:.5866587004,z:-.8897452327,r:.35,at:95};
  const opts={edits:[scar],extractDetached:true};
  const cut=plant(95,opts),saved=plant(95,{...opts,adultStart:undefined});
  assert.equal(cut.stats.editSignature,saved.stats.editSignature);
  assert.equal(cut.detached[0].key,saved.detached[0].key);
  assert.deepEqual(cut.fragmentGround,saved.fragmentGround);
  assert.deepEqual(cut.detached[0].object.children[0].geometry.attributes.position.array,
    saved.detached[0].object.children[0].geometry.attributes.position.array);
});

test('Bích Tuyền keeps producing anchored cohorts without an age or size ceiling',()=>{
  const early=plant(331),young=plant(800),grown=plant(2400),old=plant(50000),far=plant(1000001);
  const family=[early,young,grown,old,far];
  let cohort=-1;
  for(const r of family){
    assert.equal(r.stats.evolutionIndefinite,true);
    assert.equal(r.stats.adultEligible,true);
    assert.ok(r.stats.adultCohort>cohort);
    cohort=r.stats.adultCohort;
    assert.ok(r.stats.adultOrgans>0&&r.stats.adultOrgans<=32);
    assert.ok(r.stats.coverTriangles<120000,'mesh population must remain bounded');
    assert.equal(r.stats.volume,early.stats.volume);
    for(const p of juveniles(r))assert.ok(r.sample(p.x,p.attachY,p.z).solid,'every new tissue axis is fed by real host contact');
  }
  assert.equal(new Set(family.map(r=>r.stats.editSignature)).size,family.length);
  assert.ok(new Box3().setFromObject(far.object).max.y>new Box3().setFromObject(early.object).max.y);
  assert.equal(plant(50000).stats.editSignature,old.stats.editSignature);
  const raw=50000.33,preview=plant(95,{previewPhase:raw});
  assert.equal(preview.stats.previewPhase,raw);
  assert.equal(preview.stats.phase,50000);
  assert.notEqual(preview.stats.editSignature,old.stats.editSignature);
  const {payload,transfers}=pack(preview);
  assert.equal(unpack(structuredClone(payload,{transfer:transfers})).stats.evolutionIndefinite,true);
});

test('Bích Tuyền loses indefinite growth when the last viable support is removed',()=>{
  const cut={x:0,y:.5,z:0,r:4,at:450};
  const at=phase=>plant(phase,{edits:[cut]});
  assert.ok(at(449).stats.adultOrgans>0);
  const dead=at(450),later=at(50000);
  assert.equal(dead.stats.adultEligible,false);
  assert.equal(dead.stats.evolutionIndefinite,undefined);
  assert.equal(later.stats.adultOrgans,0);
  assert.equal(later.stats.volume,0);
  assert.equal(dead.stats.editSignature,later.stats.editSignature);
});

test('Bích Tuyền local root loss cannot re-create a fed cohort at the missing anchor',()=>{
  const t=450,keep=plant(t),parent=juveniles(keep).find(q=>q.kind==='Chồi kế sinh');
  assert.ok(parent);
  const cut={x:parent.x,y:parent.attachY,z:parent.z,r:.24,at:t};
  const after=plant(640,{edits:[cut]});
  assert.ok(!after.sample(cut.x,cut.y,cut.z).solid);
  assert.equal(after.stats.evolutionIndefinite,true,'unaffected viable neighbours still grow');
  assert.ok(juveniles(after).every(q=>q.id!==parent.id||q.attachY!==parent.attachY));
  assert.equal(plant(t-1,{edits:[cut]}).stats.editSignature,plant(t-1).stats.editSignature);
});

test('A supported future Bích Tuyền reserve opens the adult clock before its first roots mature',()=>{
  for(const seed of [1731,9109,32129]){
    const young=generateDense({seed,growth:.15});
    assert.equal(young.stats.adultEligible,true,`young seed ${seed} has fed reserve seats later`);
    assert.equal(young.stats.evolutionIndefinite,undefined,'open clock needs its proven latch');
    const adultStart=young.stats.evolutionEnd;
    const latched=generateDense({seed,growth:.15,adultStart});
    assert.equal(latched.stats.evolutionIndefinite,true,'second probe confirms a real future');
    assert.equal(latched.stats.editSignature,young.stats.editSignature,'latching changes no past shape');
    assert.equal(latched.stats.adultOrgans,0,'foreseen sites never sprout early');
    const boundary=generateDense({seed,growth:adultStart/100,adultStart});
    assert.equal(boundary.stats.adultOrgans,0);
    assert.ok(generateDense({seed,growth:adultStart/100+1,adultStart}).stats.adultOrgans>0);
  }
});

test('Rock remnants without a reachable wet refuge do not open a Bích Tuyền adult clock',()=>{
  const edits=[{x:0,y:.5,z:0,r:1.9,at:15}];
  const settings={seed:1731,adultStart:284,edits};
  const early=generateDense({...settings,growth:.15});
  const late=generateDense({...settings,growth:800});
  assert.ok(early.stats.volume>0,'the geometry still contains real rock');
  assert.equal(early.stats.adultEligible,false);
  assert.equal(early.stats.evolutionIndefinite,undefined);
  assert.equal(late.stats.adultOrgans,0);
  assert.equal(late.stats.editSignature,early.stats.editSignature);
});
