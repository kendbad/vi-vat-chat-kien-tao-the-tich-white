import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {generateDense} from '../web/dense.js';

const seed=1731;
const generate=(edits=[],growth=.95,extractDetached=true)=>generateDense({seed,growth,edits,extractDetached});
const tip={x:-.490924865,y:1.424366,z:-.4367033,r:.22,at:95};
const ferns={x:.9297112786,y:.5866587004,z:-.8897452327,r:.35,at:95};
const sterile={x:0,y:.045,z:0,r:.14,at:95};
const unnoticed={x:90,y:90,z:90,r:.3,at:92};

function digest(piece){
  const sha=createHash('sha256');
  piece.object.traverse(o=>{
    if(!o.geometry)return;
    for(const a of Object.values(o.geometry.attributes))sha.update(a.array);
    sha.update(o.geometry.index.array);
  });
  return sha.digest('hex');
}
function face(geometry,i){
  const P=geometry.attributes.position.array,I=geometry.index.array,key=[];
  for(let k=i;k<i+3;k++){const j=I[k]*3;key.push([P[j],P[j+1],P[j+2]].join(':'));}
  return key.sort().join('/');
}
function surfaceFaces(result,surface){
  const faces=new Set();
  for(const m of result.object.children){
    if(m.material.userData.surface!==surface||m.material.userData.lithic)continue;
    const g=m.geometry;
    for(let i=0;i<g.index.count;i+=3)faces.add(face(g,i));
  }
  return faces;
}
function checkExact(before,after,piece){
  assert.equal(piece.object.children.length,1,'Only one coherent fragment is shown');
  const mesh=piece.object.children[0],g=mesh.geometry;
  assert.ok(mesh.material.userData.surface&&!mesh.material.userData.lithic,'Only true tissue is emitted');
  assert.ok(piece.anchor.every(Number.isFinite));
  const source=surfaceFaces(before,mesh.material.userData.surface);
  const stays=surfaceFaces(after,mesh.material.userData.surface);
  const P=g.attributes.position.array,I=g.index.array,edges=new Map();
  let signed=0;
  for(let i=0;i<I.length;i+=3){
    if(i<3*piece.skinTriangles){
      const k=face(g,i);
      assert.ok(source.has(k),'Every non-cap face must come from the original body');
      assert.ok(!stays.has(k),'Surviving tissue must not be copied into a free body');
    }
    const [a,b,c]=[I[i],I[i+1],I[i+2]].map(j=>[P[3*j],P[3*j+1],P[3*j+2]]);
    signed+=(a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6;
    for(let j=0;j<3;j++){
      const a=I[i+j],b=I[i+(j+1)%3],key=Math.min(a,b)+':'+Math.max(a,b);
      const side=a<b?1:-1,old=edges.get(key);
      if(old===undefined)edges.set(key,side);
      else{assert.equal(old,-side,'A cut cap must reverse its open edges');edges.set(key,0);}
    }
  }
  assert.ok(signed>0);
  assert.ok([...edges.values()].every(x=>x===0),'Real removed skin gets a watertight wound boundary');
}

test('Bích Tuyền air cut: one exact fern tip, a closed wound, zero rock matter moved',()=>{
  const pre=generate();
  assert.equal(pre.detached.length,0);
  const cut=generate([tip]),body=cut.detached[0];
  assert.equal(cut.detached.length,1);
  assert.equal(cut.stats.volume,pre.stats.volume);
  assert.ok(body.triangles>body.skinTriangles);
  assert.ok(cut.stats.coverTriangles<pre.stats.coverTriangles);
  checkExact(pre,cut,body);
});

test('Bích Tuyền rock cuts: an uprooted frond is visualized, a sterile stone cut emits no debris',()=>{
  const pre=generate(),wet=generate([ferns]),dry=generate([sterile]);
  assert.ok(wet.stats.volume<pre.stats.volume&&dry.stats.volume<pre.stats.volume);
  assert.equal(wet.detached.length,1);
  assert.ok(wet.detached[0].skinTriangles>=1000);
  assert.equal(dry.detached.length,0);
  checkExact(pre,wet,wet.detached[0]);
});

test('Bích Tuyền detached bodies replay their stamp, keep independent buffers, and do not affect terrain',()=>{
  const edits=JSON.parse(JSON.stringify([unnoticed,tip,tip]));
  const just=generate(edits),body=just.detached[0],oldHash=digest(body);
  assert.equal(just.detached.length,1,'A no-op or duplicate event must not drop new material');
  assert.equal(body.editIndex,1,'Descriptor points to the original journal, not a renumbered list');
  assert.equal(body.at,95);
  assert.equal(generate(edits,.94).detached.length,0,'Seek before cut has no detached state');
  const muchLater=generate(edits,1.50),same=muchLater.detached[0];
  assert.equal(same.key,body.key);
  assert.equal(digest(same),oldHash,'Later living growth does not remodel already fallen tissue');
  assert.notEqual(same.object.children[0].geometry.attributes.position.array.buffer,
    body.object.children[0].geometry.attributes.position.array.buffer);
  const off=generate(edits,1.50,false);
  assert.equal(off.detached,undefined);
  assert.equal(off.stats.volume,muchLater.stats.volume);
  assert.equal(off.stats.editsApplied,muchLater.stats.editsApplied);
  assert.equal(off.stats.editSignature,muchLater.stats.editSignature);
  assert.equal(off.stats.evolutionEnd,muchLater.stats.evolutionEnd);
});
