import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeBed,BEDS} from '../web/geomatter.js';
import {makeField,restoreField} from '../web/fields.js';
import {growCrystals} from '../web/geocrystal.js';

// The independent qa/geometry.mjs audits winding and edge incidence; these
// tests deliberately query the matter field before display and after replay.
for(const id of ['rock','cliff','dense','mineral']){
  test(id+': density throughout the interior; exposure and erosion',()=>{
    const detail=.57,opts={seed:1731,detail};
    const b=makeBed(id,{...opts,growth:.95}),m=b.unit;
    const first=makeBed(id,{...opts,growth:.15});
    const last=makeBed(id,{...opts,growth:.95,seed:9109});
    assert.notEqual(last.stats.volume,b.stats.volume,'seed changes morphology, not just pigment');
    if(id==='rock')assert(b.stats.volume<first.stats.volume,'karst dissolution');
    if(id==='cliff'||id==='dense')assert(b.stats.volume>first.stats.volume,'uplift or deposition');
    assert(!b.sample(2*m,m,0).solid);
    assert(Number.isNaN(b.surfaceY(0,2*m)));
    const facies=new Set();
    for(let k=0;k<130;k++){
      const x=.71*m*Math.cos(k*1.71),z=.49*m*Math.sin(k*6.13);
      const y=b.surfaceY(x,z);
      if(!Number.isFinite(y)) continue;
      assert(Math.abs(b.field(x,y,z))<1.e-6*m,'interpolated surface mismatch');
      const n=b.normalAt(x,y,z);assert(Math.abs(Math.hypot(...n)-1)<1.e-6);
      for(let j=1;j<10;j++){
        const p=b.sample(x,y*j/10,z);
        if(!p.solid){assert.equal(p.density,0);continue}
        facies.add(p.type);assert(p.density>0&&p.density<=1);
        for(const measure of [p.wet,p.hard,p.vein,p.ion])assert(measure>=0&&measure<=1);
      }
    }
    assert.equal(facies.size,4,'phase diversity');
  });
  test(id+': local 3D removal, idempotence, volume balance and save/restore',()=>{
    const detail=.61,opts={seed:1731,detail,growth:.95};
    const f=makeField(id,opts),m=BEDS[id].unit;
    const y=f.surfaceY(0,0)-.035*m;
    const cut={x:0,y,z:0,r:.18*m};
    assert(f.sample(0,y,0).solid);
    const g=makeField(id,{...opts,edits:[cut]});
    const h=makeField(id,{...opts,edits:[cut,cut]});
    assert(g.stats.removed>0&&!g.sample(0,y,0).solid);
    assert.equal(g.stats.volume,h.stats.volume);assert.equal(g.stats.removed,h.stats.removed);
    const err=Math.abs(g.stats.volume+g.stats.removed-f.stats.volume)/f.stats.volume;
    assert(err<1.e-10,'ledger');
    const serialized=JSON.parse(JSON.stringify(g.recipe));
    const restored=restoreField(serialized);
    assert.deepEqual(g.stats,restored.stats);
    for(let i=0;i<g.object.children.length;i++){
      assert.deepEqual(g.object.children[i].geometry.attributes.position.array,
        restored.object.children[i].geometry.attributes.position.array);
    }
    assert(!restoreField(serialized,{detail:.77}).sample(0,y,0).solid,'world-space edit survives resolution change');
    assert.throws(()=>restoreField({...serialized,version:'unknown'}));
  });
}

test('mineral: growth fronts move independently of the matrix; cleavage removes bonded volume',()=>{
  const opts={seed:32129,detail:.72},stages=[.15,.4,.65,.95].map(growth=>{
    const b=makeBed('mineral',{...opts,growth});
    return {bed:b,g:growCrystals(b)};
  });
  for(let i=1;i<stages.length;i++){
    assert.equal(stages[i-1].bed.stats.volume,stages[i].bed.stats.volume);
    assert(stages[i-1].g.crystalVolume<stages[i].g.crystalVolume);
  }
  const {bed,g}=stages[3];
  // Test a strictly internal point of the tallest crystal, not a rock probe.
  const crystal=g.gems.reduce((a,b)=>a.H>b.H?a:b);
  const points=crystal.faces.flatMap(f=>f.poly);
  const p=crystal.root.map((_,k)=>points.reduce((s,r)=>s+r[k],0)/points.length);
  assert(!bed.sample(...p).solid&&g.sample(...p).solid);
  const [x,y,z]=p,cut={x,y,z,r:crystal.width*1.8};
  const absent=growCrystals(makeBed('mineral',{...opts,growth:.95,edits:[cut]}));
  assert(!absent.sample(...p).solid&&absent.crystalRemoved>0);
  assert(Math.abs(absent.crystalVolume+absent.crystalRemoved-g.crystalVolume)<1e-9);
  const remote=growCrystals(makeBed('mineral',{...opts,growth:.95,edits:[{...cut,x:x+18}]}));
  assert.equal(g.crystalVolume,remote.crystalVolume,'remote cut cannot regrow or cull crystals');
});

for(const id of ['rock','cliff','mineral'])test(id+': Diễn hóa replays fixed material scars only after their original phase',()=>{
  const opts={seed:1731,detail:.65},unit=BEDS[id].unit;
  const at=55, event=makeField(id,{...opts,growth:at/100}),early=makeField(id,{...opts,growth:.37});
  const late=makeField(id,{...opts,growth:.93});
  // Interior point shared by both phase bodies (not a paint-only surface test).
  let p;
  for(let i=0;i<13&&!p;i++){
    const a=.21+.032*i,x=a*unit,z=.12*unit,y=event.surfaceY(x,z)-.074*unit;
    if(event.sample(x,y,z).solid&&late.sample(x,y,z).solid)p=[x,y,z];
  }
  assert(p,'could not test common matter');
  const [x,y,z]=p,e={x,y,z,r:.115*unit,at};
  const dormant=makeField(id,{...opts,growth:.37,edits:[e]});
  assert.equal(dormant.stats.phase,37);
  assert.equal(dormant.stats.editsApplied,0);
  assert.equal(dormant.stats.volume,early.stats.volume);
  assert.deepEqual(dormant.recipe.edits,[e]);
  for(let i=0;i<dormant.object.children.length;i++){
    assert.deepEqual(dormant.object.children[i].geometry.attributes.position.array,
      early.object.children[i].geometry.attributes.position.array);
  }
  const hit=makeField(id,{...opts,growth:at/100,edits:[e]});
  assert.equal(hit.stats.editsApplied,1);
  assert.equal(hit.stats.phase,at);
  assert(!hit.sample(x,y,z).solid);
  const future=makeField(id,{...opts,growth:.93,edits:[e,e]});
  assert.equal(future.stats.editsApplied,1,'duplicated reference cannot count twice');
  assert(!future.sample(x,y,z).solid);
  assert(future.stats.volume<late.stats.volume);
  assert.notDeepEqual(future.object.children.at(-1).geometry.attributes.position.array,
    hit.object.children.at(-1).geometry.attributes.position.array);
  const replay=restoreField(JSON.parse(JSON.stringify(future.recipe)),{detail:.78});
  assert(!replay.sample(x,y,z).solid,'world cut must survive a different mesh resolution');
  const restored=restoreField({...future.recipe,version:'lithic-2',edits:[{x,y,z,r:e.r}]});
  assert(!restored.sample(x,y,z).solid,'legacy archives lack a timestamp but keep edits');
});

test('Tụ Tinh: future crystal matter is not a target of an earlier miss in air',()=>{
  const seed=1731, opts={seed,detail:.65}, draft=makeBed('mineral',{...opts,growth:.95});
  const later=growCrystals(draft),before=growCrystals(makeBed('mineral',{...opts,growth:.17}));
  const g=later.gems.filter(o=>o.size===0).sort((a,b)=>b.H-a.H)[0];
  const p=g.root.map((x,k)=>x+g.axis[k]*g.H*.68);
  assert(later.sample(...p).solid&&!before.sample(...p).solid);
  assert.equal(later.sample(...p).nucleus,g.id);
  const [x,y,z]=p,r=g.width*.28;
  const hypothetical=growCrystals(makeBed('mineral',{...opts,growth:.95,edits:[{x,y,z,r,at:17}]}));
  assert.equal(hypothetical.editsApplied,0);
  assert.equal(hypothetical.crystalVolume,later.crystalVolume);
  assert.deepEqual(hypothetical.sample(...p),later.sample(...p));
  const at95=growCrystals(makeBed('mineral',{...opts,growth:.95,edits:[{x,y,z,r,at:95}]}));
  assert.equal(at95.editsApplied,1);
  assert(!at95.sample(...p).solid&&at95.crystalRemoved>0);
});

test('Tụ Tinh: natural cleavage is conditional, scheduled once and causal',()=>{
  const k=32129,read=(growth,edits=[])=>growCrystals(makeBed('mineral',{seed:k,growth,edits,detail:.68}));
  assert.equal(growCrystals(makeBed('mineral',{seed:1731,growth:1})).naturalState,'not-scheduled');
  const pre=read(.57);
  assert.equal(pre.naturalState,'pending');
  const at=pre.naturalAt,early=read((at-1)/100),active=read(at/100),finished=read(1);
  assert.equal(early.naturalState,'pending');
  assert.equal(active.naturalState,'applied');
  assert.equal(finished.naturalState,'applied');
  assert.equal(early.naturalVolume,0);
  assert(active.naturalVolume>0&&finished.naturalVolume>active.naturalVolume);
  assert.equal(finished.crystalRemoved,0,'natural loss must not be charged as user removal');
  const mark=active.gems.find(o=>o.faces.some(f=>f.kind==='cleavage'));
  assert(mark);
  const historical=early.gems.find(o=>o.id===mark.id);
  const [x,y,z]=historical.root,cleared={x,y,z,r:historical.width*.75,at:at-1};
  const counterfactual=read(1,[cleared]);
  assert.equal(counterfactual.naturalState,'skipped');
  assert(!counterfactual.gems.some(o=>o.id===mark.id),'a new mark must not re-target another crystal');
  assert.equal(counterfactual.editsApplied,1);
  assert.deepEqual(read(at/100).gems,active.gems);
});

test('weathering keeps workpiece identity and produces real silhouette differences',()=>{
  const ages=[.15,.38,.63,.86,.95,1],opts={seed:9109,detail:.62};
  const paths=['rock','cliff'].map(id=>ages.map(growth=>makeBed(id,{...opts,growth})));
  const [karst,cliff]=paths;
  const v=karst.map(b=>b.stats.volume);
  assert(v.every((n,i)=>i===0||n<v[i-1]),'dissolution should not refill karst locally');
  assert(cliff[2].stats.volume>cliff[0].stats.volume,'uplift should initially expose higher beds');
  assert(cliff.at(-1).stats.volume<cliff.at(-2).stats.volume,'late erosion after uplift has run out');
  for(const seq of paths){
    const q=[-.16*seq[0].unit,.40*seq[0].unit,.3*seq[0].unit];
    for(const b of seq)assert.equal(b.materialAt(...q).bed,seq[0].materialAt(...q).bed);
  }
});


test('Vân Nhai: an earlier air strike cannot carve material that was raised later',()=>{
  const cfg={seed:1731,detail:.66},now=makeBed('cliff',{...cfg,growth:.95});
  const early=makeBed('cliff',{...cfg,growth:.15});
  let point;
  for(let x=-.32;x<=.32&&!point;x+=.04)for(let z=-.19;z<=.19&&!point;z+=.04){
    const a=x*now.unit,b=z*now.unit,Y=now.surfaceY(a,b),E=early.surfaceY(a,b);
    if(Y-E>.14*now.unit&&now.field(a,Y-.036*now.unit,b)>0)point=[a,Y-.036*now.unit,b];
  }
  assert(point);
  const [x,y,z]=point,r=.045*now.unit;
  const prevented=makeBed('cliff',{...cfg,growth:.95,edits:[{x,y,z,r,at:15}]});
  assert(!early.sample(x,y,z).solid&&prevented.sample(x,y,z).solid);
  assert.deepEqual(prevented.data,now.data);
  assert.equal(prevented.stats.editsApplied,0);
  const actual=makeBed('cliff',{...cfg,growth:.95,edits:[{x,y,z,r,at:95}]});
  assert(!actual.sample(x,y,z).solid);
  assert.equal(actual.stats.editsApplied,1);
});

test('Tụ Tinh: broad early nuclei remain closed on oblique beds',()=>{
  for(const seed of [1731,9109]){
    const g=makeField('mineral',{seed,growth:.35}).object.children[1].geometry;
    const positions=g.attributes.position.array,edges=new Map();
    const key=i=>positions[i]+','+positions[i+1]+','+positions[i+2];
    for(let i=0;i<positions.length;i+=9){
      const vertices=[key(i),key(i+3),key(i+6)];
      for(let j=0;j<3;j++){
        const a=vertices[j],b=vertices[(j+1)%3];
        assert.notEqual(a,b);
        const direct=a<b,k=direct?a+';'+b:b+';'+a;
        edges.set(k,(edges.get(k)||0)+(direct?1:256));
      }
    }
    assert([...edges.values()].every(v=>v===257),'guide edge leaked into the physical mesh');
  }
});

function shapes(f){
  return f.object.children.map(({geometry:g})=>[
    ...Object.values(g.attributes).map(a=>a.array),g.index?.array
  ]);
}

for(const id of ['rock','cliff','mineral'])test(id+': advance actual material dose only, not the viewer clock',()=>{
  const opt={seed:id==='mineral'?32129:1731,detail:.64};
  const read=(phase,edits=[])=>makeField(id,{...opt,growth:phase/100,edits});
  const early=read(55),penultimate=read(99),last=read(100),later=read(186);
  assert.equal(early.stats.evolutionEnd,100);
  assert.equal(last.stats.evolutionEnd,100);
  assert.equal(later.stats.phase,186);
  assert.notDeepEqual(shapes(penultimate),shapes(last),'the last reported step really changes matter');
  assert.deepEqual(shapes(later),shapes(last),'a later clock alone cannot grow or erode matter');
  assert.equal(later.stats.volume,last.stats.volume);
  if(id==='mineral'){
    assert.equal(early.stats.naturalAt,81);
    assert.equal(early.stats.naturalState,'pending');
    assert.equal(later.stats.naturalState,'applied');
    assert.equal(last.stats.naturalVolume,later.stats.naturalVolume);
  }
  const u=BEDS[id].unit,x=-.22*u,z=.17*u,y=last.surfaceY(x,z)-.088*u;
  const edit={x,y,z,r:.11*u,at:103};
  assert(last.sample(x,y,z).solid);
  const before=read(102,[edit]),after=read(125,[edit]);
  assert.deepEqual(before.recipe.edits,[edit],'no timestamp clamps after the exposure stops');
  assert.deepEqual(shapes(before),shapes(last));
  assert.equal(before.stats.editsApplied,0);
  assert.equal(after.stats.evolutionEnd,100,'recorded manual event is not an active geological process');
  assert.equal(after.stats.editsApplied,1);
  assert(!after.sample(x,y,z).solid);
  assert.deepEqual(shapes(restoreField(JSON.parse(JSON.stringify(after.recipe)))),shapes(after));
});
