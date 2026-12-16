import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {makeForm} from '../web/forms.js';
import {growMatter,plannedWeather,organKey} from '../web/living-growth.js';

const fetch=(id,raw,seed=1731,edits=[],previewPhase)=>makeForm(id,{
  seed,growth:raw/100,edits,...(id==='tree'?{treeBehavior:'original'}:{}),
  ...(previewPhase===undefined?{}:{previewPhase})
});
function meshHash(r,attribute='position'){
  const h=createHash('sha256');
  for(const x of r.object.children)h.update(x.geometry.attributes[attribute].array);
  return h.digest('hex');
}
function partHash(r){
  const h=createHash('sha256');
  for(const x of r.object.children){
    h.update(x.geometry.index.array);
    for(const a of Object.values(x.geometry.attributes))h.update(a.array);
  }
  return h.digest('hex');
}
const buds=(r)=>new Set(r.object.children.slice(1).flatMap(m=>Array.from(m.geometry.attributes.bud.array)));
const inspect=(r)=>{
  for(const m of r.object.children)
    assert.ok(m.geometry.attributes.position.array.every(Number.isFinite),'all rendered points finite');
};
for(const [id,raw] of [['tree',33],['plant',71],['fantasy',67],['plant',110]]){
  test(id+' really evaluates interior fractions at '+raw+' while terminal geometry is unchanged',()=>{
    const a=fetch(id,raw),b=fetch(id,raw+1);
    const q=fetch(id,raw,1731,[],raw+.25),r=fetch(id,raw,1731,[],raw+.5),t=fetch(id,raw,1731,[],raw+.75);
    assert.equal(q.stats.previewPhase,raw+.25,'a distinct preview time is returned');
    assert.equal(t.stats.phase,raw,'do not round events forward');
    assert.equal(q.stats.evolutionEnd,a.stats.evolutionEnd,'canonical biological horizon does not depend on preview minute');
    assert.equal(meshHash(a),meshHash(fetch(id,raw+1,1731,[],raw)),'exact endpoint with preview agrees with stamped shape');
    assert.equal(partHash(b),partHash(fetch(id,raw,1731,[],raw+1)),'exact endpoint keeps every indexed mesh channel');
    assert.equal(new Set([a,q,r,t,b].map(v=>meshHash(v))).size,5,'living positions actually change at all intermediate phases');
    for(const v of [q,r,t])inspect(v);
  });
}
const edits=JSON.parse(readFileSync(new URL('./fixtures/truc-lien-6787.json',import.meta.url)));
const cut=edits.find(x=>x.role==='terminal'&&x.edit.at===62).edit;
test('recorded flower pruning stays exact and sprouts/unfolds continuously on a new lineage',()=>{
  const id='plant',seed=6787,pre=fetch(id,62,seed,[cut],61.99),exact=fetch(id,61,seed,[cut],62),right=fetch(id,62,seed,[cut],62.01);
  assert.equal(pre.stats.editsApplied,0);assert.ok(buds(pre).has(cut.bud));
  assert.equal(exact.stats.editsApplied,1);assert.equal(right.stats.editsApplied,1);
  assert.ok(!buds(exact).has(cut.bud)&&!buds(right).has(cut.bud));
  assert.equal(partHash(exact),partHash(fetch(id,62,seed,[cut])));
  const view=t=>growMatter(id,{seed,growth:Math.floor(t)/100,edits:[cut],previewPhase:t});
  function newFloret(r,a=r.base){
    const f=a.organs.find(o=>o.type==='bloom'&&o.induced);
    return f?{key:organKey(a,f),age:f.age,len:f.len}:a.children.map(c=>newFloret(r,c)).find(Boolean);
  }
  assert.equal(newFloret(view(87.25)),undefined);
  const onset=[87.3,87.5,87.75,88].map(t=>newFloret(view(t)));
  assert.ok(onset[0].len<onset.at(-1).len*.05,'initial volume grows from its actual meristem, not a whole finite pop');
  for(let i=1;i<onset.length;i++)assert.ok(onset[i].len>onset[i-1].len);
  const mature=[92.25,92.5,92.75,93].map(t=>newFloret(view(t)));
  assert.equal(new Set(mature.map(x=>x.key)).size,1);
  assert.notEqual(mature[0].key,cut.bud);
  for(let i=1;i<mature.length;i++){
    assert.ok(mature[i].age>mature[i-1].age,'petal opening increases inside the same whole tick');
    assert.ok(mature[i].len>mature[i-1].len,'actual new petal geometry grows, not world scaling');
  }
});
test('natural weather uses its exact stamp, even in tiny increments across a real branch cut',()=>{
  const seed=75,at=plannedWeather(seed);
  assert.ok(at>15);
  const before=fetch('tree',at,seed,[],at-.01),present=fetch('tree',at-1,seed,[],at),after=fetch('tree',at,seed,[],at+.01);
  assert.equal(before.stats.naturalState,'pending');
  assert.equal(before.stats.naturalEvents,0);
  assert.equal(present.stats.naturalState,after.stats.naturalState);
  assert.equal(present.stats.naturalEvents,1);
  assert.equal(meshHash(present),meshHash(fetch('tree',at,seed)));
});
