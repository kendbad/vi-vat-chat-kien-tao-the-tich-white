import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Archive,initial,normalize} from '../web/archive.js';
import {woundMarks,visibleWounds,forkWounds,buildWoundEdit} from '../web/wounds.js';

const trace=(bud=7)=>({part:'Lõi gỗ · vỏ già',owner:'tree-trunk',bud,width:.02,
  pins:[[[bud*65536,bud*65536+1,bud*65536+2],.12,.25],
        [[bud*65536,bud*65536+1,bud*65536+2],.64,.24]]});
const memory=()=>{let text='';return {getItem:()=>text,setItem:(k,v)=>{text=v}};};
test('persists a fresh light cut in the archive, while read-only seeking neither ages nor removes the saved record',()=>{
  const st=memory(),a=new Archive(st,'');
  const mark=buildWoundEdit(a.view,'tree',{at:95,trace:trace()});
  assert.ok(mark);a.commit('tree',mark.options,'edit');
  const disk=st.getItem();assert.equal(a.current.woundV1.length,1);
  assert.equal(visibleWounds('tree',a.current.woundV1,95)[0].open,true);
  assert.deepEqual(visibleWounds('tree',a.current.woundV1,94),[]);
  assert.equal(visibleWounds('tree',a.current.woundV1,120)[0].open,false);
  assert.equal(visibleWounds('tree',a.current.woundV1,120)[0].scar,true);
  a.commit('tree',{...a.current,growth:1.20},'seek');
  a.commit('tree',{...a.current,growth:.95},'seek');
  assert.equal(st.getItem(),disk);
  assert.equal(new Archive(st,'').current.woundV1[0].id,1);
  a.commit('tree',a.undo,'undo');assert.equal(a.current.woundV1,undefined);
});
test('local hits count independently; closed scar cannot be weakened without a new fresh wound',()=>{
  let q=initial('tree');
  q=buildWoundEdit(q,'tree',{at:95,trace:trace()}).options;
  q=buildWoundEdit(q,'tree',{at:96,trace:trace(9)}).options;
  q=buildWoundEdit(q,'tree',{at:97,trace:trace(),existing:1}).options;
  assert.deepEqual(visibleWounds('tree',q.woundV1,97).map(w=>w.hits),[2,1]);
  assert.equal(buildWoundEdit(q,'tree',{at:126,trace:trace(),existing:1}),null);
  const fresh=buildWoundEdit(q,'tree',{at:126,trace:trace()});
  assert.ok(fresh);
  q=fresh.options;
  q=buildWoundEdit(q,'tree',{at:127,existing:3,sever:true}).options;
  assert.deepEqual(visibleWounds('tree',q.woundV1,127).map(w=>[w.id,w.open]),[[1,false],[2,false],[3,false]]);
  assert.equal(buildWoundEdit(q,'tree',{at:127,existing:3,sever:true}),null);
  assert.deepEqual(woundMarks('tree',q.woundV1),[95,96,97,116,117,126,127]);
});
test('a real mutation behind the cursor keeps verified earlier history and forks later events only',()=>{
  let q=initial('tree');
  q=buildWoundEdit(q,'tree',{at:95,trace:trace()}).options;
  q=buildWoundEdit(q,'tree',{at:115,trace:trace(9)}).options;
  assert.equal(forkWounds(q,95).woundV1.length,1);
  assert.equal(q.woundV1.length,2);
  assert.equal(buildWoundEdit(initial('dense'),'dense',{at:95,trace:trace()}),null);
  assert.equal(normalize({...initial('tree'),woundV1:[{id:8,at:95,kind:'sever'}]},'tree').woundV1,undefined);
  const corrupt={...trace(),pins:[['123',.18,.17],['123',.18,.17]]};
  assert.equal(normalize({...initial('tree'),woundV1:[{id:8,at:95,kind:'scar',hits:1,trace:corrupt}]},'tree').woundV1,undefined);
});
