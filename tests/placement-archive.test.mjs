import test from 'node:test';
import assert from 'node:assert/strict';
import {Archive,normalize} from '../web/archive.js';
import {placementAt,withoutPlacements,maxPlacements} from '../web/placements.js';

const seed=1731;
const action=(at,bud=2144590180)=>({x:.21,y:.52,z:-.19,r:.145,bud,at});
function storage(){
  const data=new Map();let writes=0;
  return {getItem:key=>data.get(key),setItem:(key,v)=>{data.set(key,v);writes++;},writes:()=>writes};
}
const source=(id,index,at,tail='641123')=>({key:[id,seed,at,index,tail].join(':'),editIndex:index,at});
function setup(id='dense'){
  const s=storage(),q=new Archive(s,'?mau='+id);
  const a=action(54),b=action(68,2144590199);
  q.commit(id,{...q.current,growth:.68,edits:[a,b]},'edit');
  const A=source(id,0,a.at,id==='dense'?'frond:166:2':'1953833'),
        B=source(id,1,b.at,id==='dense'?'sprout:old:481:0':'1953834');
  return {s,q,a,b,A,B};
}
const seek=(q,raw)=>q.commit(q.id,{...q.current,growth:raw/100},'seek');
const undo=q=>q.commit(q.id,q.undo,'undo');

for(const id of ['tree','plant','fantasy','dense'])test(id+': placement persists its real mark without changing the cut clock',()=>{
  const {s,q,A}=setup(id);
  const cuts=JSON.stringify(q.current.edits),before=s.writes(),start=q.current;
  seek(q,172);
  assert.equal(s.writes(),before);
  assert.deepEqual(q.placeFragment(A,1.399,-2.25),{changed:true,saved:true});
  assert.equal(s.writes(),before+1);
  assert.equal(q.current.growth,1.72);
  assert.deepEqual(q.undo,start);
  assert.equal(JSON.stringify(q.current.edits),cuts);
  assert.deepEqual(placementAt(q.current,A,172),{at:172,x:1.399,z:-2.25});
  assert.equal(placementAt(q.current,A,171),null);
  assert.equal(placementAt(q.current,A,53),null);
  assert.equal(placementAt({...q.current,edits:q.current.edits.slice(1)},A,172),null);
  assert.ok(!Object.hasOwn(withoutPlacements(q.current),'placementV1'));
  assert.ok(Object.hasOwn(q.current,'placementV1'));
  seek(q,38);
  assert.equal(s.writes(),before+1);
  const restarted=new Archive(s,'?mau='+id);
  assert.equal(restarted.current.growth,1.72);
  assert.deepEqual(restarted.current,q.current);
  undo(restarted);
  assert.deepEqual(new Archive(s,'?mau='+id).current,start);
});

test('rewind forks only the moved piece; same phase supersedes; durable undo restores future route',()=>{
  const {s,q,A,B}=setup();
  seek(q,70);q.placeFragment(A,1,1);
  seek(q,90);q.placeFragment(B,3,3);
  seek(q,120);q.placeFragment(A,4,4);
  seek(q,145);q.placeFragment(B,5,5);
  const old=q.current;
  seek(q,100);
  assert.equal(q.placeFragment(A,2,2).changed,true);
  assert.deepEqual(placementAt(q.current,A,99),{at:70,x:1,z:1});
  assert.deepEqual(placementAt(q.current,A,200),{at:100,x:2,z:2});
  assert.deepEqual(placementAt(q.current,B,200),{at:145,x:5,z:5});
  const staged=q.current;
  assert.ok(q.placeFragment(A,2.25,2.5).saved);
  assert.equal(q.current.placementV1.length,4);
  assert.deepEqual(placementAt(q.current,A,100),{at:100,x:2.25,z:2.5});
  const same=s.writes();
  assert.deepEqual(q.placeFragment(A,2.25,2.5),{changed:false,saved:false,reason:'unchanged'});
  assert.equal(s.writes(),same);
  const restarted=new Archive(s,'?mau=dense');
  undo(restarted);assert.deepEqual(restarted.current,staged);
  undo(restarted);assert.deepEqual(restarted.current,old);
  assert.deepEqual(placementAt(restarted.current,A,200),{at:120,x:4,z:4});
  assert.deepEqual(placementAt(restarted.current,B,200),{at:145,x:5,z:5});
});

test('source cut is exact and survives index shifts, not coordinates or another seed',()=>{
  const {q,b,B}=setup();
  assert.ok(q.placeFragment(B,.3,-1).saved);
  const stable='sprout:old:481:0',reindexed=source('dense',0,b.at,stable);
  const same=normalize({...q.current,edits:[b]},'dense');
  assert.equal(placementAt(same,B,200),null);
  assert.deepEqual(placementAt(same,reindexed,200),{at:68,x:.3,z:-1});
  for(const tampered of [
    {...b,x:b.x+.000000001},{...b,y:b.y+.001},{...b,z:-b.z},
    {...b,r:b.r+.001},{...b,at:69},{...b,bud:b.bud+1}
  ]){
    const stale=normalize({...same,edits:[tampered]},'dense');
    assert.equal(stale.placementV1,undefined);
    assert.equal(placementAt(stale,reindexed,200),null);
  }
  assert.equal(normalize({...same,seed:555},'dense').placementV1,undefined);
  assert.equal(normalize(same,'rock').placementV1,undefined);
});

test('unreleased, bad, legacy and stale references are not accepted or saved',()=>{
  const {q,s,A}=setup(),start=s.writes();
  seek(q,42);
  assert.deepEqual(q.placeFragment(A,0,0),{changed:false,saved:false,reason:'not-visible'});
  for(const [piece,x,z] of [
    [{...A,key:A.key.replace('dense:', 'tree:')},1,2],
    [{...A,key:A.key.replace(':1731:',':4321:')},1,2],
    [{...A,editIndex:1},1,2],
    [{...A,at:55},1,2],
    [A,NaN,3],[A,Infinity,3],[A,2,1e7]
  ])assert.deepEqual(q.placeFragment(piece,x,z),{changed:false,saved:false,reason:'invalid'});
  assert.equal(s.writes(),start);
  const old=new Archive(storage(),'?mau=tree'),edit=action(55);
  old.commit('tree',{...old.current,treeBehavior:undefined,edits:[edit]},'edit');
  assert.equal(old.canPrune,false);
  assert.deepEqual(old.placeFragment(source('tree',0,55),.2,.4),{changed:false,saved:false,reason:'legacy'});
});

test('placement capacity rejects atomically, but replacing only future moves can free room',()=>{
  const {q,s,A}=setup();
  for(let i=0;i<maxPlacements;i++){
    seek(q,70+i);
    assert.ok(q.placeFragment(A,i,.42).saved);
  }
  const full=q.current,undoVersion=q.undo,before=s.writes();
  seek(q,300);
  assert.deepEqual(q.placeFragment(A,100,.42),{changed:false,saved:false,reason:'limit'});
  assert.deepEqual(q.current,full);
  assert.deepEqual(q.undo,undoVersion);
  assert.equal(s.writes(),before);
  seek(q,73);
  assert.ok(q.placeFragment(A,99,.42).saved);
  assert.equal(q.current.placementV1.length,4);
  assert.deepEqual(placementAt(q.current,A,300),{at:73,x:99,z:.42});
  undo(q);assert.deepEqual(q.current,full);
});
