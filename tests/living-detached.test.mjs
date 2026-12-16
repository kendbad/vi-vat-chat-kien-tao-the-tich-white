import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {makeForm} from '../web/forms.js'
import {growMatter,axisKey,organKey,dir,V} from '../web/living-growth.js'
import {Raycaster,Box3,Vector3} from '../web/vendor/three.module.js'
import {hitEdit} from '../web/edits.js'

const saved=JSON.parse(readFileSync(new URL('./fixtures/truc-lien-6787.json',import.meta.url),'utf8'))
const read=(id,seed,phase,edits=[],treeBehavior,detached=true)=>makeForm(id,{seed,growth:phase/100,edits,treeBehavior,extractDetached:detached})
const skinSamples=root=>{
  const shape=new Map()
  root.traverse(m=>{
    if(!m.isMesh)return
    const data=m.geometry.attributes
    shape.set(m.name,new Map(Array.from({length:data.position.count},(_,i)=>{
      const p=data.position
      return [[p.getX(i),p.getY(i),p.getZ(i)].join(','),data.bud?.getX(i)]
    })))
  })
  return shape
}
function signature(root){
  const h=createHash('sha256')
  root.traverse(m=>{
    if(!m.isMesh)return
    h.update(m.geometry.index.array)
    for(const k of Object.keys(m.geometry.attributes).sort())h.update(m.geometry.attributes[k].array)
  })
  return h.digest('hex')
}
function verifySurface(o){
  const g=o.geometry,p=g.attributes.position,i=g.index.array,edge=new Map(),r=new Vector3(),s=r.clone(),t=r.clone()
  const root=new Vector3().fromBufferAttribute(p,0)
  let volume=0
  for(let a=0;a<i.length;a+=3){
    const vertices=i.subarray(a,a+3)
    assert.equal(new Set(vertices).size,3)
    for(let j=0;j<3;j++){
      const u=vertices[j],v=vertices[(j+1)%3],k=Math.min(u,v)+':'+Math.max(u,v)
      const e=edge.get(k)??[]
      e.push(u<v?1:-1);edge.set(k,e)
    }
    r.fromBufferAttribute(p,vertices[0]).sub(root)
    s.fromBufferAttribute(p,vertices[1]).sub(root)
    t.fromBufferAttribute(p,vertices[2]).sub(root)
    volume+=r.dot(s.cross(t))/6
  }
  assert.ok(volume>0,'detached physical volume')
  for(const [,v] of edge)assert.ok(v.length===2&&v[0]!==v[1],'sealed, oriented detached cut surface')
}
function hitAt(id,model,phase,from,direction,expected){
  const radius=new Box3().setFromObject(model.object).getSize(new Vector3()).length()*.5
  const hit=new Raycaster(from,direction).intersectObjects(model.object.children)[0]
  const e=hitEdit(id,'surface',hit,radius,phase/100)
  return e&&expected.has(e.bud)?e:null
}
function fixture(role,prior=[]){
  const f=saved.find(f=>f.role===role&&f.edit.at===62)
  const from=V().fromArray(f.from),d=V().fromArray(f.aim).sub(from).normalize()
  const a=read('plant',6787,62,prior),e=hitAt('plant',a,62,from,d,new Set([f.edit.bud]))
  assert.ok(e,'real saved V11 before-cut ray remains reproducible')
  return e
}
test('Detached flower is the exact first-visible Trúc Liên bloom at authored age, not the later new flower',()=>{
  const e=fixture('terminal'),before=read('plant',6787,62)
  assert.deepEqual(read('plant',6787,61,[e]).detached,[])
  const after=read('plant',6787,62,[e]),q=after.detached[0]
  assert.equal(q.at,62);assert.equal(q.editIndex,0);assert.equal(after.detached.length,1)
  assert.deepEqual(after.detachedIssues,[])
  assert.ok(q.object.children.length>=2)
  const source=skinSamples(before.object),part=skinSamples(q.object)
  for(const [mesh,vertices] of part){
    assert.ok(vertices.size>100)
    for(const [pos,bud] of vertices){
      assert.equal(bud,e.bud);assert.equal(source.get(mesh).get(pos),e.bud)
    }
  }
  q.object.traverse(o=>{if(o.isMesh)verifySurface(o)})
  const later=read('plant',6787,122,[e]),tipLater=later.detached[0]
  assert.equal(later.stats.renewalBlooms,1)
  assert.equal(tipLater.key,q.key);assert.deepEqual(tipLater.anchor,q.anchor)
  assert.equal(signature(tipLater.object),signature(q.object))
  const disabled=read('plant',6787,122,[e],undefined,false)
  assert.equal(signature(disabled.object),signature(later.object))
  assert.deepEqual(disabled.stats,later.stats)
  assert.equal(disabled.detached,undefined)
})
test('A second exact same-tick stalk cut falls separately; original journal indices survive ignored entries',()=>{
  const a=fixture('terminal'),b=fixture('side-stem',[a])
  const bad={...a,bud:0},result=read('plant',6787,112,[bad,a,b,a])
  assert.equal(result.stats.editsApplied,2)
  assert.deepEqual(result.detached.map(q=>q.editIndex),[1,2])
  assert.equal(new Set(result.detached.map(q=>q.key)).size,2)
  assert.deepEqual(result.detachedIssues,[])
  for(const q of result.detached)q.object.traverse(o=>{if(o.isMesh)verifySurface(o)})
  const stem=result.detached[1].object.children.find(m=>m.name==='Thân · mạch nước')
  assert.equal(stem.geometry.groups.length,2,'real cut boundary receives its own exposed material')
  assert.ok(stem.geometry.groups[1].count>=6)
  assert.equal(read('plant',6787,112,[bad,a]).detached.length,1)
  assert.deepEqual(read('plant',6787,61,[bad,a,b]).detached,[])
})
test('Collar removal retains the full V11 selected stalk and closes even projected collinear rim vertices',()=>{
  const e=fixture('side-collar'),r=read('plant',6787,62,[e]),q=r.detached[0]
  assert.equal(r.stats.editsApplied,1)
  assert.deepEqual(r.detachedIssues,[])
  q.object.traverse(o=>{if(o.isMesh)verifySurface(o)})
  assert.ok(q.object.children.some(m=>m.geometry.groups.length===2))
})

function plantLikeSpecimen(id,seed,at,timeKind){
  const w=growMatter(id,{seed,growth:at/100,treeBehavior:'original'}),base=read(id,seed,at,[],'original')
  const a=timeKind==='bough'?w.base.children.find(c=>c.tag==='bough'):w.base
  const row=timeKind==='bough'?23:32,p=a.p[row]
  const tangent=a.p[row+1].clone().sub(a.p[row-1]).normalize()
  const allowed=new Set([row-2,row-1,row,row+1,row+2].map(i=>axisKey(a,i)))
  let e
  for(let j=0;j<32&&!e;j++){
    const d=dir(.17+2*Math.PI*j/32);d.addScaledVector(tangent,-d.dot(tangent)).normalize()
    e=hitAt(id,base,at,p.clone().addScaledVector(d,Math.max(.12,a.r[row]*4)),d.clone().negate(),allowed)
  }
  assert.ok(e,'first rendered material hit')
  return {e,at}
}
for(const [id,seed,kind] of [['tree',1731,'bough'],['fantasy',1731,'keel']])
  test(id+' detaches actual woody/keel tissues with connected sealed shell at the original mark',()=>{
    const {e,at}=plantLikeSpecimen(id,seed,100,kind)
    const first=read(id,seed,at,[e],'original')
    assert.equal(first.stats.editsApplied,1)
    assert.deepEqual(first.detachedIssues,[])
    assert.equal(first.detached.length,1)
    const q=first.detached[0]
    assert.ok(q.object.children[0].geometry.groups[1].count>0,'severed cuff has real section triangles')
    q.object.traverse(o=>{if(o.isMesh)verifySurface(o)})
    const settled=read(id,seed,at+39,[e],'original').detached[0]
    assert.equal(signature(q.object),signature(settled.object))
  })

test('Naturally seeded weather and undated archived marks do not invent falling times',()=>{
  assert.deepEqual(read('tree',96023,120,[],'original').detached,[])
  const e=fixture('terminal');delete e.at
  assert.deepEqual(read('plant',6787,120,[e]).detached,[])
})
