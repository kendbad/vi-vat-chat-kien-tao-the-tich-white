import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {Raycaster,Vector3} from '../web/vendor/three.module.js';
import {generateDense} from '../web/dense.js';
import {Archive,normalize} from '../web/archive.js';
import {placementAt} from '../web/placements.js';
import {pack,unpack} from '../web/wire.js';
const seed=1731,at=95,growth=.95;
const eye=new Vector3(.7773661017076101,.7024831776570116,-.19819115515196822);
const ref=new Vector3(.7927912274996439,.697603166103363,-.201530322432518);
const cut=(hit,organ)=>({x:hit.point.x,y:hit.point.y,z:hit.point.z,r:.344,at,organ});
function ray(result){
  result.object.updateMatrixWorld(true);
  return new Raycaster(eye,ref.clone().sub(eye).normalize(),0,.05).intersectObject(result.object,true)[0];
}
const gen=(o={})=>generateDense({seed,growth,...o});
function hash(bytes){return createHash('sha256').update(Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength)).digest('hex');}
function geometry(g){return [...Object.entries(g.attributes),['index',g.index]].map(([k,a])=>[k,hash(a.array)]);}
function positionsOf(g,from=0,to=g.index.count){
  const idx=g.index.array,array=g.attributes.position.array,out=new Float32Array((to-from)*3);
  for(let i=from;i<to;i++)out.set(array.subarray(idx[i]*3,idx[i]*3+3),(i-from)*3);
  return out;
}
function sections(r){
  const found=new Map();
  for(const m of r.object.children)for(const [from,to,key] of m.userData.denseOrgans??[]){
    assert.ok(from<to&&from%3===0&&to%3===0);assert.ok(!found.has(key));
    found.set(key,hash(positionsOf(m.geometry,from,to)));
  }
  return found;
}
function exactRay(r){
  const h=ray(r);
  assert.equal(h?.object.name,'Rêu mầm · túi nước');
  assert.ok(h.point.distanceTo(ref)<.00005,'same real close moss ray from attached-UI proof');
  return h;
}

test('The actual moss ray identifies a triangle-owned cut, retaining lithic rock and each other living organ',async()=>{
  const base=gen(),h=exactRay(base);
  assert.ok(h.object.userData.denseOrgans,'rendered organic triangles expose exact identity');
  const {denseOrganAtHit}=await import('../web/dense-target.js');
  const key=denseOrganAtHit(h);assert.match(key,/^sprout:old:/);
  assert.equal(denseOrganAtHit({object:base.object.children[0],faceIndex:0}),null);
  const refs=sections(base);assert.ok(refs.size>50);
  const e=cut(h,key),changed=gen({edits:[e],extractDetached:true}),pre=gen({edits:[e],previewPhase:94.99,extractDetached:true});
  assert.equal(pre.detached.length,0);assert.equal(pre.stats.editsApplied,0);assert.ok(sections(pre).has(key));
  assert.equal(changed.stats.editsApplied,1);assert.equal(changed.stats.volume,base.stats.volume);assert.equal(changed.stats.removed,base.stats.removed);
  assert.deepEqual(geometry(changed.object.children[0].geometry),geometry(base.object.children[0].geometry));
  const expected=refs.get(key);refs.delete(key);
  assert.deepEqual(sections(changed),refs,'every nonselected piece of foliage is unchanged');
  assert.equal(changed.detached.length,1);assert.equal(changed.detached[0].key,`dense:${seed}:${at}:0:${key}`);
  assert.equal(hash(positionsOf(changed.detached[0].object.children[0].geometry)),expected,'exact selected original closed skin, no adjacent cup');
  const raw=gen({edits:[e],previewPhase:420,extractDetached:true});
  assert.deepEqual(geometry(raw.detached[0].object.children[0].geometry),geometry(changed.detached[0].object.children[0].geometry));
  assert.ok(!sections(raw).has(key));
  const {payload,transfers}=pack(base);const restored=unpack(structuredClone(payload,{transfer:transfers}));
  assert.equal(denseOrganAtHit(exactRay(restored)),key,'stable key survives real Worker transfer');
});

test('A wrong selected body, invalid marker, off-skin point, and dormant target cannot silently cut rock',async()=>{
  const base=gen(),h=exactRay(base),{denseOrganAtHit}=await import('../web/dense-target.js');
  const key=denseOrganAtHit(h),other=[...sections(base).keys()].find(k=>k.startsWith('cup:'));
  assert.ok(other);
  for(const edits of [[cut(h,other)],[cut(h,'garbage')],[{...cut(h,key),x:h.point.x+.08}],
    [{...cut(h,key),at:15}],[{...cut(h,key),at:undefined}]]){
    const r=gen({edits,extractDetached:true});
    assert.equal(r.stats.editSignature,base.stats.editSignature);
    assert.equal(r.stats.editsApplied,0);
    assert.equal(r.detached.length,0);
  }
  const changed=gen({edits:[cut(h,key),cut(h,key)],extractDetached:true});
  assert.equal(changed.stats.editsApplied,1);assert.equal(changed.detached.length,1);
});

test('The selected organ and its own place/Undo persist without changing the old spherical identity',async()=>{
  const base=gen(),h=exactRay(base),{denseOrganAtHit}=await import('../web/dense-target.js');
  const key=denseOrganAtHit(h),e=cut(h,key),old={x:.9,y:.6,z:-.8,r:.15,at:90};
  const opts={seed,growth,edits:[old,e]};
  assert.deepEqual(normalize(opts,'dense').edits,[old,e]);
  assert.deepEqual(normalize(opts,'rock').edits,[old]);
  let raw;const local={getItem:()=>raw,setItem:(_,v)=>{raw=v;}};
  const a=new Archive(local,'?mau=dense');a.commit('dense',opts,'edit');
  const sphere={key:'dense:1731:90:0:frond:1:1',editIndex:0,at:90},
    selected={key:`dense:${seed}:${at}:1:${key}`,editIndex:1,at};
  assert.ok(a.placeFragment(sphere,1,3).saved);
  const before=a.current;
  assert.equal(before.placementV1[0].cut,JSON.stringify([old.x,old.y,old.z,old.r,90,null,null]));
  assert.ok(a.placeFragment(selected,.1,.7).saved);
  const b=new Archive(local,'?mau=dense');assert.deepEqual(b.current.edits,[old,e]);
  assert.equal(b.current.placementV1[1].cut,JSON.stringify([e.x,e.y,e.z,e.r,95,null,null,key]));
  assert.deepEqual(placementAt(b.current,selected,150),{x:.1,z:.7,at:95});
  assert.equal(placementAt(b.current,{...selected,key:'dense:1731:95:1:cup:1680:0'},150),null);
  b.commit('dense',b.undo,'undo');assert.deepEqual(b.current,before);
});

test('A rejected earlier organ marker does not duplicate the accepted physical rock ledger entry',async()=>{
  const base=gen(),h=exactRay(base),{denseOrganAtHit,validDenseOrganKey}=await import('../web/dense-target.js');
  const key=denseOrganAtHit(h),notSelected={...cut(h,key),x:9,at:90};
  const stone={x:.9297112786,y:.5866587004,z:-.8897452327,r:.35,at:95};
  const old=gen({edits:[stone]}),candidate=gen({edits:[notSelected,stone]});
  assert.equal(candidate.stats.editSignature,old.stats.editSignature);
  assert.equal(candidate.stats.editsApplied,1);
  assert.deepEqual(candidate.stats.appliedEditIndices,[1]);
  assert.equal(validDenseOrganKey(`${key}\n`),false);
});

test('A real newer rocky scar can support fresh tissue at a lower seat in the same pore',()=>{
  const stone={x:.9297112786,y:.5866587004,z:-.8897452327,r:.35,at:95};
  const deeper={...stone,r:.41,at:420};
  const organ='sprout:new:1181:0';
  const e={x:.6503331263860067,y:.5409489075342814,z:-.6678693691889445,r:.09,at:300,organ};
  const material=gen({edits:[stone,e],growth:3,extractDetached:true});
  assert.ok(!sections(material).has(organ));
  assert.ok(material.detached.some(f=>f.key==='dense:1731:300:1:'+organ));
  const after=gen({edits:[stone,e,deeper],growth:8,extractDetached:true});
  const uncut=gen({edits:[stone,deeper],growth:8});
  assert.ok(sections(uncut).has(organ));
  assert.equal(sections(after).get(organ),sections(uncut).get(organ),'the new lower seat is not the historically severed organ');
  assert.ok(after.detached.some(f=>f.key==='dense:1731:300:1:'+organ));
  assert.equal(uncut.stats.volume,after.stats.volume);
});
