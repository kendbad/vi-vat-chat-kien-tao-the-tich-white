// Pure contact, structure and causal tests; not an estimate of iPhone FPS.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {makeBed,makeField} from '../web/fields.js';
import {addSurface,generateDense,succession} from '../web/dense.js';

const specimen=(seed,growth=.95,edits=[])=>addSurface(makeField('dense',{seed,growth,edits}));
const id=p=>p.kind+':'+p.id;
const digest=result=>{
  const h=createHash('sha256');
  for(const o of [result.object,result.structure])o.traverse(node=>{
    if(!node.geometry)return;
    for(const a of Object.values(node.geometry.attributes))h.update(a.array);
    if(node.geometry.index)h.update(node.geometry.index.array);
  });
  return h.digest('hex');
};

test('Bích Tuyền: deterministic three-dimensional propagation; humidity affects occupancy',()=>{
  const bed=makeBed('dense'),m=bed.materialAt;
  const young=succession(bed,{growth:.15}),mature=succession(bed);
  assert.ok(mature.live.length>young.live.length);
  for(const p of mature.live){
    assert.ok(p.depth>0&&p.age>0);
    if(p.prev===-1){assert.equal(p.source,p.id);continue}
    const q=mature.cells[p.prev];
    assert.equal(q.source,p.source);
    assert.ok(q.arrival<p.arrival);
    assert.ok(Math.abs(q.y-p.y)<=.17);
  }
  const occupancy=wet=>succession({...bed,materialAt:(...xyz)=>({...m(...xyz),wet})}).live.length;
  assert.ok(occupancy(.9)>occupancy(.1)*2);
  const before=specimen(1731,.15),after=specimen(1731);
  assert.ok(Object.keys(before.ecology.species).length<Object.keys(after.ecology.species).length);
  assert.ok(before.ecology.triangles<after.ecology.triangles);
  assert.equal(digest(after),digest(specimen(1731)));
  assert.notEqual(digest(after),digest(specimen(9109)));
});

// Every face edge must be paired in reverse, not just doubled in place.
// Also check each connected organ has a root inside the actual substrate.
function check(result,cut){
  const {ecology:e}=result;
  assert.ok(e.mantleVertices>0&&e.occupied>0);
  for(const p of e.roots){
    assert.ok(p.attachY<p.contactY);
    assert.ok(result.sample(p.x,p.attachY,p.z).solid);
    assert.ok(Math.abs(result.surfaceY(p.x,p.z)-p.y)<.018);
    assert.ok(p.organs>0);
  }
  let tris=0;
  for(const child of result.object.children){
    if(child.material.userData.lithic)continue;
    const g=child.geometry,idx=g.index.array,P=g.attributes.position.array,N=P.length/3;
    assert.ok(g.attributes.density.array.every(x=>x>=0&&x<=1));
    for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite));
    const parent=new Int32Array(N).map((_,i)=>i),edges=new Map();
    const root=i=>{while(parent[i]!==i)i=parent[i];return i};
    function edge(a,b){
      const key=Math.min(a,b)*N+Math.max(a,b);
      const dir=a<b?1:-1;
      if(!edges.has(key))edges.set(key,dir);
      else {assert.equal(edges.get(key),-dir);edges.set(key,0)}
    }
    for(let i=0;i<idx.length;i+=3){
      const a=idx[i],b=idx[i+1],c=idx[i+2];
      assert.ok(a<N&&b<N&&c<N&&a!==b&&b!==c&&a!==c);
      edge(a,b);edge(b,c);edge(c,a);
      parent[root(c)]=parent[root(b)]=root(a);
      tris++;
    }
    assert.ok([...edges.values()].every(d=>d===0),child.name+' must be closed');
    const components=new Set(),supported=new Set();
    for(let i=0;i<N;i++){
      const x=P[3*i],y=P[3*i+1],z=P[3*i+2],k=root(i);
      components.add(k);
      if(cut)assert.ok((x-cut.x)**2+(y-cut.y)**2+(z-cut.z)**2>(cut.r-.001)**2);
      if(!supported.has(k)&&result.sample(x,y,z).solid)supported.add(k);
    }
    assert.equal(components.size,supported.size,child.name+' must not float');
  }
  assert.equal(tris,e.triangles);
}

test('Bích Tuyền: every organ on three beds is closed, finite and physically rooted',()=>{
  for(const seed of [1731,9109,32129])check(specimen(seed));
});

test('Bích Tuyền: cutting a rooted patch never plants replacements elsewhere',()=>{
  const uncut=specimen(1731),p=uncut.ecology.roots[0];
  const cut={x:p.x,y:p.y,z:p.z,r:.41};
  const result=specimen(1731,.95,[cut]);
  assert.ok(result.ecology.roots.length<uncut.ecology.roots.length);
  assert.ok(result.ecology.occupied<uncut.ecology.occupied);
  assert.ok(result.ecology.triangles<uncut.ecology.triangles);
  const initial=new Set(uncut.ecology.roots.map(id));
  assert.ok(result.ecology.roots.every(q=>id(p)!==id(q)&&initial.has(id(q))));
  check(result,cut);
});

test('Bích Tuyền: severing a fern must not reroll undamaged fronds',()=>{
  const uncut=specimen(1731),p=uncut.ecology.roots.find(q=>q.kind==='Quyển diệp');
  const cut={x:p.x,y:p.y+.43,z:p.z,r:.27};
  const result=specimen(1731,.95,[cut]);
  assert.ok(result.ecology.triangles<uncut.ecology.triangles);
  function outside(scene){
    const g=scene.object.children.find(m=>m.material.userData.surface===3).geometry;
    const list=new Set(),P=g.attributes.position.array;
    for(let i=0;i<P.length;i+=3){
      const x=P[i],y=P[i+1],z=P[i+2];
      if((x-cut.x)**2+(y-cut.y)**2+(z-cut.z)**2>.46**2)list.add([x,y,z].join(':'));
    }
    return list;
  }
  const initial=outside(uncut),remaining=outside(result);
  assert.ok(remaining.size>0);
  for(const point of remaining)assert.ok(initial.has(point));
  check(result,cut);
});

test('Diễn hóa: phases grow on one deterministic spring bed without relocating undamaged roots',()=>{
  for(const seed of [1731,9109,32129]){
    const stages=[.15,.38,.55,.72,.95,1].map(growth=>generateDense({seed,growth}));
    const terrain=stages[0].stats.volume;
    for(let i=1;i<stages.length;i++){
      const previous=stages[i-1],current=stages[i];
      assert.equal(current.stats.volume,terrain);
      assert.ok(current.stats.occupied>previous.stats.occupied);
      assert.ok(current.ecology.triangles>=previous.ecology.triangles);
      const p=new Map(current.ecology.roots.map(q=>[id(q),q]));
      for(const q of previous.ecology.roots){
        const same=p.get(id(q));
        assert.ok(same,'Established roots must stay fixed when the rocks do not move');
        assert.deepEqual([same.x,same.attachY,same.z],[q.x,q.attachY,q.z]);
      }
    }
    check(stages.at(-1));
  }
});

test('Diễn hóa: chronological incision leaves a permanent rock void, then damp scars recolonize',()=>{
  for(const seed of [1731,9109,32129]){
    const mature=generateDense({seed}),p=mature.ecology.roots.find(q=>q.kind==='Quyển diệp');
    const cut={x:p.x,y:p.y-.038,z:p.z,r:.35,at:55},edits=[cut];
    const chronological=growth=>generateDense({seed,growth,edits});
    const before=chronological(.54),same=generateDense({seed,growth:.54});
    assert.equal(digest(before),digest(same));
    assert.equal(before.stats.editsApplied,0);
    assert.ok(before.sample(cut.x,cut.y,cut.z).solid);
    const fresh=chronological(.55),held=chronological(.59),late=chronological(1);
    assert.equal(fresh.stats.editsApplied,1);
    assert.ok(fresh.stats.volume<before.stats.volume);
    assert.ok(fresh.stats.scarPores>0);
    assert.equal(fresh.stats.recolonizedPores,0);
    assert.equal(held.stats.recolonizedPores,0);
    assert.ok(late.stats.recolonizedPores>0);
    assert.ok(late.stats.recolonizedPores<=late.stats.scarPores);
    assert.equal(late.stats.volume,fresh.stats.volume);
    for(const stage of [fresh,held,late]){
      assert.ok(!stage.sample(cut.x,cut.y,cut.z).solid);
      const surviving=new Map(stage.ecology.roots.map(q=>[id(q),q]));
      for(const q of before.ecology.roots){
        if(Math.hypot(q.x-cut.x,q.z-cut.z)<.61)continue;
        const key=surviving.get(id(q));
        assert.ok(key,'Outside the scar existing roots must survive');
        assert.deepEqual([key.x,key.attachY,key.z],[q.x,q.attachY,q.z]);
      }
    }
    const recolonized=late.ecology.roots.filter(q=>q.scar);
    assert.ok(recolonized.length>0);
    for(const q of recolonized){
      assert.equal(q.kind,'Rêu mầm');assert.ok(q.age<.9);
      assert.ok(late.sample(q.x,q.attachY,q.z).solid);
    }
    assert.equal(digest(chronological(.54)),digest(before),'Scrub backward must not retain a scar');
    assert.equal(digest(chronological(1)),digest(late),'Scrub forward must replay the same scar');
    check(fresh,cut);check(late);
  }
});

test('Diễn hóa: two differently dated scars replay and can be undone independently',()=>{
  const seed=1731,mature=generateDense({seed});
  const p=mature.ecology.roots.find(q=>q.id===2897&&q.kind==='Rêu mầm');
  const q=mature.ecology.roots.find(q=>q.kind==='Quyển diệp');
  const cut={x:p.x,y:p.y-.024,z:p.z,r:.335,at:50};
  const later={x:q.x,y:q.y-.034,z:q.z,r:.28,at:83};
  const onlyFirst=growth=>generateDense({seed,growth,edits:[cut]});
  const both=growth=>generateDense({seed,growth,edits:[cut,later]});
  const early=both(.82),one=onlyFirst(.82),two=both(.83);
  const healed=both(1),withoutSecond=onlyFirst(1);
  assert.equal(digest(early),digest(one));
  assert.equal(two.stats.editsRecorded,2);
  if(two.stats.appliedEditIndices)assert.equal(two.stats.editsApplied,2);
  assert.ok(two.stats.volume<early.stats.volume);
  assert.equal(healed.stats.volume,two.stats.volume);
  assert.ok(!healed.sample(cut.x,cut.y,cut.z).solid);
  assert.ok(!healed.sample(later.x,later.y,later.z).solid);
  assert.ok(!withoutSecond.sample(cut.x,cut.y,cut.z).solid);
  assert.ok(withoutSecond.sample(later.x,later.y,later.z).solid);
  // Saved edit records are plain data; the history doesn't depend on
  // any mutable model state or the path the slider took.
  const saved=JSON.parse(JSON.stringify({seed,growth:1,edits:[cut,later]}));
  assert.equal(digest(generateDense(saved)),digest(healed));
});

test('Diễn hóa: empty or duplicate cuts do not change the material signature',()=>{
  const seed=1731,growth=1,mature=generateDense({seed,growth});
  const p=mature.ecology.roots.find(q=>q.id===2897&&q.kind==='Rêu mầm');
  const cut={x:p.x,y:p.y-.024,z:p.z,r:.335,at:99};
  const at=g=>generateDense({seed,growth:g,edits:[cut]});
  const before=at(.98),after=at(growth);
  assert.equal(before.stats.phase,98);assert.equal(after.stats.phase,100);
  assert.ok(before.sample(cut.x,cut.y,cut.z).solid);
  assert.ok(!after.sample(cut.x,cut.y,cut.z).solid);
  assert.notEqual(mature.stats.editSignature,after.stats.editSignature);
  const empty={x:90,y:90,z:90,r:.3,at:100};
  const noop=generateDense({seed,growth,edits:[cut,cut,empty]});
  assert.equal(noop.stats.editSignature,after.stats.editSignature);
  assert.equal(noop.stats.editsApplied,after.stats.editsApplied);
});

test('Diễn hóa mở: settlement ends at the actual reachable capacity, not at 100',()=>{
  const ends=[];
  for(const seed of [1731,9109,32129]){
    const early=generateDense({seed,growth:.15}),at100=generateDense({seed,growth:1});
    assert.equal(early.stats.phase,15);
    const end=early.stats.evolutionEnd;
    assert.equal(at100.stats.evolutionEnd,end);
    assert.ok(end>100);
    const prior=generateDense({seed,growth:(end-1)/100}),terminal=generateDense({seed,growth:end/100});
    const late=generateDense({seed,growth:(end+80)/100});
    assert.equal(terminal.stats.occupied,terminal.stats.settledOccupancy);
    assert.ok(terminal.stats.occupied>at100.stats.occupied);
    assert.notEqual(terminal.stats.editSignature,prior.stats.editSignature);
    assert.equal(terminal.stats.volume,at100.stats.volume);
    assert.equal(late.stats.evolutionEnd,end);
    assert.equal(late.stats.phase,end+80);
    assert.equal(digest(late),digest(terminal),'No drift once every reachable pore has matured');
    ends.push(end);
  }
  assert.equal(new Set(ends).size,ends.length,'Different real paths lead to different completion ages');
});

test('Diễn hóa mở: a late viable scar grows again, but a sterile cavity does not extend the clock',()=>{
  const seed=1731,r=generateDense({seed,growth:1});
  const end=r.stats.evolutionEnd,growth=end/100,natural=generateDense({seed,growth});
  const seat=natural.ecology.roots.find(q=>q.id===2897&&q.kind==='Rêu mầm');
  const wet={x:seat.x,y:seat.y-.024,z:seat.z,r:.335,at:end};
  const dry={x:0,y:.045,z:0,r:.14,at:end};
  const future=g=>generateDense({seed,growth:g,edits:[wet]});
  const before=future((end-1)/100),plainBefore=generateDense({seed,growth:(end-1)/100});
  assert.equal(digest(before),digest(plainBefore));
  const cut=future(growth),terminal=cut.stats.evolutionEnd;
  assert.equal(cut.stats.editsApplied,1);
  assert.ok(cut.stats.volume<natural.stats.volume);
  assert.equal(cut.stats.recolonizedPores,0);
  assert.ok(cut.stats.scarPores>0&&cut.stats.scarEvolutionEnd>wet.at);
  assert.ok(terminal>wet.at+45,'A fresh viable scar has pending material growth even after the old end');
  const healed=future(terminal/100),later=future((terminal+80)/100);
  assert.equal(healed.stats.evolutionEnd,terminal);
  assert.ok(healed.stats.recolonizedPores>0);
  assert.equal(healed.stats.volume,cut.stats.volume);
  assert.notEqual(healed.stats.editSignature,cut.stats.editSignature);
  assert.equal(digest(healed),digest(later));
  assert.ok(!healed.sample(wet.x,wet.y,wet.z).solid,'Recovering tissue must not replace missing rock');
  const sterile=generateDense({seed,growth,edits:[dry]});
  const still=generateDense({seed,growth:(end+80)/100,edits:[dry]});
  assert.ok(sterile.stats.volume<natural.stats.volume);
  assert.equal(sterile.stats.scarPores,0);
  assert.equal(sterile.stats.editsApplied,1);
  assert.equal(sterile.stats.evolutionEnd,end);
  assert.equal(digest(sterile),digest(still),'A cavity without a host-facing wet nursery must not move');

  const oldEnd=[{...wet,at:100}];
  const at100=generateDense({seed,growth:1,edits:oldEnd});
  const after100=generateDense({seed,growth:1.40,edits:oldEnd});
  assert.equal(at100.stats.recolonizedPores,0);
  assert.ok(after100.stats.recolonizedPores>0);
  assert.equal(after100.stats.volume,at100.stats.volume);
});
