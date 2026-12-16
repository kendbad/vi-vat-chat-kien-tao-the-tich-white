import test from 'node:test';
import assert from 'node:assert/strict';
import * as archive from '../web/archive.js';
const {Archive,forForm,normalize}=archive;
const key='vmm.formlab.1',seed=1731;
const event=(at)=>({x:.43,y:.57,z:.05,r:.1,bud:2189800000+at,at});
const view=(b,at)=>b.commit(b.id,{...b.current,growth:at/100},'seek');
const moveFor=(id,e,at)=>({piece:`${id}:${seed}:${e.at}:tip`,at,x:.32,z:-2.07,
  cut:JSON.stringify([e.x,e.y,e.z,e.r,e.at,e.bud,null])});
function memory(id,value,history=[]){
  let text=JSON.stringify({id,variants:{[id]:value},histories:{[id]:history}}),writes=0;
  return {getItem:()=>text,setItem:(k,v)=>{assert.equal(k,key);text=v;writes++;},writes:()=>writes};
}
const sample=(id,date=80)=>({seed,growth:date/100,edits:[event(date)],adultStart:250,
  ...(id==='tree'?{treeBehavior:'original'}:{})});

for(const id of ['tree','plant','fantasy','dense'])test(id+': a genuinely used V18 archive migrates to an immutable finite horizon',()=>{
  const before=sample(id),later=event(440),placement=moveFor(id,later,550);
  const archived={...before,growth:5.5,edits:[...before.edits,later],placementV1:[placement]};
  const s=memory(id,archived,[before]),raw=s.getItem(),b=new Archive(s,'?mau='+id);
  assert.equal(b.current.adultStart,250);assert.equal(b.current.finiteAdultEnd,550);
  assert.equal(archive.legacyAdult(id,b.current),true);
  assert.deepEqual(b.current.edits,archived.edits);assert.deepEqual(b.current.placementV1,archived.placementV1);
  assert.equal(b.current.growth,5.5);assert.equal(forForm(id,b.view).finiteAdultEnd,550);
  assert.equal(b.canPrune,true,'preserved V18 tracks remain editable');
  view(b,321);assert.equal(s.getItem(),raw);assert.equal(s.writes(),0);
  const extra=event(930);b.commit(id,{...b.current,growth:9.3,edits:[...archived.edits,extra]},'edit');
  assert.equal(b.current.finiteAdultEnd,550);assert.equal(b.current.edits.at(-1).at,930);
  const reopened=new Archive(s,'?mau='+id);
  assert.equal(reopened.current.finiteAdultEnd,550);assert.deepEqual(reopened.current.edits,b.current.edits);
  reopened.commit(id,reopened.undo,'undo');assert.deepEqual(reopened.current.edits,archived.edits);
  assert.equal(reopened.current.finiteAdultEnd,550);assert.deepEqual(reopened.current.placementV1,[placement]);
  reopened.commit(id,reopened.undo,'undo');assert.deepEqual(reopened.current.edits,before.edits);
  assert.equal(reopened.current.finiteAdultEnd,550,'same-track Undo cannot move the original finite horizon');
});

test('An unused old marker is disabled; a new late physical edit must not turn adult growth back on',()=>{
  const old=sample('dense'),s=memory('dense',old),b=new Archive(s,'?mau=dense');
  assert.equal(b.current.finiteAdultEnd,null);assert.equal(b.current.adultStart,250);
  assert.equal(archive.legacyAdult('dense',b.current),false);
  assert.equal(forForm('dense',b.current).adultStart,undefined);assert.ok(!Object.hasOwn(b.view,'finiteAdultEnd'));
  assert.equal(b.adultRecipe('dense',b.view,'choose',{adultEligible:true,evolutionEnd:600}),null);
  const e=event(580);
  b.commit('dense',{...b.view,growth:5.8,edits:[...old.edits,e]},'edit');
  assert.equal(b.current.adultStart,250);assert.equal(b.current.finiteAdultEnd,null);assert.equal(archive.legacyAdult('dense',b.current),false);
  const b2=new Archive(s,'?mau=dense');
  assert.equal(b2.current.edits.at(-1).at,580);assert.equal(b2.current.finiteAdultEnd,null);
  assert.equal(b2.view.adultStart,undefined);assert.equal(b2.undo.finiteAdultEnd,null);
});

test('An explicit new seed cannot borrow a stored V18 epoch; the old variant stays available to Undo',()=>{
  const id='dense',old=sample(id,401),s=memory(id,old),b=new Archive(s,'?mau=dense&seed=27717');
  const raw=s.getItem();assert.equal(b.current.seed,27717);assert.equal(b.current.adultStart,undefined);
  assert.equal(b.undo.seed,seed);assert.equal(b.undo.finiteAdultEnd,401);assert.equal(s.getItem(),raw);
  b.commit(id,b.view,'choose');assert.equal(s.writes(),1);assert.equal(b.current.adultStart,undefined);
  const b2=new Archive(s,'?mau=dense');assert.equal(b2.undo.finiteAdultEnd,401);
  b2.commit(id,b2.undo,'undo');assert.equal(b2.current.seed,seed);assert.equal(forForm(id,b2.view).finiteAdultEnd,401);
  assert.equal(b2.current.edits[0].at,401);
});

test('The V7 edited tree is unchanged; an invalid placement cannot activate a mature model',()=>{
  const {treeBehavior,...t}=sample('tree',400);
  const q=normalize(t,'tree');assert.equal(q.adultStart,undefined);assert.equal(q.finiteAdultEnd,undefined);
  const x=sample('plant'),s=memory('plant',{...x,placementV1:[{...moveFor('plant',x.edits[0],550),cut:'invalid'}]});
  const b=new Archive(s,'?mau=plant');assert.equal(b.current.finiteAdultEnd,null);assert.equal(b.view.adultStart,undefined);
  const no=new Archive(memory('plant',undefined),'?mau=plant'),phase=Math.round(no.current.growth*100);
  assert.equal(no.adultRecipe('plant',no.view,'choose',{adultEligible:true,evolutionEnd:600}),null);
  no.commit('plant',{...no.view,adultStart:400,finiteAdultEnd:600},'edit',
    {verifiedAdultStats:{phase,evolutionIndefinite:true,evolutionEnd:400}});
  assert.equal(no.current.adultStart,undefined,'new/default never starts the retired automatic behavior');
});
