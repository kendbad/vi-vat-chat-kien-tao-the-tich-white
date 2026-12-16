import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {generateDense} from '../web/dense.js';
import {pack,unpack} from '../web/wire.js';

const seed=1731,edit={x:.9297112786,y:.5866587004,z:-.8897452327,r:.35,at:95};
const time=(previewPhase,opts={})=>generateDense({seed,growth:.95,previewPhase,...opts});
function digest(object){
  const h=createHash('sha256');
  object.traverse(node=>{
    if(!node.geometry)return;
    for(const a of Object.values(node.geometry.attributes))h.update(a.array);
    if(node.geometry.index)h.update(node.geometry.index.array);
  });
  return h.digest('hex');
}
function drive(o){
  const {payload,transfers}=pack(o);
  return unpack(structuredClone(payload,{transfer:transfers}));
}

test('Bích Tuyền evaluates material growth between authored ticks without moving the substrate',()=>{
  const phases=[50,50.25,50.5,50.75,51];
  const v=phases.map(t=>time(t));
  const host=v[0].object.children[0].geometry;
  for(let i=0;i<v.length;i++){
    const q=v[i],{stats}=q;
    assert.equal(stats.previewPhase,phases[i]);
    assert.equal(stats.phase,Math.floor(phases[i]));
    assert.equal(stats.volume,v[0].stats.volume);
    assert.deepEqual(q.object.children[0].geometry.index.array,host.index.array);
    assert.equal(q.surfaceY(0,0),v[0].surfaceY(0,0));
    if(!i)continue;
    assert.notEqual(digest(q.object),digest(v[i-1].object));
    assert.ok(stats.occupied>=v[i-1].stats.occupied);
    const a=v[i-1].object.children[0].geometry.attributes.position.array;
    const b=q.object.children[0].geometry.attributes.position.array;
    let moving=0;
    for(let p=1;p<a.length;p+=3)if(a[p]!==b[p])moving++;
    assert.ok(moving>1000,'Real growing moss displaces the mantle between authored ticks');
    const first=v[0].ecology.roots.find(r=>r.kind==='Bích đái');
    assert.ok(first);
    const old=q.ecology.roots.find(r=>r.kind===first.kind&&r.id===first.id);
    assert.equal(old?.attachY,first.attachY);
  }
});

test('Bích Tuyền previews never cut early; a real fragment keeps the same integer release skin',()=>{
  for(const at of [94.50,94.999]){
    const delayed=time(at,{edits:[edit],extractDetached:true});
    const uncut=time(at,{extractDetached:true});
    assert.equal(delayed.stats.phase,94);
    assert.equal(delayed.stats.editsApplied,0);
    assert.equal(delayed.detached.length,0);
    assert.equal(digest(delayed.object),digest(uncut.object));
    assert.ok(delayed.sample(edit.x,edit.y,edit.z).solid);
  }
  const exact=time(95,{edits:[edit],extractDetached:true});
  const later=time(95.5,{edits:[edit],extractDetached:true});
  assert.equal(exact.stats.editsApplied,1);
  assert.equal(exact.stats.phase,95);
  assert.equal(later.stats.phase,95);
  assert.notEqual(exact.stats.editSignature,later.stats.editSignature);
  assert.equal(exact.detached.length,1);
  assert.ok(!exact.sample(edit.x,edit.y,edit.z).solid);
  assert.equal(later.stats.volume,exact.stats.volume);
  assert.deepEqual(later.fragmentGround,exact.fragmentGround);
  assert.equal(digest(later.detached[0].object),digest(exact.detached[0].object));
});

test('Bích Tuyền integer previews and serial transfer are identical to authored geometry',()=>{
  for(const phase of [15,46,95,132]){
    const opts={seed,growth:phase/100,edits:[edit],extractDetached:true};
    const saved=generateDense(opts),fresh=time(phase,opts);
    const expected=digest(saved.object);
    assert.equal(digest(fresh.object),expected);
    assert.equal(fresh.stats.volume,saved.stats.volume);
    assert.equal(fresh.stats.editSignature,saved.stats.editSignature);
    assert.equal(digest(drive(fresh).object),expected);
    const next=time(phase,opts);
    assert.equal(digest(next.object),expected,'Worker transfer must not detach the fixed-bed cache');
  }
});
