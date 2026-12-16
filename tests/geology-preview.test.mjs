import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {makeField,makeBed} from '../web/fields.js';
import {BEDS} from '../web/geomatter.js';
import {growCrystals} from '../web/geocrystal.js';
function body(result){
  const s=createHash('sha256');
  result.object.traverse(m=>{
    if(!m.geometry)return;
    for(const k of Object.keys(m.geometry.attributes).sort())s.update(m.geometry.getAttribute(k).array);
    if(m.geometry.index)s.update(m.geometry.index.array);
  });
  return s.digest('hex');
}
test('All three geological forms use real fractional ages, with exact ordinary endpoints',()=>{
  for(const id of ['rock','cliff','mineral']){
    const options={seed:1731,detail:.65,growth:.64,edits:[]};
    const p=makeField(id,{...options,previewPhase:64.25}),q=makeField(id,{...options,previewPhase:64.75});
    assert.equal(p.stats.phase,64);assert.equal(p.stats.previewPhase,64.25);
    assert.equal(q.stats.phase,64);assert.equal(q.stats.previewPhase,64.75);
    assert.notEqual(body(p),body(q));
    assert.equal(body(makeField(id,{...options,previewPhase:64})),body(makeField(id,options)));
    assert.equal(p.stats.evolutionEnd,100);
  }
});
test('A recorded cut is absent even immediately before its authored time',()=>{
  const id='rock',opts={seed:1731,detail:.65,growth:.55};
  const u=BEDS[id].unit,r=makeField(id,opts),x=.242*u,z=.12*u,y=r.surfaceY(x,z)-.074*u;
  assert(r.sample(x,y,z).solid);
  const edit={x,y,z,r:.115*u,at:55};
  const before=makeField(id,{...opts,edits:[edit],previewPhase:54.999999999});
  assert.equal(before.stats.editsApplied,0);
  assert.equal(body(before),body(makeField(id,{...opts,previewPhase:54.999999999})));
  const at=makeField(id,{...opts,edits:[edit],previewPhase:55});
  assert.equal(at.stats.editsApplied,1);
  assert.equal(at.sample(x,y,z).solid,false);
});
test('Natural crystal cleavage switches at the exact authored boundary only',()=>{
  const opts={seed:32129,growth:.81,detail:.68};
  const before=growCrystals(makeBed('mineral',{...opts,previewPhase:80.999999999}));
  const after=growCrystals(makeBed('mineral',{...opts,previewPhase:81}));
  assert.equal(before.naturalAt,81);assert.equal(before.naturalState,'pending');
  assert.equal(before.naturalVolume,0);
  assert.equal(after.naturalState,'applied');assert(after.naturalVolume>0);
});
