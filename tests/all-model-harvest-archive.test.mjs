import assert from 'node:assert/strict';
import test from 'node:test';
import {catalogue} from '../web/catalog.js';
import {Archive} from '../web/archive.js';
import {eventLimit,forkTimeline} from '../web/edits.js';

const mark=i=>({x:i*.001,y:.12,z:.06,r:.05,bud:i+1,at:140+i});
function memory(){
  const items=new Map();
  return {getItem:id=>items.get(id),setItem:(id,v)=>items.set(id,v)};
}
for(const {id} of catalogue)test(id+' stores and reloads 80 authored cuts without a lifetime cap',()=>{
  const mem=memory(),book=new Archive(mem,'?mau='+id+'&seed=76157');
  assert.equal(eventLimit(id),Infinity);
  let q={...book.view,growth:1.4};
  for(let i=0;i<80;i++){
    const edit=mark(i);
    const prior=q.edits;
    const fork=forkTimeline({...q,growth:edit.at/100},edit,id);
    assert.ok(fork,'valid '+(i+1)+' event');
    assert.equal(fork.discarded,0);
    assert.deepEqual(fork.options.edits.slice(0,-1),prior);
    q=fork.options;
  }
  assert.ok(book.commit(id,q,'edit'));
  const reopen=new Archive(mem);
  assert.equal(reopen.current.growth,2.19);
  assert.equal(reopen.current.seed,76157);
  assert.deepEqual(reopen.current.edits,Array.from({length:80},(_,i)=>mark(i)));

  const middle={...mark(28),x:.99};
  reopen.commit(id,{...reopen.view,growth:middle.at/100},'seek');
  const branch=forkTimeline(reopen.view,middle,id);
  assert.equal(branch.discarded,51);
  assert.deepEqual(branch.options.edits,[...q.edits.slice(0,29),middle]);
  assert.ok(reopen.commit(id,branch.options,'edit'));
  const restored=new Archive(mem);
  assert.equal(restored.current.edits.length,30);
  assert.deepEqual(restored.undo.edits,q.edits);
  assert.ok(restored.commit(id,restored.undo,'undo'));
  assert.deepEqual(new Archive(mem).current.edits,q.edits);
});
test('unknown specimen keys never create arbitrary journal entries',()=>{
  assert.equal(eventLimit('not-a-form'),0);
  assert.equal(forkTimeline({growth:1.4,edits:[]},mark(0),'not-a-form'),null);
});
