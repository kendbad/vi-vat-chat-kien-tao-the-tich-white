// A two-hand score carries the first hand's original authored surface,
// not whichever loose-looking leaf happens to appear after the edit.
// This helper does not edit, animate, or alter the retained and loose meshes.
import {Matrix4,Ray,Raycaster,Vector3,Triangle} from './vendor/three.module.js';
import {validBud,validPhase} from './edits.js';
import {denseOrganAtHit} from './dense-target.js';

const living=new Set(['tree','plant','fantasy','dense']);
const finite=v=>v?.isVector3&&[v.x,v.y,v.z].every(Number.isFinite);
const physical=(h)=>{
  if(!h?.object?.isMesh||!h.face)return false;
  for(let o=h.object;o;o=o.parent)if(!o.visible||o.userData?.visualOnly)return false;
  const m=Array.isArray(h.object.material)?h.object.material[h.face.materialIndex]:h.object.material;
  return !!m?.visible&&!(m.transparent&&m.opacity===0);
};
function triangle(hit,basis){
  const m=hit.object,g=m.geometry,P=g.getAttribute('position');
  if(!P)return null;
  const {a,b,c}=hit.face,ids=[a,b,c];
  if(!ids.every(i=>Number.isInteger(i)&&i>=0&&i<P.count))return null;
  let M=m.matrixWorld;
  if(m.isInstancedMesh){
    if(!Number.isInteger(hit.instanceId)||hit.instanceId<0||hit.instanceId>=m.count)return null;
    const local=new Matrix4();m.getMatrixAt(hit.instanceId,local);
    M=new Matrix4().multiplyMatrices(M,local);
  }
  if(basis)M=new Matrix4().multiplyMatrices(basis,M);
  const vertices=ids.map(i=>new Vector3().fromBufferAttribute(P,i).applyMatrix4(M));
  return vertices.every(finite)?{vertices,ids}:null;
}
const immutable=v=>Object.freeze(v.toArray());
function ancestry(object,root){for(let p=object;p;p=p.parent)if(p===root)return true;return false;}
export function captureScoreGrip(id,hit,source,model){
  const r=source?.ray??source;
  if(!living.has(id)||!physical(hit)||!finite(hit.point)||!finite(r?.origin)||!finite(r?.direction)||
     r.direction.lengthSq()===0||model&&!ancestry(hit.object,model))return null;
  hit.object.updateWorldMatrix(true,false);
  const basis=model?model.matrixWorld.clone().invert():null;
  const face=triangle(hit,basis);
  if(!face)return null;
  const {vertices:[a,b,c],ids}=face;
  const organ=id==='dense'?denseOrganAtHit(hit):null;
  const labels=id==='dense'?null:ids.map(i=>hit.object.geometry.getAttribute('bud')?.getX(i));
  if(id==='dense'?!organ:!labels.every(validBud))return null;

  const point=hit.point.clone(),origin=r.origin.clone(),direction=r.direction.clone().normalize();
  if(basis){point.applyMatrix4(basis);origin.applyMatrix4(basis);direction.transformDirection(basis);}
  if(![point,origin,direction].every(finite)||direction.lengthSq()<.99)return null;
  const longest=Math.max(a.distanceTo(b),b.distanceTo(c),c.distanceTo(a));
  if(!(longest>0))return null;
  // Only numerical agreement of the same captured mesh is permitted.
  // This is not a screen-pixel range, hit radius, or loosened branch pick.
  const epsilon=Math.max(1e-10,longest*1e-7,
    128*Number.EPSILON*Math.max(origin.length(),point.length(),longest,1));
  const on=new Ray(origin,direction).intersectTriangle(a,b,c,false,new Vector3());
  if(!on||point.distanceTo(on)>epsilon)return null;
  const normal=b.clone().sub(a).cross(c.clone().sub(a)).normalize();
  if(normal.lengthSq()<.99)return null;
  return Object.freeze({id,material:hit.object.name,organ,labels:labels&&Object.freeze(labels),
    face:Object.freeze([a,b,c].map(immutable)),point:immutable(point),normal:immutable(normal),
    origin:immutable(origin),direction:immutable(direction),distance:origin.distanceTo(on),epsilon});
}

function scores(piece,grip,at,editIndex){
  if(piece?.editIndex!==editIndex||piece.at!==at||!piece.object?.isObject3D||typeof piece.key!=='string')return false;
  const [family,seed,stamp,ordinal,...lineage]=piece.key.split(':');
  return family===grip.id&&/^\d+$/.test(seed)&&stamp===String(at)&&ordinal===String(editIndex)&&lineage.length>0&&
    (family!=='dense'||lineage.join(':')===grip.organ);
}
function proves(h,grip,expected,point,N,toleranceSq,clipped){
  if(grip.id!=='dense'&&h.object.name!==grip.material)return false;
  // Living detached skin uses group zero; group one is the new section.
  // A freshly manufactured cap cannot be the original held material.
  if(Array.isArray(h.object.material)&&h.face.materialIndex!==0)return false;
  if(h.point.distanceToSquared(point)>toleranceSq)return false;
  const candidate=triangle(h);
  if(!candidate)return false;
  const [a,b,c]=candidate.vertices;
  if(b.clone().sub(a).cross(c.clone().sub(a)).normalize().dot(N)<.999999)return false;
  const bud=h.object.geometry.getAttribute('bud');
  for(let shift=0;shift<3;shift++){
    if(expected.every((p,i)=>{
      const k=(i+shift)%3;
      return p.distanceToSquared(candidate.vertices[k])<=toleranceSq&&(!grip.labels||bud?.getX(candidate.ids[k])===grip.labels[i]);
    }))return true;
  }
  // A clipped original triangle can still carry the exact point held by
  // the user, but only if ALL new vertices are in that same source patch.
  if(!clipped||!grip.labels||!grip.labels.every(i=>i===grip.labels[0])||
     !candidate.ids.every(i=>bud?.getX(i)===grip.labels[0]))return false;
  const patch=new Triangle(...expected);
  return candidate.vertices.every(v=>patch.closestPointToPoint(v,new Vector3()).distanceToSquared(v)<=toleranceSq);
}
export function matchScoreGrip(grip,result,{editIndex,at,clipped=false}={}){
  if(!grip||!Number.isSafeInteger(editIndex)||editIndex<0||!validPhase(at)||!result?.object?.isObject3D||
     !Array.isArray(result.detached))return null;
  const wanted=result.detached.filter(p=>scores(p,grip,at,editIndex));
  if(!wanted.length)return null;
  const V=p=>new Vector3().fromArray(p);
  const eps=Math.max(grip.epsilon*4,clipped?Math.max(1,...grip.point.map(Math.abs))*2e-7:0);
  const ray=new Raycaster(V(grip.origin),V(grip.direction),0,grip.distance+eps);
  const point=V(grip.point),normal=V(grip.normal),expected=grip.face.map(V);
  let selected=null,nearest=Infinity;
  for(const p of wanted){
    p.object.updateWorldMatrix(true,true);
    let verified=false;
    for(const h of ray.intersectObject(p.object,true)){
      if(!physical(h))continue;
      nearest=Math.min(nearest,h.distance);
      if(Math.abs(h.distance-grip.distance)<=eps&&proves(h,grip,expected,point,normal,eps*eps,clipped))verified=true;
    }
    if(verified){
      if(selected)return null; // A tie cannot be resolved by size or order.
      selected=p;
    }
  }
  if(!selected||nearest<grip.distance-eps)return null;

  result.object.updateWorldMatrix(true,true);
  // The originally held patch must really leave visible attached tissue.
  // An equal-depth retained patch wins, not a coincident new cut mesh.
  if(ray.intersectObject(result.object,true).some(physical))return null;
  return {key:selected.key,editIndex,at,point:[...grip.point]};
}
