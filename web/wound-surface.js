// Draw actual etched tissue, not a camera-space line pretending to be a scar.
// No change to geometry topology, rays, collision or detached-piece ownership.
import {BufferAttribute,BufferGeometry,DoubleSide,Mesh,MeshBasicMaterial,Triangle,Vector3} from './vendor/three.module.js';
import {maxWoundPins,cleanWoundTrace,visibleWounds} from './wounds.js';

const sep=65536;
const triKey=keys=>[...keys].sort((a,b)=>a-b).join(':');
const vec=v=>new Vector3().fromArray(v);
const near=(a,b)=>a.distanceToSquared(b)<1e-20;
const partBudget=Object.freeze({tree:[.62,.21,.085],plant:[.62,.30,.085],fantasy:[.53,.23,.21]});
const stableInk=Object.freeze({tree:[.090,.036,.020],plant:[.082,.072,.029],fantasy:[.086,.042,.065]});
const shade=(a,b,t)=>a.map((x,k)=>x+(b[k]-x)*t);
const lerp=(a,b,t)=>a.map((x,k)=>x+(b[k]-x)*t);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));

function keysFor(object,ids){
  const {bud,tissueOrdinal}=object.geometry.attributes;
  return bud&&tissueOrdinal?ids.map(i=>bud.getX(i)*sep+tissueOrdinal.getX(i)):null;
}
function encode(pin){
  const keys=keysFor(pin.object,pin.indices);
  if(!keys)return null;
  const u=clamp(Math.round(pin.weights[1]*1e6)/1e6,0,1);
  const v=clamp(Math.round(pin.weights[2]*1e6)/1e6,0,1-u);
  return [keys,u,v];
}
function pointAt(object,indices,weights){
  const pos=object.geometry.attributes.position,V=new Vector3(),p=new Vector3();
  for(let j=0;j<3;j++)p.addScaledVector(V.fromBufferAttribute(pos,indices[j]),weights[j]);
  return p.applyMatrix4(object.matrixWorld);
}
function vertices(pin){
  const pos=pin.object.geometry.attributes.position;
  return pin.indices.map(i=>new Vector3().fromBufferAttribute(pos,i).applyMatrix4(pin.object.matrixWorld));
}
function sharedEdge(a,b){
  if(a.object!==b.object)return false;
  const ids=a.indices.filter(i=>b.indices.includes(i));
  return ids.length>=2?ids:null;
}

export function encodeWound(selection,radius){
  const {line,end}=selection??{};
  if(!end||!Array.isArray(line)||line.length<2||!(radius>0))return null;
  const raw=[];
  let length=0;
  for(let i=0;i<line.length;i++){
    const p=line[i],last=line[i-1];
    if(last&&!sharedEdge(last,p))raw.push(null);
    else if(last)length+=vec(last.point).distanceTo(vec(p.point));
    raw.push(encode(p));
  }
  // Thin surface treatment; size comes from the contact length, never
  // the full gesture in air. Simplify only within a proven same-face run.
  const reduced=[];
  for(const pin of raw){
    const b=reduced.at(-1),a=reduced.at(-2);
    if(pin&&b&&a&&triKey(pin[0])===triKey(b[0])&&triKey(pin[0])===triKey(a[0])&&
       pin[0].every((v,i)=>v===b[0][i]&&v===a[0][i])){
      const dx=pin[1]-a[1],dy=pin[2]-a[2],d=Math.hypot(dx,dy);
      const span=(b[1]-a[1])*dx+(b[2]-a[2])*dy;
      if(d>0&&span>=0&&span<=d*d&&Math.abs((b[1]-a[1])*dy-(b[2]-a[2])*dx)<.004*d){
        reduced[reduced.length-1]=pin;continue;
      }
    }
    reduced.push(pin);
  }
  // Bound one authored stroke, not a specimen's lifetime history. Keep
  // the final exact connected section rather than bridge skipped facets.
  const pins=reduced.slice(-maxWoundPins);
  return cleanWoundTrace({part:end.target.part,owner:end.owner,bud:end.target.bud,
    width:clamp(length*.070,radius*.000035,radius*.0022),pins});
}

// Snap stored barycentric coordinates back to the *actual same* surviving
// face. No nearest mesh, regenerated replacement, or back-facing guess.
function surfaceIndex(root,wounds){
  const misses=new Map();
  for(const {trace} of wounds){
    if(!misses.has(trace.part))misses.set(trace.part,{faces:new Map(),buds:new Set()});
    const wanted=misses.get(trace.part);
    for(const pin of trace.pins){
      if(!pin)continue;
      const keys=pin[0];
      wanted.faces.set(triKey(keys),null);
      for(const k of keys)wanted.buds.add(Math.floor(k/sep));
    }
  }
  root.updateMatrixWorld(true);
  root.traverse(o=>{
    const wanted=misses.get(o.name),g=o.geometry,{bud,tissueOrdinal}=g?.attributes??{};
    if(!wanted||!o.isMesh||!bud||!tissueOrdinal)return;
    const index=g.index?.array,B=bud.array,T=tissueOrdinal.array,N=index?.length??B.length;
    for(let i=0;i<N;i+=3){
      const a=index?index[i]:i,b=index?index[i+1]:i+1,c=index?index[i+2]:i+2;
      if(!wanted.buds.has(B[a])||!wanted.buds.has(B[b])||!wanted.buds.has(B[c]))continue;
      const ids=[a,b,c],keys=ids.map(j=>B[j]*sep+T[j]),k=triKey(keys);
      if(!wanted.faces.has(k))continue;
      // Ambiguous authored addresses fail closed. They should not happen
      // for ordinary bud-owned volumes, but never place a scar on a twin.
      wanted.faces.set(k,wanted.faces.get(k)===null?{object:o,ids,keys,faceIndex:i/3}:false);
    }
  });
  return misses;
}

export function resolveWoundFaces(root,wounds){
  if(!root||!wounds?.length)return [];
  const index=surfaceIndex(root,wounds);
  return wounds.map(w=>{
    const found=index.get(w.trace.part).faces;
    const line=w.trace.pins.map(pin=>{
      if(!pin)return null;
      const [keys,u,v]=pin,face=found.get(triKey(keys));
      if(!face)return null;
      const indices=keys.map(k=>face.ids[face.keys.indexOf(k)]),weights=[1-u-v,u,v];
      return {object:face.object,faceIndex:face.faceIndex,indices,weights,owner:w.trace.owner,point:pointAt(face.object,indices,weights).toArray()};
    });
    const end=line.at(-1);
    return {...w,line,end,hasSurface:line.some((p,i)=>p&&line[i+1]&&sharedEdge(p,line[i+1]))};
  });
}

// A strip never draws past its own triangle. Slice a polygon in barycentric
// space, so depth-testing can hide it behind any foreground foliage.
function ribbon(vertices,A,B,width,color,positions,colors){
  const [v0,v1,v2]=vertices,D=B.clone().sub(A);
  if(D.lengthSq()<1e-20)return;
  const normal=v1.clone().sub(v0).cross(v2.clone().sub(v0));
  if(normal.lengthSq()<1e-24)return;
  const cross=normal.cross(D).normalize().multiplyScalar(width*.5);
  let poly=[A.clone().add(cross),A.clone().sub(cross),B.clone().sub(cross),B.clone().add(cross)]
    .map(p=>Triangle.getBarycoord(p,v0,v1,v2,new Vector3()).toArray());
  for(let k=0;k<3&&poly.length>=3;k++){
    const clipped=[];
    let prev=poly.at(-1);
    for(const p of poly){
      if((p[k]<0)!==(prev[k]<0))clipped.push(lerp(prev,p,prev[k]/(prev[k]-p[k])));
      if(p[k]>=0)clipped.push(p);
      prev=p;
    }
    poly=clipped;
  }
  if(poly.length<3)return;
  const point=w=>v0.clone().multiplyScalar(w[0]).addScaledVector(v1,w[1]).addScaledVector(v2,w[2]).toArray();
  for(let j=1;j<poly.length-1;j++){
    positions.push(...point(poly[0]),...point(poly[j]),...point(poly[j+1]));
    colors.push(...color,...color,...color);
  }
}

export function woundVertexData(id,resolved,clay=false){
  const positions=[],colors=[];
  for(const wound of resolved){
    if(!wound.hasSurface)continue;
    const {trace,progress,hits,line}=wound;
    const aging=wound.severed?1:progress;
    const strong=clamp(hits/2,0,1),open=partBudget[id],scar=stableInk[id];
    const color=clay?shade([.63,.30,.13],[.28,.23,.20],aging):shade(open,scar,aging);
    const width=trace.width*(.60+.40*strong)*(1-.44*aging);
    for(let i=1;i<line.length;i++){
      const a=line[i-1],b=line[i];
      const edge=a&&b&&sharedEdge(a,b);
      if(!edge)continue;
      const A=pointAt(a.object,a.indices,a.weights),B=pointAt(b.object,b.indices,b.weights);
      if(near(A,B))continue;
      const faceA=vertices(a);
      if(edge.length===3)ribbon(faceA,A,B,width,color,positions,colors);
      else{
        const p=faceA[a.indices.indexOf(edge[0])],q=faceA[a.indices.indexOf(edge[1])],ray=q.clone().sub(p);
        if(!ray.lengthSq())continue;
        const at=clamp(A.clone().lerp(B,.5).sub(p).dot(ray)/ray.lengthSq(),0,1);
        const on=p.clone().addScaledVector(ray,at);
        ribbon(faceA,A,on,width,color,positions,colors);
        ribbon(vertices(b),on,B,width,color,positions,colors);
      }
    }
  }
  return {positions,colors};
}

export function woundView(scene,model,id){
  const material=new MeshBasicMaterial({vertexColors:true,side:DoubleSide,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  const mesh=new Mesh(new BufferGeometry(),material);
  mesh.name='Vết rạch và sẹo mô';mesh.userData.visualOnly=true;mesh.frustumCulled=false;
  mesh.renderOrder=2;scene.add(mesh);
  let phase,events,mode,resolved=[];
  function draw(){
    mesh.visible=resolved.some(w=>w.hasSurface)&&(mode==='beauty'||mode==='clay');
    if(!mesh.visible)return;
    const {positions,colors}=woundVertexData(id,resolved,mode==='clay');
    const g=new BufferGeometry();
    g.setAttribute('position',new BufferAttribute(new Float32Array(positions),3));
    g.setAttribute('color',new BufferAttribute(new Float32Array(colors),3));
    mesh.geometry.dispose();mesh.geometry=g;
    mesh.visible=positions.length>0;
  }
  return {
    get resolved(){return resolved;},
    sync(journal,at,view){
      if(events!==journal||phase!==at){
        events=journal;phase=at;
        resolved=resolveWoundFaces(model,visibleWounds(id,journal,at));
      }
      mode=view;draw();
    },
    deform:draw
  };
}
