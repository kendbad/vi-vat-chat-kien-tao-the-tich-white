// Capture a genuinely detached material volume at the authored cut tick.
// The live generator remains authoritative. Never recreate a later/current
// branch, fit a stock stick, or put an edited fragment back in the specimen.
import * as T from './vendor/three.module.js'
import {axisKey,organKey} from './living-growth.js'
import {skinGrowth} from './living-skin.js'
import {makeOrgans} from './living-organs.js'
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
function reinsertRimVertices(faces,count){
  // Earcut can omit collinear projected vertices. Still share *every*
  // seam vertex with the original 3D shell, subdividing the cap triangle
  // that owns the corresponding boundary chord.
  const used=new Set(faces.flat())
  for(let i=0;i<count;i++){
    if(!used.has(i))continue
    const arc=[i]
    let j=(i+1)%count
    while(j!==i&&!used.has(j)){arc.push(j);j=(j+1)%count}
    if(arc.length===1||j===i)continue
    arc.push(j)
    let owner=-1,slot=-1
    for(const [n,tri] of faces.entries())for(let e=0;e<3;e++){
      const u=tri[e],v=tri[(e+1)%3]
      if(!((u===i&&v===j)||(u===j&&v===i)))continue
      if(owner!==-1)return false
      owner=n;slot=e
    }
    if(owner===-1)return false
    const old=faces[owner],tip=old[(slot+2)%3]
    if(old[slot]!==i)arc.reverse()
    faces.splice(owner,1,...arc.slice(1).map((v,k)=>[arc[k],v,tip]))
  }
  return faces.length===count-2
}
function sewCut(s){
  // Follow oriented half edges around each live triangle fan. Two exposed
  // rims may meet an original vertex at a graft; walking by vertex alone
  // would arbitrarily swap the loops.
  const L=s.triangles.length,edges=new Map(),opposite=new Int32Array(L)
  opposite.fill(-1)
  const next=i=>i-i%3+(i+1)%3
  for(let i=0;i<L;i++){
    const u=s.triangles[i],v=s.triangles[next(i)]
    if(u===v)return false
    const k=Math.min(u,v)+':'+Math.max(u,v),j=edges.get(k)
    if(j===undefined)edges.set(k,i)
    else if(opposite[j]!==-1||s.triangles[j]!==v||s.triangles[next(j)]!==u)return false
    else {opposite[j]=i;opposite[i]=j}
  }
  const border=new Set()
  for(let i=0;i<L;i++)if(opposite[i]===-1)border.add(i)
  const get=i=>new T.Vector3().fromArray(s.pos,3*i)
  while(border.size){
    const start=border.values().next().value,loop=[]
    let i=start
    while(border.has(i)){
      loop.push(s.triangles[i]);border.delete(i)
      i=next(i)
      let turns=0
      while(opposite[i]!==-1){
        i=next(opposite[i])
        if(++turns>L)return false
      }
      if(i===start)break
    }
    if(i!==start||loop.length<3)return false
    const origin=get(loop[0]),p=loop.map(j=>get(j).sub(origin)),n=new T.Vector3()
    for(let j=0;j<p.length;j++)n.add(p[j].clone().cross(p[(j+1)%p.length]))
    const d=[Math.abs(n.x),Math.abs(n.y),Math.abs(n.z)],omit=d.indexOf(Math.max(...d))
    const outline=p.map(v=>new T.Vector2(omit===0?v.y:v.x,omit===2?v.y:v.z))
    const tris=n.lengthSq()>1e-24?T.ShapeUtils.triangulateShape(outline,[]):[]
    if(tris.length===loop.length-2||reinsertRimVertices(tris,loop.length)){
      const normal=new T.Vector3()
      for(const [a,b,c] of tris)normal.add(p[b].clone().sub(p[a]).cross(p[c].clone().sub(p[a])))
      const flip=normal.dot(n)>0
      for(const [a,b,c] of tris){
        s.triangles.push(loop[a],loop[flip?c:b],loop[flip?b:c]);s.cutCount+=3
      }
    }else{
      // A welded collar can expose a non-planar ring. Cap its real 3D
      // boundary with radial tissue strips rather than dropping the cut
      // because no one projection can tessellate it.
      const center=p.reduce((sum,v)=>sum.add(v),new T.Vector3()).multiplyScalar(1/p.length).add(origin)
      const k=s.density.length,j=loop[0]
      s.pos.push(center.x,center.y,center.z)
      s.rgb.push(...s.rgb.slice(j*3,j*3+3));s.fibre.push(0,0,-8);s.density.push(s.density[j]);s.buds.push(s.buds[j])
      for(let x=0;x<loop.length;x++){
        const a=loop[x],b=loop[(x+1)%loop.length]
        if(get(a).sub(center).cross(get(b).sub(center)).lengthSq()<1e-26)return false
        s.triangles.push(k,b,a);s.cutCount+=3
      }
    }
  }
  return true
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
function compile(w,hit,event){
  const removed=actualTissue(w,hit,event),ornaments=makeOrgans(w)
  const {skin}=skinGrowth(w,(o,c,a,i,stats,line,attachment)=>{
    if(removed.organs.has(organKey(a,o)))ornaments.emit(o,c,a,i,stats,line,attachment)
  })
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
export function detachedAtStamp(w,hit,event,editIndex,trackKey){
  // Manual material removal only. Bores are not counted as broken limbs.
  if(event.source!=='manual'||!['prune','crosscut'].includes(event.role))return null
  const cacheKey=trackKey+'|'+editIndex
  const raw=memo.get(cacheKey)??remember(cacheKey,compile(w,hit,event))
  if(!raw.parts)return {issue:raw.reason,at:event.at,editIndex}
  const object=packageGeometry(w,raw.parts),bounds=new T.Box3().setFromObject(object)
  const anchor=bounds.getCenter(new T.Vector3()).toArray()
  const key=[w.id,w.seed,event.at,editIndex,event.serial].join(':')
  object.name=hit.organ?'Phiến đã tách':'Phần cành đã tách'
  return {key,at:event.at,editIndex,object,anchor}
}
