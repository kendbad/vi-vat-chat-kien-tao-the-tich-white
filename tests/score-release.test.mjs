import {test} from 'node:test';
import assert from 'node:assert/strict';
import {certifyWoundRelease} from '../web/score-release.js';
const release=(grip,canCatch=true,gripRequired=false)=>certifyWoundRelease({
  match:w=>w==='valid'||w==='held'?{key:'the-part',point:[w==='held'?2:1,3,4]}:
    w==='other'?{key:'different-part',point:[5,6,7]}:null,
  wounds:['blank','valid'],grip,canCatch,gripRequired
});
test('exact hand inherits a heavy or repeated cut, but blank / wrong side gets ordinary gravity',()=>{
  assert.deepEqual(release('held'),{key:'the-part',point:[2,3,4],held:true});
  for(const grip of [null,'parent','other'])assert.deepEqual(release(grip),{key:'the-part',point:[1,3,4],held:false});
  assert.equal(release('held',false).held,false,'normal release before the worker response means no catch');
});
test('a light wound never releases because a hand pulled an unrelated retained part',()=>{
  assert.equal(release('parent',true,true),null);
  assert.equal(release('held',true,true).held,true);
  assert.equal(release('held',false,true).held,false);
});
