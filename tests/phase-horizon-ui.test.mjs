import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Archive,initial,normalize} from '../web/archive.js';
import {catalogue} from '../web/catalog.js';
import * as edits from '../web/edits.js';
import * as phases from '../web/phases.js';
import {PhaseSeekQueue} from '../web/scrub.js';

const h={point:{x:1,y:2,z:3},face:{a:7},object:{geometry:{getAttribute:()=>({getX:()=>1100321291})}}};
function box(data){
 let raw=data===undefined?null:JSON.stringify(data),writes=0;
 const storage={getItem:()=>raw,setItem:(_k,s)=>{raw=s;writes++;}};
 return {open:search=>new Archive(storage,search),writes:()=>writes,raw:()=>raw};
}

test('Legacy phase one means raw 15; old labels are reversible and saved values never move',()=>{
 for(const raw of [15,16,46,100,140,171,205]){
  assert.equal(phases.uiPhase?.(raw),raw-14);
  assert.equal(phases.rawPhase?.(phases.uiPhase?.(raw)),raw);
  assert.equal(phases.phaseText?.(raw),'Mốc '+(raw-14));
 }
 const saved={seed:34281,growth:.31,edits:[{x:-.5,y:1.4,z:2,r:.3,bud:1985666594,at:31}]};
 const mem=box({id:'tree',variants:{tree:saved}}),a=mem.open(),snapshot=mem.raw();
 assert.deepEqual(a.current,saved);
 assert.equal(phases.timeMarks(a.current.edits)[0].phase,31);
 assert.equal(phases.phaseText(phases.timeMarks(a.current.edits)[0].phase),'Mốc 17');
 assert.equal(a.commit('tree',{...a.view,growth:.15},'seek'),undefined);
 assert.equal(phases.uiPhase(edits.agePhase(a.view.growth)),1);
 assert.equal(mem.writes(),0);assert.equal(mem.raw(),snapshot);
});

test('Horizon is model state, not 100/140 or equal-looking neighbors; preserve dormant marks and stop honestly',()=>{
 const here=76;
 const stable=phases.timelineExtent?.(here,{evolutionEnd:63},[]);
 assert.deepEqual(stable,{start:15,end:76,modelEnd:63,reachableEnd:63,nextEvent:null,settled:true});
 const gap=phases.timelineExtent(here,{evolutionEnd:65,naturalState:'pending',naturalAt:138},[{at:169}]);
 assert.equal(gap.end,169);
 assert.equal(gap.nextEvent,138);
 assert.equal(gap.settled,false);
 const later=phases.timelineExtent(169,{evolutionEnd:207,naturalAt:138,naturalState:'applied'},[{at:169}]);
 assert.equal(later.end,207);assert.equal(later.settled,false);assert.equal(later.nextEvent,null);
 const end=phases.timelineExtent(207,{evolutionEnd:207},[{at:169}]);
 assert.equal(end.end,207);assert.equal(end.settled,true);
 const invalid=phases.timelineExtent(15,{evolutionEnd:Infinity,naturalAt:250,naturalState:'skipped'},[{at:NaN},{at:2}]);
 assert.equal(invalid.end,15);assert.equal(invalid.modelEnd,null);assert.equal(invalid.settled,false);
 const unknown=phases.timelineExtent(39,{},[]);
 assert.equal(unknown.end,39);assert.equal(unknown.modelEnd,null);
 assert.equal(phases.timelinePosition?.(15,15),0);
 assert.equal(phases.timelinePosition(169,169),100);
});

for(const {id} of catalogue)test(id+' raw timeline: no upper age cutoff, delayed event reload/seek/no-write/undo',()=>{
 const mem=box(),a=mem.open('?mau='+id),base=a.current;
 const p=166,growth=p/100;
 assert.ok(edits.validPhase(p,id));
 assert.equal(a.commit(id,{...base,growth},'seek'),undefined);
 assert.equal(a.view.growth,growth);
 assert.deepEqual(a.current,base);
 assert.equal(mem.writes(),0);
 const mark=edits.hitEdit(id,'surface',h,4,growth);
 assert.ok(mark);assert.equal(mark.at,p);
 const next=edits.forkTimeline(a.view,mark,id);
 assert.ok(next);assert.ok(a.commit(id,next.options,'edit'));
 const after=mem.open(),beforeRead=mem.raw(),undo=after.undo;
 assert.deepEqual(after.current,next.options);
 assert.equal(after.current.edits[0].at,p);
 assert.equal(after.commit(id,{...after.view,growth:2.13},'seek'),undefined);
 assert.equal(after.view.growth,2.13);
 assert.equal(after.current.growth,growth);assert.equal(mem.raw(),beforeRead);assert.equal(mem.writes(),1);
 assert.deepEqual(after.undo,undo);
 assert.ok(after.commit(id,undo,'undo'));
 assert.deepEqual(mem.open().current,base);
 assert.equal(normalize({seed:0,growth:450,edits:[]},id).growth,initial(id).growth);
});

test('One native signed speed control, human-form stage and no public chronology ticks',()=>{
 const html=readFileSync('web/index.html','utf8'),app=readFileSync('web/app.js','utf8');
 assert.equal(html.match(/id="realmSpeed"/g)?.length,1);
 assert.match(html,/id="realmSpeed"[^>]*type="range"[^>]*min="-91"[^>]*max="91"[^>]*value="4"/);
 assert.doesNotMatch(html,/id="phase(?:Slider|Play|Speed|Marks|Readout)"|Mốc 1/);
 assert.doesNotMatch(app,/maxPhase\(/);
 assert.match(app,/clockExtent\(/);
 assert.match(app,/Đã ổn định/);
 assert.match(app,/rateFromPosition\(Number\(slider.value\)\)/);
 assert.doesNotMatch(app,/evolutionIndefinite===true|reachableEnd:\s*Infinity/);
 const q=new PhaseSeekQueue();
 q.request('tree',111);const prior=q.take('tree',100);
 q.request('tree',207);assert.equal(q.permits(prior),false);
 q.finish(prior);assert.equal(q.take('tree',100).phase,207);
});
