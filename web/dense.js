/**
 * Bích Tuyền • spring-sinter succession
 *
 * The colony graph, not a set of placed assets, is the source. Each pore has
 * mineral supply, light exposure and a first arrival along the *rock surface*.
 * A wave of spores traps humus, which permits successively more complex forms.
 * Samples are stable in bed coordinates: no frame counter, camera or Math.random.
 * This is an exposure study, not a climate/time simulator.
 */
import * as THREE from './vendor/three.module.js';
import {rand32, clamp, smooth, damage, prepareCuts, makeBed} from './geomatter.js';
import {makeField,attachMineralogy} from './fields.js';
import {extractDenseDebris,extractDenseOrgan,instantiateDenseDebris} from './dense-debris.js';
import {validDenseOrganKey} from './dense-target.js';

const {sin,cos,sqrt,abs,max,min,PI}=Math, TAU=PI*2;
const U=new THREE.Vector3(0,1,0);
const V=(x,y,z)=>new THREE.Vector3(x,y,z);
const radial=a=>V(cos(a),0,sin(a));
const STEP=.067, W=71, H=53;
const hash=(seed,i)=>seed^Math.imul(i+3803,0x51e57ac9);
const squared=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2+.69*(a.y-b.y)**2;
const neighbours=[-1,1,-W,W,-W-1,-W+1,W-1,W+1];
const BED_PHASE=.95;
const AGE_RATE=1.8;
const TISSUE_REST=.108,TISSUE_REPAIR=.32;
let neutralBed,forecast,previewBed;
const detachedMemo=new Map(),organProofMemo=new Map();

function originalBed(opts){
  if(!opts.timeline)return makeBed('dense',{...opts,edits:[]});
  // One immutable uncut field per worker, kept across neighbouring frames.
  // Edited meshes still regenerate and transfer independently.
  const seed=opts.seed,detail=opts.detail??1;
  if(neutralBed?.recipe.seed!==seed||neutralBed.recipe.detail!==detail)
    neutralBed=makeBed('dense',{seed,detail,growth:BED_PHASE,edits:[]});
  return neutralBed;
}

function habitat(bed,id,x,y,z,grain){
  const [nx,ny,nz]=bed.normalAt(x,y,z);
  if(ny<.09)return null;
  const m=bed.materialAt?.(x,y,z)??bed.sample(x-nx*.012,y-ny*.012,z-nz*.012);
  const wet=m.wet,vein=m.vein,porosity=1-(m.hard??.5),ion=m.ion??vein;
  const light=clamp(.18-.45*nx+.55*ny+.36*nz);
  const dew=clamp(wet*.76+.14*porosity+.14*(1-light)+.08*vein-.09*(1-ny));
  const food=clamp(.58*dew+.19*ion+.10*porosity+.13*ny);
  return {id,x,y,z,nx,ny,nz,wet,vein,light,dew,food,ion,
          arrival:Infinity,source:-1,prev:-1,grain,age:0,depth:0};
}
function reach(cells,front,growth){
  // Label-correcting shortest paths on the irregular bed; no jumping cracks.
  for(let k=0;k<front.length;k++){
    const p=front[k];
    for(const d of neighbours){
      const q=cells[p.id+d];
      if(!q||q.arrival<=p.arrival||abs(q.y-p.y)>.17)continue;
      const uphill=max(0,q.y-p.y);
      const time=max(q.ready??0,p.arrival+sqrt(squared(p,q))*(.63+4.75*(1-q.food)**2)
                +.27*uphill+.031*q.grain*(1-q.dew));
      if(time<q.arrival&&time<=growth){
        q.arrival=time;q.source=p.source;q.prev=p.id;
        front.push(q);
      }
    }
  }
}
function occupy(cells,growth){
  const live=[];
  for(const p of cells){
    if(!p||p.arrival>=growth)continue;
    p.age=smooth((growth-p.arrival)*AGE_RATE);
    p.depth=.053*p.age*(.38+.61*p.food)*(.52+.68*p.grain);
    live.push(p);
  }
  return live;
}

/* Matter: shade, drainage and permeability steer where propagules settle.
   Travel over the bend in the substrate costs more than travel on a ledge.
   Keeping contact independent of the triangulator also makes seed replay cheap. */
export function succession(bed,{seed=1731,growth=.95,edits=[]}={}){
  const cuts=prepareCuts(edits), cells=new Array(W*H),front=[];
  for(let j=1;j<H-1;j++)for(let i=1;i<W-1;i++){
    const id=j*W+i, r=rand32(hash(seed,id));
    const x=(i-(W-1)/2+(r()-.5)*.56)*STEP,z=(j-(H-1)/2+(r()-.5)*.56)*STEP;
    const y=bed.surfaceY(x,z);
    if(!Number.isFinite(y)||damage(x,y,z,cuts)<.028)continue;
    const cell=habitat(bed,id,x,y,z,r());
    if(!cell)continue;
    cells[id]=cell;
    const {food}=cell;
    if(r()<.012*smooth((food-.3)*2.25)){
      cell.arrival=.015+.09*r()+.14*(1-food);
      cell.source=id;
      front.push(cell);
    }
  }
  reach(cells,front,growth);
  return {cells,live:occupy(cells,growth),cuts};
}

// A physical cut is immutable; it makes a new habitat with a later first
// arrival. Erosion/recolonisation aren't the same operation. This
// chronological reconstruction keeps dormant edits away from the field,
// preserves established pores outside the scar, and never seeds bare scars
// directly. Occupants there have to travel in from a supported neighbour.
function reclothe(result,baseline,active,growth){
  const {cells:old}=baseline,cells=new Array(old.length),lostAt=new Float64Array(old.length);
  lostAt.fill(Infinity);
  let scars=0;
  for(const p of old){
    if(!p)continue;
    const y=result.surfaceY(p.x,p.z);
    if(Number.isFinite(y)&&abs(p.y-y)<.018&&damage(p.x,p.y,p.z,active)>=.028){
      cells[p.id]={...p,age:0,depth:0};
      continue;
    }
    let first=Infinity,last=-Infinity,nearest,clearance=Infinity,retouched=false;
    for(const e of active){
      const level=Number.isFinite(y)?max(min(e.y,p.y),y):p.y;
      const d=(p.x-e.x)**2+(level-e.y)**2+(p.z-e.z)**2;
      const gap=sqrt(d)-e.r;
      if(gap<clearance){nearest=e;clearance=gap}
      if(gap<=.028){
        first=min(first,(e.at??0)/100);
        // Recutting empty air above a depression cannot reset its new
        // inhabitants. The new surface, not the original top, must be hit.
        if(Number.isFinite(y)&&d+(y-e.y)**2-(level-e.y)**2<=(e.r+.031)**2){
          retouched=true;
          if(e.at!==null)last=max(last,e.at/100);
        }
      }
    }
    // A small ledge can detach outside the sphere that severed it.
    if(nearest){
      if(first===Infinity)first=(nearest.at??0)/100;
      if(!retouched&&nearest.at!==null)last=first;
    }
    lostAt[p.id]=first;
    if(!Number.isFinite(y)||last<0)continue;
    const q=habitat(result,p.id,p.x,y,p.z,p.grain);
    if(!q||q.dew<.25||q.ny<.14)continue;
    q.scar=true;q.ready=last+.056+.093*(1-q.dew)+.015*(1-q.ny);
    cells[q.id]=q;scars++;
  }
  // If a colonisation path was cut before it delivered spores, invalidate
  // only that unestablished lineage. Colonies already there have roots and
  // remain; their old diagnostic edge through the scar does not.
  const valid=new Uint8Array(old.length),front=[];
  function established(p){
    if(!p||p.arrival>=growth||p.arrival>=lostAt[p.id])return false;
    if(!valid[p.id]){
      const q=old[p.prev];
      const v=!q||lostAt[q.id]>p.arrival&&established(q);
      valid[p.id]=v?1:2;
    }
    return valid[p.id]===1;
  }
  for(const q of cells){
    if(!q||q.scar)continue;
    if(established(old[q.id])){
      const prev=cells[q.prev];
      if(q.prev>=0&&(!prev||prev.scar)){q.prev=-1;q.source=q.id}
      front.push(q);
    }else{q.prev=-1;q.source=-1;q.arrival=Infinity}
  }
  reach(cells,front,growth);
  return {cells,live:occupy(cells,growth),cuts:active,scars};
}

// Run the same surface-front law until there are no routes to advance.
// Every traversable edge has positive cost and the substrate has finitely
// many pores, so the forecast terminates without a phase ceiling. This
// cache contains only numerical witnesses, never views or mutable bodies.
function forecastCover(result,original,seed,cuts){
  const key=JSON.stringify([seed,result.recipe.detail,cuts]);
  if(forecast?.key===key)return forecast;
  const source=succession(original,{seed,growth:Infinity});
  const settled=cuts.length?reclothe(result,source,cuts,Infinity):source;
  let lastArrival=-Infinity,lateScarArrival=-Infinity;
  for(const p of settled.live){
    lastArrival=max(lastArrival,p.arrival);
    if(p.scar)lateScarArrival=max(lateScarArrival,p.arrival);
  }
  // Reserve sites are selected on the ancestral field, not promoted on
  // distant soil whenever one mature plant is cut. New wet scars are fed
  // by their own actual arrival paths instead.
  const reserve=compete(source.live,12,.32,p=>viablePore(p)?
    .48*p.food+.32*p.dew+.17*p.ion+.07*p.grain+.04*p.ny:0).map(p=>p.id);
  // Forecast settlement is not itself rooted tissue. Verify that the
  // existing arrival graph actually reaches a fed refuge or scar with
  // a seat in the retained rock, including its visible tessellation.
  const reserveIds=new Set(reserve),futureCells=new Array(settled.cells.length);
  const futureRoots=settled.live.filter(p=>viablePore(p)&&(p.scar||reserveIds.has(p.id)));
  for(const p of futureRoots)futureCells[p.id]=p;
  if(futureRoots.length)rootSeats(result,{cells:futureCells,live:futureRoots,cuts,timeline:true});
  const foundedReserve=futureRoots.some(p=>Number.isFinite(p.attachY));
  forecast={key,horizon:max(15,Math.ceil((lastArrival+1/AGE_RATE)*100)),
    scarEnd:Number.isFinite(lateScarArrival)?Math.ceil((lateScarArrival+1/AGE_RATE)*100):null,
    finalOccupancy:settled.live.length,reserve,foundedReserve};
  return forecast;
}

function activeCuts(edits,phase){
  const accepted=[];
  for(const [editIndex,edit] of (Array.isArray(edits)?edits:[]).entries()){
    if(!edit||![edit.x,edit.y,edit.z,edit.r].every(Number.isFinite)||!(edit.r>0))continue;
    if(edit.at!==undefined&&(!Number.isSafeInteger(edit.at)||edit.at<15))continue;
    const at=edit.at??null,hasOrgan=Object.hasOwn(edit,'organ');
    if(hasOrgan&&(at===null||edit.tool!==undefined||!validDenseOrganKey(edit.organ)))continue;
    if(at===null||at<=phase)accepted.push({x:edit.x,y:edit.y,z:edit.z,r:edit.r,at,editIndex,
      ...(hasOrgan?{organ:edit.organ}:{})});
  }
  return accepted.sort((a,b)=>(a.at??0)-(b.at??0)).map((e,order)=>({...e,order}));
}

// Compare the actual material result at the same seed and phase, not its
// archive counter. A no-op must not truncate dormant edits when rewinding.
function editSignature(object){
  let a=0x811c9dc5,b=0x51e57ac9;
  object.traverse(node=>{
    if(!node.geometry)return;
    const {position,density}=node.geometry.attributes;
    for(const attr of [position,density,node.geometry.index]){
      const data=attr?.array;
      if(!data)continue;
      const words=data instanceof Float32Array?new Uint32Array(data.buffer,data.byteOffset,data.length):data;
      a=Math.imul(a^words.length,0x01000193);
      for(const w of words){a=Math.imul(a^w,0x01000193);b=Math.imul(b+w,0x9e3779b1)^a}
    }
  });
  return (a>>>0).toString(16)+':'+(b>>>0).toString(16);
}

// Revalidate an authored organ at its exact stamp, against only the
// accepted prefix. A malformed or invisible historical target cannot take
// a future organ (nor fall back to a sphere). Cache compact skin recipes,
// never visual state; each emitted fragment still owns its moved buffers.
function resolveOrganCuts(options,candidates){
  const releases=new Map();
  if(!candidates.some(e=>e.organ))return {active:candidates,releases};
  const active=[];
  for(const e of candidates){
    if(e.organ){
      const key=JSON.stringify([options.seed,options.detail??1,options.adultStart??null,options.finiteAdultEnd??null,active,e]);
      if(!organProofMemo.has(key)){
        const pre=denseState(options,active,e.at/100,true);
        const piece=extractDenseOrgan(pre,e);
        if(organProofMemo.size>=24)organProofMemo.delete(organProofMemo.keys().next().value);
        organProofMemo.set(key,piece);
      }
      const piece=organProofMemo.get(key);
      if(!piece)continue;
      releases.set(e.order,piece);
      active.push({...e,organRoot:piece.sourceRoot});
    }else active.push(e);
  }
  return {active,releases};
}

/** Ecology has a clock of its own. It does not slide or heal the rock under
    an edit. The old direct addSurface API below is still a static study. */
export function generateDense(options={}){
  const seed=options.seed??1731;
  const authored=Number.isFinite(options.growth)&&Number.isSafeInteger(Math.round(options.growth*100))?
    max(.15,options.growth):BED_PHASE;
  // A transient preview evaluates the existing growth laws between saved
  // ticks. Its event boundary is exact, not the rounded edited journal age.
  const t=options.previewPhase;
  const preview=Number.isFinite(t)&&Number.isSafeInteger(Math.floor(t))&&t>=15?t:null;
  const opts={...options,seed};
  const {active,releases}=resolveOrganCuts(opts,activeCuts(options.edits,preview??Math.round(authored*100)));
  const result=denseState(opts,active,preview===null?authored:preview/100,false,preview);
  if(options.extractDetached===true){
    const start=performance.now();
    result.detached=denseDetached(opts,active,result.stats,releases);
    if(!result.detached.length)delete result.fragmentGround;
    result.profile.detachedMs=performance.now()-start;
    result.profile.totalMs+=result.profile.detachedMs;
  }
  return result;
}

function previewRock(options,stamp){
  // This geometry is only the fixed lithic substrate. Reuse one seed/edit
  // epoch between previews, never a grown shape. Fresh attribute buffers
  // keep moss deformation and Worker transfer from mutating the cache.
  const key=JSON.stringify([options.seed,options.detail??1,stamp]);
  if(previewBed?.key!==key)previewBed={key,result:makeField('dense',options)};
  const baseline=previewBed.result;
  function copy(scene){
    const fresh=scene.clone();
    fresh.traverse(node=>{
      if(node.geometry)node.geometry=node.geometry.clone();
      if(node.material){
        node.material=node.material.clone();
        if(node.material.userData.lithic)attachMineralogy(node.material);
      }
    });
    return fresh;
  }
  return {...baseline,object:copy(baseline.object),structure:copy(baseline.structure),stats:{...baseline.stats}};
}

function denseState(options,active,growth,capture=false,preview=null){
  const {seed,previewPhase,adultStart,finiteAdultEnd,...physical}=options;
  const start=performance.now();
  // The solid is frozen at a fixed physical deposition age. Strip event
  // timing only AFTER filtering by the ecological clock, or the host would
  // defer any valid later cut when sampling its old rock at phase 95.
  const lithic=active.filter(e=>!e.organ);
  const rockEdits=lithic.map(({x,y,z,r})=>({x,y,z,r}));
  const rockOptions={...physical,seed,growth:BED_PHASE,edits:rockEdits};
  const result=preview===null?makeField('dense',rockOptions):previewRock(rockOptions,rockEdits);
  if(result.stats.appliedEditIndices)
    result.stats.appliedEditIndices=result.stats.appliedEditIndices.map(i=>lithic[i].order);
  // A fallen frond rests on structural rock, not on the evolving soft
  // moss displacement. Reuse the host indices, transfer only raw points.
  if(!capture&&options.extractDetached===true&&active.some(e=>e.at!==null))
    result.fragmentGround=result.object.children[0].geometry.attributes.position.array.slice();
  const meshed=performance.now();
  addSurface(result,{seed,growth,timeline:active,capture,preview,adultStart,finiteAdultEnd});
  result.stats.phase=preview===null?Math.round(growth*100):Math.floor(preview);
  if(preview!==null)result.stats.previewPhase=preview;
  if(!capture)result.stats.editSignature=editSignature(result.object);
  const finish=performance.now();
  result.profile={formMs:meshed-start,coverMs:finish-meshed,totalMs:finish-start};
  return result;
}

function denseDetached(options,active,stats,releases){
  const replay=[];
  let omitted=0,ambiguous=0,triangles=0;
  for(let i=0;i<active.length;i++){
    const e=active[i];
    if(e.at===null)continue; // An undated old cut has no defensible release pose.
    const timeline=active.slice(0,i+1);
    const memoKey=JSON.stringify([options.seed,options.detail??1,options.adultStart??null,options.finiteAdultEnd??null,timeline]);
    if(!e.organ&&!detachedMemo.has(memoKey)){
      const age=e.at/100;
      const pre=denseState(options,timeline.slice(0,-1),age,true);
      const post=denseState(options,timeline,age,true);
      const comparison=extractDenseDebris(pre,post,e);
      // Only small geometry recipes live here. Each emitted copy owns its
      // buffers, so the worker transfer can never detach our replay cache.
      if(detachedMemo.size>=24)detachedMemo.delete(detachedMemo.keys().next().value);
      detachedMemo.set(memoKey,comparison);
    }
    const {piece,eligible,ambiguous:unknown}=e.organ?
      {piece:releases.get(e.order),eligible:1,ambiguous:0}:detachedMemo.get(memoKey);
    ambiguous+=unknown;
    if(!piece)continue;
    omitted+=eligible-1;triangles+=piece.indices.length/3;
    replay.push({key:`dense:${options.seed}:${e.at}:${e.editIndex}:${piece.partsKey}`,
      at:e.at,editIndex:e.editIndex,object:instantiateDenseDebris(piece,attachSurfaceMaterial),
      anchor:piece.anchor.slice(),bounds:[...piece.low,...piece.high],
      triangles:piece.indices.length/3,skinTriangles:piece.skinIndices/3});
  }
  Object.assign(stats,{detachedCount:replay.length,detachedTriangles:triangles,
    detachedOmitted:omitted,detachedAmbiguous:ambiguous});
  return replay;
}

const pigment=hex=>new THREE.Color(hex).toArray();
const blend=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
const moss=[0x343f2c,0x7d8d36,0x778e3a,0xb7bc5f,0xb7b76f].map(pigment);
const leaf=[0x1a322f,0x245f47,0x659554,0xbacd71,0xd9b05a].map(pigment);
const fern=[0x1b4129,0x2b6738,0x7ea54b,0xd1c864].map(pigment);
const cup=[0x45271d,0x973221,0xda541a,0xef9839,0xffdb88,0xaf3521].map(pigment);

/* Form: ring strips are oriented along the growth axis. Every surface closes
   at roots and tips; pinnae share their attachment edges with the rachis.
   Keeping the emissions in one buffer per tissue avoids per-blade draw calls. */
class Tissue {
  constructor(name,roughness,cuts,tissue,injured,capture,omitted){
    this.tissue=tissue;this.fibre=[];
    this.name=name;this.roughness=roughness;this.cuts=cuts;this.injured=injured;
    this.repairEnd=15;
    this.parts=capture?[]:null;
    this.omitted=omitted;this.ranges=[];
    this.position=[];this.color=[];this.density=[];this.tris=[];
  }
  organ(key,root,emit){
    const from=this.tris.length;
    // A later real rock cut can create a genuinely new seat at the same
    // pore ID. History removes its original organ, not this new lineage.
    if(this.omitted?.get(key)?.some(a=>
      ((a[0]-root.x)**2+(a[1]-root.attachY)**2+(a[2]-root.z)**2)<=1e-6)){
      // Several neighbouring organs share a deterministic RNG stream. Run
      // the ordinary emission, then roll back only its isolated buffers.
      // A hidden target never changes the neighbour's draw/shape choices.
      const v=this.density.length;
      this.suppressed=true;
      try {emit();} finally {
        this.position.length=this.color.length=v*3;
        this.fibre.length=v*2;this.density.length=v;this.tris.length=from;
        this.suppressed=false;
      }
      return false;
    }
    const hit=this.parts?{key,from,root:[root.x,root.attachY,root.z],hits:new Set()}:null;
    this.reaction=hit;
    try {
      const made=emit(),to=this.tris.length;
      if(to>from)this.ranges.push([from,to,key]);
      if(hit&&(to>from||hit.hits.size))this.parts.push({...hit,to,hits:[...hit.hits]});
      return made;
    } finally {this.reaction=null;}
  }
  point(p,c,shade,density,s=0,t=0){
    this.fibre.push(s,t);
    this.position.push(p.x,p.y,p.z);
    this.color.push(c[0]*shade,c[1]*shade,c[2]*shade);
    this.density.push(clamp(density));
    return this.density.length-1;
  }
  cap(v,ring,reverse=false){
    for(let j=0;j<ring.length;j++){
      const a=ring[j],b=ring[(j+1)%ring.length];
      if(reverse)this.tris.push(v,b,a);else this.tris.push(v,a,b);
    }
  }
  join(A,B,omit=0){
    for(let j=0;j<A.length;j++){
      if(omit&(1<<j))continue;
      const k=(j+1)%A.length;
      this.tris.push(A[j],A[k],B[k], A[j],B[k],B[j]);
    }
  }
  cut(p,margin=0){
    if(this.injured){
      for(const e of this.cuts){
        if((p.x-e.x)**2+(p.y-e.y)**2+(p.z-e.z)**2<=(e.r+margin)**2){
          if(!this.suppressed){
            this.injured.add(e.order);
            this.reaction?.hits.add(e.order);
            if(e.at!==null)this.repairEnd=max(this.repairEnd,e.at+Math.ceil((TISSUE_REST+TISSUE_REPAIR)*100));
          }
          return true;
        }
      }
      return false;
    }
    return damage(p.x,p.y,p.z,this.cuts)<=margin;
  }
  attach(group){
    if(!this.tris.length){
      if(this.parts?.length)(group.userData.denseEmptyParts??=[]).push(...this.parts);
      return 0;
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('fibre',new THREE.Float32BufferAttribute(this.fibre,2));
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.position,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.color,3));
    g.setAttribute('density',new THREE.Float32BufferAttribute(this.density,1));
    g.setIndex(this.tris);g.computeVertexNormals();g.computeBoundingSphere();
    const m=new THREE.MeshStandardMaterial({vertexColors:true,roughness:this.roughness});
    m.userData.surface=this.tissue;
    attachSurfaceMaterial(m);
    const mesh=new THREE.Mesh(g,m);
    mesh.name=this.name;mesh.receiveShadow=true;mesh.castShadow=true;
    mesh.userData.denseOrgans=this.ranges;
    if(this.parts)mesh.userData.denseParts=this.parts;
    group.add(mesh);
    return this.tris.length/3;
  }
}

// The upper tissue and limestone share one envelope. A compact 3D
// interpolation kernel extends viable cells to the bed skin, not through
// hollows onto the underside. The root contact query remains bare limestone.
function mantle(result,{cells,cuts}){
  const host=result.object.children.find(o=>o.material?.userData?.lithic);
  if(!host)return 0;
  const g=host.geometry,{position,normal,density,color}=g.attributes;
  const fibre=new Float32Array(position.count*2),n=V(),p=V(),tone=new THREE.Color();
  const search=.115;
  let overgrown=0;
  const original=normal.array.slice();
  for(let v=0;v<position.count;v++){
    n.fromBufferAttribute(normal,v);
    if(n.y<-.25)continue;
    p.fromBufferAttribute(position,v);
    const i=Math.round(p.x/STEP)+(W-1)/2,j=Math.round(p.z/STEP)+(H-1)/2;
    let w=0,thickness=0,dew=0,recovered=0;
    for(let b=j-2;b<=j+2;b++)for(let a=i-2;a<=i+2;a++){
      if(a<1||b<1||a>=W-1||b>=H-1)continue;
      const q=cells[b*W+a];
      if(!q)continue;
      const d2=(p.x-q.x)**2+(p.y-q.y)**2+(p.z-q.z)**2;
      const c=max(0,1-d2/(search*search))**2;
      w+=c;thickness+=c*q.depth;dew+=c*q.dew;
      if(q.scar)recovered+=c*smooth(q.depth/.006);
    }
    if(w<=0||thickness<=.00001)continue;
    dew/=w;
    const clear=smooth(damage(p.x,p.y,p.z,cuts)/.054);
    const h=thickness/max(.98,w)*smooth((n.y+.25)*1.21)*
      (clear+(1-clear)*clamp(recovered/w));
    if(h<=.0002)continue;
    const cover=smooth(h/.028);
    fibre[2*v]=cover;fibre[2*v+1]=dew;
    p.addScaledVector(n,.82*h);
    position.setXYZ(v,p.x,p.y,p.z);
    tone.fromBufferAttribute(color,v).lerp(
      new THREE.Color().fromArray(blend(moss[0],moss[2],clamp(.21+.55*dew))),
      cover*.89);
    color.setXYZ(v,tone.r,tone.g,tone.b);
    density.setX(v,density.getX(v)*(1-cover)+cover*(.14+.17*dew));
    overgrown++;
  }
  g.computeVertexNormals();
  for(let i=0;i<position.count;i++){
    n.fromBufferAttribute(normal,i).multiplyScalar(.54);
    n.x+=original[3*i];n.y+=original[3*i+1];n.z+=original[3*i+2];
    n.normalize();normal.setXYZ(i,n.x,n.y,n.z);
  }
  g.setAttribute('fibre',new THREE.BufferAttribute(fibre,2));
  g.computeBoundingSphere();
  host.material.userData.surface=1;
  attachSurfaceMaterial(host.material);
  return overgrown;
}

// The level set and its finite display tessellation can differ by millimetres
// on a sharp edge. Use the same pore's x/z to verify a real seat in BOTH.
// Project only triangles overlapping that pore's grid bin (no global raycasts).
function rootSeats(result,{cells,live,cuts,timeline}){
  const g=result.object.children.find(o=>o.material?.userData?.lithic)?.geometry;
  if(g){
    const xyz=g.attributes.position.array,t=g.index.array;
    for(let u=0;u<t.length;u+=3){
      const a=t[u]*3,b=t[u+1]*3,c=t[u+2]*3;
      const x=xyz[a],z=xyz[a+2],dx=xyz[b]-x,dz=xyz[b+2]-z;
      const ex=xyz[c]-x,ez=xyz[c+2]-z,D=dx*ez-dz*ex;
      if(abs(D)<1.e-12)continue;
      const i0=Math.round((x+min(0,dx,ex))/STEP)+(W-1)/2;
      const i1=Math.round((x+max(0,dx,ex))/STEP)+(W-1)/2;
      const j0=Math.round((z+min(0,dz,ez))/STEP)+(H-1)/2;
      const j1=Math.round((z+max(0,dz,ez))/STEP)+(H-1)/2;
      for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        const p=cells[j*W+i];if(!p||p.age===0)continue;
        const X=p.x-x,Z=p.z-z,r=(X*ez-Z*ex)/D,q=(Z*dx-X*dz)/D;
        if(r<0||q<0||r+q>1)continue;
        const y=xyz[a+1]*(1-r-q)+xyz[b+1]*r+xyz[c+1]*q;
        p.contactY=max(y,p.contactY??-Infinity);
      }
    }
  }
  for(const p of live){
    if(!g)p.contactY=p.y;
    if(!Number.isFinite(p.contactY)||abs(p.contactY-p.y)>.068)continue;
    const anchor=min(p.y-.022,p.contactY-.009);
    if((!timeline||!p.scar)&&damage(p.x,anchor,p.z,cuts)<.016)continue;
    if(result.sample&&!result.sample(p.x,anchor,p.z).solid)continue;
    p.attachY=anchor;
  }
}

// Each frond has a supply-dependent curvature. The last centimetres unroll
// only with age. Blade thickness and folded underside persist without albedo.
function blade(B,p,r,a,L,width,arch,small=false){
  const out=radial(a), side=U.clone().cross(out);
  const n=small?5:10,steps=small?4:12;
  const origin=V(p.x,p.attachY,p.z);
  const bud=r(),skew=(r()-.5)*.47,curl=(r()-.5)*2.2,deep=small?.26:.11;
  const slope=p.nx*out.x+p.nz*out.z;
  const sag=arch*(.82+.24*r()+.23*slope)*(.36+.64*p.age);
  const base=small?moss[0]:leaf[0];
  const mid=small?blend(moss[1],moss[3],bud):blend(leaf[1],leaf[2],bud*.85);
  const end=small?blend(moss[3],moss[4],p.grain):blend(leaf[2],leaf[4],bud*.85);
  const center=t=>origin.clone()
    .addScaledVector(out,L*(.051*t+(.22+sag*.73)*t*t))
    .addScaledVector(side,L*skew*t*t)
    .addScaledVector(U,.012+p.depth*t+L*(1.08*t+.25*t*t-sag*t**3));
  let ring,prev,severed=false;
  for(let j=0;j<steps;j++){
    const t=j/steps,c=center(t),u=t**.92;
    const w=width*(.083+.96*sin(PI*u)**1.24)*(1+.18*sin(13.3*t+a)+.065*cos(a+24*t));
    if(B.cut(c,w)){severed=true;break}
    const tangent=center(t+.01).sub(center(t-.01)).normalize();
    const sx=side.clone().applyAxisAngle(tangent,curl*t);
    const sy=tangent.clone().cross(sx).normalize();
    sx.crossVectors(sy,tangent);
    const tone=t<.46?blend(base,mid,t/.46):blend(mid,end,(t-.46)/.54);
    const next=[];
    for(let k=0;k<n;k++){
      const th=k*TAU/n+(small?0:.31),v=cos(th),f=sin(th);
      const coord=c.clone().addScaledVector(sx,w*v*(1+.12*sin(17*t)*v))
        .addScaledVector(sy,w*(f*(deep+.098*(1-abs(v))**3)+v*v*(.41-.28*t)+v**3*.14*sin(23*t+a)));
      const vein=!small&&k===2;
      next.push(B.point(coord,vein?blend(tone,leaf[3],.30):tone,
        (.50+.46*t)*(1+.12*f),.18+.41*(1-t)+.12*(1-abs(v)),v,t));
    }
    if(ring)B.join(ring,next);else B.cap(B.point(origin,base,.33,.66),next,true);
    ring=next;prev=c;
  }
  if(!ring)return false;
  const tip=center(1);
  B.cap(B.point(severed||B.cut(tip)||tip.distanceTo(prev)>L*.4&&!small?prev:tip,end,1,.18,0,1),ring);
  return true;
}

// A single connected pinnate fern. Remove two side faces of a stem interval,
// propagate those SIX vertices into a new folded side axis and close its tip.
// Thus there is no stack of leaf cards or penetrating stem connectors.
function pinna(B,mouth,center,S,T,F,w,L,tone,bend){
  const U=S.clone().addScaledVector(T,.39).normalize();
  const W=T.clone().addScaledVector(U,-T.dot(U)).normalize();
  const D=U.clone().cross(W).normalize();
  const f=D.dot(F)>0?1:-1;
  let ring=mouth,last=center,severed=false;
  for(let j=1;j<=4;j++){
    const t=j/5, y=L*(.29*t-bend*t*t);
    const c=center.clone().addScaledVector(U,L*t).addScaledVector(F,y)
      .addScaledVector(T,L*.23*t*t);
    const b=w*(.24+.84*sin(PI*t)**.85);
    if(B.cut(c,b)){severed=true;break}
    const next=[];
    for(let k=0;k<6;k++){
      const th=(k-1)*TAU/6,v=cos(th),h=sin(th);
      // The medial crest and curled margins are offsets in the volume.
      const q=c.clone().addScaledVector(W,-b*v).addScaledVector(D,-b*h*.25)
        .addScaledVector(F,b*.29*v*v);
      next.push(B.point(q,tone,.66+.29*t+.11*h*f,.28+.16*(1-t)+.06*(1-abs(v)),v,t));
    }
    B.join(ring,next);ring=next;last=c;
  }
  let c=center.clone().addScaledVector(U,L).addScaledVector(F,L*(.29-bend))
    .addScaledVector(T,L*.23);
  if(severed||B.cut(c)||last.distanceTo(c)>.45*L)c=last;
  B.cap(B.point(c,tone,1.15,.18,0,1),ring);
}
function frond(B,p,r,a,L,sag){
  const out=radial(a),side=U.clone().cross(out);
  const start=V(p.x,p.attachY,p.z),shear=(r()-.5)*.39,crooked=(r()-.5)*.9;
  const color=blend(fern[1],fern[2],r()*.76);
  const point=t=>start.clone().addScaledVector(out,L*(.19*t+.8*t*t))
    .addScaledVector(U,p.depth*t+L*(1.5*t-.35*t*t-sag*t**3))
    .addScaledVector(side,shear*L*t*t);
  // The entire bud is specified before injury: cutting a side of the
  // plant must not reroll its other fronds or alter their spread.
  const N=7+Math.round(5*(p.formAge??p.age)),pinnae=[];
  for(let i=3;i<=N;i++){
    const t=(i+.14)/(N+1);if(t>=.968)continue;
    const s=(t-.17)/.82,leafL=L*(.205+.085*r())*(.39+.61*sin(PI*s**.74)**.64);
    pinnae[i]=[0,4].map(k=>[k,L*(.029+.013*r()),leafL*(.89+.19*r()),
                         blend(color,fern[3],s*.36+.08*r()),.15+r()*.38]);
  }
  let ring,last,prev,T,S,F,base,severed=false;
  for(let i=0;i<=N;i++){
    const t=(i+.14)/(N+1),c=point(t),w=L*(.014-.011*t);
    if(B.cut(c,w)){severed=true;break}
    if(i===0)base=B.point(start,fern[0],.49,.74);
    T=point(t+.01).sub(point(t-.01)).normalize();
    F=T.clone().cross(side).normalize().applyAxisAngle(T,crooked*t);
    S=F.clone().cross(T).normalize();
    const tone=blend(fern[0],fern[3],.22+.68*t),next=[];
    for(let j=0;j<8;j++){
      const th=j*TAU/8;
      const q=c.clone().addScaledVector(S,w*cos(th)).addScaledVector(F,w*sin(th));
      next.push(B.point(q,tone,.75+.24*sin(th),.62-.34*t));
    }
    if(i===0)B.cap(base,next,true);
    else if(pinnae[i]){
      B.join(ring,next,0b10011001);
      for(const [k,width,len,pig,bend] of pinnae[i]){
        const dir=k===0?1:-1;
        const origin=prev.clone().lerp(c,.5).addScaledVector(S,w*dir);
        const mouth=[ring[(k+7)%8],ring[k],ring[k+1],
                     next[k+1],next[k],next[(k+7)%8]];
        pinna(B,mouth,origin,S.clone().multiplyScalar(dir),T,F,width,len,pig,bend);
      }
    }else B.join(ring,next);
    prev=c;last=c;ring=next;
  }
  if(!ring)return false;
  const tip=point(1);
  B.cap(B.point(severed||B.cut(tip)||last.distanceTo(tip)>L*.36?last:tip,fern[3],1,.29),ring);
  return true;
}

// Hollow cinnabar cup: the wall grows up from the rhizoid, folds back over
// a wavering rim and descends to the throat. The ridges are in the section.
function goblet(B,p,r,a,L,w){
  const start=V(p.x,p.attachY,p.z),out=radial(a),side=U.clone().cross(out);
  const bend=.23+.35*r(),tilt=r()*.27,phase=TAU*r(),young=1-p.age;
  // [axial station, lateral size, palette index]
  const path=[[.04,.13,0],[.23,.11,0],[.46,.10,1],[.62,.22,1],[.75,.56,2],
              [.91,.92,3],[1,1,4],[1.024,.91,4],[.94,.78,2],[.82,.53,5],[.76,.25,0]];
  const head=w*(1-.57*young),n=22;
  const point=t=>start.clone().addScaledVector(U,p.depth*t+L*t)
     .addScaledVector(out,L*bend*t**1.58).addScaledVector(side,L*.105*sin(3.9*t));
  let ring,last;
  for(const [t,b,j] of path){
    const c=point(t);
    if(B.cut(c,head*b*1.27))break;
    const next=[];
    for(let k=0;k<n;k++){
      const th=k*TAU/n,flute=sin(3*th+phase)+.50*cos(5*th-.54*phase);
      const f=cos(th),g=sin(th);
      const radius=head*b*(1+.126*flute+.026*cos(k*PI));
      const u=c.clone().addScaledVector(side,radius*f)
        .addScaledVector(out,-radius*g*(.75+.24*t))
        .addScaledVector(U,radius*(.18*flute+g*tilt));
      next.push(B.point(u,cup[j],.74+.11*cos(k*PI)+.07*flute+.09*t,.61-.37*b,f*b,g*b));
    }
    if(ring)B.join(ring,next);else B.cap(B.point(start,cup[0],.59,.62),next,true);
    ring=next;last=c;
  }
  if(!ring)return false;
  B.cap(B.point(last,cup[0],.5,.41),ring);
  return true;
}

// A juvenile fern first extends a trophic axis then unrolls the tip
// along a shrinking planar spiral. The gradient is along the tissue,
// independent of the viewer and of lighting.
function curl(B,p,r,a,L){
  const origin=V(p.x,p.attachY,p.z),out=radial(a),side=U.clone().cross(out);
  const R=L*(.09+.049*r()),twist=4.6+5.2*(1-p.age*.57)+r();
  const lean=(r()-.5)*.37, slant=r()*.32;
  const along=t=>{
    if(t<0)return origin.clone().addScaledVector(U,(t+1)*L)
      .addScaledVector(out,-slant*L*(1-t*t))
      .addScaledVector(side,lean*L*(1+t));
    const b=R*Math.exp(-.153*t);
    return origin.clone().addScaledVector(U,L+b*sin(t))
      .addScaledVector(out,-slant*L+R-b*cos(t)).addScaledVector(side,lean*L);
  };
  let last,ring;
  const N=22;
  for(let i=0;i<=N;i++){
    const t=i<6?i/6-1:(i-6)/(N-6)*twist,c=along(t);
    const T=along(t+.01).sub(along(t-.01)).normalize();
    const F=T.clone().cross(side).normalize(),S=F.clone().cross(T);
    const w=L*(.009+.015*smooth(.92+t*.7)+.006*cos(4*t)*smooth(t));
    if(B.cut(c,w))break;
    const tint=blend(fern[0],i<8?fern[2]:cup[3],smooth((i+2)/13));
    const next=[];
    for(let k=0;k<7;k++){
      const th=k*TAU/7;
      const q=c.clone().addScaledVector(S,w*cos(th)).addScaledVector(F,w*sin(th)*.87);
      next.push(B.point(q,tint,.74+.27*sin(th),.66-.4*i/N,cos(th),i/N));
    }
    if(ring)B.join(ring,next);
    else B.cap(B.point(origin.clone().addScaledVector(U,-.013),fern[0],.5,.66),next,true);
    ring=next;last=c;
  }
  if(!ring)return false;
  B.cap(B.point(last,cup[2],1,.3),ring);return true;
}

// A saxicolous runner traces the nearest ledge downhill, hangs when it loses
// contact and carries asymmetric pairs of leaves. A severed axis ceases
// to feed all distal buds.
function runner(B,bed,p,r){
  const out=V(p.nx,0,p.nz).normalize();
  const side=U.clone().cross(out);
  let path=[V(p.x,p.attachY,p.z)];
  const steps=7+Math.floor(8*r());
  const phase=r()*TAU;
  for(let i=1;i<=steps;i++){
    const prev=path[i-1];
    const q=prev.clone().addScaledVector(out,.035+.01*sin(i*.83))
      .addScaledVector(side,.018*sin(i*.76+phase));
    let h=bed.surfaceY(q.x,q.z);
    if(!Number.isFinite(h))h=0;
    q.y=max(prev.y-.055,h+.019);
    if(q.y<.10||q.y-prev.y>.082||B.cut(q,.025))break;
    path.push(q);
  }
  if(path.length<4)return false;
  const mature=path.length,extension=(mature-1)*(p.emerge??1);
  // Follow a growing prefix of a stable rooted stolon. Changing its stride
  // with time would redirect the entire shoot onto neighbouring cliffs.
  if(extension<mature-1){
    const start=Math.floor(extension),part=extension-start;
    const tip=path[start].clone().lerp(path[start+1],part);
    path=path.slice(0,start+1);
    if(part>1.e-4)path.push(tip);
  }
  let old,prev;
  for(let i=0;i<path.length;i++){
    const c=path[i],t=i/mature,w=.0061*(1.22-.72*t);
    const T=path[min(i+1,path.length-1)].clone().sub(path[max(0,i-1)]).normalize();
    const F=T.clone().cross(side).normalize(),S=F.clone().cross(T);
    const ring=[];
    for(let k=0;k<8;k++){
      const th=k*TAU/8;
      const q=c.clone().addScaledVector(S,w*cos(th)).addScaledVector(F,w*sin(th));
      ring.push(B.point(q,blend(moss[0],moss[2],t),.87+.12*sin(th),.72-.42*t));
    }
    if(i===0)B.cap(B.point(c.clone().addScaledVector(T,-.011),moss[0],.44,.7),ring,true);
    else{
      const k=(i%2===0)?0:4;
      B.join(old,ring,k===0?0b10000001:0b00011000);
      const mouth=[old[(k+7)%8],old[k],old[k+1],ring[k+1],ring[k],ring[(k+7)%8]];
      const L=.059+.079*r()*(1-.54*t);
      pinna(B,mouth,prev.clone().lerp(c,.5),S.clone().multiplyScalar(k===0?1:-1),T,F,
        .28*L,L,blend(leaf[1],fern[2],t),.1+r()*.36);
    }
    old=ring;prev=c;
  }
  B.cap(B.point(prev,moss[3],1,.3),old);return true;
}

function traceNetwork(support,patch,roots){
  if(!support)return;
  const positions=[],hues=[];
  for(const p of patch.live){
    if(p.prev<0)continue;
    const q=patch.cells[p.prev];if(!q)continue;
    positions.push(p.x,p.y+p.depth,p.z,q.x,q.y+q.depth,q.z);
    hues.push(.1,p.dew,.56,.1,q.dew,.56);
  }
  for(const p of roots){
    const h=p.kind==='Rêu mầm'?.03:.125;
    positions.push(p.x,p.attachY,p.z,p.x,p.contactY+h,p.z);
    hues.push(1,.48,.05,.98,.86,.2);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(hues,3));
  const mesh=new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({vertexColors:true}));
  mesh.name='Mạng định cư · rễ và đường lan bào tử';support.add(mesh);
}

// An exclusion radius is competed for in three dimensions. Older patches
// get a head start; ferns need light, cups prefer damp mineral-rich cracks.
function compete(live,limit,separation,score){
  const candidates=[];
  for(const p of live){
    const s=score(p);if(s>0)candidates.push({p,s});
  }
  candidates.sort((a,b)=>b.s-a.s);
  const winners=[];
  for(const {p} of candidates){
    if(winners.every(q=>squared(p,q)>separation*separation))winners.push(p);
    if(winners.length===limit)break;
  }
  return winners;
}

function viablePore(p){
  return !!p&&p.dew>=.50&&p.food>=.48&&p.ny>=.22;
}

// Turnover represents real distinct organs at a fed root. No permanent
// branch is inflated, and no body detached in an older generation is moved
// or revived. At most two consecutive cohorts are carried by one niche.
function renewedCover({patch,cover,adultStart,growth,seed,tips,fans,blades,trumpets,root}){
  const seated=p=>viablePore(p)&&p.age>=.24&&Number.isFinite(p.attachY);
  const ancestral=cover.reserve.map(id=>patch.cells[id]).filter(p=>seated(p)&&!p.scar);
  const recolonized=compete(patch.live,4,.28,p=>p.scar&&seated(p)?
    .58*p.food+.29*p.dew+.13*p.grain:0);
  const sites=[...ancestral,...recolonized];
  const eligible=sites.length>0||cover.foundedReserve;
  const ongoing=adultStart!==null&&eligible;
  let organs=0,lastCohort=-1;
  if(ongoing)for(const p of sites){
    // Nutrition controls real cohort lifetime and initiation. The oldest
    // sickened frond yields to young tissue while the socket stays put.
    const since=max(adultStart/100,p.arrival+1/AGE_RATE)+.075+.21*(1-p.food)+.15*p.grain;
    const t=growth-since;
    if(t<=0)continue;
    const period=.83+1.36*(1-p.dew)+.23*p.grain;
    const newest=Math.floor(t/period);
    const shelter=Math.atan2(p.nz,p.nx);
    const slot=p.scar?3:(hash(seed,p.id)>>>0)%3;
    for(let gen=max(0,newest-1);gen<=newest;gen++){
      const u=t/period-gen;
      const feeding=smooth(u/.47),senescence=1-smooth((u-.94)/.42);
      const gain=feeding*senescence;
      if(gain<.0018)continue;
      const r=rand32(hash(seed^Math.imul(1559+gen,188459),p.id));
      const axis=p.nx*p.nx+p.nz*p.nz>.04?shelter+(r()-.5)*2.4:TAU*r();
      // Each successive organ can explore farther; only carbon from its
      // own source drives extent. The log allometry has no age or size cap.
      const extension=1+.31*Math.log1p(gen*(.24+.63*p.food));
      const vigour=(.65+.26*p.food+.17*r())*gain*extension;
      const proto={...p,age:feeding,formAge:.73,cohort:gen,emerge:gain};
      const key=`renew:${p.id}:${gen}`;
      let organ=0;
      if(slot===0)organ=+fans.organ(key,proto,()=>frond(fans,proto,r,axis,
        (.47+.25*r())*vigour,.23+.29*r()));
      else if(slot===1)organ=+blades.organ(key,proto,()=>blade(blades,proto,r,axis,
        (.28+.15*r())*vigour,.052*vigour,.31+.41*r()));
      else if(slot===2)organ=+trumpets.organ(key,proto,()=>goblet(trumpets,proto,r,axis,
        (.17+.12*r())*vigour,(.063+.043*r())*vigour));
      else organ=+tips.organ(key,proto,()=>blade(tips,proto,r,axis,
        (.087+.091*r())*vigour,.019*vigour,.28+.38*r(),true));
      if(organ){lastCohort=max(lastCohort,gen);organs+=organ;}
      root(proto,'Chồi kế sinh',organ);
    }
  }
  return {eligible,ongoing,organs,lastCohort};
}

/** Mutates the current 'dense' result only. The graph is reconstructed from
    the same bed query as extraction after a seed, exposure or edit change. */
export function addSurface(result,options={}){
  const opts={seed:1731,growth:.95,edits:[],...result.recipe,...options};
  const {seed,growth,timeline,capture,preview}=opts;
  const adultStart=Number.isSafeInteger(opts.adultStart)&&opts.adultStart>=15?opts.adultStart:null;
  const finiteAdultEnd=adultStart!==null&&Number.isSafeInteger(opts.finiteAdultEnd)&&
    opts.finiteAdultEnd>=adultStart?opts.finiteAdultEnd:null;
  // Selection predates injury. Cut sites cannot immediately generate
  // fresh colonies, or promote a distant loser to replace a felled crown.
  const cuts=timeline?timeline.filter(e=>!e.organ):prepareCuts(opts.edits);
  const organic=timeline?timeline.filter(e=>e.organ):[];
  const omitted=organic.length?new Map():null;
  for(const e of organic){
    if(!Array.isArray(e.organRoot))continue;
    if(!omitted.has(e.organ))omitted.set(e.organ,[]);
    omitted.get(e.organ).push(e.organRoot);
  }
  const original=cuts.length?originalBed(opts):result;
  const baseline=succession(original,{seed,growth:timeline?max(BED_PHASE,growth):growth}),{live}=baseline;
  const mature=timeline&&growth!==BED_PHASE?occupy(baseline.cells.map(p=>p?{...p}:null),BED_PHASE):live;
  let patch=timeline&&cuts.length?reclothe(result,baseline,cuts,growth):baseline;
  if(!timeline&&cuts.length){
    patch.live=live.filter(p=>{
      if(damage(p.x,p.y,p.z,cuts)>=.028&&
         abs(result.surfaceY(p.x,p.z)-p.y)<.018)return true;
      patch.cells[p.id]=null;return false;
    });
  }
  if(timeline&&!cuts.length&&growth!==max(BED_PHASE,growth)){
    for(const p of patch.cells)if(p){p.age=0;p.depth=0}
    patch.live=occupy(patch.cells,growth);
  }
  patch.cuts=cuts;patch.timeline=timeline;
  // Use the permanent lithic support to seat roots throughout Diễn hóa.
  // Querying the lumpy mantle instead would shift the foot as moss thickens
  // and eventually drop thin-stemmed plants from a narrow ledge.
  if(timeline)rootSeats(result,patch);
  // Confirm reserve seats on the bare retained host, not the soft mantle.
  // The cache holds only numeric paths and eligibility, never geometry.
  const cover=timeline&&(!capture||adultStart!==null)?forecastCover(result,original,seed,cuts):null;
  const mantleVertices=mantle(result,patch);
  if(!timeline)rootSeats(result,patch);
  // Soft organs can re-enter the excised space gradually; lithic void
  // and its ledger never use this recovery mask.
  const injuries=timeline?cuts.flatMap(e=>{
    if(e.at===null)return [e];
    const r=e.r*(1-smooth((growth-e.at/100-TISSUE_REST)/TISSUE_REPAIR));
    return r>0?[{...e,r}]:[];
  }):cuts;
  const injured=timeline?new Set(result.stats.appliedEditIndices):null;
  for(const e of organic)injured.add(e.order);
  const tips=new Tissue('Rêu mầm · túi nước',.83,injuries,2,injured,capture,omitted);
  const fans=new Tissue('Quyển diệp · gân cánh',.68,injuries,3,injured,capture,omitted);
  const blades=new Tissue('Bích đái · lá cuộn',.64,injuries,4,injured,capture,omitted);
  const trumpets=new Tissue('Vân nhĩ · loa mật',.72,injuries,5,injured,capture,omitted);

  const roots=[],species={},layers={},counts={};
  function entrain(plan,minAge){
    if(!timeline)return Number.isFinite(plan.attachY)?plan:null;
    const p=patch.cells[plan.id];
    if(!Number.isFinite(p?.attachY)||p.scar||p.age<minAge)return null;
    return {...p,formAge:plan.age,emerge:.25+.75*smooth((p.age-minAge)/max(.015,plan.age-minAge))};
  }
  function root(p,kind,organs){
    if(!organs)return;
    roots.push({...p,kind,organs});
    species[kind]=(species[kind]??0)+1;counts[kind]=(counts[kind]??0)+organs;
  }
  const ferns=compete(mature,4,.75,p=>p.age>.47&&p.ny>.45?
    .53*p.age+.36*p.light+.28*p.food+.14*p.y+.16*p.grain-.082*p.z:0);
  for(const plan of ferns){
    const p=entrain(plan,.30);
    if(!p)continue;
    const r=rand32(hash(seed+519,p.id)),phase=r()*TAU;
    const size=(.55+.44*r())*(.68+.35*p.age)*(p.emerge??1);
    const n=3+Math.floor(2.8*(p.formAge??p.age)),lean=.5*r();
    let organs=0;
    for(let i=0;i<n;i++){
      const a=phase+TAU*i/n+(r()-.5)*.72;
      const L=size*(.72+.37*r());
      const sag=.16+.67*r()+.25*(p.nx*cos(a)+p.nz*sin(a))+lean*.18;
      organs+=+fans.organ(`frond:${p.id}:${i}`,p,()=>frond(fans,p,r,a,L,sag));
    }
    const young=1+Math.floor(2*r());
    for(let i=0;i<young;i++){
      organs+=+fans.organ(`curl:${p.id}:${i}`,p,()=>curl(fans,p,r,phase+1.6*i,size*(.47+.56*r())));
    }
    root(p,'Quyển diệp',organs);
  }
  const crowns=compete(mature,11,.303,p=>p.age>.23&&p.ny>.23&&
    ferns.every(q=>squared(p,q)>.16)?
    .42*p.age+.42*p.dew+.24*p.grain+.29*p.ion+.18*(1-p.ny):0);
  for(const plan of crowns){
    const p=entrain(plan,.15);
    if(!p)continue;
    const r=rand32(hash(seed^919,p.id)),phase=r()*TAU;
    const size=(.21+.47*r())*(.54+.43*p.age)*(p.emerge??1);
    const n=3+Math.floor((3+3*r())*(p.formAge??p.age));
    let organs=0;
    for(let i=0;i<n;i++){
      const a=phase+i*2.39996+.38*r(),ratio=i/n;
      const L=size*(.75+.36*r())*(1-.37*ratio**3);
      const w=L*(.045+.077*r());
      organs+=+blades.organ(`blade:${p.id}:${i}`,p,()=>blade(blades,p,r,a,L,w,1.15-ratio*.99));
    }
    root(p,'Bích đái',organs);
  }
  const cups=compete(mature,8,.42,p=>p.age>.39&&
    crowns.every(q=>squared(p,q)>.047)&&ferns.every(q=>squared(p,q)>.081)?
    .34*p.age+.56*p.wet+.26*p.ion+.25*(1-p.light)+.22*p.grain+.22*p.vein:0);
  for(const plan of cups){
    const p=entrain(plan,.28);
    if(!p)continue;
    const r=rand32(hash(seed^8991,p.id)),phase=r()*TAU;
    const h=(.115+.155*r())*(.53+.47*p.age)*(p.emerge??1);
    const n=1+Math.floor(2.9*(p.formAge??p.age)+r()),rot=r();
    let organs=0;
    for(let i=0;i<n;i++){
      const a=phase+(i+rot)*TAU/n;
      const height=h*(1.22-.54*i/n+.09*r());
      organs+=+trumpets.organ(`cup:${p.id}:${i}`,p,()=>goblet(trumpets,p,r,a,height,height*(.278+.164*r())));
    }
    root(p,'Vân nhĩ',organs);
  }
  const sprouts=compete(mature,223,.064,p=>p.age>.001||p.prev===-1?
    .31*p.age+.41*p.food+.34*p.grain+.14*p.light+.22*(1-p.ny):0);
  function sprout(p,bed){
    const r=rand32(hash(seed^9721,p.id)),n=2+Math.floor(1.5+(p.formAge??p.age)*1.25*r());
    const L=(.043+.113*r())*(.48+.62*p.age)*(p.emerge??1),phase=TAU*r();
    let organs=0;
    for(let i=0;i<n;i++){
      const len=L*(.62+.42*r());
      organs+=+bed.organ(`sprout:${p.scar?'new':'old'}:${p.id}:${i}`,p,
        ()=>blade(bed,p,r,phase+i*2.39996,len,len*(.086+.074*r()),.46+r()*.57,true));
    }
    root(p,'Rêu mầm',organs);
  }
  for(const plan of sprouts){
    const p=entrain(plan,.002);
    if(p)sprout(p,tips);
  }
  if(timeline){
    // New rhizoids feed from the exposed lower bed, not from the old
    // severed branch. They may occupy the evacuated volume as biomass.
    tips.cuts=[];
    for(const p of compete(patch.live,26,.077,p=>p.scar&&Number.isFinite(p.attachY)&&p.age>.008?
      .8*p.age+.24*p.dew+.14*p.grain:0))sprout({...p,emerge:.23+.77*smooth(p.age/.32)},tips);
    tips.cuts=injuries;
  }
  const trails=compete(mature,9,.38,p=>p.ny<.64&&p.age>.23?
    .49*p.food+.34*p.age+.26*(1-p.ny)+.17*p.grain:0);
  for(const plan of trails){
    const p=entrain(plan,.19);
    if(!p)continue;
    const r=rand32(hash(seed^11897,p.id));
    root(p,'Tơ tuyền',+blades.organ(`runner:${p.id}`,p,()=>runner(blades,result,p,r)));
  }
  // Archived V18 crowns are replayed exactly through their last original
  // durable mark. Only that autonomous crown clock stops; substrate cuts,
  // real scars and the original finite ecological response still proceed.
  const adultGrowth=finiteAdultEnd===null?growth:min(growth,finiteAdultEnd/100);
  const adult=cover?renewedCover({patch,cover,adultStart,growth:adultGrowth,seed,tips,fans,blades,trumpets,root}):null;
  traceNetwork(result.structure,patch,roots);
  let triangles=0;
  for(const b of [tips,fans,blades,trumpets]){
    const tris=b.attach(result.object);triangles+=tris;layers[b.name]=tris;
  }
  result.ecology={mantleVertices,roots,species,counts,layers,triangles,
    sources:patch.live.filter(p=>p.prev===-1).length,
    pores:patch.cells.filter(Boolean).length,occupied:patch.live.length};
  if(timeline&&!capture){
    const recovered=patch.live.filter(p=>p.scar).length;
    const evolutionEnd=max(cover.horizon,tips.repairEnd,fans.repairEnd,blades.repairEnd,trumpets.repairEnd,finiteAdultEnd??15);
    const ongoing=adult.ongoing&&finiteAdultEnd===null;
    const balanced=!ongoing&&(preview??Math.round(growth*100))>=evolutionEnd;
    const note=adult.organs&&finiteAdultEnd!==null&&growth>=finiteAdultEnd/100?
      'Giữ tầng lá ở mốc lưu cũ; vết đục và rêu vẫn theo nền đá.'
      :adult.organs?'Mô già nhường chỗ cho chồi kế sinh ở nền còn ẩm.'
      :ongoing&&growth>=adultStart/100?'Rễ còn sống, chồi kế sinh đang hình thành.'
      :balanced?
      (recovered?'Thảm sinh thái đã ổn định; vết đục trong đá vẫn còn.':'Thảm sinh thái đã ổn định trên nền đá.')
      :recovered?'Rêu lan lại từ mép ẩm; vết đục trong đá vẫn còn.'
      :patch.scars?'Mặt đá mới còn trơ. Rêu cần thời gian và lối lan từ mép ẩm.'
      :growth<.38?'Bào tử định cư ở túi đá ẩm; các loài lớn chưa trưởng thành.'
      :growth<.68?'Thảm rêu giữ ẩm, mở chỗ cho lá non và tai nấm.'
      :'Tán lá, rêu và tai nấm phân tầng theo sáng, ẩm và địa hình.';
    const observed=result.stats.appliedEditIndices?injured.size:
      max(injured.size,result.stats.editsApplied??Number(result.stats.removed>0));
    Object.assign(result.stats,{editsApplied:observed,editsRecorded:timeline.length,
      ...(organic.length?{organEditsApplied:organic.length}:{}),
      coverTriangles:triangles,occupied:patch.live.length,scarPores:patch.scars??0,
      recolonizedPores:recovered,evolutionEnd,scarEvolutionEnd:cover.scarEnd,
      settledOccupancy:cover.finalOccupancy,adultEligible:adult.eligible,
      adultOrgans:adult.organs,adultCohort:adult.lastCohort,
      ...(ongoing?{evolutionIndefinite:true}:{}),evolution:note});
  }
  return result;
}


// Epidermal detail is in bed metres; ribbing follows the fibre axis rather
// than screen coordinates. Fade subpixel frequencies before they can shimmer.
const surfaceShader=`
varying vec2 sap;
varying vec3 poreP;
float voids(vec3 s){
  vec3 x=fract(s*.1031+.283);
  x+=dot(x,x.zxy+21.37);
  return fract((x.x+x.y)*x.z);
}
float pore(vec3 p){
  vec3 i=floor(p),u=fract(p);
  u=u*u*(3.-2.*u);
  float a=mix(mix(voids(i),voids(i+vec3(1,0,0)),u.x),
       mix(voids(i+vec3(0,1,0)),voids(i+vec3(1,1,0)),u.x),u.y);
  i.z+=1.;
  float b=mix(mix(voids(i),voids(i+vec3(1,0,0)),u.x),
       mix(voids(i+vec3(0,1,0)),voids(i+vec3(1,1,0)),u.x),u.y);
  return (mix(a,b,u.z)-.5)*(1.-smoothstep(.28,1.24,length(fwidth(p))));
}
float lineH(float frequency){
  return cos(frequency)*(1.-smoothstep(.61,2.91,fwidth(frequency)));
}
`;
const bioShader=`
  float ageOffset=pore(poreP*19.);
  float poreMid=pore(poreP*73.);
  float pupil=pore(poreP*282.);
  float relief=ageOffset*.43+poreMid*.62+pupil*.94;
  #if TISSUE == 1
    float pillow=pore(poreP*42.+ageOffset);
    relief+=pillow*.71;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.198,.259,.084),sap.x*smoothstep(.27,.7,relief));
    diffuseColor.rgb*=max(.27,1.+1.32*relief*sap.x);
    relief*=.0048*sap.x;
  #elif TISSUE == 5
    vec2 r=sap;
    float vein=atan(r.x+.0001,r.y)*27.+length(r)*8.;
    float gill=lineH(vein);
    diffuseColor.rgb*=max(.39,1.+.43*relief+gill*.11);
    relief=relief*.0012+gill*.0004;
  #else
    float s=abs(sap.x),t=sap.y;
    float vein=1.-smoothstep(.02,.04+fwidth(sap.x),s);
    float limb=lineH((t-.18*s-.05*s*s)*83.+ageOffset*3.);
    float grain=lineH((s-.12*t)*90.+ageOffset*2.);
    float margin=smoothstep(.79,.98,s);
    float bands=.16*limb+.082*grain;
    float scatter=.67*ageOffset+.46*poreMid+.33*pupil;
    diffuseColor.rgb*=max(.43,1.+bands+scatter+.19*margin);
    diffuseColor.rgb+=vec3(.083,.087,.023)*vein*(.18+.6*t);
    relief=.00082*relief+.00083*bands+.00064*vein;
  #endif
`;
export function attachSurfaceMaterial(m){
  const kind=m?.userData?.surface;
  if(!kind||!m.isMeshStandardMaterial)return m;
  const underlay=m.onBeforeCompile;
  m.customProgramCacheKey=()=>'bich-tuyen-02-'+(kind===1?1:kind===5?5:2);
  m.onBeforeCompile=(sh,renderer)=>{
    underlay.call(m,sh,renderer);
    sh.vertexShader='attribute vec2 fibre;varying vec2 sap;varying vec3 poreP;\n'+
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n sap=fibre; poreP=position;');
    sh.fragmentShader='#define TISSUE '+kind+'\n'+surfaceShader+sh.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>\n'+bioShader)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 uP=dFdx(-vViewPosition),vP=dFdy(-vViewPosition);
        vec3 uT=cross(vP,normal),vT=cross(normal,uP);
        float d=dot(uP,uT);
        vec3 g=sign(d)*(dFdx(relief)*uT+dFdy(relief)*vT);
        normal=normalize(max(1.e-12,abs(d))*normal-g);`);
  };
  return m;
}
