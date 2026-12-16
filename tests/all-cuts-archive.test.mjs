import assert from 'node:assert/strict';
import test from 'node:test';
import {Archive} from '../web/archive.js';
import {catalogue} from '../web/catalog.js';
import {eventLimit,forkTimeline} from '../web/edits.js';
import {placementAt} from '../web/placements.js';
import {generateDense} from '../web/dense.js';

const event=(i,at=250+i)=>({x:i/100,y:.5,z:-.3,r:.075,bud:2410000000+i,at});
const makeStore=()=>{let json;return {getItem:()=>json,setItem:(_,value)=>{json=value;}};};
const eligible=new Set(['tree','plant','fantasy','dense']);
for(const {id} of catalogue)test(id+': no global cut count cap in fork and durable Archive',()=>{
  const s=makeStore(),a=new Archive(s,'?mau='+id),edits=Array.from({length:42},(_,i)=>event(i));
  assert.equal(eventLimit(id),Infinity);
  assert.ok(a.commit(id,{...a.current,growth:2.91,edits},'edit'));
  assert.deepEqual(a.current.edits,edits);
  const last=event(42),append=forkTimeline({...a.view,growth:2.92},last,id);
  assert.deepEqual(append.options.edits,[...edits,last]);
  a.commit(id,append.options,'edit');
  const r=new Archive(s,'?mau='+id),saved=r.current;
  assert.deepEqual(saved.edits,[...edits,last]);
  if(eligible.has(id)){
    const part={key:`${id}:${a.current.seed}:${event(31).at}:31:tip`,editIndex:31,at:event(31).at};
    assert.ok(r.placeFragment(part,1.25,-.8).saved);
    assert.deepEqual(placementAt(r.current,part,292),{at:292,x:1.25,z:-.8});
    assert.equal(placementAt(r.current,{...part,editIndex:43},292),null);
    r.commit(id,r.undo,'undo');assert.deepEqual(r.current,saved);
  }
  const x=272,next=event(555,x);
  const fork=forkTimeline({...r.view,growth:x/100},next,id);
  assert.equal(fork.discarded,20);r.commit(id,fork.options,'edit');
  const o=new Archive(s,'?mau='+id);
  assert.deepEqual(o.current.edits,[...edits.slice(0,23),next]);
  o.commit(id,o.undo,'undo');assert.deepEqual(new Archive(s,'?mau='+id).current,saved);
});

test('Bích Tuyền applies a seventeenth actual rock cut at exactly its date and keeps all 32 real scars',()=>{
  const opts={seed:1731,growth:4},body=generateDense(opts),edits=[];
  for(const x of [-1.25,-.85,-.43,0,.43,.85,1.25])for(const z of [-.83,-.41,0,.41,.83]){
    const y=body.surfaceY(x,z);
    if(Number.isFinite(y))edits.push({x,y:y-.027,z,r:.082,at:275+edits.length});
  }
  const phase=edits[16].at;
  const before=generateDense({...opts,edits,previewPhase:phase-.01});
  const exact=generateDense({...opts,edits,previewPhase:phase});
  const mature=generateDense({...opts,edits});
  assert.equal(before.stats.editsApplied,16);assert.equal(exact.stats.editsApplied,17);
  assert.ok(exact.stats.appliedEditIndices.includes(16)&&exact.stats.volume<before.stats.volume);
  assert.equal(mature.stats.editsApplied,32);assert.equal(edits.length,32);
  assert.ok(mature.stats.volume<exact.stats.volume);
});
