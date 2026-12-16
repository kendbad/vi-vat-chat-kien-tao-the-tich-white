// The score gesture may need several real first-hit rays per pointer event.
// Only an immutable score view is supported. This is an index filter, not a
// simplified collider: stock r169 intersects the original vertex attributes.
import {makeScoreSegmentCuts} from './score-segment.js';
import {BufferAttribute,BufferGeometry,Matrix4,Mesh,Object3D,Raycaster,Vector2} from './vendor/three.module.js';

const finite2=p=>p?.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
const rectKeys=['left','top','width','height'];
const hitsAttributes=['position','uv','uv1','normal'];
const shown=o=>{
  for(let at=o;at;at=at.parent)if(!at.visible)return false;
  return true;
};

function snapshot(object){
  // GPU deformation, a handwritten raycast, LOD/instancing and malformed
  // draw definitions go through the original scene traversal instead.
  const supported=object.isMesh?
    object.raycast===Mesh.prototype.raycast&&object._computeIntersections===Mesh.prototype._computeIntersections&&
      object.getVertexPosition===Mesh.prototype.getVertexPosition&&
      !object.isBatchedMesh&&!object.isInstancedMesh&&!object.isSkinnedMesh:
    object.raycast===Object3D.prototype.raycast;
  if(!supported)return;
  const {geometry:g,material}=object,visibility=shown(object),parent=object.parent,children=object.children.slice();
  if(object.isMesh&&(!g?.isBufferGeometry||g.morphAttributes.position?.length))return;
  const matrix=object.matrixWorld.clone();
  const raycast=object.raycast,vertexPosition=object.getVertexPosition,intersections=object._computeIntersections;
  const props=g&&hitsAttributes.map(k=>[k,g.attributes[k],g.attributes[k]?.version??g.attributes[k]?.data?.version]);
  const groupItems=g?.groups.map(({start,count,materialIndex})=>[start,count,materialIndex]);
  const materialItems=Array.isArray(material)?material.slice():null;
  const index=g?.index,indexVersion=index?.version,from=g?.drawRange.start,count=g?.drawRange.count;
  return {
    visibility,
    valid(){
      if(shown(object)!==visibility||object.raycast!==raycast||object.parent!==parent||object.children.length!==children.length||
         children.some((c,i)=>object.children[i]!==c))return false;
      if(!object.isMesh)return true;
      return object.geometry===g&&object.material===material&&object.matrixWorld.equals(matrix)&&
        object.getVertexPosition===vertexPosition&&object._computeIntersections===intersections&&
        !g.morphAttributes.position?.length&&
        index===g.index&&index?.version===indexVersion&&g.drawRange.start===from&&g.drawRange.count===count&&
        props.every(([k,a,v])=>g.attributes[k]===a&&(a?.version??a?.data?.version)===v)&&
        g.groups.length===groupItems.length&&groupItems.every(([s,n,m],i)=>{
          const q=g.groups[i];return q.start===s&&q.count===n&&q.materialIndex===m;
        })&&(!materialItems||materialItems.length===material.length&&materialItems.every((m,i)=>material[i]===m));
    }
  };
}

function masksFor(a,m,lowX,highX,lowY,highY){
  const masks=new Uint8Array(a.count);
  const arr=!a.normalized&&a.getX===BufferAttribute.prototype.getX&&a.getY===BufferAttribute.prototype.getY&&
    a.getZ===BufferAttribute.prototype.getZ&&a.itemSize===3?a.array:null;
  for(let i=0,k=0;i<a.count;i++,k+=3){
    const x=arr?arr[k]:a.getX(i),y=arr?arr[k+1]:a.getY(i),z=arr?arr[k+2]:a.getZ(i);
    const X=m[0]*x+m[4]*y+m[8]*z+m[12];
    const Y=m[1]*x+m[5]*y+m[9]*z+m[13];
    const W=m[3]*x+m[7]*y+m[11]*z+m[15];
    const e=1e-11*(Math.abs(X)+Math.abs(Y)+Math.abs(W)+1);
    // Homogeneous inequalities survive a triangle whose vertex is behind
    // the eye. Camera near/far planes are deliberately not used (the Three
    // Raycaster controls its own range and can hit before camera.near).
    masks[i]=(X<lowX*W-e?1:0)|(X>highX*W+e?2:0)|(Y<lowY*W-e?4:0)|(Y>highY*W+e?8:0);
  }
  return masks;
}

function compact(object,view,limits){
  const g=object.geometry,index=g.index,positions=g.attributes.position,material=object.material;
  if(!positions||!material)return {triangles:0,candidates:0};
  if(positions.isGLBufferAttribute||positions.itemSize<3||index?.normalized)return;
  const limit=index?.count??positions.count,d=g.drawRange;
  const groups=Array.isArray(material)?g.groups:[{start:0,count:limit,materialIndex:0}];
  const {elements}=new Matrix4().multiplyMatrices(view,object.matrixWorld);
  const masks=masksFor(positions,elements,...limits),offsets=[],ranges=[];
  if(index&&(index.itemSize!==1||index.getX!==BufferAttribute.prototype.getX))return;
  const indices=index?.array;
  let triangles=0;
  for(const group of groups){
    const first=Math.max(group.start,d.start),end=Math.min(limit,group.start+group.count,d.start+d.count);
    if(!Number.isSafeInteger(first)||!Number.isSafeInteger(end)||first<0||
       Array.isArray(material)&&!material[group.materialIndex])return;
    const start=offsets.length;
    for(let i=first;i<end;i+=3){
      const a=indices?indices[i]:i,b=indices?indices[i+1]:i+1,c=indices?indices[i+2]:i+2;
      if(!(a>=0&&a<positions.count&&b>=0&&b<positions.count&&c>=0&&c<positions.count))return;
      triangles++;
      if((masks[a]&masks[b]&masks[c])===0)offsets.push(i);
    }
    if(offsets.length>start)ranges.push({start:start*3,count:(offsets.length-start)*3,materialIndex:group.materialIndex});
  }
  if(!offsets.length)return {triangles,candidates:0};

  const proxy=new Mesh(new BufferGeometry(),material);
  const pg=proxy.geometry;
  for(const k of hitsAttributes)if(g.attributes[k])pg.setAttribute(k,g.attributes[k]);
  // Original broad-phase box/sphere are kept. If the source has not cached
  // one yet, Three lazily computes an identical full-position sphere here.
  pg.boundingBox=g.boundingBox?.clone()??null;
  pg.boundingSphere=g.boundingSphere?.clone()??null;
  pg.groups=ranges;
  const filtered=positions.count>65536?new Uint32Array(3*offsets.length):new Uint16Array(3*offsets.length);
  const faces=new Uint32Array(offsets.length);
  for(let k=0,p=0;k<offsets.length;k++){
    const i=offsets[k];faces[k]=Math.floor(i/3);
    filtered[p++]=indices?indices[i]:i;
    filtered[p++]=indices?indices[i+1]:i+1;
    filtered[p++]=indices?indices[i+2]:i+2;
  }
  pg.setIndex(new BufferAttribute(filtered,1));
  proxy.matrixWorld.copy(object.matrixWorld);
  return {triangles,candidates:offsets.length,object,proxy,faces};
}

/**
 * Cache first-hit witnesses for a bounded CSS square around one score start.
 * Keep it only while the camera, rect, world transforms and vertex buffers
 * stay fixed. Callers use stock traversal on undefined (including staleness).
 * A genuine miss inside the band is null. hits() returns one nearest per root;
 * hit() merges them with later roots taking exact ties (e.g. loose material).
 */
export function prepareScoreRays(camera,rect,center,roots,radius=64){
  if(!(camera?.isPerspectiveCamera||camera?.isOrthographicCamera)||!finite2(center)||
     !Number.isFinite(radius)||radius<=0||!Array.isArray(roots)||!roots.length||!roots.every(r=>r?.isObject3D)||
     !rectKeys.every(k=>Number.isFinite(rect?.[k]))||rect.width<=0||rect.height<=0)return;
  const fixedRect=Object.fromEntries(rectKeys.map(k=>[k,rect[k]]));
  const {left,top,width,height}=fixedRect,[x,y]=center;
  const px=a=>(a-left)/width*2-1,py=a=>1-(a-top)/height*2;
  const region=[x-radius,x+radius,y-radius,y+radius];
  // Extra CSS pixel gives a conservative guard for independent matrix math.
  const limits=[px(region[0]-1),px(region[1]+1),py(region[3]+1),py(region[2]-1)];
  const projection=camera.projectionMatrix.clone(),inverse=camera.projectionMatrixInverse.clone();
  const cameraWorld=camera.matrixWorld.clone(),cameraInverse=camera.matrixWorldInverse.clone();
  const view=new Matrix4().multiplyMatrices(projection,cameraInverse);
  const nodes=[],entries=[],temp=new Raycaster(),ndc=new Vector2(),output=[];
  let triangles=0,candidates=0;
  for(const root of roots){
    const meshes=[];let invalid=false;
    root.traverse(object=>{
      if(invalid)return;
      const state=snapshot(object);
      if(!state){invalid=true;return;}
      nodes.push(state);
      if(!state.visibility||!object.isMesh)return;
      const part=compact(object,view,limits);
      if(!part){invalid=true;return;}
      triangles+=part.triangles;candidates+=part.candidates;
      if(part.proxy)meshes.push(part);
    });
    if(invalid)return;
    entries.push(meshes);
  }
  const within=screen=>finite2(screen)&&screen[0]>=region[0]&&screen[0]<=region[1]&&
    screen[1]>=region[2]&&screen[1]<=region[3];
  const sameView=currentRect=>rectKeys.every(k=>currentRect?.[k]===fixedRect[k])&&
    camera.projectionMatrix.equals(projection)&&camera.projectionMatrixInverse.equals(inverse)&&
    camera.matrixWorld.equals(cameraWorld)&&camera.matrixWorldInverse.equals(cameraInverse)&&
    nodes.every(s=>s.valid());
  const cuts=makeScoreSegmentCuts(entries,view,fixedRect,
    camera.isOrthographicCamera?projection.elements[14]:null,Math.sign(cameraInverse.determinant()));
  function hits(raycaster,screen,currentRect=rect){
    if(!within(screen)||raycaster?.camera!==camera||!sameView(currentRect))return;
    temp.setFromCamera(ndc.set(px(screen[0]),py(screen[1])),camera);
    if(!raycaster.ray.origin.equals(temp.ray.origin)||!raycaster.ray.direction.equals(temp.ray.direction))return;
    return entries.map(meshes=>{
      let best=null;
      for(const {object,proxy,faces} of meshes){
        if(!object.layers.test(raycaster.layers))continue;
        output.length=0;
        proxy.raycast(raycaster,output);
        for(const h of output)if(best===null||h.distance<best.distance){
          h.object=object;h.faceIndex=faces[h.faceIndex];best=h;
        }
      }
      output.length=0;
      return best;
    });
  }
  return {triangles,candidates,hits,scoreSegmentCuts(from,to,currentRect=rect){
    if(within(from)&&within(to)&&sameView(currentRect))return cuts(from,to);
  },hit(raycaster,screen,rect){
    const result=hits(raycaster,screen,rect);
    if(!result)return;
    let best=null;
    for(const h of result)if(h&&(best===null||h.distance<=best.distance))best=h;
    return best;
  }};
}
