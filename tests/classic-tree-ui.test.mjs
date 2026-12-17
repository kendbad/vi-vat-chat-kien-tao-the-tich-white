import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as archive from '../web/archive.js';
import {catalogue} from '../web/catalog.js';
import {firstPhase,validPhase} from '../web/edits.js';
import {phaseName} from '../web/phases.js';
const id='tree';
const oldEvent={x:-.5402635974153575,y:1.7998412375330757,z:1.6528318563007645,
  r:.3932037553957402,bud:1985666594,at:15};
const lateEvent={x:3.44312,y:31.46,z:4.515,r:.575,bud:1141023115,at:95,tool:'bore-through'};
const v7={seed:34281,growth:.95,edits:[oldEvent,lateEvent]};
const record=(current=v7,history=[])=>({version:2,id,variants:{tree:current},histories:{tree:history}});
function store(initialData){
  let writes=0,raw=initialData?JSON.stringify(initialData):null;
  return {getItem(key){assert.equal(key,'vmm.formlab.1');return raw;},
    setItem(key,value){assert.equal(key,'vmm.formlab.1');raw=value;writes++;},count:()=>writes};
}
test('Fresh and previously untouched Thiên Dung select restored original without forcing new state in the other six',()=>{
  const fresh=archive.initial(id,1731);
  assert.equal(fresh.treeBehavior,'original');
  assert.equal(fresh.growth,.95);
  const unedited={seed:34281,growth:.31,edits:[]};
  const memory=store(record(unedited)),a=new archive.Archive(memory,'?mau=tree&seed=34281');
  assert.deepEqual(a.current,unedited);
  assert.equal(a.view.treeBehavior,'original');
  assert.equal(archive.forForm?.(id,unedited)?.treeBehavior,'original');
  assert.ok(a.canPrune);
  assert.equal(memory.count(),0);
  assert.equal(firstPhase,15);assert.ok(validPhase(15,id));assert.ok(!validPhase(14,id));
  for(const {id:b} of catalogue)if(b!==id){
    assert.equal(archive.initial(b).treeBehavior,undefined);
    assert.equal(archive.forForm(b,a.viewFor(b)),a.viewFor(b));
  }
});

test('V7 edited history retains exact tool/dates/options during seek and refuses mixed new edits',()=>{
  const previous={...v7,edits:[oldEvent]};
  const memory=store(record(v7,[previous])),a=new archive.Archive(memory,'?mau=tree&seed=34281');
  const before=memory.getItem('vmm.formlab.1');
  assert.deepEqual(a.current,v7);
  assert.equal(a.view.treeBehavior,undefined);
  assert.equal(archive.forForm?.(id,a.view),a.view);
  assert.equal(a.canPrune,false);
  assert.equal(a.commit(id,{...a.view,growth:.31},'seek'),undefined);
  assert.deepEqual(a.current,v7);
  assert.deepEqual(a.view,{...v7,growth:.31});
  assert.deepEqual(a.undo,previous);
  assert.throws(()=>a.commit(id,{...a.view,edits:[...v7.edits,{...oldEvent,at:31}]},'edit'),/lịch cũ/i);
  assert.equal(memory.count(),0);
  assert.equal(memory.getItem('vmm.formlab.1'),before);
  assert.deepEqual(new archive.Archive(memory,'').current,v7);
});

test('Biến thể mới and URL change preserve all 24 prior old snapshots plus the current V7 timeline',()=>{
  const historical=Array.from({length:24},(_,i)=>({...v7,seed:14000+i,growth:.15+i*.01}));
  const memory=store(record(v7,historical));
  let a=new archive.Archive(memory,'');
  const variant=archive.initial(id,991);
  assert.ok(a.commit(id,variant,'edit'));
  const nextJSON=JSON.parse(memory.getItem('vmm.formlab.1'));
  assert.deepEqual(nextJSON.histories.tree,[...historical,v7]);
  a=new archive.Archive(memory,'');
  assert.equal(a.current.treeBehavior,'original');
  assert.deepEqual(a.undo,v7);
  assert.ok(a.commit(id,a.undo,'undo'));
  a=new archive.Archive(memory,'');
  assert.deepEqual(a.current,v7);
  assert.deepEqual(a.undo,historical.at(-1));
  assert.equal(a.canPrune,false);
  assert.deepEqual(JSON.parse(memory.getItem('vmm.formlab.1')).histories.tree,historical);
  const link=new archive.Archive(memory,'?mau=tree&seed=8831');
  assert.equal(link.current.seed,8831);
  assert.equal(link.current.treeBehavior,'original');
  assert.deepEqual(link.undo,v7);
  assert.ok(link.commit(id,link.view,'choose'));
  const reopened=new archive.Archive(memory,'?mau=tree&seed=8831');
  assert.equal(reopened.current.seed,8831);
  assert.deepEqual(reopened.undo,v7);
  assert.equal(JSON.parse(memory.getItem('vmm.formlab.1')).histories.tree.length,25);
  for(let i=0;i<29;i++)assert.ok(reopened.commit(id,archive.initial(id,6200+i),'edit'));
  const protectedTrail=JSON.parse(memory.getItem('vmm.formlab.1')).histories.tree;
  assert.equal(protectedTrail.length,49);
  assert.deepEqual(protectedTrail.slice(0,25),[...historical,v7]);
});

test('Original tree records only local contact and releases tissue after a proven section or pull',()=>{
  const html=readFileSync('web/index.html','utf8'),app=readFileSync('web/app.js','utf8');
  assert.doesNotMatch(html,/id="bore"|id="treeTools"|data-operation="(?:matter|bore-through|crosscut)"/);
  assert.match(html,/id="edit"[^>]* hidden><span>Đục mẫu<\/span>/);
  assert.match(html,/id="cutScore" hidden/);
  assert.match(app,/canScore:\(\)=>living\(book.id\)/);
  assert.match(app,/edit\.hidden=living\(book.id\)/);
  assert.match(app,/onTissue:touchTissue/);
  assert.match(app,/trace\.finish\(\)/);
  assert.match(app,/tissuePressSection\(/);
  assert.doesNotMatch(app,/onBlankAnchor|onOrbitAnchor/);
  assert.match(app,/if\(attempt\.outward\(latest\)\)requestScore\(attempt\)/);
  assert.match(app,/buildWoundEdit\(book.view,id,/);
  assert.doesNotMatch(app,/scoreWindow|startScoreWindow/);
  assert.equal(html.match(/id="realmSpeed"/g)?.length,1);
  assert.doesNotMatch(html,/id="phase(?:Slider|Play|Marks)"/);
  assert.match(app,/operationName\(a.id,e.tool\)/);
  assert.match(app,/Lịch cũ/);
  assert.equal(phaseName(id,15,{},true),'Cây non đã bén rễ');
  assert.doesNotMatch(app,/action\('bore'|toolsPanel|tool==='crosscut'|tool==='bore-through'/);
});

test('Bích Tuyền keeps physical plant touch and its stone tool, but exposes no new plant-cut route',()=>{
  const html=readFileSync('web/index.html','utf8'),app=readFileSync('web/app.js','utf8');
  assert.doesNotMatch(html,/id="cutGuide"/);
  assert.doesNotMatch(app,/touchDenseGuide|citedGuide|CutTrace|canonical\.organ/);
  assert.match(app,/if\(book.id==='dense'\)return touchDense\(x,y,reach\)/);
  const touch=app.slice(app.indexOf('function touchDense('),app.indexOf('function drawScore('));
  assert.match(touch,/response\.move\(/);
  assert.match(touch,/response\.restore\(/);
  assert.doesNotMatch(touch,/applySurfaceEdit|forkTimeline/);
  assert.match(app,/id==='dense'&&!denseRockToolHit\(hit,wasTool\)/);
});

test('Bích Tuyền recognizes original object-valued lithic metadata worn across materials',()=>{
  const app=readFileSync('web/app.js','utf8');
  const rockGate=app.slice(app.indexOf('function denseRockToolHit('),app.indexOf('async function applySurfaceEdit('));
  assert.match(rockGate,/o\.original\??\.userData\?\.lithic/);
  assert.doesNotMatch(rockGate,/lithic\s*===\s*true/);
});
