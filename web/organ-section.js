// One closed section on the exposed, connected material. Each crossing is
// identified by two growth-local vertex ordinals and the original fraction
// along that edge. Replay never needs a camera, a radius, or a nearest bud.
import {Vector3} from './vendor/three.module.js';
import {sewCut} from './section-rim.js';

const bladeLayers=new Set(['Lá · dương xỉ','Phiến lá','Mang lọc']);
const floralLayers=new Set(['Hoa · nấm cộng sinh','Cánh hoa · nhị','Tua cảm thụ']);
const layerOf=name=>bladeLayers.has(name)?'leaf':floralLayers.has(name)?'bloom':null;
const edgeKey=(a,b)=>Math.min(a,b)*65536+Math.max(a,b);
const ordinal=n=>Number.isInteger(n)&&n>=0&&n<65536;
const V=p=>new Vector3().fromArray(p);
const EPS=1e-7;

export function cleanSection(section){
  const {layer,edges,count}=section??{};
  if(!['leaf','bloom'].includes(layer)||!ordinal(count)||count<4||
     !Array.isArray(edges)||edges.length<3||edges.length>2048)return null;
  const seen=new Set(),list=[];
  for(const item of edges){
    if(!Array.isArray(item)||item.length!==3)return null;
    const [a,b,t]=item;
    if(!ordinal(a)||!ordinal(b)||a>=b||!Number.isFinite(t)||t<=0||t>=1||seen.has(edgeKey(a,b)))return null;
    seen.add(edgeKey(a,b));list.push([a,b,t]);
  }
  return {layer,count,edges:list};
}

function connect(graph,a,b){
  if(!graph.has(a))graph.set(a,new Set());
  graph.get(a).add(b);
}
function flood(graph,start){
  const seen=new Set([start]);
  for(const v of seen)for(const p of graph.get(v)??[])seen.add(p);
  return seen;
}

// Every organ is emitted into one contiguous range of triangles, even when
// many thousands of them share a draw call. Never collect a second range
// through a coincidental owner label, or unrelated petals at the same bud.
export function sectionFor(selection,camera,rect,sweep){
  const line=selection?.line;
  if(!line||line.length<2)return null;
  const mid=line[Math.floor(line.length/2)],{object}=mid,layer=layerOf(object.name);
  if(!layer||!camera?.isPerspectiveCamera)return null;
  const {position,bud,tissueOrdinal}=object.geometry.attributes,I=object.geometry.index?.array;
  const first=(mid.faceIndex??mid.hit?.faceIndex)*3;
  if(!Number.isInteger(first)||!I||!tissueOrdinal||!bud||first<0||first>=I.length)return null;
  const B=bud.array,O=tissueOrdinal.array,owner=B[I[first]];
  const own=k=>B[I[k]]===owner&&B[I[k+1]]===owner&&B[I[k+2]]===owner;
  let lo=first,hi=first+3;
  while(lo>0&&own(lo-3))lo-=3;
  while(hi<I.length&&own(hi))hi+=3;
  if(hi-lo>240000||!own(first))return null;
  const p=line[0],q=line.at(-1),A=V(p.point),Z=V(q.point);
  // A straight screen sweep determines a plane through the camera centre.
  // If the gesture curls back, never silently slice across the skipped arc.
  const dx=q.screen[0]-p.screen[0],dy=q.screen[1]-p.screen[1],L=Math.hypot(dx,dy);
  if(L<1.2)return null;
  const along=([x,y])=>((x-p.screen[0])*dx+(y-p.screen[1])*dy)/L;
  if(line.some(pin=>pin.object!==object||pin.indices.some(i=>B[i]!==owner)||
      Math.abs((pin.screen[0]-p.screen[0])*dy-(pin.screen[1]-p.screen[1])*dx)>L*Math.max(1.6,.075*L)))return null;
  const normal=Z.clone().sub(A).cross(camera.position.clone().sub(A)).normalize();
  if(normal.lengthSq()<.99)return null;
  const positions=new Map(),D=new Map(),segments=new Map(),vertices=new Map(),adj=new Map(),contacts=new Set();
  const point=i=>{
    if(!positions.has(i)){
      const p=new Vector3().fromBufferAttribute(position,i).applyMatrix4(object.matrixWorld);
      positions.set(i,p);
      const v=normal.dot(p.clone().sub(A));
      // Deterministic half-open tie at an existing vertex. Keep a tiny
      // numerical distance so both clipped shells have usable triangles.
      const tol=EPS*Math.max(.01,A.distanceTo(Z));
      D.set(i,Math.abs(v)<tol?tol:v);
    }
    return positions.get(i);
  };
  for(const pin of line)contacts.add(3*(pin.faceIndex??pin.hit?.faceIndex));
  let firstCrossing,closest=Infinity;
  const crossing=new Map();
  for(let k=lo;k<hi;k+=3){
    const hit=[];
    for(let j=0;j<3;j++){
      const i=I[k+j],f=I[k+(j+1)%3];
      const a=point(i),b=point(f),m=D.get(i),n=D.get(f);
      if((m<0)===(n<0))continue;
      const key=edgeKey(O[i],O[f]);
      if(!segments.has(key)){
        const t=Math.max(1e-5,Math.min(1-1e-5,m/(m-n)));
        segments.set(key,O[i]<O[f]?[O[i],O[f],t]:[O[f],O[i],1-t]);
        vertices.set(key,a.clone().lerp(b,t));
      }
      hit.push(key);
    }
    if(hit.length===2){
      crossing.set(k/3,hit[0]);
      connect(adj,hit[0],hit[1]);connect(adj,hit[1],hit[0]);
      if(contacts.has(k)&&Math.abs(k-first)<closest){closest=Math.abs(k-first);firstCrossing=hit[0];}
    }
  }
  if(firstCrossing===undefined)return null;
  const loop=flood(adj,firstCrossing);
  if(loop.size<3||loop.size>2048)return null;
  let min=Infinity,max=-Infinity;
  const edges=[];
  for(const key of loop){
    if(adj.get(key)?.size!==2)return null;
    const p=vertices.get(key).project(camera);
    if(!Number.isFinite(p.x+p.y+p.z)||Math.abs(p.z)>1)return null;
    const t=along([rect.left+(p.x+1)*rect.width/2,rect.top+(1-p.y)*rect.height/2]);
    min=Math.min(min,t);max=Math.max(max,t);
    edges.push(segments.get(key));
  }
  // A nick confined to the middle of a blade is a wound, not a shortcut
  // to the petiole. Do not extend an interrupted stroke through an occluder.
  const slack=Math.min(2.2,Math.max(.55,L*.065));
  if(min< -slack||max>L+slack){
    // The near skin of a folded leaf can turn away from the eye and
    // reappear on the SAME section. Accept that ridge only when the
    // stroke actually crossed the missing interval and every visible
    // subinterval is the very same contour. A twig in front vetoes it.
    const {raw,sample,segmentCuts}=sweep??{};
    if(!raw?.length||!sample||!segmentCuts)return null;
    let u=Infinity,v=-Infinity;
    for(let i=1;i<raw.length;i++){
      const a=raw[i-1],b=raw[i],start=along(a),end=along(b);
      if(end<min||start>max)continue;
      const gap=point=>Math.abs((point[0]-p.screen[0])*dy-(point[1]-p.screen[1])*dx)/L;
      if(end<start||gap(a)>1.3||gap(b)>1.3)return null;
      u=Math.min(u,start);v=Math.max(v,end);
    }
    if(u>min+slack||v<max-slack||max-min>2048)return null;
    const screen=t=>[p.screen[0]+t*dx/L,p.screen[1]+t*dy/L];
    let budget=2400;
    for(const [a,b] of [[min,0],[L,max]])for(let i=a;i<b-.02;i+=2.2){
      const j=Math.min(i+2.2,b),cuts=segmentCuts(screen(i),screen(j));
      if(!Array.isArray(cuts))return null;
      let t=i;
      for(const k of [...cuts].sort((a,b)=>a-b).concat(1)){
        const end=i+(j-i)*k;
        if(end-t>.018){
          if(--budget<0)return null;
          const hit=sample(screen((t+end)*.5));
          if(hit?.object!==object||!loop.has(crossing.get(hit.faceIndex??hit.hit?.faceIndex)))return null;
        }
        t=end;
      }
    }
  }
  return cleanSection({layer,count:positions.size,edges});
}

function surface(){
  return {xyz:[],rgb:[],d:[],fibre:[],buds:[],ordinals:[],tris:[]};
}
const lerp=(a,b,t)=>a+(b-a)*t;

// Split one actual volume, including the back of the leaf. The root side is
// determined by connectivity to the emergence vertex of this single blade,
// not by direction of the stroke, world Y, or which side happens to be big.
export function splitSection(s,section){
  if(!cleanSection(section))return null;
  const O=s.ordinals,I=s.tris,N=O.length;
  if(!N||N>=65536||new Set(O).size!==N)return null;
  const edge=new Map(section.edges.map(([a,b,t])=>[edgeKey(a,b),{a,b,t}]));
  const intact=new Map(),all=new Map(),used=new Set();
  for(let k=0;k<I.length;k+=3){
    let n=0;
    for(let j=0;j<3;j++){
      const a=I[k+j],b=I[k+(j+1)%3],e=edgeKey(O[a],O[b]);
      connect(all,a,b);connect(all,b,a);
      if(edge.has(e)){n++;used.add(e);}
      else{connect(intact,a,b);connect(intact,b,a);}
    }
    if(n&&n!==2)return null;
  }
  if(used.size!==edge.size)return null;
  const [a,b]=section.edges[0],first=O.indexOf(a),other=O.indexOf(b);
  const component=flood(all,first);
  let foot=first,next=0;
  for(const i of component)if(O[i]<O[foot])foot=i;
  for(const i of O)next=Math.max(next,i+1);
  if(next+edge.size>=65535)return null;
  for(const cut of edge.values())cut.ordinal=next++;
  const base=flood(intact,foot);
  const loose=flood(intact,base.has(first)?other:first);
  if(!base.size||!loose.size||loose.has(foot)||base.size+loose.size!==component.size)return null;
  for(const [i,j] of section.edges)if(loose.has(O.indexOf(i))===loose.has(O.indexOf(j)))return null;

  function half(taking){
    const out=surface(),cache=new Map(),rim=new Map();
    const vertex=(a,b=a,t=0,ordinal=O[a])=>{
      const index=out.d.length;
      out.d.push(lerp(s.d[a],s.d[b],t));out.buds.push(s.buds[a]);out.ordinals.push(ordinal);
      for(const key of ['xyz','rgb','fibre'])for(let j=0;j<3;j++)
        out[key].push(lerp(s[key][a*3+j],s[key][b*3+j],t));
      return index;
    };
    // Stable ordering keeps the original stem/root as the first vertex for
    // physical bending and subsequent cuts.
    for(let i=0;i<N;i++)if(loose.has(i)===taking)cache.set(i,vertex(i));
    for(let k=0;k<I.length;k+=3){
      const polygon=[];
      for(let j=0;j<3;j++){
        const i=I[k+j],f=I[k+(j+1)%3];
        if(cache.has(i))polygon.push(cache.get(i));
        if(loose.has(i)===loose.has(f))continue;
        const key=edgeKey(O[i],O[f]),cross=edge.get(key);
        if(!cross)return null;
        if(!rim.has(key))rim.set(key,vertex(i,f,cross.a===O[i]?cross.t:1-cross.t,cross.ordinal));
        polygon.push(rim.get(key));
      }
      for(let j=2;j<polygon.length;j++)out.tris.push(polygon[0],polygon[j-1],polygon[j]);
    }
    const seal={pos:out.xyz,density:out.d,triangles:out.tris,rgb:out.rgb,fibre:out.fibre,buds:out.buds,cutCount:0};
    if(!out.tris.length||!sewCut(seal)||!seal.cutCount)return null;
    while(out.ordinals.length<out.d.length)out.ordinals.push(next++);
    out.cutCount=seal.cutCount;
    return out;
  }
  const retained=half(false),detached=half(true);
  return retained&&detached?{retained,detached}:null;
}

export function appendSurface(s,q){
  const offset=s.d.length;
  for(const key of ['xyz','rgb','d','fibre','buds','ordinals'])for(const x of q[key])s[key].push(x);
  for(const index of q.tris)s.tris.push(offset+index);
}

// A new cut may create two entirely new triangles at the witness, so the
// old "identical old triangle must vanish" test is not valid on the seam.
// Verify a common cut boundary on BOTH retained and released bodies instead.
export function certifySection(result,piece,trace){
  const side=piece?.object.children.find(o=>o.name===trace.part);
  const host=result.object.children.find(o=>o.name===trace.part);
  if(!side||!host||!side.geometry.groups?.[1])return null;
  const seam=new Set(),p=new Vector3(),G=side.geometry,g=host.geometry;
  const key=(geo,i)=>p.fromBufferAttribute(geo.attributes.position,i).toArray().join('/');
  const cap=G.groups[1];
  for(let j=cap.start;j<cap.start+cap.count;j++){
    const i=G.index.array[j];
    if(G.attributes.bud.getX(i)!==trace.bud)return null;
    seam.add(key(G,i));
  }
  if(seam.size<3)return null;
  for(let i=0;i<g.attributes.bud.count&&seam.size;i++){
    if(g.attributes.bud.getX(i)===trace.bud)seam.delete(key(g,i));
  }
  if(seam.size)return null;
  return {key:piece.key,editIndex:piece.editIndex,at:piece.at,held:false};
}
