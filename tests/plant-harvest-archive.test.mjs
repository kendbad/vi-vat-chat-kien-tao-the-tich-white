import test from 'node:test';
import assert from 'node:assert/strict';
import {Archive} from '../web/archive.js';
import {forkTimeline} from '../web/edits.js';
import {placementAt} from '../web/placements.js';

const seed=1731,at=i=>200+3*i;
const event=(i,phase=at(i))=>({x:i/100,y:.55+i/100,z:-.3,r:.041,bud:2176000000+i,at:phase});
const history=n=>Array.from({length:n},(_,i)=>event(i));
const piece=(i,family='plant')=>({key:`${family}:${seed}:${at(i)}:${i}:${2176000000+i}`,editIndex:i,at:at(i)});
function store(){
  let raw=null,writes=0,denied=false;
  return {getItem:()=>raw,writes:()=>writes,deny:()=>{denied=true},
    setItem:(_,next)=>{if(denied)throw Error('QuotaExceededError');raw=next;writes++;}};
}
const seek=(book,phase)=>book.commit(book.id,{...book.current,growth:phase/100},'seek');
const undo=book=>book.commit(book.id,book.undo,'undo');

test('Trúc Liên keeps every well-formed harvest date through save and reload',()=>{
  const edits=history(80),growth=at(79)/100,options={seed,growth,edits};
  const local=store(),book=new Archive(local,'?mau=plant');
  assert.equal(book.commit('plant',options,'edit'),true);
  assert.deepEqual(book.current,options);
  assert.deepEqual(new Archive(local,'?mau=plant').current,options);
});

test('Trúc Liên can reposition post-16 piece descriptors, fork later cuts and undo the original chronology',()=>{
  const edits=history(36),local=store(),book=new Archive(local,'?mau=plant');
  book.commit('plant',{seed,growth:at(35)/100,edits},'edit');
  const retained=piece(18),later=piece(32);
  assert.ok(book.placeFragment(retained,1,-1).saved);
  assert.ok(book.placeFragment(later,2,-2).saved);
  const original=book.current;
  const x=at(25)+1;
  seek(book,x);
  assert.equal(placementAt(book.current,later,x),null);
  assert.deepEqual(book.placeFragment(piece(36),2,-2),{changed:false,saved:false,reason:'invalid'});
  const fork=forkTimeline(book.view,event(99,x),'plant');
  assert.equal(fork.discarded,10);
  assert.ok(book.commit('plant',fork.options,'edit'));
  const reloaded=new Archive(local,'?mau=plant');
  assert.deepEqual(reloaded.current.edits,[...edits.slice(0,26),event(99,x)]);
  assert.equal(reloaded.current.placementV1.length,1,'orphan move is removed, retained cut own move survives');
  assert.deepEqual(placementAt(reloaded.current,retained,400),{at:at(35),x:1,z:-1});
  assert.equal(placementAt(reloaded.current,later,400),null);
  assert.ok(undo(reloaded));
  const restored=new Archive(local,'?mau=plant');
  assert.deepEqual(restored.current,original);
  assert.deepEqual(placementAt(restored.current,later,400),{at:at(35),x:2,z:-2});
});

test('A browser quota refusal is reported and never overwrites the last durable harvest ledger',()=>{
  const edits=history(32),local=store(),book=new Archive(local,'?mau=plant');
  assert.ok(book.commit('plant',{seed,growth:at(31)/100,edits},'edit'));
  const previous=new Archive(local,'?mau=plant').current,bytes=local.getItem(),writes=local.writes();
  local.deny();
  assert.equal(book.commit('plant',{seed,growth:at(32)/100,edits:[...edits,event(32)]},'edit'),false);
  assert.equal(book.current.edits.length,33,'in-session state remains visible');
  assert.equal(local.getItem(),bytes);
  assert.equal(local.writes(),writes);
  assert.deepEqual(new Archive(local,'?mau=plant').current,previous);
});
