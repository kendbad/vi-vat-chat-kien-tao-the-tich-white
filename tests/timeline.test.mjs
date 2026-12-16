import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {catalogue,living} from '../web/catalog.js';
import {Archive,initial,normalize} from '../web/archive.js';
import {hitEdit,validPhase,forkTimeline,editGuard,acceptsEdit} from '../web/edits.js';
import {phaseName,timeMarks} from '../web/phases.js';

const hit={point:{x:1.1,y:2.2,z:3.3},face:{a:7},object:{geometry:{
  getAttribute:k=>k==='bud'?{getX:i=>3990000000+i}:undefined
}}};
function store(){
  let buffer=null,writes=0;
  return {getItem:()=>buffer,setItem:(_,v)=>{buffer=v;writes++},count:()=>writes};
}

for(const {id} of catalogue)test(id+': viewing never changes saved event history; confirmed early edit forks it; durable undo restores',()=>{
  const s=store(),a=new Archive(s,'?mau='+id+'&seed=71903');
  const seed=a.current.seed, baseline=initial(id,seed);
  assert.deepEqual(a.current,baseline);
  assert.equal(a.undo,null);
  const action=phase=>hitEdit(id,'surface',hit,20,phase/100);
  const first=action(55),last=action(87);
  assert.equal(first.at,55);
  a.commit(id,{...baseline,growth:.55,edits:[first]},'edit');
  a.commit(id,{...baseline,growth:.87,edits:[first,last]},'edit');
  const saved=a.current,bytes=s.getItem(),count=s.count(),prior=a.undo;
  for(const p of [29,120,87,48]){
    const phase=p/100;
    assert.equal(a.commit(id,{...a.current,growth:phase},'seek'),undefined);
    assert.equal(a.view.growth,phase);
    assert.equal(a.view.edits.length,2);
    assert.equal(a.view.seed,seed);
    assert.deepEqual(a.current,saved);
    assert.deepEqual(a.undo,prior);
    assert.equal(s.getItem(),bytes);
    assert.equal(s.count(),count);
  }
  let resumed=new Archive(s,'?mau='+id+'&seed=71903');
  assert.deepEqual(resumed.view,saved,'reload opens saved state, not ephemeral seek');
  const early=forkTimeline(a.view,action(48),id);
  assert.equal(early.discarded,2);
  assert.deepEqual(early.options.edits.map(x=>x.at),[48]);
  // Failure rejects the candidate before state mutation and preserves future.
  assert.equal(acceptsEdit(id,{stats:{editsApplied:0}},editGuard(id,'surface',{editsApplied:0})),false);
  assert.equal(s.getItem(),bytes);
  assert.deepEqual(a.current,saved);
  assert.ok(acceptsEdit(id,{stats:{editsApplied:1}},editGuard(id,'surface',{editsApplied:0})));
  a.commit(id,early.options,'edit');
  resumed=new Archive(s,'?mau='+id+'&seed=71903');
  assert.deepEqual(resumed.current,early.options);
  assert.deepEqual(resumed.undo,saved,'full previous line including future survives reload');
  resumed.commit(id,resumed.undo,'undo');
  assert.deepEqual(new Archive(s,'?mau='+id+'&seed=71903').current,saved);
});
test('V2 edits remain valid, with no invented legacy dates; reject malformed chronological targets',()=>{
  const e={x:1,y:2,z:3,r:.9,bud:3370000000,tool:'matter'};
  const vulnerable={...e,at:13};
  assert.deepEqual(normalize({seed:1731,growth:.95,edits:[e,vulnerable]},'tree').edits,[e]);
  assert.deepEqual(normalize({seed:1731,growth:.95,edits:[{...e,tool:'crosscut'}]},'tree').edits,[]);
  assert.equal(hitEdit('plant','crosscut',hit,2,.45),null);
  assert.equal(hitEdit('tree','crosscut',{...hit,face:null},2,.45),null);
  assert.equal(hitEdit('tree','crosscut',hit,2,1.24).at,124);
  const ground={point:hit.point,object:{geometry:{getAttribute:()=>undefined}}};
  assert.equal(hitEdit('rock','surface',ground,2,.45).at,45,'geology can use exact position without a bud');
  for(const {id} of catalogue){
    assert.ok(validPhase(113,id));
    assert.equal(initial(id,1731).growth,.95);
    assert.deepEqual(initial(id,843),initial(id,843));
    assert.ok(new Set(Array.from({length:10},(_,i)=>initial(id,i*8913+32).growth)).size>=6);
  }
});
test('Timeline stages and internal event marks stay distinct with only signed speed exposed',()=>{
  assert.notEqual(phaseName('tree',15),phaseName('tree',140));
  assert.notEqual(phaseName('rock',15),phaseName('rock',100));
  assert.notEqual(phaseName('mineral',15),phaseName('cliff',15));
  assert.notEqual(phaseName('dense',15),phaseName('dense',100));
  assert.equal(phaseName('tree',112,{crosscuts:1,shoots:3}),'Tái sinh từ gốc');
  assert.equal(phaseName('tree',126,{crosscuts:1,shoots:3,replacements:1,leaderInternodes:65}),'Thân mới lớn dần');
  assert.equal(phaseName('tree',140,{crosscuts:1,shoots:3,replacements:1,leaderMaturity:.91,leaderBoughs:7}),'Tán mới định hình');
  assert.equal(phaseName('tree',140,{crosscuts:1,shoots:3,replacements:1,leaderMaturity:1,leaderBoughs:9}),'Thân mới trưởng thành');
  assert.deepEqual(timeMarks([{at:30},{at:60},{at:60},{}],60),[
    {phase:30,natural:false,count:1},{phase:60,natural:true,count:2}
  ]);
  const html=readFileSync('web/index.html','utf8'),source=readFileSync('web/app.js','utf8');
  assert.doesNotMatch(html,/id="phase(?:Back|Next)"/);
  assert.doesNotMatch(html,/id="phase(?:Slider|Play|Marks)"/);
  assert.match(html,/id="realmSpeed" type="range" min="-91" max="91"/);
  assert.match(html,/id="phaseLabel">Diễn hóa</);
  assert.doesNotMatch(html,/id="phaseValue"[^>]*>\d+%/);
  assert.match(source,/book\.commit\(id,q,shaping\?'seek':kind\)/);
});
