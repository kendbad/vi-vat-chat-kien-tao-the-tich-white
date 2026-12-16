import {Matrix3,Matrix4,Vector3} from './vendor/three.module.js';

// Touch is a temporary presentation layer. It cannot author a material event,
// change ownership, alter the inspection field, or move the sample's transform.
const tissueFamily=new Set(['tree','plant','fantasy']);
const leafKinds={
  canopy:['leaf',.82,.80],blade:['leaf',.80,.78],petal:['flower',.56,.54],comb:['fin',.66,.66]
};
const bioKinds={
  2:['moss',.69,.59],3:['fern',.81,.76],4:['spring-leaf',.75,.69],5:['cup',.45,.45]
};
// Inspection swaps the display material; the specimen layer names remain
// stable on the transferred Mesh in Beauty, Clay, Density and Cut views.
const layerKinds={
  'Lõi gỗ · vỏ già':'bark','Lá · dương xỉ':'canopy',
  'Thân · mạch nước':'stem','Phiến lá':'blade','Cánh hoa · nhị':'petal',
  'Trục cộng sinh':'stem','Mang lọc':'comb'
};
const denseLayers={
  'Rêu mầm · túi nước':2,'Quyển diệp · gân cánh':3,'Bích đái · lá cuộn':4,'Vân nhĩ · loa mật':5
};
const q=new WeakMap(),holding=new WeakMap();
const maxOrgan=14_000,maxDenseVertices=70_000,EPS=1e-10;

function mode(id,mesh,originalMaterial){
  if(mesh?.isInstancedMesh||!mesh?.geometry||Array.isArray(mesh.material))return null;
  const properties=(originalMaterial??mesh.material)?.userData??{};
  if(properties.lithic)return null;
  if(id==='dense')return bioKinds[properties.surface??denseLayers[mesh.name]]??null;
  if(!tissueFamily.has(id)||!mesh.geometry.getAttribute('bud'))return null;
  const layer=properties.cambium??layerKinds[mesh.name];
  // The current welded woody/structural shell has per-ring ownership rather
  // than an independently flexible limb. Do not pull a trunk or whole stem
  // using a guessed pivot. A stiff contact may still suppress camera orbit.
  if(layer==='bark'||layer==='stem')return ['rigid',0,0];
  if(mesh.name==='Tua cảm thụ')return ['sensor',.60,.60];
  if(mesh.name==='Hoa · nấm cộng sinh')return ['flower',.51,.46];
  return leafKinds[layer]??null;
}
function denseComponent(g,start){
  let atlas=q.get(g);
  if(!atlas){
    const n=g.getAttribute('position').count,I=g.index?.array;
    if(!I||n>maxDenseVertices)return null;
    // Each organic volume has its own connected topology in the merged
    // draw call. This tiny, lazy incidence cache is independent of shape
    // coordinates, even while a branch is being bent.
    const labels=new Uint32Array(n),end=new Uint32Array(n);
    for(let i=0;i<n;i++)labels[i]=i;
    const root=i=>{
      while(labels[i]!==i){labels[i]=labels[labels[i]];i=labels[i];}
      return i;
    };
    const join=(a,b)=>{
      a=root(a);b=root(b);
      if(a!==b)labels[Math.max(a,b)]=Math.min(a,b);
    };
    for(let i=0;i<I.length;i+=3){join(I[i],I[i+1]);join(I[i],I[i+2]);}
    for(let i=0;i<n;i++){labels[i]=root(i);end[labels[i]]=i;}
    atlas={labels,end};q.set(g,atlas);
  }
  const at=atlas.labels[start],end=atlas.end[at];
  if(end-at+1>maxOrgan)return null;
  const out=[];
  for(let i=at;i<=end;i++)if(atlas.labels[i]===at)out.push(i);
  return out;
}
function budComponent(g,start){
  const attribute=g.getAttribute('bud');
  const a=attribute.array,value=a[start];
  let lo=start,hi=start;
  // The mesher emits each complete blade/fin/bud in one run. Do not gather
  // disjoint runs elsewhere even if two integer owners happened to collide.
  while(lo>0&&a[lo-1]===value&&start-lo<maxOrgan)lo--;
  while(hi+1<a.length&&a[hi+1]===value&&hi-lo<maxOrgan)hi++;
  if(hi-lo+1>maxOrgan)return null;
  return Array.from({length:hi-lo+1},(_,i)=>lo+i);
}
function ranges(vertices){
  const result=[];
  for(const i of vertices){
    const last=result.at(-1);
    // Include a short gap instead of creating tiny GPU sub-upload calls.
    if(last&&i<=last.end+3)last.end=i;
    else result.push({start:i,end:i});
  }
  return result;
}
const rigid=()=>({kind:'rigid',compliant:0,vertices:0,reach:0,move:()=>false,restore:()=>false});
function uploads(a,parts){
  for(const {start,end} of parts)a.addUpdateRange(3*start,3*(end-start+1));
  a.needsUpdate=true;
}
export function beginTissueTouch(id,hit,{originalMaterial}={}){
  const mesh=hit?.object,g=mesh?.geometry,P=g?.getAttribute('position'),N=g?.getAttribute('normal');
  const owned=mode(id,mesh,originalMaterial),i=hit?.face?.a;
  if(!owned||!P||!N||!Number.isInteger(i)||i<0||i>=P.count||P.itemSize!==3||N.itemSize!==3||
     P.isInterleavedBufferAttribute||N.isInterleavedBufferAttribute||holding.has(g))return null;
  const [kind,compliant,maxAngle]=owned;
  if(!compliant)return rigid();
  const own=id==='dense'?denseComponent(g,i):budComponent(g,i);
  if(!own||own.length<4)return null;
  const pin=new Vector3().fromBufferAttribute(P,own[0]),p=new Vector3(),axis=new Vector3();
  let greatest=0;
  for(const at of own){
    p.fromBufferAttribute(P,at).sub(pin);
    const d=p.lengthSq();
    if(d>greatest){greatest=d;axis.copy(p);}
  }
  if(greatest<=EPS)return rigid();
  mesh.updateWorldMatrix(true,false);
  const worldInverse=new Matrix4().copy(mesh.matrixWorld).invert(),worldLinear=new Matrix3().setFromMatrix4(worldInverse);
  if(kind==='flower'&&hit.point){
    const aimed=hit.point.clone().applyMatrix4(worldInverse).sub(pin);
    // A flower has several directions; touch bends the contacted side,
    // rather than choosing an arbitrary opposite petal's radial axis.
    if(aimed.lengthSq()>.022*greatest)axis.copy(aimed);
  }
  axis.normalize();
  let tip=0;
  for(const at of own)tip=Math.max(tip,p.fromBufferAttribute(P,at).sub(pin).dot(axis));
  if(tip*tip<=EPS)return rigid();
  const proximal=tip*.11,reach=tip-proximal;
  const rows=own.length,L=3*rows,position=new P.array.constructor(L),normal=new N.array.constructor(L);
  const unitNormals=new Float64Array(L),projected=new Float64Array(rows),touched=[];
  let widest=0;
  for(let j=0;j<rows;j++){
    const at=own[j],k=j*3,u=at*3;
    for(let c=0;c<3;c++){position[k+c]=P.array[u+c];normal[k+c]=N.array[u+c];}
    unitNormals[k]=N.getX(at);unitNormals[k+1]=N.getY(at);unitNormals[k+2]=N.getZ(at);
    projected[j]=p.fromBufferAttribute(P,at).sub(pin).dot(axis);
    if(projected[j]>proximal){
      touched.push(at);
      widest=Math.max(widest,Math.sqrt(Math.max(0,p.lengthSq()-projected[j]*projected[j])));
    }
  }
  if(touched.length<2)return rigid();
  const physical=ranges(touched);
  const savedBox=g.boundingBox?.clone(),savedSphere=g.boundingSphere?.clone();
  const s={kind,compliant,vertices:touched.length,reach:tip,owner:id==='dense'?own[0]:g.getAttribute('bud').array[i]};
  const delta=new Vector3(),B=new Vector3(),H=new Vector3(),last=new Vector3(),ne=new Vector3();
  let active=true,modified=false;
  holding.set(g,s);
  function reset(){
    if(!modified)return false;
    for(let j=0;j<rows;j++){
      if(projected[j]<=proximal)continue;
      const k=3*j,u=3*own[j];
      for(let c=0;c<3;c++){P.array[u+c]=position[k+c];N.array[u+c]=normal[k+c];}
    }
    if(savedBox)g.boundingBox.copy(savedBox);
    else g.boundingBox=null;
    if(savedSphere)g.boundingSphere.copy(savedSphere);
    else g.boundingSphere=null;
    uploads(P,physical);uploads(N,physical);modified=false;last.set(0,0,0);
    return true;
  }
  s.move=worldDelta=>{
    if(!active||!worldDelta||![worldDelta.x,worldDelta.y,worldDelta.z].every(Number.isFinite))return false;
    delta.copy(worldDelta).applyMatrix3(worldLinear);
    delta.addScaledVector(axis,-axis.dot(delta));
    // Prefer bending over stretching on a pull exactly along the axis.
    const BLength=delta.length();
    if(BLength<=reach*1e-6)return reset();
    if(modified&&last.distanceToSquared(delta)<=reach*reach*1e-15)return false;
    last.copy(delta);B.copy(delta).multiplyScalar(1/BLength);H.crossVectors(axis,B);
    // Bound the actual Jacobian for unusually wide cups and pinnate fronds:
    // 1 - curvature * side stays >= .56, so the inner surface cannot flip.
    const twist=Math.min(maxAngle,2*compliant*BLength/reach,.44*reach/Math.max(EPS,widest));
    const curvature=twist/reach;
    let extent=0;
    for(let j=0;j<rows;j++){
      if(projected[j]<=proximal)continue;
      const row=3*j,at=own[j];
      const zone=projected[j]-proximal,angle=zone*curvature,sin=Math.sin(angle),cs=Math.cos(angle)-1;
      p.set(position[row]-pin.x,position[row+1]-pin.y,position[row+2]-pin.z);
      const side=p.dot(B);
      // Circular neutral axis + parallel transport of each original section:
      // tissue keeps its spine length and cross-section instead of scaling.
      const dx=sin/curvature-zone-side*sin;
      const dy=cs*(side-1/curvature);
      P.setXYZ(at,position[row]+axis.x*dx+B.x*dy,position[row+1]+axis.y*dx+B.y*dy,
        position[row+2]+axis.z*dx+B.z*dy);
      extent=Math.max(extent,Math.hypot(dx,dy));
      ne.set(unitNormals[row],unitNormals[row+1],unitNormals[row+2]);
      // Inverse-transpose of the strip's exact curved coordinate map.
      // Hard stiffness and limited curvature bound compression beside it.
      const nu=ne.dot(axis)/(1-curvature*side),nv=ne.dot(B),nh=ne.dot(H),cos=1+cs;
      ne.copy(axis).multiplyScalar(cos*nu-sin*nv).addScaledVector(B,sin*nu+cos*nv).addScaledVector(H,nh).normalize();
      N.setXYZ(at,ne.x,ne.y,ne.z);
    }
    if(savedBox)g.boundingBox.copy(savedBox).expandByScalar(extent);
    if(savedSphere)g.boundingSphere.radius=savedSphere.radius+extent;
    uploads(P,physical);uploads(N,physical);modified=true;return true;
  };
  s.restore=()=>{
    if(!active)return false;
    active=false;holding.delete(g);
    return reset();
  };
  return s;
}
