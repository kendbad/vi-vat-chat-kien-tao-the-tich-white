import assert from 'node:assert/strict';
import {test} from 'node:test';
import {clockExtent} from '../web/phases.js';
import {loadAdultFrame} from '../web/adult-frame.js';

for(const id of ['tree','plant','fantasy','dense']){
  test(id+' default and former adult history both have a finite clock',()=>{
    const model={phase:500,evolutionEnd:284,evolutionIndefinite:true};
    const active=clockExtent(95,model,[]);
    assert.equal(active.end,284);assert.equal(active.settled,false);
    const legacy=clockExtent(500,model,[{at:620}]);
    assert.equal(legacy.end,620);assert.equal(legacy.reachableEnd,620);
    assert.equal(legacy.nextEvent,620);assert.equal(legacy.settled,false);
    assert.equal(clockExtent(620,model,[{at:620}]).settled,true);
  });
  test(id+' never adopts a new adult epoch from a normal model result',async()=>{
    const q={seed:1731,edits:[],growth:.95};
    let requests=0,planner=0;
    const first={stats:{adultEligible:true,evolutionEnd:284,phase:95}};
    const state=await loadAdultFrame({id,q,kind:'choose',obsolete:()=>false,
      request:async()=>{requests++;return first;},
      book:{adultRecipe(){planner++;return {...q,adultStart:284};}}});
    assert.equal(state.result,first);assert.equal(state.options,q);assert.equal(state.verifiedStats,undefined);
    assert.equal(requests,1);assert.equal(planner,0);
  });
}
test('mineral still uses its own physically derived end',()=>{
  const stone=clockExtent(80,{evolutionEnd:100},[]);
  assert.equal(stone.end,100);assert.equal(stone.reachableEnd,100);
});
