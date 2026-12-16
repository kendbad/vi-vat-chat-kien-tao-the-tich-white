import assert from 'node:assert/strict';
import test from 'node:test';
import {forkTimeline,eventLimit} from '../web/edits.js';
const mark=i=>({x:i*.001,y:.12,z:.06,r:.05,bud:i+1,at:140+i});

test('Trúc Liên can add twice the old lifetime cap without changing any raw edit or seed',()=>{
  let q={seed:76157,growth:1.4,edits:[],adultStart:122};
  assert.equal(eventLimit('plant'),Infinity);
  for(let i=0;i<40;i++){
    const at=mark(i);
    const prior=q.edits;
    const fork=forkTimeline({...q,growth:at.at/100},at,'plant');
    assert.ok(fork,'harvest '+(i+1));
    assert.equal(fork.discarded,0);
    assert.deepEqual(fork.options.edits.slice(0,-1),prior);
    q=fork.options;
  }
  assert.equal(q.edits.length,40);
  assert.equal(q.adultStart,122);
  assert.deepEqual(q.edits,Array.from({length:40},(_,i)=>mark(i)));
});
test('Trúc Liên rewinds and forks only the future; every specimen keeps its full verified history',()=>{
  const q={seed:76157,growth:1.58,edits:Array.from({length:40},(_,i)=>mark(i)),adultStart:122};
  const edit={...mark(18),x:.99};
  const fork=forkTimeline(q,edit,'plant');
  assert.deepEqual(fork.options.edits,[...q.edits.slice(0,19),edit]);
  assert.equal(fork.discarded,21);
  assert.equal(q.edits.length,40);
  for(const id of ['tree','fantasy','rock','mineral','cliff','dense']){
    assert.equal(eventLimit(id),Infinity);
    assert.deepEqual(forkTimeline(q,edit,id),fork);
  }
});
