
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

const web=process.env.GEO_SOURCE?pathToFileURL(resolve(process.env.GEO_SOURCE,'web')+'/'):
  new URL('../web/',import.meta.url);
const source=name=>import(new URL(name,web));
const [T,{makeField,restoreField},{hitEdit,acceptsEdit,editGuard}]=await Promise.all([
  source('vendor/three.module.js'), source('fields.js'), source('edits.js')
]);
const count=20, at=95;
const up=new T.Vector3(0,-1,0);
function halton(n,b){
  let x=0,p=1/b;
  while(n>0){x+=(n%b)*p;n=Math.floor(n/b);p/=b;}
  return x;
}
function shape(f){
  const h=createHash('sha256');
  f.object.traverse(m=>{
    const g=m.geometry;
    if(!m.isMesh||!g)return;
    h.update(m.name);
    for(const a of Object.values(g.attributes))h.update(a.array);
    if(g.index)h.update(g.index.array);
  });
  return h.digest('hex');
}
function cast(f,u,v,which){
  f.object.updateWorldMatrix(true,true);
  const box=new T.Box3().setFromObject(f.object,true),p=box.getCenter(new T.Vector3()),
    d=box.getSize(new T.Vector3()),rad=d.length()/2, dir=up.clone();
  if(which===1){
    p.set(box.min.x-2*rad,box.min.y+u*d.y,box.min.z+v*d.z);
    dir.set(1,0,0);
  }else if(which===2){
    p.set(box.min.x+u*d.x,box.min.y+v*d.y,box.max.z+2*rad);
    dir.set(0,0,-1);
  }else{
    p.set(box.min.x+u*d.x,box.max.y+2*rad,box.min.z+v*d.z);
  }
  const hit=new T.Raycaster(p,dir).intersectObject(f.object,true)[0];
  return hit&&{hit,rad};
}
function free(f){f.object.traverse(m=>m.geometry?.dispose());f.structure.traverse(m=>m.geometry?.dispose());}
for(const id of ['rock','mineral','cliff','dense']){
  test(id+': authentic surface edits preserve and visibly change material past event 16',()=>{
    const seed=1731,options={seed,growth:at/100,edits:[]};
    const baseline=makeField(id,options), baseHash=shape(baseline), edits=[];
    let f=baseline,previousHash=baseHash,attempt=0, tried=0,cleavedAfterLimit=false;
    while(edits.length<count&&attempt<480){
      const i=++attempt;
      const crystalHunt=id==='mineral'&&edits.length>=16&&!cleavedAfterLimit;
      const u=halton(i+7,2),v=halton(i+11,3),which=crystalHunt?i%3:Math.floor(i/28)%3;
      const r=cast(f,u,v,which);
      if(!r)continue;
      const onCrystal=r.hit.object.name==='Diện kết tinh';
      if(id==='mineral'&&(crystalHunt!==onCrystal))continue;
      const edit=hitEdit(id,'surface',r.hit,r.rad,options.growth);
      assert.ok(edit,'edit comes from the actual first current mesh hit');
      assert.equal(edit.at,at);
      if(edits.some(p=>Math.hypot(p.x-edit.x,p.y-edit.y,p.z-edit.z)<.38*Math.min(p.r,edit.r)))continue;
      // Intentionally bypass the app's old 16-entry journal gate: this
      // regression proves the unmodified physical model independently.
      const candidate=makeField(id,{...options,edits:[...edits,edit]});
      tried++;
      if(!acceptsEdit(id,candidate,editGuard(id,'surface',f.stats))){
        free(candidate);continue;
      }
      assert.ok(candidate.stats.appliedEditIndices.includes(edits.length));
      assert.equal(candidate.stats.editsApplied,edits.length+1);
      assert.ok(candidate.stats.removed>f.stats.removed,'accepted cut must remove real matter');
      const idHash=shape(candidate);
      assert.notEqual(idHash,previousHash,'actual mesh attributes/index change every time');
      if(crystalHunt&&candidate.stats.crystalVolume<f.stats.crystalVolume)cleavedAfterLimit=true;
      edits.push(edit);
      if(f!==baseline)free(f);
      f=candidate;previousHash=idHash;
    }
    assert.equal(edits.length,count,'not enough accepted real hits after count '+edits.length);
    if(id==='mineral')assert(cleavedAfterLimit,'genuine above-16 crystalline facet/volume change was not covered');
    // Tụ Tinh merges distinct bed and crystal ledgers; compare membership,
    // not the implementation order of two physically separate materials.
    assert.deepEqual([...f.stats.appliedEditIndices].sort((a,b)=>a-b),Array.from({length:count},(_,i)=>i));
    assert.equal(f.recipe.edits.length,count);
    assert.ok(f.stats.removed>0&&f.stats.volume<baseline.stats.volume);
    const stored=JSON.parse(JSON.stringify(f.recipe)),reopened=restoreField(stored);
    assert.equal(shape(reopened),previousHash,'fresh saved recipe regenerates the exact last edited mesh');
    assert.deepEqual(reopened.stats,f.stats);
    const prev=makeField(id,{...options,growth:(at-1)/100});
    const prior=makeField(id,{...options,growth:(at-1)/100,edits:stored.edits});
    assert.equal(shape(prior),shape(prev),'future cuts cannot change any mesh before their event time');
    assert.equal(prior.stats.editsApplied,0);
    assert.equal(prior.recipe.edits.length,count,'visual rewind does not truncate recorded edits');
    console.log(JSON.stringify({id,phase:at,accepted:count,rayAttempts:attempt,candidates:tried,cleavedAfterLimit,
      removed:f.stats.removed,volume:f.stats.volume,shape:previousHash}));
    for(const value of [baseline,f,reopened,prev,prior])free(value);
  });
}

