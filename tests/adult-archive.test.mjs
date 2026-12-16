import test from 'node:test';
import assert from 'node:assert/strict';
import {Archive,initial,normalize,legacyAdult,forForm} from '../web/archive.js';

const seed=1731,slot='vmm.formlab.1';
const edit=at=>({x:.25,y:.48,z:.2,r:.12,bud:19800521,at});
function memory(){
  let text=null,writes=0;
  return {getItem:()=>text,setItem:(_,v)=>{text=v;writes++;},writes:()=>writes};
}

test('no-op migration keeps exact V16 records, literal old cuts and locked V7 variants',()=>{
  for(const id of ['tree','plant','fantasy','rock','cliff','mineral','dense']){
    const q=initial(id);
    assert.equal(JSON.stringify(normalize(q,id)),JSON.stringify(q));
    for(const unsafe of [14,15.5,NaN,Infinity,'284'])
      assert.equal(normalize({...q,adultStart:unsafe},id).adultStart,undefined);
    if(!['tree','plant','fantasy','dense'].includes(id))
      assert.equal(normalize({...q,adultStart:284},id).adultStart,undefined);
  }
  const s=memory(),legacy={seed,growth:1.17,edits:[edit(67),{...edit(117),tool:'crosscut'}]};
  s.setItem(slot,JSON.stringify({id:'tree',variants:{tree:legacy},histories:{tree:[legacy]}}));
  const book=new Archive(s,'?mau=tree'),prior=s.getItem();
  assert.equal(book.canPrune,false);
  assert.equal(book.adultRecipe('tree',book.view,'choose',{adultEligible:true,evolutionEnd:200}),null);
  assert.equal(normalize({...legacy,adultStart:300},'tree').adultStart,undefined);
  assert.deepEqual(book.current,legacy);
  assert.deepEqual(book.bag.histories.tree,[legacy]);
  assert.equal(s.getItem(),prior);
});


test('Protected V18 snapshots use a separate durable window from new ordinary plant actions',()=>{
  const id='plant',s=memory();
  const state=at=>({seed,growth:at/100,edits:[edit(at)],adultStart:320});
  const stamps=Array.from({length:24},(_,i)=>370+i);
  s.setItem(slot,JSON.stringify({id,variants:{[id]:state(400)},histories:{[id]:stamps.map(state)}}));
  const book=new Archive(s,'?mau=plant&seed=28877');
  assert.equal(book.bag.histories.plant.length,25);
  for(let i=0;i<24;i++){
    const at=220+i;
    book.commit('plant',{...book.current,growth:at/100,edits:[edit(at)]},'edit');
  }
  const reopened=new Archive(s,'?mau=plant');
  const archived=reopened.bag.histories.plant.filter(q=>legacyAdult(id,q));
  const ordinary=reopened.bag.histories.plant.filter(q=>!legacyAdult(id,q));
  assert.equal(ordinary.length,24);
  assert.deepEqual(archived.map(q=>q.finiteAdultEnd),[...stamps,400]);
  for(const q of archived){assert.equal(q.adultStart,320);assert.deepEqual(q.edits,[edit(q.finiteAdultEnd)]);}
});

test('Inactive V18 metadata stays invisible to Worker options and does not revive on storage failure',()=>{
  const id='fantasy',old={seed,growth:.76,edits:[edit(76)],adultStart:231};
  const json=JSON.stringify({id,variants:{[id]:old}});
  const s={getItem:()=>json,setItem:()=>{throw Error('QuotaExceededError');}};
  const a=new Archive(s,'?mau='+id),q=forForm(id,a.current);
  assert.equal(a.current.finiteAdultEnd,null);assert.equal(q.adultStart,undefined);
  assert.equal(a.commit(id,{...q,growth:6.53,edits:[...q.edits,edit(653)]},'edit'),false);
  assert.equal(a.current.edits.at(-1).at,653);assert.equal(a.current.finiteAdultEnd,null);
  assert.equal(forForm(id,a.current).adultStart,undefined);assert.deepEqual(JSON.parse(s.getItem()).variants[id],old);
});
