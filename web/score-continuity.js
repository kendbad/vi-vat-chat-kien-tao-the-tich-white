import {Matrix4,Vector4} from './vendor/three.module.js';

// This only certifies connected source faces. It does not replace the
// caller's actual first-visible raycast, anatomical owner checks or lock.
const validScreen=p=>p?.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
const sameScreen=(a,b)=>a[0]===b[0]&&a[1]===b[1];
const validPin=p=>{
  const g=p?.object?.geometry;
  return validScreen(p?.screen)&&p.owner!=null&&g?.index&&p.indices?.length===3&&
    p.indices.every(i=>Number.isSafeInteger(i)&&i>=0&&i<g.attributes.position?.count)&&
    new Set(p.indices).size===3;
};
const matching=(a,b)=>validPin(a)&&validPin(b)&&a.object===b.object&&Object.is(a.owner,b.owner);
const cross=(ax,ay,bx,by)=>ax*by-ay*bx;
const unit=t=>t>=-1e-8&&t<=1+1e-8;

function projector(object,camera,rect){
  if(!(camera?.isPerspectiveCamera||camera?.isOrthographicCamera)||
    !['left','top','width','height'].every(k=>Number.isFinite(rect?.[k]))||
    rect.width<=0||rect.height<=0)return null;
  const matrix=new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    .multiply(object.matrixWorld),pos=object.geometry.attributes.position,cache=new Map(),q=new Vector4();
  return index=>{
    if(cache.has(index))return cache.get(index);
    q.set(pos.getX(index),pos.getY(index),pos.getZ(index),1).applyMatrix4(matrix);
    const p=q.w>0&&Number.isFinite(q.w)&&Number.isFinite(q.x)&&Number.isFinite(q.y)?
      [rect.left+(1+q.x/q.w)*rect.width*.5,rect.top+(1-q.y/q.w)*rect.height*.5]:null;
    cache.set(index,p);
    return p;
  };
}

function connected(a,b,project){
  if(!matching(a,b))return false;
  const shared=a.indices.filter(i=>b.indices.includes(i));
  if(shared.length===3)return true;
  // A common point, equal positions on unindexed triangles, or coincident
  // edges on different organ shells are not physical continuity.
  if(shared.length!==2)return false;
  const u=project(shared[0]),v=project(shared[1]);
  if(!u||!v)return false;
  const rx=b.screen[0]-a.screen[0],ry=b.screen[1]-a.screen[1];
  const sx=v[0]-u[0],sy=v[1]-u[1], qx=u[0]-a.screen[0],qy=u[1]-a.screen[1];
  const denominator=cross(rx,ry,sx,sy);
  if(Math.abs(denominator)<=1e-12*Math.max(1,Math.hypot(rx,ry)*Math.hypot(sx,sy)))return false;
  // A genuine indexed edge may still be elsewhere on screen. The current
  // segment must actually cross the finite projection of that edge.
  return unit(cross(qx,qy,sx,sy)/denominator)&&unit(cross(qx,qy,rx,ry)/denominator);
}

export function scoreEdgeConnected(a,b,camera,rect){
  if(!matching(a,b))return false;
  const project=projector(a.object,camera,rect);
  return !!project&&connected(a,b,project);
}

/** Bounded fallback for one transport segment. probe returns real first-hit
 * pins at requested CSS coordinates, without applying the depth gate again.
 * If near-coincident occlusion needs continuous interval proof, the caller
 * must obtain that separately; this function samples only observed rays.
 */
export function proveAdjacentScorePath(a,b,camera,rect,probe){
  if(!matching(a,b)||typeof probe!=='function'||
    Math.hypot(b.screen[0]-a.screen[0],b.screen[1]-a.screen[1])>2.00001)return false;
  const project=projector(a.object,camera,rect);
  if(!project)return false;
  let remaining=12;
  function verify(left,right,force=false){
    if(!force&&connected(left,right,project))return true;
    if(--remaining<0)return false;
    const xy=[(left.screen[0]+right.screen[0])*.5,(left.screen[1]+right.screen[1])*.5];
    if(sameScreen(xy,left.screen)||sameScreen(xy,right.screen))return false;
    const mid=probe(xy);
    return matching(left,mid)&&sameScreen(mid.screen,xy)&&verify(left,mid)&&verify(mid,right);
  }
  // Even endpoints on the same planar face do not prove what is currently
  // first-visible at the midpoint. Ancillary rays do not count as gestures.
  return verify(a,b,true);
}
