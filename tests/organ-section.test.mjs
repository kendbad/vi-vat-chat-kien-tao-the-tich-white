import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.module.js';
import {makeForm} from '../web/forms.js';
import {hitEdit} from '../web/edits.js';
import {normalize} from '../web/archive.js';
import {sectionFor,certifySection} from '../web/organ-section.js';
import {surfacePin} from '../web/score-surface.js';
import {captureScoreGrip,matchScoreGrip} from '../web/score-grip.js';

const V=()=>new T.Vector3(),rect={width:900,height:900,left:0,top:0};
const read=(id,q,frames)=>makeForm(id,{...q,extractDetached:true},frames);
function sameMeshes(a,b){
  assert.equal(a.name,b.name);
  assert.deepEqual(a.userData,b.userData);
  assert.equal(a.children.length,b.children.length);
  if(a.geometry){
    assert.deepEqual(a.geometry.groups,b.geometry.groups);
    assert.deepEqual(a.geometry.index?.array,b.geometry.index?.array);
    assert.deepEqual(Object.keys(a.geometry.attributes),Object.keys(b.geometry.attributes));
    for(const [key,x] of Object.entries(a.geometry.attributes)){
      const y=b.geometry.attributes[key];assert.equal(x.normalized,y.normalized);
      assert.deepEqual(x.array,y.array,'same rendered '+a.name+' / '+key);
    }
    const paints=x=>[x].flat().map(m=>[m.name,m.side,m.roughness,m.vertexColors,m.color?.toArray()]);
    assert.deepEqual(paints(a.material),paints(b.material));
  }
  for(let i=0;i<a.children.length;i++)sameMeshes(a.children[i],b.children[i]);
}
function sameResult(a,b){
  assert.deepEqual(a.stats,b.stats);assert.deepEqual(a.detachedIssues,b.detachedIssues);
  sameMeshes(a.object,b.object);sameMeshes(a.structure,b.structure);
  assert.equal(a.detached.length,b.detached.length);
  for(let i=0;i<a.detached.length;i++){
    const {object:oa,...ta}=a.detached[i],{object:ob,...tb}=b.detached[i];
    assert.deepEqual(ta,tb);sameMeshes(oa,ob);
  }
}
function range(mesh,owner){
  const g=mesh.geometry,I=g.index.array,{bud,position,tissueOrdinal,fibre}=g.attributes;
  const start=I.findIndex(k=>bud.getX(k)===owner);
  let end=start;while(end<I.length&&bud.getX(I[end])===owner)end++;
  assert.ok(start>=0&&end>start);
  const ids=Array.from(new Set(I.slice(start,end))).sort((a,b)=>a-b);
  const points=ids.map(i=>V().fromBufferAttribute(position,i));
  const pos=i=>V().fromBufferAttribute(position,i);
  return {ids,points,start,end,pos,fibre,ords:ids.map(i=>tissueOrdinal?.getX(i))};
}
function checkVolume(mesh,owner){
  const {start,end,pos}=range(mesh,owner),I=mesh.geometry.index.array;
  const base=pos(I[start]),edges=new Map();
  let volume=0;
  for(let k=start;k<end;k+=3){
    const [a,b,c]=I.slice(k,k+3);
    const s=pos(a).sub(base),u=pos(b).sub(base),v=pos(c).sub(base);
    volume+=s.dot(u.cross(v))/6;
    for(const [m,n] of [[a,b],[b,c],[c,a]]){
      assert.notEqual(m,n);
      const key=Math.min(m,n)+':'+Math.max(m,n);
      const record=edges.get(key)??[];record.push(m>n?1:-1);
      edges.set(key,record);
    }
  }
  for(const e of edges.values())assert.ok(e.length===2&&e[0]!==e[1],'closed, consistently wound tissue');
  assert.ok(volume>0);return volume;
}

function swipe(mesh,owner,level=.52){
  const {ids,points,start,end,pos,fibre}=range(mesh,owner);
  const root=points[0],tip=pos(ids.find(i=>fibre.getY(i)>.99));
  const direction=tip.clone().sub(root),length=direction.length();
  const nearMid=ids.filter(i=>Math.abs(fibre.getY(i)-.50)<.20);
  const left=nearMid.reduce((a,b)=>fibre.getX(a)<fibre.getX(b)?a:b);
  const right=nearMid.reduce((a,b)=>fibre.getX(a)>fibre.getX(b)?a:b);
  const normal=direction.clone().cross(pos(right).sub(pos(left))).normalize();
  const goal=root.clone().lerp(tip,level==='petiole'?0:level);
  if(level==='petiole'){
    // Aim across the short stalk itself, not an arbitrary percentage
    // along the chord from bark to the tip of a bent leaf.
    goal.copy(root).lerp(points[1].clone().add(points[2]).add(points[3]).multiplyScalar(1/3),.7);
    direction.copy(goal).sub(root).normalize();
    normal.copy(direction).cross(points[1].clone().sub(points[2])).normalize();
  }
  const camera=new T.PerspectiveCamera(42,1,.0001,100);
  camera.up.copy(direction).normalize();camera.position.copy(goal).addScaledVector(normal,1.8*length);
  camera.lookAt(goal);camera.updateMatrixWorld();
  // Isolate the authored leaf, not a flat test substitute.
  mesh.geometry.setDrawRange(start,end-start);
  const ray=new T.Raycaster(),line=[],grips=[];
  for(let x=0;x<900;x+=.85){
    ray.setFromCamera({x:x/450-1,y:0},camera);
    const hit=ray.intersectObject(mesh)[0];
    if(!hit)continue;
    const pin=surfacePin(hit,[x,450],String(owner));
    if(pin)line.push({...pin,hit});
  }
  if(level!=='petiole') for(const height of [.75,.25]){
    // Use a ray strictly on one side of the *actual plane*. Rail indices
    // are not comparable between a sparse tree leaf and a wide blade.
    const y=(height>.5?tip:root).clone().project(camera).y*.47;
    let hit;
    for(let dx=0;dx<.45&&!hit;dx+=.007)for(const x of [dx,-dx]){
      ray.setFromCamera({x,y},camera);
      hit=ray.intersectObject(mesh)[0];
      if(hit)break;
    }
    if(hit)grips.push({height,hit,ray:ray.ray.clone()});
  }
  mesh.geometry.setDrawRange(0,Infinity);
  assert.ok(line.length>3);
  const sectionV1=sectionFor({line},camera,rect);
  assert.ok(sectionV1,'a complete passage crosses one closed contour');
  assert.equal(sectionFor({line:line.slice(Math.floor(.25*line.length),Math.floor(.75*line.length))},camera,rect),null,
    'partial nick must never turn into an entire organ removal');
  return {sectionV1,line,grips};
}
for(const [id,seed,part] of [['plant',6787,'Phiến lá'],['fantasy',1731,'Mang lọc'],['tree',1731,'Lá · dương xỉ']]){
  test(id+': original folded blade is physically divided, still attached on one side, conserved and replayable',()=>{
    const q={growth:1,seed,edits:[],...(id==='tree'?{treeBehavior:'original'}:{})};
    let frame=null;
    const init=performance.now(),before=read(id,q,{save:v=>{frame=v;}}),initialMs=performance.now()-init;
    const host=before.object.getObjectByName(part);before.object.updateMatrixWorld(true);
    assert(frame&&frame.bytes<=25*1024*1024,'bounded accepted raw frame');
    const {bud,fibre}=host.geometry.attributes;
    const owner=bud.getX(id==='tree'?Math.floor(fibre.array.findIndex((x,i)=>i%3===1&&x<0)/3):0);
    const old=range(host,owner),volume=checkVolume(host,owner);
    const {line,sectionV1,grips}=swipe(host,owner);
    const hit=line[Math.floor(line.length/2)].hit;
    const e={...hitEdit(id,'surface',hit,30,1),sectionV1};
    const opts=normalize({...q,edits:[e]},id);
    assert.deepEqual(opts.edits,[e]);
    assert.equal(normalize({...q,edits:[{...e,sectionV1:{...sectionV1,edges:[]}}]},id).edits.length,0);
    let scope;
    const start=performance.now(),after=read(id,opts,{previous:frame,mark:s=>{scope=s;}}),
      localMs=performance.now()-start,baseline=performance.now(),reference=read(id,opts),cold=performance.now()-baseline;
    assert.equal(scope,'single-leaf','targeted viewport-independent path');
    sameResult(after,reference);
    for(const p of [old.points[0],old.points.at(-1),hit.point,new T.Vector3(1000,1000,1000)])
      assert.deepEqual(after.sample(p.x,p.y,p.z),reference.sample(p.x,p.y,p.z));
    console.log('same-phase leaf reuse',id,{initialMs,coldRetainedOnlyMs:cold,cachedMs:localMs,rawBytes:frame.bytes});
    assert.deepEqual(after.detachedIssues,[]);
    assert.equal(after.stats.sections,1);assert.equal(after.stats.unresolvedSections,undefined);
    assert.equal(after.detached.length,1);
    const released=after.detached[0],stored=after.object.getObjectByName(part),piece=released.object.getObjectByName(part);
    const base=range(stored,owner),tip=range(piece,owner);
    assert.deepEqual(base.points[0],old.points[0]);assert.ok(!tip.points.some(p=>p.equals(old.points[0])));
    const oldTip=old.pos(old.ids.find(i=>old.fibre.getY(i)>.99));
    assert.ok(tip.points.some(p=>p.equals(oldTip))&&!base.points.some(p=>p.equals(oldTip)));
    assert.ok(certifySection(after,released,{part,bud:owner}));
    assert.equal(after.stats.organs,before.stats.organs);
    const captured=checkVolume(stored,owner)+checkVolume(piece,owner);
    assert.ok(Math.abs(captured-volume)<volume*.0003,'volume is not discarded or doubled');
    assert.equal(grips.length,2);
    // Check the same isolated draw range as the source, including all
    // retained faces in front of the cut, without unrelated foreground.
    stored.geometry.setDrawRange(base.start,base.end-base.start);
    for(const {height,hit,ray} of grips){
      const grip=captureScoreGrip(id,hit,ray,before.object);
      const match=matchScoreGrip(grip,{...after,object:stored},{at:100,editIndex:0,clipped:true});
      assert.equal(!!match,height>.5,'only the held side of the actual cut transfers to the moving fragment');
    }
    stored.geometry.setDrawRange(0,Infinity);
    let reusedLater;
    const mature=read(id,{...opts,growth:1.08},{previous:frame,mark:s=>{reusedLater=s;}});
    assert.equal(reusedLater,undefined,'new growth must regenerate the authoritative specimen');
    assert.equal(mature.stats.sections,1);assert.equal(mature.stats.unresolvedSections,undefined);
    const replay=mature.detached[0].object.getObjectByName(part);
    assert.deepEqual(piece.geometry.attributes.position.array,replay.geometry.attributes.position.array);
    assert.deepEqual(piece.geometry.index.array,replay.geometry.index.array);
    if(id==='tree'){
      // At a petiole, the full blade departs with the distal stem.
      const stemCut=swipe(host,owner,'petiole');
      const first=read(id,{...q,edits:[{...e,sectionV1:stemCut.sectionV1}]});
      assert.equal(first.stats.sections,1);
      const held=range(first.object.getObjectByName(part),owner);
      const free=range(first.detached[0].object.getObjectByName(part),owner);
      assert.ok(free.points.some(p=>p.equals(oldTip)));
      assert.ok(held.ids.every(i=>held.fibre.getY(i)<0));
    }
  });
}
