// Renderer adapter for living forms. Geometry consumed by the worker can be
// transferred; the probe retains compact field references, not a THREE scene.
import * as THREE from './vendor/three.module.js'
import {growMatter} from './living-growth.js'
import {livingEvolutionForecast} from './living-horizon.js'
import {skinGrowth} from './living-skin.js'
import {makeOrgans} from './living-organs.js'
import {dressLiving} from './living-fibres.js'
import {detachedAtStamp} from './living-detached.js'
import {livingJournal} from './living-history.js'
export {dressLiving}

function volume(grid,faces){
  let total=0
  for(let i=0;i<faces.length;i+=3){
    const a=3*faces[i],b=3*faces[i+1],c=3*faces[i+2]
    total+=grid[a]*(grid[b+1]*grid[c+2]-grid[b+2]*grid[c+1])+
      grid[a+1]*(grid[b+2]*grid[c]-grid[b]*grid[c+2])+
      grid[a+2]*(grid[b]*grid[c+1]-grid[b+1]*grid[c])
  }
  return total/6
}
function compact(s){
  // Parents have no surface cells under the continuation of their branches.
  // Do not transmit the unused interior vertices or include them in bounds.
  const used=new Uint32Array(s.d.length)
  for(const index of s.tris)used[index]=1
  let length=0
  for(let i=0;i<s.d.length;i++){
    if(!used[i])continue
    used[i]=length
    if(length!==i){
      for(const arr of [s.xyz,s.fibre,s.rgb])for(let j=0;j<3;j++)arr[3*length+j]=arr[3*i+j]
      s.d[length]=s.d[i];s.buds[length]=s.buds[i];s.ordinals[length]=s.ordinals[i]
    }
    length++
  }
  s.d.length=s.buds.length=s.ordinals.length=length
  s.xyz.length=s.fibre.length=s.rgb.length=length*3
  for(let i=0;i<s.tris.length;i++)s.tris[i]=used[s.tris[i]]
}
function quantize(geo,key,Constructor,scale,lo){
  const a=geo.attributes[key], packed=new Constructor(a.array.length)
  for(let i=0;i<packed.length;i++)packed[i]=Math.round(Math.max(lo,Math.min(1,a.array[i]))*scale)
  geo.setAttribute(key,new THREE.BufferAttribute(packed,a.itemSize,true))
}
function asMesh(group,name,data,roughness,parts,kind,sapling){
  if(!data.d.length)return 0
  if(kind==='bark'||kind==='stem')compact(data)
  const geo=new THREE.BufferGeometry()
  if(kind)geo.setAttribute('fibre',new THREE.Float32BufferAttribute(data.fibre,3))
  geo.setAttribute('position',new THREE.Float32BufferAttribute(data.xyz,3))
  geo.setAttribute('color',new THREE.Float32BufferAttribute(data.rgb,3))
  geo.setAttribute('density',new THREE.Float32BufferAttribute(data.d,1))
  geo.setAttribute('bud',new THREE.Uint32BufferAttribute(data.buds,1))
  // Owner-local identity survives compaction, growth and unrelated cuts.
  // For wounds we later require all three vertices AND their actual face.
  if(data.ordinals.some(i=>i>=65536))throw Error('Quá nhiều đỉnh trên cùng một mắt mô.')
  geo.setAttribute('tissueOrdinal',new THREE.Uint16BufferAttribute(data.ordinals,1))
  geo.setIndex(data.tris)
  geo.computeVertexNormals()
  if(kind==='canopy'){
    // Preserve the analytic triangle form. Compact only bounded shading
    // attributes (relative precision ≤1/32767), never position or bud IDs.
    quantize(geo,'fibre',Int16Array,32767,-1)
    quantize(geo,'normal',Int16Array,32767,-1)
    quantize(geo,'color',Uint16Array,65535,0)
  }
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  const mat=new THREE.MeshStandardMaterial({roughness,vertexColors:true,side:THREE.FrontSide})
  mat.name=name
  if(kind)mat.userData.cambium=kind
  if(sapling)mat.userData.sapling=sapling
  const body=new THREE.Mesh(geo,mat)
  body.name=name;body.castShadow=body.receiveShadow=true
  if(data.trunkFaces)body.userData.trunkFaces=data.trunkFaces
  group.add(body)
  if(kind)dressLiving(body)
  const grid=geo.attributes.position.array,faces=geo.index.array
  const vol=volume(grid,faces)
  parts.push({grid:grid.slice(),faces:faces.slice(),dens:geo.attributes.density.array.slice(),name,box:geo.boundingBox.clone()})
  return vol
}
// Oriented crossing along +X: a carved recess returns air, and adjacent
// laminas can overlap without XOR. Natural cambium remains intact.
function probe(parts){
  return (x,y,z)=>{
    const outside={density:0,solid:false,material:'Khoảng rỗng'}
    for(const {grid:g,faces:f,dens:d,name,box} of parts){
      if(x>box.max.x||y>box.max.y||z>box.max.z||x<box.min.x||y<box.min.y||z<box.min.z)continue
      let winding=0,density=0,depth=Infinity
      const Y=y+(box.max.y-box.min.y)*3.194e-8,Z=z+(box.max.z-box.min.z)*1.971e-8
      for(let i=0;i<f.length;i+=3){
        const a=f[i]*3,b=f[i+1]*3,c=f[i+2]*3
        if((g[a+1]<Y&&g[b+1]<Y&&g[c+1]<Y)||(g[a+1]>Y&&g[b+1]>Y&&g[c+1]>Y))continue
        const ay=Y-g[a+1],az=Z-g[a+2],by=g[b+1]-g[a+1],bz=g[b+2]-g[a+2],cy=g[c+1]-g[a+1],cz=g[c+2]-g[a+2]
        const det=by*cz-bz*cy
        if(Math.abs(det)<1e-15)continue
        const u=(ay*cz-az*cy)/det,v=(by*az-bz*ay)/det
        if(u<0||v<0||u+v>1)continue
        const hit=g[a]*(1-u-v)+g[b]*u+g[c]*v-x
        if(hit<0)continue
        winding+=Math.sign(det)
        if(hit<depth){depth=hit;density=d[a/3]*(1-u-v)+d[b/3]*u+d[c/3]*v}
      }
      if(winding>0)return {density:Math.min(.999,density),solid:true,material:name}
    }
    return outside
  }
}
const recipeMark=e=>e&&[e.at,e.bud,e.tool,e.x,e.y,e.z,e.r,e.sectionV1]
function releaseKeys(header,journal){
  // Later dated edits cannot change an earlier release. Undated legacy
  // marks still matter for the reconstructed tree's natural weather too.
  const old=journal.filter(e=>e?.at==null).map(recipeMark)
  const ordered=journal.map((e,i)=>({e,i})).filter(({e})=>e&&Number.isSafeInteger(e.at))
    .sort((a,b)=>a.e.at-b.e.at||a.i-b.i)
  let text=JSON.stringify([header,old])
  const endAt=new Map()
  for(const {e,i} of ordered){text+=';'+JSON.stringify([i,recipeMark(e)]);endAt.set(i,text.length)}
  return i=>text.slice(0,endAt.get(i)??0)
}
export function makeForm(id,opts={}){
  if(!['tree','plant','fantasy'].includes(id))throw new Error('Unknown growth family: '+id)
  const detached=[],detachedIssues=[]
  const journal=livingJournal(id,opts.edits)
  const header=[id,opts.seed??1731,opts.moisture,opts.wind,opts.treeBehavior,opts.adultStart,opts.finiteAdultEnd]
  const causalKey=opts.extractDetached?releaseKeys(header,journal):null
  const observeCut=causalKey===null?undefined:(w,hit,event,editIndex)=>{
    const part=detachedAtStamp(w,hit,event,editIndex,causalKey(editIndex))
    if(!part)return undefined
    return ()=>{if(part.issue)detachedIssues.push(part);else detached.push(part)}
  }
  const w=growMatter(id,{...opts,observeCut}),org=makeOrgans(w)
  const {skin,lines,stain,stats}=skinGrowth(w,org.emit)
  const object=new THREE.Group(),structure=new THREE.Group(),parts=[]
  object.name=id;structure.name='Mạng dẫn'
  const names=id==='tree'?['Lõi gỗ · vỏ già','Lá · dương xỉ','Hoa · nấm cộng sinh']:
    id==='plant'?['Thân · mạch nước','Phiến lá','Cánh hoa · nhị']:['Trục cộng sinh','Mang lọc','Tua cảm thụ']
  const core=asMesh(object,names[0],skin,id==='tree'?.93:.71,parts,id==='tree'?'bark':'stem',w.base.juvenile)
  const blade=asMesh(object,names[1],org.leaf,id==='fantasy'?.46:id==='tree'?.91:.71,parts,id==='fantasy'?'comb':id==='plant'?'blade':'canopy')
  const spore=asMesh(object,names[2],org.bloom,.68,parts,id==='plant'?'petal':null)
  const trace=new THREE.BufferGeometry()
  trace.setAttribute('position',new THREE.Float32BufferAttribute(lines,3))
  trace.setAttribute('color',new THREE.Float32BufferAttribute(stain,3))
  const net=new THREE.LineSegments(trace,new THREE.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.93}))
  structure.add(net)
  const phase=w.previewPhase??w.phase
  const beforeAge=phase<100,recovery=stats.scarMaturity||stats.woundMaturity||0
  let evolution
  if(w.growthHaltedAt!==undefined)
    evolution='Không còn đường rễ sống nối vào nền. Phần gỗ đã hình thành vẫn còn; cây không lớn thêm.'
  else if(w.adultHaltedAt!==undefined)
    evolution='Mất mô bám sống · ngừng lớn'
  else if(w.adultAge>0)
    evolution=id==='tree'?'Mô gỗ mới và chồi theo mùa':id==='plant'?'Đổi lứa chồi và nụ mới':'Phiến lọc và nền tăng trưởng'
  else if(stats.replacements&&stats.leaderMaturity>=.999&&stats.leaderBoughs>=3)
    evolution='Thân mới đã trưởng thành; sẹo cắt cũ không mất.'
  else if(stats.replacements&&stats.leaderInternodes>39)
    evolution='Chồi trội đang thành thân mới, cành bên mọc dần.'
  else if(stats.lateralShoots)evolution='Chồi bên từ mắt ngủ còn sống dưới vết tỉa; đầu cành cũ vẫn mất.'
  else if(stats.renewalBlooms)evolution='Một cuống bên mang hoa mới; bông đã tỉa không trở lại.'
  else if(stats.renewalFins)evolution='Phiến mới lớn từ mô sống còn lại; phiến cũ vẫn mất.'
  else if(stats.renewalAwaitingRoot)evolution='Mắt ngủ còn sống; rễ non chưa chạm nền để nuôi chồi.'
  else if(stats.renewalPending)evolution='Mắt ngủ còn sống, đang chờ nảy chồi.'
  else if(stats.shoots)evolution=id==='tree'?'Chồi mới từ mô còn sống, tán bị cắt không mọc lại nguyên hình.':
    id==='plant'?'Chồi bên mang lá non từ thân còn sống.':'Nhánh mới mang phiến lọc non, không nối lại phần đã gãy.'
  else if(stats.throughBores)evolution=stats.woundMaturity>0?'Mép lỗ đang cuộn vào, đường xuyên vẫn thông.':'Gỗ mới mở, hai miệng lỗ cùng thông.'
  else if(stats.hollows)evolution=stats.woundMaturity>0?'Vành hốc dày dần; đáy hốc vẫn còn.':'Hốc mới đục, chưa thông ra phía kia.'
  else if(stats.cuts)evolution=recovery>0?'Mô sống đang khép và làm sẫm mặt cắt.':'Vết cắt mới; phần đã tách không còn nối với cây.'
  else if(stats.originalWindow)evolution='Khoang xuyên có sẵn của Thiên Dung bản đầu, không do đục.'
  else if(w.naturalState==='pending')evolution='Chưa có vết gãy ở mốc này.'
  else if(id==='plant')evolution=stats.petal?'Lá và hoa phát triển theo mốc.':'Chồi lá đang mở, chưa có bông trưởng thành.'
  else if(id==='fantasy')evolution=beforeAge?'Trục sống và các phiến lọc đang phân nhánh.':'Phiến lọc đã phát triển tối đa nếu không bị tác động.'
  else evolution=beforeAge?'Thân và tán phát triển theo seed.':'Cây trưởng thành; gốc, thân và tán không tự sinh lỗ.'
  const {end:evolutionEnd,eligible,indefinite}=livingEvolutionForecast(id,opts)
  Object.assign(stats,{evolutionEnd,...(w.previewPhase===undefined?{}:{previewPhase:w.previewPhase}),
    ...(w.adultStart===undefined?{}:{adultStart:w.adultStart,adultAge:w.adultAge}),
    ...(w.finiteAdultEnd===undefined?{}:{finiteAdultEnd:w.finiteAdultEnd}),
    ...(w.adultHaltedAt===undefined?{}:{adultHaltedAt:w.adultHaltedAt}),
    ...(eligible?{adultEligible:true}:{}),...(indefinite?{evolutionIndefinite:true}:{}),
    pendingMorphology:indefinite||phase<evolutionEnd,volume:core+blade+spore,core,moisture:w.moisture,wind:w.wind,
    recoveryDue:w.growthHaltedAt===undefined?w.recoveryDue??null:null,
    ...(w.growthHaltedAt===undefined?{}:{growthHaltedAt:w.growthHaltedAt}),
    naturalAt:w.naturalAt??null,naturalState:w.naturalState??'not-scheduled',naturalEvents:w.naturalEvents||0,evolution})
  return {object,structure,stats,sample:probe(parts),...(opts.extractDetached?{detached,detachedIssues}:{})}
}
