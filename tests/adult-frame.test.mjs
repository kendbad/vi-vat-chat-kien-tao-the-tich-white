import assert from 'node:assert/strict';
import {test} from 'node:test';
import {loadAdultFrame} from '../web/adult-frame.js';

const base={seed:1731,growth:.95,edits:[]};
test('an adult-capable Worker result never causes a new age adoption, even on edit or undo',async()=>{
  for(const kind of ['choose','edit','undo','placement','inspect','preview','seek']){
    const calls=[],q={...base};
    const result={stats:{adultEligible:true,phase:95,evolutionEnd:122}};
    const view=await loadAdultFrame({q,kind,book:{adultRecipe(){assert.fail('no new age adoption');}},
      request(input){calls.push(input);return result;}});
    assert.equal(view.result,result);
    assert.equal(view.options,q);
    assert.equal(view.verifiedStats,undefined);
    assert.deepEqual(calls,[q]);
  }
});

test('authentic archived metadata is forwarded intact rather than replaced with a new age regime',async()=>{
  const past={...base,adultStart:122,finiteAdultEnd:359,edits:[{at:359}]};
  const view=await loadAdultFrame({q:past,request:q=>{
    assert.equal(q,past);return {stats:{phase:95,finiteAdultEnd:q.finiteAdultEnd}};
  }});
  assert.equal(view.options,past);
  assert.equal(view.result.stats.finiteAdultEnd,359);
  assert.equal(past.edits[0].at,359);
});
