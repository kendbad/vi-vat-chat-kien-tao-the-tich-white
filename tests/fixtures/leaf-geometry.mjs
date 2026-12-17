import assert from 'node:assert/strict';
import * as T from '../../web/vendor/three.module.js';
import {sectionFor} from '../../web/organ-section.js';
import {surfacePin} from '../../web/score-surface.js';

const V=()=>new T.Vector3(),rect={width:900,height:900,left:0,top:0};
export function range(mesh,owner){
  const g=mesh.geometry,I=g.index.array,{bud,position,tissueOrdinal,fibre}=g.attributes;
  const start=I.findIndex(k=>bud.getX(k)===owner);
  let end=start;while(end<I.length&&bud.getX(I[end])===owner)end++;
  assert.ok(start>=0&&end>start);
  const ids=Array.from(new Set(I.slice(start,end))).sort((a,b)=>a-b);
  const points=ids.map(i=>V().fromBufferAttribute(position,i));
  const pos=i=>V().fromBufferAttribute(position,i);
  return {ids,points,start,end,pos,fibre,ords:ids.map(i=>tissueOrdinal?.getX(i))};
}
export function checkVolume(mesh,owner){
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

export function swipe(mesh,owner,level=.52,base=mesh,reverse=false){
  const {ids,points,pos,fibre}=range(base,owner),{start,end}=range(mesh,owner);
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
  if(reverse)line.reverse();const sectionV1=sectionFor({line},camera,rect);
  assert.ok(sectionV1,'a complete passage crosses one closed contour');
  assert.equal(sectionFor({line:line.slice(Math.floor(.25*line.length),Math.floor(.75*line.length))},camera,rect),null,
    'partial nick must never turn into an entire organ removal');
  return {sectionV1,line,grips};
}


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
export function sameResult(a,b){
  assert.deepEqual(a.stats,b.stats);assert.deepEqual(a.detachedIssues,b.detachedIssues);
  sameMeshes(a.object,b.object);sameMeshes(a.structure,b.structure);
  assert.equal(a.detached.length,b.detached.length);
  for(let i=0;i<a.detached.length;i++){
    const {object:oa,...ta}=a.detached[i],{object:ob,...tb}=b.detached[i];
    assert.deepEqual(ta,tb);sameMeshes(oa,ob);
  }
}
