/**
 * Clean-room, independent §72/79 Form Lab audit. Run from checkout root:
 * node qa/geometry.mjs [all | comma-separated ids] [comma-separated seeds]
 * No browser, network or scene captures. Exit status is nonzero on a failed assertion.
 */
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { ids,incision } from './sample.mjs';
import { generate } from '../web/generate.js';
import { compose } from '../web/studio.js';
import { pack,unpack } from '../web/wire.js';
import { Archive } from '../web/archive.js';
import { Navigation } from '../web/navigation.js';
import { Vector3 } from '../web/vendor/three.module.js';
const [selection='all',seedSet='1731,9109,32129']=process.argv.slice(2);
const seeds=seedSet.split(',').map(Number);
const samples=selection==='all'?ids:selection.split(',');
const round=n=>+n.toPrecision(6);
const checks=[],failures=[];
function check(key,fn){
  try{const value=fn();checks.push({key,value});console.log(key,JSON.stringify(value));return value}
  catch(e){failures.push(key);console.error(key,e.stack);return null}
}
function hash(root){
  const h=createHash('sha256');
  root.traverse(o=>{
    if(!o.isMesh)return;
    const g=o.geometry;
    // Geometry only. A change in colors/materials never counts as a change in shape.
    h.update(g.attributes.position.array);if (g.index) h.update(g.index.array);
    if(o.isInstancedMesh)h.update(o.instanceMatrix.array);
  });
  return h.digest('hex').slice(0,20);
}
function inspect(mesh){
  const g=mesh.geometry,p=g.attributes.position;
  let idx=g.index?.array;
  if(!idx){
    // Hard-shaded crystalline facets duplicate positions in order to keep
    // distinct normals across ridges. Match the exact float triples, no epsilon.
    const seen=new Map();
    idx=Uint32Array.from({length:p.count},(_,i)=>{
      const k=p.getX(i)+','+p.getY(i)+','+p.getZ(i);
      if(!seen.has(k))seen.set(k,i);
      return seen.get(k);
    });
  }
  assert(idx.length>0&&idx.length%3===0,'Missing triangle surface: '+mesh.name);
  assert(g.attributes.density?.count===p.count,'Missing density data: '+mesh.name);
  for(const [key,att] of Object.entries(g.attributes)){
    assert.equal(att.count,p.count,'Mismatched '+key+' attribute');
    assert(att.array.every(Number.isFinite),'Nonfinite '+key+' attribute');
  }
  const parent=new Uint32Array(p.count);
  for(let i=0;i<p.count;i++)parent[i]=i;
  const base=i=>{while(parent[i]!==i)i=parent[i]=parent[parent[i]];return i};
  const refs=new Uint8Array(p.count),partial=new Float64Array(p.count);
  // For each undirected edge sort a packed id and orientation bit. A sealed,
  // consistently oriented triangle surface visits that edge once each way.
  const pairs=new Float64Array(idx.length);
  const edge=(i,a,b)=>{
    assert(a<p.count&&a!==b,'Invalid triangle index: '+mesh.name);
    const l=base(a),r=base(b);if(l!==r)parent[r]=l;refs[a]=1;
    pairs[i]=a<b?2*(a*p.count+b):2*(b*p.count+a)+1;
  };
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),n=new Vector3();
  let vol=0,flat=0,section=0,l=Infinity,h=-Infinity;
  g.computeBoundingBox();
  const plane=g.boundingBox.min.z*.471+g.boundingBox.max.z*.529;
  for(let i=0;i<idx.length;i+=3){
    const x=idx[i],y=idx[i+1],z=idx[i+2];
    edge(i,x,y);edge(i+1,y,z);edge(i+2,z,x);
    a.fromBufferAttribute(p,x);b.fromBufferAttribute(p,y);c.fromBufferAttribute(p,z);
    if(Math.min(a.z,b.z,c.z)<plane&&Math.max(a.z,b.z,c.z)>plane)section++;
    n.crossVectors(b.sub(a),c.sub(a));
    const v=n.dot(a)/6;vol+=v;partial[x]+=v;
    if(n.lengthSq()===0)flat++;
  }
  const parts=new Map();
  for(let i=0;i<p.count;i++){
    if(!refs[i])continue;
    const j=base(i);parts.set(j,(parts.get(j)??0)+partial[i]);const t=g.attributes.density.getX(i);
    l=Math.min(l,t);h=Math.max(h,t);
  }
  pairs.sort();
  let open=0,multiple=0,flipped=0;
  for(let i=0,j;i<pairs.length;i=j){
    const key=Math.floor(pairs[i]/2);
    j=i+1;while(j<pairs.length&&Math.floor(pairs[j]/2)===key)j++;
    if(j===i+1)open++;
    else if(j!==i+2)multiple++;
    else if(pairs[i]===pairs[i+1])flipped++;
  }
  const pos=[...parts.values()].filter(v=>v>0).sort((a,b)=>b-a);
  return {name:mesh.name,vertices:p.count,tris:idx.length/3,parts:parts.size,positive:pos.length,
    secondVolume:round(pos[1]||0),open,multiple,flipped,flat,section,volume:round(vol),density:[round(l),round(h)]};
}
function framing(w,aspect){
  w.frame(aspect);w.camera.updateMatrixWorld();
  let maxX=0,maxY=0;
  const v=new Vector3();
  w.model.traverseVisible(m=>{
    if(!m.isMesh)return;
    const p=m.geometry.attributes.position;
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld).project(w.camera);
      maxX=Math.max(maxX,Math.abs(v.x));maxY=Math.max(maxY,Math.abs(v.y));
      assert(v.z>=-1&&v.z<=1,'Depth clipping');
    }
  });
  assert(maxX>0&&maxY>0&&maxX<1&&maxY<1,'Clipped or empty: '+maxX+' '+maxY);
  return [round(maxX),round(maxY)];
}
function navigation(w){
  const nav=new Navigation(w),r=w.radius,c=w.camera;
  const pos=c.position.clone();nav.rotate(Math.PI/2,0);nav.step(1/60);
  assert(c.position.distanceTo(pos)<r*1e-6,'Orbit discontinuity');
  nav.zoom(.33);for(let i=0;i<90;i++)nav.step(1/60);
  assert(c.position.distanceTo(w.target)<.4*pos.distanceTo(w.target),'Zoom failed');
  const q=c.quaternion.clone();nav.setFlight(true); nav.step(.014);
  assert(c.quaternion.angleTo(q)<1e-5,'Pose discontinuity');
  for(const role of ['ahead','up','side']){
    for(const sign of [1,-1]){
      const start=c.position.clone();nav.input[role]=sign;
      for(let i=0;i<60;i++)nav.step(1/60);
      nav.input[role]=0;
      assert(c.position.distanceTo(start)>.52*r,role+' flight');
      for(let i=0;i<150;i++)nav.step(1/60);
      assert(nav.vel.length()<.001*r,'Release braking');
    }
  }
  assert(c.position.toArray().every(Number.isFinite),'Invalid camera');
  nav.setFlight(false);nav.step(1/60);w.frame(1.6);
}
function run(id,seed,deep){
  const options={seed,growth:.95,edits:[]};
  const t=performance.now();
  const result=generate(id,options),signature=hash(result.object);
  const dt=Math.round(performance.now()-t),meshes=[];
  result.object.traverse(m=>{if(m.isMesh)meshes.push(inspect(m))});
  const {payload,transfers}=pack(result);
  const wireBytes=transfers.reduce((s,u)=>s+u.byteLength,0);
  const rebuilt=unpack(structuredClone(payload,{transfer:transfers}));
  assert.equal(hash(rebuilt.object),signature,'Wire transfer changed the shape');
  const w=compose(rebuilt,id,1.60);
  const portrait=framing(w,.46),landscape=framing(w,1.6);
  for(const mode of ['clay','density','network','cut','beauty'])w.setMode(mode,.529);
  assert.equal(hash(w.model),signature,'Diagnostic mode changed shape');
  const summary={signature,dt,wireBytes,portrait,landscape,meshes};
  console.log('geometry',id,seed,JSON.stringify(summary));
  assert(meshes.length&&meshes[0].volume>0,'Missing positive core volume');
  assert.equal(meshes[0].positive,1,'Disconnected primary solid, inspect cavities independently');
  for(const m of meshes){
    assert.equal(m.open+m.multiple+m.flipped,0,'Edge incidence: '+m.name);
    assert.equal(m.flat,0,'Zero-area triangles: '+m.name);
  }
  if(['tree','plant','fantasy'].includes(id))assert.equal(meshes[0].parts,1,'Branches disconnected');
  assert(meshes[0].section>0,'No mid-depth cross section');
  const cut=incision(w,result.sample);
  const p=[cut.x,cut.y,cut.z];
  assert(result.sample(...p).solid,'Worker data lost after transfer');
  assert(!result.sample(9*w.radius,9*w.radius,9*w.radius).solid,'Air reported solid');
  if(deep){
    navigation(w);
    assert.equal(hash(w.model),signature,'Camera changed underlying shape');
  }
  w.dispose();
  if(!deep)return {signature};
  // Exercise the production storage protocol with independent in-memory
  // adapters. This checks the format, not an OS's localStorage policy.
  const store=new Map();
  const memory={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
  const archive=new Archive(memory);
  assert(archive.commit(id,options,'select'));
  assert(archive.commit(id,{...options,edits:[cut]},'edit'));
  assert.deepEqual(archive.undo,options,'Undo data changed');
  const loaded=new Archive(memory);
  assert.equal(loaded.id,id,'Reload selection changed');
  assert.deepEqual(loaded.current,{...options,edits:[cut]},'Edited history lost');
  const edited=generate(id,{...options,edits:[cut]});
  const revised=hash(edited.object);
  edited.object.traverse(m=>{
    if(!m.isMesh)return;
    const report=inspect(m);
    assert.equal(report.open+report.flipped+report.flat+report.multiple,0,'Incision damaged edge incidence: '+m.name);
  });
  assert.notEqual(revised,signature,'No geometry change after edit');
  assert.equal(hash(generate(id,loaded.current).object),revised,'Edit replay differs');
  assert.notEqual(hash(generate(id,{...options,growth:.29}).object),signature,'No formation change');
  assert(loaded.commit(id,loaded.undo,'undo'));
  assert.deepEqual(new Archive(memory).current,options,'Undo did not persist');
  assert.equal(hash(generate(id,new Archive(memory).current).object),signature,'Restoration not deterministic');
  const now=edited.sample(...p);
  if(['rock','cliff','dense','mineral'].includes(id)){
    assert(!now.solid,'Cut left solid core in place');
    const low=generate(id,{...options,edits:[cut],detail:.7});
    assert(!low.sample(...p).solid,'Edit lost when coarsening');
    const error=Math.abs(edited.stats.removed+edited.stats.volume-result.stats.volume);
    assert(error<result.stats.volume*1e-7,'Material balance failure');
  }
  return {signature,revised,atCut:now.material,volumeBefore:round(result.stats.volume),volumeAfter:round(edited.stats.volume)};
}
for(const id of samples){
  const hashes=new Set();
  for(const seed of seeds){
    const r=check(id+' · '+seed,()=>run(id,seed,seed===seeds[0]));
    if(r)hashes.add(r.signature);
    globalThis.gc?.();
  }
  check(id+' · seed diversity',()=>{assert.equal(hashes.size,seeds.length);return hashes.size});
}
console.log(JSON.stringify({completed:checks.length,failures}));
if(failures.length)process.exitCode=1;
