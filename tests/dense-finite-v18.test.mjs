import assert from 'node:assert/strict';
import test from 'node:test';
import {generateDense} from '../web/dense.js';
const seed=1731,adultStart=284,finiteAdultEnd=600;
const exact=(phase,o={})=>generateDense({seed,adultStart,finiteAdultEnd,growth:phase/100,...o});

test('A bounded Bích Tuyền V18 legacy specimen matches true prior foliage until its saved mark',()=>{
  for(const n of [15,284,331,600]){
    const r=exact(n),legacy=exact(n,{finiteAdultEnd:undefined});
    assert.equal(r.stats.editSignature,legacy.stats.editSignature);
    assert.equal(r.stats.volume,legacy.stats.volume);
    assert.equal(r.stats.evolutionIndefinite,undefined);
    assert.equal(r.stats.evolutionEnd,600);
  }
  const a=exact(600),b=exact(800),c=exact(90000);
  assert.ok(a.stats.adultOrgans>0);
  assert.equal(b.stats.editSignature,a.stats.editSignature);
  assert.equal(c.stats.editSignature,a.stats.editSignature);
});

test('A genuinely late Bích Tuyền incision can change geology and heal finitely beyond the protected foliage epoch',()=>{
  const edits=[{x:.9297112786,y:.5866587004,z:-.8897452327,r:.35,at:750}];
  const before=exact(749,{edits}),fresh=exact(750,{edits,extractDetached:true}),late=exact(1400,{edits,extractDetached:true});
  assert.equal(before.stats.editSignature,exact(749).stats.editSignature);
  assert.ok(fresh.stats.editsApplied>0&&fresh.stats.volume<before.stats.volume);
  assert.ok(fresh.stats.evolutionEnd>750);
  assert.equal(fresh.stats.evolutionIndefinite,undefined);
  assert.equal(late.stats.volume,fresh.stats.volume);assert.ok(late.stats.recolonizedPores>fresh.stats.recolonizedPores);
  assert.equal(late.stats.editSignature,exact(2000,{edits}).stats.editSignature);
});

test('Real archived mature-only frond retains exact source fragment, absent on the finite default substrate',()=>{
  const edits=[{x:-.1874358057975769,y:1.0562567710876465,z:1.7024327516555786,r:.19,at:600}],extractDetached=true;
  const old=exact(600,{edits,extractDetached,finiteAdultEnd:undefined});
  const bounded=exact(600,{edits,extractDetached}),later=exact(1400,{edits,extractDetached});
  const quiet=exact(600,{edits,extractDetached,adultStart:undefined,finiteAdultEnd:undefined});
  assert.equal(quiet.stats.editsApplied,0);assert.equal(quiet.detached.length,0);
  assert.equal(old.stats.editsApplied,1);assert.equal(bounded.stats.editsApplied,1);
  const key='dense:1731:600:0:renew:3011:2';
  const geometry=r=>r.detached[0].object.children[0].geometry.attributes.position.array;
  for(const r of [old,bounded,later]){assert.equal(r.detached[0].key,key);assert.deepEqual(geometry(r),geometry(old));}
});
