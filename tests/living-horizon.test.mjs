import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {Raycaster,Vector3} from '../web/vendor/three.module.js'
import {makeForm} from '../web/forms.js'
import {growMatter,axisKey,organKey,dir,plannedWeather} from '../web/living-growth.js'

const options=(seed,t,edits=[],extra={})=>({seed,growth:t/100,edits,...extra})
const world=(id,t,edits=[],extra={})=>growMatter(id,options(1731,t,edits,extra))
const form=(id,t,edits=[],extra={})=>makeForm(id,options(1731,t,edits,extra))
const geom=r=>{
  const digest=createHash('sha256')
  for(const m of r.object.children){
    digest.update(m.geometry.index.array)
    digest.update(m.geometry.attributes.position.array)
    digest.update(m.geometry.attributes.bud.array)
  }
  return digest.digest('hex')
}
function rayCut(id,at,row,tool,edits=[],extra={}){
  const before=form(id,at,edits,extra),stem=world(id,at,edits,extra).base
  const d=dir(id==='tree'?1.57:.43),p=stem.p[row],scale=id==='tree'?32:id==='plant'?.12:1
  const hit=new Raycaster(p.clone().addScaledVector(d,scale),d.clone().negate()).intersectObject(before.object.children[0])[0]
  assert.ok(hit)
  const bud=hit.object.geometry.attributes.bud.getX(hit.face.a)
  assert.ok([row-2,row-1,row,row+1,row+2].some(i=>bud===axisKey(stem,i)),'direct knife must hit the primary wood close to target')
  return {x:hit.point.x,y:hit.point.y,z:hit.point.z,r:scale*.14,bud,at,...(tool?{tool}:{})}
}
function rayOrgan(id,at,kind){
  const shape=form(id,at),a=world(id,at).base
  const organ=a.organs.find(o=>o.type===kind&&o.i===a.last)
  assert.ok(organ)
  const bud=organKey(a,organ)
  for(const mesh of shape.object.children.slice(1)) {
    const geo=mesh.geometry,p=geo.attributes.position,k=geo.attributes.bud,ix=geo.index.array
    for(let i=0;i<ix.length;i+=3){
      if(k.getX(ix[i])!==bud||k.getX(ix[i+1])!==bud||k.getX(ix[i+2])!==bud)continue
      const u=new Vector3().fromBufferAttribute(p,ix[i]),v=new Vector3().fromBufferAttribute(p,ix[i+1]),w=new Vector3().fromBufferAttribute(p,ix[i+2])
      const centre=u.clone().add(v).add(w).divideScalar(3),n=v.sub(u).cross(w.sub(u)).normalize()
      if(!n.lengthSq())continue
      const d=id==='plant'? .001:.005
      const hit=new Raycaster(centre.clone().addScaledVector(n,d),n.clone().negate()).intersectObject(mesh)[0]
      if(hit&&k.getX(hit.face.a)===bud){
        return {x:hit.point.x,y:hit.point.y,z:hit.point.z,r:id==='plant'?.02:.15,bud,at}
      }
    }
  }
  assert.fail('a real organ ray must hit its visible mesh')
}

test('Trúc Liên finishes a real late flower, without growing any more body',()=>{
  const young=form('plant',15),bloom100=form('plant',100),bloom122=form('plant',122),bloom125=form('plant',125)
  assert.equal(young.stats.evolutionEnd,122,'deadline is known before an unstarted delayed bloom')
  assert.equal(bloom122.stats.phase,122)
  assert.equal(bloom122.stats.evolutionEnd,122)
  assert.notEqual(geom(bloom100),geom(bloom122),'a real late flower must unfold')
  assert.equal(geom(bloom122),geom(bloom125),'stop when third lateral bloom actually settles')
  const core=r=>r.object.children[0].geometry.attributes.position.array
  assert.deepEqual(core(bloom100),core(bloom122),'only the flowering organ should grow')
  assert.equal(form('plant',15,[],{moisture:.16}).stats.evolutionEnd,100,'no hypothetical damp-site late flower on a dry seed')
  assert.equal(form('plant',15,[],{moisture:.47}).stats.evolutionEnd,103,'only the mid branch remains to flower')
})

test('A future cut truncates late blooms only on their actual support; canon survives coordinate-seeking',()=>{
  const e=rayCut('plant',96,34)
  const before=form('plant',15,[e]),late=form('plant',134,[e])
  assert.equal(before.stats.editsApplied,0)
  assert.equal(before.stats.evolutionEnd,134,'derives from the causal cut plus its own real wound response')
  assert.equal(late.stats.editsApplied,1)
  assert.equal(late.stats.scarMaturity,1)
  assert.notEqual(geom(form('plant',130,[e])),geom(late))
  assert.equal(geom(late),geom(form('plant',141,[e])))
  const bad={...e,at:180,bud:(e.bud+38)>>>0}
  assert.equal(form('plant',15,[bad]).stats.evolutionEnd,122,'a nonexistent target does not keep the timeline open')
})

for(const [id,type] of [['plant','bloom'],['fantasy','fin']])
  test(id+' pruned terminal organ stays absent while its attachment climbs',()=>{
    const e=rayOrgan(id,55,type)
    const keyset=r=>new Set(r.object.children.slice(1).flatMap(m=>Array.from(m.geometry.attributes.bud.array)))
    assert.ok(keyset(form(id,54,[e])).has(e.bud))
    assert.ok(!keyset(form(id,55,[e])).has(e.bud))
    assert.ok(keyset(form(id,97)).has(e.bud))
    assert.ok(!keyset(form(id,97,[e])).has(e.bud),'the same removed organ cannot return at a new host internode')
    assert.equal(form(id,97,[e]).stats.editsApplied,1)
  })

test('Classic tree stays truncated and needs no fabricated growth time after a mature cut',()=>{
  const classic={treeBehavior:'original'},e=rayCut('tree',100,18,undefined,[],classic)
  const edited=form('tree',100,[e],classic)
  assert.equal(edited.stats.evolutionEnd,100)
  assert.equal(edited.stats.shoots,0)
  assert.equal(edited.stats.editsApplied,1)
  assert.equal(geom(edited),geom(form('tree',180,[e],classic)))
})

test('A dated historical rooted leader at the old edge now finishes its actual 52-tick law',()=>{
  const e=rayCut('tree',140,18,'crosscut'),fresh=form('tree',140,[e]),middle=form('tree',170,[e]),late=form('tree',192,[e])
  assert.equal(form('tree',130,[e]).stats.evolutionEnd,192,'histories retain pending accepted late events')
  assert.equal(fresh.stats.evolutionEnd,192)
  assert.equal(fresh.stats.replacements??0,0)
  assert.ok(middle.stats.leaderMaturity<1)
  assert.equal(late.stats.leaderTag,middle.stats.leaderTag)
  assert.equal(late.stats.leaderMaturity,1)
  assert.equal(late.stats.phase,192)
  assert.notEqual(geom(middle),geom(late))
  assert.equal(geom(late),geom(form('tree',205,[e])))
  assert.equal(form('tree',15).stats.evolutionEnd,100)
})

test('A late dated fan cut is allowed and does not inherit someone else’s duration',()=>{
  const e=rayCut('fantasy',100,32),fresh=form('fantasy',100,[e]),mid=form('fantasy',121,[e]),end=form('fantasy',138,[e])
  assert.equal(form('fantasy',15).stats.evolutionEnd,100)
  assert.equal(fresh.stats.evolutionEnd,138)
  assert.equal(fresh.stats.shoots,0)
  assert.ok(mid.stats.shoots>=1)
  assert.equal(end.stats.scarMaturity,1)
  assert.equal(end.stats.evolutionEnd,138)
  assert.equal(geom(end),geom(form('fantasy',190,[e])))
  assert.equal(form('fantasy',190,[e]).stats.phase,190)
})

test('Seeded weather is in a seekable timeline, but no no-op replay after survival ends',()=>{
  let seed=1
  while((plannedWeather(seed)??0)<67)seed++
  const at=plannedWeather(seed),opts=phase=>options(seed,phase,[],{treeBehavior:'original'})
  const later=makeForm('tree',opts(at+1)),max=makeForm('tree',opts(150))
  assert.equal(later.stats.naturalState,'applied')
  assert.ok(max.stats.evolutionEnd>=at+38)
  assert.equal(makeForm('tree',opts(15)).stats.evolutionEnd,max.stats.evolutionEnd)
  assert.equal(geom(max),geom(makeForm('tree',opts(max.stats.evolutionEnd))))
})
