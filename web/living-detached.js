// Capture a genuinely detached material volume at the authored cut tick.
// The live generator remains authoritative. Never recreate a later/current
// branch, fit a stock stick, or put an edited fragment back in the specimen.
import * as T from './vendor/three.module.js'
import {axisKey,organKey} from './living-growth.js'
import {skinGrowth} from './living-skin.js'
import {makeOrgans} from './living-organs.js'
import {sewCut} from './section-rim.js'
import {splitSection} from './organ-section.js'
import {dressLiving} from './living-fibres.js'

const memo=new Map(), CACHE_BUDGET=22*1024*1024
let memoBytes=0
const style={
  tree:[['Lõi gỗ · vỏ già',.93,'bark'],['Lá · dương xỉ',.91,'canopy'],['Hoa · nấm cộng sinh',.68]],
  plant:[['Thân · mạch nước',.71,'stem'],['Phiến lá',.71,'blade'],['Cánh hoa · nhị',.68,'petal']],
  fantasy:[['Trục cộng sinh',.71,'stem'],['Mang lọc',.46,'comb'],['Tua cảm thụ',.68]]
}

function actualTissue(w,hit,event){
  const axis=new Set(),organs=new Set()
  const visit=(a,from)=>{
    for(let j=from;j<=a.last;j++)axis.add(axisKey(a,j))
    for(const o of a.organs)if(o.i>=from)organs.add(organKey(a,o))
    for(const c of a.children)if(c.at>=from-1)visit(c,0)
  }
  if(hit.organ)organs.add(event.bud)
  else visit(hit.a,Math.max(hit.a===w.base?3:2,event.i))
  return {axis,organs}
}

function selected(skin,keys){
  const pos=[],rgb=[],fibre=[],density=[],buds=[],triangles=[],translated=new Map()
  const volume=(n)=>{
    let r=translated.get(n)
    if(r!==undefined)return r
    r=translated.size;translated.set(n,r)
    for(let i=0;i<3;i++){
      pos.push(skin.xyz[n*3+i]);rgb.push(skin.rgb[n*3+i]);fibre.push(skin.fibre[n*3+i])
    }
    density.push(skin.d[n]);buds.push(skin.buds[n])
    return r
  }
  for(let j=0;j<skin.tris.length;j+=3){
    const a=skin.tris[j],b=skin.tris[j+1],c=skin.tris[j+2]
    if(keys.has(skin.buds[a])&&keys.has(skin.buds[b])&&keys.has(skin.buds[c]))
      triangles.push(volume(a),volume(b),volume(c))
  }
  if(!triangles.length)return null
  return {pos,rgb,fibre,density,buds,triangles,cutCount:0}
}
function sealType(s){
  return {
    position:Float32Array.from(s.pos),color:Float32Array.from(s.rgb),fibre:Float32Array.from(s.fibre),
    density:Float32Array.from(s.density),bud:Uint32Array.from(s.buds),
    index:(s.density.length<65536?Uint16Array:Uint32Array).from(s.triangles),cutCount:s.cutCount
  }
}
function remember(key,raw){
  if(memo.has(key))return memo.get(key)
  // The byte budget, not the old operation count, limits replay memory.
  // Large pieces still evict old payloads; numerous tiny cuts can reuse them.
  const weight=raw.bytes+2*key.length+96
  memo.set(key,{...raw,weight});memoBytes+=weight
  while((memoBytes>CACHE_BUDGET||memo.size>128)&&memo.size>1){
    const first=memo.keys().next().value
    memoBytes-=memo.get(first).weight;memo.delete(first)
  }
  return raw
}
function packSection(source,site){
  const q=splitSection(source,site)?.detached;
  if(!q)return null;
  const part=sealType({pos:q.xyz,rgb:q.rgb,fibre:q.fibre,density:q.d,buds:q.buds,
    triangles:q.tris,cutCount:q.cutCount});
  const parts=[null,null,null];parts[site.layer==='leaf'?1:2]=part;
  return {parts,bytes:Object.values(part).reduce((n,p)=>n+(p?.byteLength??0),0)};
}
function compile(w,hit,event){
  const removed=actualTissue(w,hit,event),ornaments=makeOrgans(w)
  const {skin}=skinGrowth(w,(o,c,a,i,stats,line,attachment)=>{
    if(removed.organs.has(organKey(a,o)))ornaments.emit(o,c,a,i,stats,line,attachment)
  })
  if(event.sectionV1)return packSection(ornaments[event.sectionV1.layer],event.sectionV1)??{reason:'invalid-section',bytes:0};
  const sources=[
    hit.organ?null:selected(skin,removed.axis),
    selected(ornaments.leaf,removed.organs),selected(ornaments.bloom,removed.organs)
  ]
  if(!hit.organ&&!sources[0])return {reason:'no-removed-wood',bytes:0}
  if(sources[0]&&!sewCut(sources[0]))return {reason:'unsupported-cut-boundary',bytes:0}
  if(!sources.some(Boolean))return {reason:'no-visible-material',bytes:0}
  const parts=sources.map(s=>s&&sealType(s))
  const bytes=parts.reduce((n,s)=>n+(s?Object.values(s).reduce((a,p)=>a+(p?.byteLength??0),0):0),0)
  return {parts,bytes}
}
function packageGeometry(w,parts){
  const object=new T.Group()
  for(const [i,s] of parts.entries()){
    if(!s)continue
    const [name,roughness,kind]=style[w.id][i],geo=new T.BufferGeometry()
    for(const [attr,arity] of [['position',3],['color',3],['fibre',3],['density',1],['bud',1]])
      geo.setAttribute(attr,new T.BufferAttribute(s[attr].slice(),arity))
    geo.setIndex(new T.BufferAttribute(s.index.slice(),1))
    geo.computeBoundingBox();geo.computeBoundingSphere();geo.computeVertexNormals()
    const m=new T.MeshStandardMaterial({roughness,vertexColors:true})
    m.name=name
    if(kind)m.userData.cambium=kind
    if(kind==='bark'&&w.base.juvenile)m.userData.sapling=w.base.juvenile
    let paint=m
    if(s.cutCount){
      const cut=new T.MeshStandardMaterial({roughness:.84,color:w.id==='tree'?0xa65d31:w.id==='plant'?0x668543:0x337c73})
      cut.name='Mặt vật chất vừa tách'
      geo.addGroup(0,s.index.length-s.cutCount,0);geo.addGroup(s.index.length-s.cutCount,s.cutCount,1)
      paint=[m,cut]
    }
    const mesh=new T.Mesh(geo,paint)
    mesh.name=name;mesh.castShadow=mesh.receiveShadow=true
    if(kind)dressLiving(mesh)
    object.add(mesh)
  }
  return object
}
export function detachedAtStamp(w,hit,event,editIndex,trackKey,verifiedLeaf){
  // Manual material removal only. Bores are not counted as broken limbs.
  if(event.source!=='manual'||!['prune','crosscut'].includes(event.role))return null
  const cacheKey=trackKey+'|'+editIndex
  const raw=memo.get(cacheKey)??remember(cacheKey,
    (verifiedLeaf&&packSection(verifiedLeaf,event.sectionV1))||compile(w,hit,event))
  if(!raw.parts)return {issue:raw.reason,at:event.at,editIndex}
  const object=packageGeometry(w,raw.parts),bounds=new T.Box3().setFromObject(object)
  const anchor=bounds.getCenter(new T.Vector3()).toArray()
  const key=[w.id,w.seed,event.at,editIndex,event.serial].join(':')
  object.name=hit.organ?'Phiến đã tách':'Phần cành đã tách'
  return {key,at:event.at,editIndex,object,anchor}
}
