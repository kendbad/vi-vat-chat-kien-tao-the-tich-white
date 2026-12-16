// Detached tissue is a presentation layer keyed by a proven edit. It must
// never be included in the retained body, local probes or the edit raycast.
import * as T from './vendor/three.module.js';
import {agePhase,validPhase} from './edits.js';
import {preparePlacement} from './fragment-placement.js';

const tissue=new Set(['tree','plant','fantasy','dense']);

export function fragmentOptions(id,options){
  const phase=agePhase(options?.growth);
  if(!tissue.has(id)||!options?.edits?.some(e=>
      validPhase(e?.at)&&e.at<=phase&&(e.tool===undefined||e.tool==='crosscut')))return options;
  return {...options,extractDetached:true};
}

// Exact vertical intersections with the retained rock triangles. The
// projected grid stores triangle references, not a simplified height map.
export function rockSupport(host,solidPoints){
  const vertices=[],tris=[];
  host.updateWorldMatrix(true,true);
  const world=new T.Box3(),p=new T.Vector3();
  host.traverse(mesh=>{
    const g=mesh.geometry,a=g?.attributes.position;
    if(!mesh.isMesh||!a||mesh.isInstancedMesh)return;
    const base=vertices.length/3,bare=mesh===host&&solidPoints?.length===3*a.count;
    for(let j=0;j<a.count;j++){
      if(bare)p.fromArray(solidPoints,3*j);
      else p.fromBufferAttribute(a,j);
      p.applyMatrix4(mesh.matrixWorld);
      vertices.push(p.x,p.y,p.z);world.expandByPoint(p);
    }
    const i=g.index;
    for(let j=0;j+2<(i?.count??a.count);j+=3)
      tris.push(base+(i?.getX(j)??j),base+(i?.getX(j+1)??j+1),base+(i?.getX(j+2)??j+2));
  });
  const n=32,min=world.min,size=world.getSize(p);
  if(!tris.length||!size.x||!size.z)return ()=>NaN;
  const ix=x=>Math.min(n-1,Math.max(0,Math.floor(n*(x-min.x)/size.x)));
  const iz=z=>Math.min(n-1,Math.max(0,Math.floor(n*(z-min.z)/size.z)));
  const grid=Array.from({length:n*n},()=>[]);
  for(let t=0;t<tris.length;t+=3){
    const a=tris[t]*3,b=tris[t+1]*3,c=tris[t+2]*3;
    const x0=ix(Math.min(vertices[a],vertices[b],vertices[c]));
    const x1=ix(Math.max(vertices[a],vertices[b],vertices[c]));
    const z0=iz(Math.min(vertices[a+2],vertices[b+2],vertices[c+2]));
    const z1=iz(Math.max(vertices[a+2],vertices[b+2],vertices[c+2]));
    for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++)grid[x+n*z].push(t);
  }
  return (x,z,ceiling=Infinity)=>{
    if(x<min.x||x>world.max.x||z<min.z||z>world.max.z)return NaN;
    let top=-Infinity;
    for(const t of grid[ix(x)+n*iz(z)]){
      const a=tris[t]*3,b=tris[t+1]*3,c=tris[t+2]*3;
      const ux=vertices[b]-vertices[a],uz=vertices[b+2]-vertices[a+2];
      const vx=vertices[c]-vertices[a],vz=vertices[c+2]-vertices[a+2];
      const det=ux*vz-uz*vx;if(Math.abs(det)<1e-15)continue;
      const qx=x-vertices[a],qz=z-vertices[a+2];
      const u=(qx*vz-qz*vx)/det,v=(ux*qz-uz*qx)/det;
      if(u< -1e-7||v< -1e-7||u+v>1+1e-7)continue;
      const h=(1-u-v)*vertices[a+1]+u*vertices[b+1]+v*vertices[c+1];
      if(h<=ceiling)top=Math.max(top,h);
    }
    return top===-Infinity?NaN:top;
  };
}

function supportPoints(object,unpose){
  let count=0;
  object.traverse(m=>{if(m.isMesh&&m.geometry.attributes.position)
    count+=m.geometry.attributes.position.count*(m.isInstancedMesh?m.count:1);});
  const points=new Float32Array(count*3),world=new T.Matrix4(),instance=new T.Matrix4(),p=new T.Vector3();
  let k=0;
  object.updateWorldMatrix(true,true);
  object.traverse(m=>{
    const a=m.geometry?.attributes.position;if(!m.isMesh||!a)return;
    for(let row=0;row<(m.isInstancedMesh?m.count:1);row++){
      if(m.isInstancedMesh){
        m.getMatrixAt(row,instance);
        world.multiplyMatrices(m.matrixWorld,instance);
      }else world.copy(m.matrixWorld);
      if(unpose)world.premultiply(unpose);
      for(let j=0;j<a.count;j++){
        p.fromBufferAttribute(a,j).applyMatrix4(world);p.toArray(points,k);k+=3;
      }
    }
  });
  return points;
}

// Keep the launch in view when a falling crown leaves a small stump.
// A static or reduced-motion cut instead frames the combined resting form.
// Manually chosen views are preserved by the ordinary caller.
export const keepDetachedFraming=(previous,newRadius,stage,editIndex)=>
  Number.isFinite(previous)&&newRadius<previous*.78&&
    !!stage.active?.some(piece=>piece.editIndex===editIndex);

export class StageFragments {
  constructor({scene,pieces=[],phase,groundY,host,solidPoints,clay,plan,pose,settle,placement,animateEditIndex=-1}){
    this.layer=new T.Group();
    this.layer.name='Mô thực vật đã tách';
    this.records=[];this.active=[];this.bounds=new T.Box3();this.clay=clay;this.pose=pose;
    this.groundY=groundY;this.groundAt=host&&pieces.length?rockSupport(host,solidPoints):null;
    if(!validPhase(phase))return;
    const handled=new Set();
    const groundAt=this.groundAt;
    for(const {key,at,editIndex,anchor,object} of pieces){
      if(!validPhase(at)||at>phase||!object?.isObject3D||typeof key!=='string'||!key||handled.has(key))continue;
      handled.add(key);
      const points=supportPoints(object);
      if(points.length<9)continue;
      const box=new T.Box3().setFromObject(object,true);
      const initial=Array.isArray(anchor)&&anchor.length===3&&anchor.every(Number.isFinite)?
        anchor:box.getCenter(new T.Vector3()).toArray();
      // The piece came off this belt of rock or the terrain underneath it.
      // Never snap upward to the roof of an adjacent, overhanging shelf.
      const ceiling=box.min.y+box.getSize(new T.Vector3()).length()*.025;
      const params={points,anchor:initial,key,groundY,
        ...(groundAt?{groundAt:(x,z)=>groundAt(x,z,ceiling)}:{})};
      // Tissue already embedded in the substrate cannot have a visible
      // airborne start. Show its settled position without an upward jump.
      const alreadyPlaced=placement?.({key,at,editIndex});
      const falling=!alreadyPlaced&&editIndex===animateEditIndex&&
        box.min.y>=groundY-1.e-6*Math.max(1,box.getSize(new T.Vector3()).length());
      const program=falling||!settle?plan(params):null;
      const motion=new T.Group(),pivot=new T.Group(),materials=[];
      pivot.position.fromArray(initial).negate();pivot.add(object);motion.add(pivot);
      object.traverse(mesh=>{
        if(!mesh.isMesh)return;
        mesh.castShadow=true;
        mesh.receiveShadow=mesh.material?.userData?.cambium!=='canopy';
        materials.push([mesh,mesh.material]);
      });
      const record={key,editIndex,at,motion,program,materials,object,box,anchor:initial};
      this.records.push(record);
      const animate=falling&&program.duration>0;
      const end=program?pose(program,Infinity):settle(params);
      this.paint(record,end);
      if(alreadyPlaced)this.move(record,alreadyPlaced.x,alreadyPlaced.z,points);
      this.bounds.union(this.boundsOf(record));
      if(animate){this.bounds.union(box);this.active.push(record);this.apply(record,0);}
      this.layer.add(motion);
    }
    if(this.records.length)scene.add(this.layer);
  }
  poseMatrix(record){
    return new T.Matrix4().compose(record.motion.position,record.motion.quaternion,new T.Vector3(1,1,1))
      .multiply(new T.Matrix4().makeTranslation(...record.anchor.map(v=>-v)));
  }
  boundsOf(record){return record.box.clone().applyMatrix4(this.poseMatrix(record));}
  updatePlacementBounds(){
    this.bounds.makeEmpty();
    for(const record of this.records)this.bounds.union(this.boundsOf(record));
  }
  pick(ray,retained){
    if(!this.layer.visible||this.active.length||!this.records.length)return null;
    function shown(o){for(;o;o=o.parent)if(!o.visible)return false;return true;}
    this.layer.updateWorldMatrix(true,true);
    const hit=ray.intersectObject(this.layer,true).find(h=>shown(h.object));
    if(!hit)return null;
    const obstruction=retained&&ray.intersectObject(retained,true).find(h=>shown(h.object));
    if(obstruction&&obstruction.distance<hit.distance)return null;
    for(let o=hit.object;o&&o!==this.layer;o=o.parent){
      const record=this.records.find(p=>p.motion===o);
      if(record)return {record,point:hit.point};
    }
    return null;
  }
  move(record,x,z,sourcePoints){
    if(!Number.isFinite(x)||!Number.isFinite(z))return false;
    if(!record.support){
      // Remove only presentation, not the original geometry's matrices.
      const points=sourcePoints??supportPoints(record.object,this.poseMatrix(record).invert());
      record.support=preparePlacement({points,anchor:record.anchor,
        quaternion:record.motion.quaternion.toArray(),groundY:this.groundY,groundAt:this.groundAt??undefined});
    }
    const y=record.support.heightAt(x,z);
    if(!Number.isFinite(y))return false;
    record.motion.position.set(x,y,z);
    return true;
  }
  previewPlacement(record,x,z){
    return this.layer.visible&&!this.active.length&&this.records.includes(record)&&this.move(record,x,z);
  }
  restorePreview(record,position){
    if(this.records.includes(record))record.motion.position.copy(position);
  }
  apply(record,t){
    return this.paint(record,this.pose(record.program,t));
  }
  paint(record,{position,quaternion,settled}){
    record.motion.position.fromArray(position);record.motion.quaternion.fromArray(quaternion);
    return settled;
  }
  step(t){
    if(!this.active.length)return false;
    this.active=this.active.filter(record=>!this.apply(record,t));
    return true;
  }
  setMode(mode){
    const show=mode==='beauty'||mode==='clay';
    this.layer.visible=show;
    if(show)for(const {materials} of this.records)
      for(const [mesh,original] of materials)mesh.material=mode==='clay'?this.clay:original;
  }
  restore(){
    for(const {materials} of this.records)for(const [mesh,original] of materials)mesh.material=original;
  }
}
