// One accepted, exact-date Lab A frame. This is CPU material geometry,
// not a second rendered world. Never reuse a near-looking frame or a ray
// proxy for authored matter. All other requests use the ordinary generator.
import {organKey} from './living-growth.js';
import {BufferAttribute,BufferGeometry} from './vendor/three.module.js';
import {renderTissueGeometry} from './living-render-geometry.js';
import {makeOrgans} from './living-organs.js';

const kinds=new Set(['leaf','fern','blade','fin']);
const CAP=25*1024*1024;
const finite=t=>Number.isSafeInteger(t)&&t>=15;
const noFraction=o=>o.previewPhase==null;
const editsAt=(journal,phase)=>Array.isArray(journal)&&journal.every(e=>
  e?.at===phase&&e.tool==null&&e.sectionV1?.layer==='leaf');
const json=(v)=>JSON.stringify(v,(k,x)=>Object.is(x,-0)?{$negativeZero:true}:x);
const recipe=(id,o)=>json([id,Object.keys(o).sort().filter(k=>k!=='edits'&&k!=='extractDetached')
  .map(k=>[k,o[k]])]);
// Every field and topology value used by the skin or its attachment solver
// is included, with exact binary64 round-trip numbers. Only the newly
// recorded section and its append-only counters are deliberately omitted.
const encoder=new TextEncoder();
function witness(w){
  return encoder.encode(JSON.stringify([w.id,w.seed,w.phase,w.previewPhase,w.growth,w.unit,w.moisture,w.wind,w.treeBehavior,
    w.adultStart,w.adultAge,w.finiteAdultEnd,w.growthHaltedAt,w.adultHaltedAt,w.renewalStoppedAt,w.wounds,w.base],
    (k,v)=>k==='sections'?undefined:Object.is(v,-0)?{$negativeZero:true}:v));
}
function sameWitness(w,bytes){
  const next=witness(w);
  if(next.length!==bytes.length)return false;
  for(let i=0;i<next.length;i++)if(next[i]!==bytes[i])return false;
  return true;
}
const splice=(a,from,to,part)=>Array.from(a.subarray(0,from)).concat(part,Array.from(a.subarray(to)));
const range=s=>[s.d.length,s.tris.length];
const bytesOf=g=>g?Object.values(g.attributes).reduce((n,a)=>n+a.array.byteLength,0)+
  (g.index?.array.byteLength??0):0;
const snapshot=(mesh,volume)=>mesh&&{geometry:mesh.geometry.clone(),volume,
  trunkFaces:mesh.userData.trunkFaces?.slice()};

export function captureLiveFrame(id,opts,w,org){
  const journal=opts.edits??[];
  if(!noFraction(opts)||!finite(w.phase)||w.naturalAt===w.phase||
     !editsAt(journal,w.phase)||w.applied!==journal.length)return null;
  const records=new Map();
  return {
    watch(o,c,a,i,attachment,lineStart){
      const key=organKey(a,o);
      if(records.has(key)||!kinds.has(o.type)){records.set(key,null);return;}
      const [from,first]=range(org.leaf),[flowers,flowerFaces]=range(org.bloom);
      return lineEnd=>{
        const [to,last]=range(org.leaf);
        if(to<=from||last<=first||flowers!==org.bloom.d.length||flowerFaces!==org.bloom.tris.length){
          records.set(key,null);return;
        }
        records.set(key,{from,to,first,last,lineStart,lineEnd,i,type:o.type,
          c:c.clone(),attachment:attachment&&{p:attachment.p.clone(),outward:attachment.outward.clone()}});
      };
    },
    finish({coreMesh,coreVolume,leafMesh,bloomMesh,bloomVolume,lines,stain,stats}){
      if(!coreMesh?.geometry||!leafMesh?.geometry||stats.unresolvedSections)return null;
      const body=witness(w),key=recipe(id,opts),trail=json(journal);
      const bytes=bytesOf(coreMesh.geometry)+bytesOf(leafMesh.geometry)+bytesOf(bloomMesh?.geometry)+
        4*(lines.length+stain.length)+body.byteLength+2*(key.length+trail.length)+records.size*256;
      if(bytes>CAP)return null;
      return {key,body,phase:w.phase,trail,count:journal.length,records,core:snapshot(coreMesh,coreVolume),
        leaf:leafMesh.geometry.clone(),flower:snapshot(bloomMesh,bloomVolume),
        lines:Float32Array.from(lines),stain:Float32Array.from(stain),
        stats:{...stats},cuts:w.cuts,applied:w.applied,bytes};
    }
  };
}

function spliceLeaf(src,part,record){
  const {from,to,first,last}=record,g=new BufferGeometry(),count=part.attributes.position.count;
  const shift=count-(to-from);
  for(const [key,a] of Object.entries(src.attributes)){
    const next=part.attributes[key],m=a.itemSize;
    if(!next||next.itemSize!==m||next.normalized!==a.normalized||next.array.constructor!==a.array.constructor)return null;
    const data=new a.array.constructor(a.array.length+shift*m);
    data.set(a.array.subarray(0,from*m));
    data.set(next.array,from*m);
    data.set(a.array.subarray(to*m),(from+count)*m);
    g.setAttribute(key,new BufferAttribute(data,m,a.normalized));
  }
  const faces=[],old=src.index.array;
  for(let j=0;j<old.length;j++){
    if(j===first){
      for(const i of part.index.array)faces.push(i+from);
      j=last-1;continue;
    }
    const i=old[j];
    if(i>=from&&i<to)return null;
    faces.push(i>=to?i+shift:i);
  }
  g.setIndex(faces);
  g.computeBoundingBox();g.computeBoundingSphere();
  return {geometry:g,fresh:true};
}

function locate(a,bud){
  const o=a.organs.find(item=>organKey(a,item)===bud);
  if(o)return {a,o};
  for(const child of a.children){
    const q=locate(child,bud);
    if(q)return q;
  }
  return null;
}

function shiftRecords(records,target,record,g,lines){
  const v=g.attributes.position.count-(record.to-record.from);
  const f=g.index.count-(record.last-record.first),l=lines-(record.lineEnd-record.lineStart);
  const next=new Map();
  for(const [key,q] of records){
    if(!q){next.set(key,q);continue;}
    const vAfter=q.from>=record.to,fAfter=q.first>=record.last,lAfter=q.lineStart>=record.lineEnd;
    next.set(key,key===target?{...q,to:q.to+v,last:q.last+f,lineEnd:q.lineEnd+l}:
      vAfter||fAfter||(lAfter&&l!==0)?{...q,
        from:q.from+(vAfter?v:0),to:q.to+(vAfter?v:0),
        first:q.first+(fAfter?f:0),last:q.last+(fAfter?f:0),
        lineStart:q.lineStart+(lAfter?l:0),lineEnd:q.lineEnd+(lAfter?l:0)}:q);
  }
  return next;
}

export function planLocalLeaf(id,opts,s){
  const journal=opts.edits,e=journal?.at(-1),index=(journal?.length??0)-1;
  if(!s||!opts.extractDetached||!noFraction(opts)||index!==s.count||e?.sectionV1?.layer!=='leaf'||
     e.tool!=null||e.at!==s.phase||recipe(id,opts)!==s.key||json(journal.slice(0,-1))!==s.trail)return null;
  const record=s.records.get(e.bud);
  if(!record)return null;
  let witnessed=false;
  return {
    before(w,hit,event,editIndex){
      if(editIndex!==index||event.bud!==e.bud||!hit.organ||w.phase!==e.at||
         hit.organ.type!==record.type||!sameWitness(w,s.body))return null;
      const before=makeOrgans(w),localStats={organs:0};
      before.emit(hit.organ,record.c,hit.a,record.i,localStats,()=>{},record.attachment);
      const one=before.leaf,{from,to,first,last}=record,position=s.leaf.attributes.position.array;
      if(before.bloom.d.length||one.d.length!==to-from||one.tris.length!==last-first)return null;
      // Refuse to reuse any witness whose regenerated anchor/rail or
      // original face address disagrees with the already accepted frame.
      for(let i=0;i<one.xyz.length;i++)if(Math.fround(one.xyz[i])!==position[from*3+i])return null;
      for(let i=0;i<one.tris.length;i++)if(one.tris[i]+from!==s.leaf.index.getX(first+i))return null;
      witnessed=true;return one;
    },
    after(w){
      if(!witnessed||w.phase!==s.phase||w.cuts!==s.cuts+1||w.applied!==s.applied+1||
         !sameWitness(w,s.body))return null;
      const host=locate(w.base,e.bud);
      const newest=host?.o.sections?.at(-1);
      if(!host||host.o.type!==record.type||newest?.elapsed!==0||json(newest.site)!==json(e.sectionV1))return null;
      const stats={organs:0},lines=[],stain=[],org=makeOrgans(w),{lineStart,lineEnd}=record;
      org.emit(host.o,record.c,host.a,record.i,stats,(a,b,color)=>{
        lines.push(a.x,a.y,a.z,b.x,b.y,b.z);stain.push(...color,...color);
      },record.attachment);
      if(stats.sections!==host.o.sections.length||stats.organs!==1||stats.unresolvedSections||org.bloom.d.length)return null;
      const materialKind=id==='tree'?'canopy':id==='plant'?'blade':'comb';
      const minted=renderTissueGeometry(org.leaf,materialKind);
      const leaf=spliceLeaf(s.leaf,minted,record);
      if(!leaf)return null;
      const nextLines=splice(s.lines,lineStart,lineEnd,lines),nextStain=splice(s.stain,lineStart,lineEnd,stain);
      const nextStats={...s.stats,cuts:s.stats.cuts+1,editsApplied:s.stats.editsApplied+1,
        sections:(s.stats.sections??0)+1};
      const trail=json(journal),bytes=s.bytes-bytesOf(s.leaf)+bytesOf(leaf.geometry)+
        4*(nextLines.length+nextStain.length-s.lines.length-s.stain.length)+2*(trail.length-s.trail.length);
      const retain=()=>bytes<=CAP?{...s,bytes,trail,count:index+1,cuts:w.cuts,applied:w.applied,
        records:shiftRecords(s.records,e.bud,record,minted,lines.length),
        leaf:leaf.geometry.clone(),lines:Float32Array.from(nextLines),stain:Float32Array.from(nextStain),
        stats:{...nextStats}}:null;
      return {core:s.core,leaf,bloom:s.flower,stats:nextStats,lines:nextLines,stain:nextStain,retain};
    }
  };
}
