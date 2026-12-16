import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {makeForm} from '../web/forms.js'
import {axisKey,growMatter,dir,plannedWeather} from '../web/living-growth.js'
import {Raycaster} from '../web/vendor/three.module.js'

const hash=r=>{
  const h=createHash('sha256')
  for(const mesh of r.object.children){
    const g=mesh.geometry; h.update(g.attributes.position.array);h.update(g.attributes.bud.array);h.update(g.index.array)
  }
  return h.digest('hex')
}
const mesh=r=>r.object.children[0]
const chi=r=>mesh(r).geometry.attributes.position.count-mesh(r).geometry.index.count/6
const solid=(r,p)=>r.sample(...p.toArray()).solid
const keys=r=>new Set(mesh(r).geometry.attributes.bud.array)
const model=(id,seed,at,edits=[])=>makeForm(id,{seed,growth:at/100,edits})
const shape=(id,seed,at)=>growMatter(id,{seed,growth:at/100})
function click(id,seed,at,row,theta,tool){
  const result=model(id,seed,at),w=shape(id,seed,at),p=w.base.p[row],heading=dir(theta)
  const step=id==='tree'?22:w.unit*35
  const ray=new Raycaster(p.clone().addScaledVector(heading,step),heading.clone().negate())
  const hit=ray.intersectObject(mesh(result))[0]
  assert.ok(hit)
  return {x:hit.point.x,y:hit.point.y,z:hit.point.z,r:id==='tree'?3.65:w.unit*2,
    at,bud:hit.object.geometry.attributes.bud.getX(hit.face.a),...(tool?{tool}:{})}
}

test('Diễn Hóa: real juvenile structures, not a resized full adult',()=>{
  for(const seed of [1731,943729]){
    const t=shape('tree',seed,15).base
    assert.ok(t.last<30)
    assert.ok(!t.children.some(c=>c.tag==='bough'))
    assert.ok(t.organs.length>1&&t.organs.length<10)
    const grown=shape('tree',seed,95).base
    assert.ok(grown.children.some(c=>c.tag==='bough'))
    assert.ok(grown.last>t.last*5)
    const young=model('plant',seed,15),adult=model('plant',seed,95)
    assert.equal(young.stats.petal??0,0)
    assert.ok(adult.stats.petal>20)
    const juvenile=model('fantasy',seed,15),tall=model('fantasy',seed,95)
    assert.ok(juvenile.stats.fin>0&&tall.stats.fin>4*juvenile.stats.fin)
    assert.ok(juvenile.stats.forks<tall.stats.forks)
  }
})
test('Thiên Dung: crosscut removes the crown, stump shoots are new lineages, rewind replays original',()=>{
  const seed=1731,at=95,e=click('tree',seed,at,37,.21,'crosscut')
  const organs=shape('tree',seed,at).base,oldApex=organs.p[102]
  const old=model('tree',seed,at),fresh=model('tree',seed,at,[e]),mature=model('tree',seed,131,[e])
  const past=model('tree',seed,90,[e])
  assert.equal(hash(past),hash(model('tree',seed,90)))
  assert.equal(fresh.stats.crosscuts,1)
  assert.equal(fresh.stats.shoots,0)
  assert.equal(fresh.stats.editsApplied,1)
  assert.ok(mature.stats.shoots>=3)
  assert.ok(mature.stats.scarMaturity>.8)
  assert.ok(solid(old,oldApex)&&!solid(fresh,oldApex)&&!solid(mature,oldApex))
  assert.ok(!keys(mature).has(axisKey(organs,102)),'old severed internodes cannot reappear')
  const newKeys=keys(mature),freshKeys=keys(fresh),oldKeys=keys(old)
  assert.ok([...newKeys].some(k=>!freshKeys.has(k)&&!oldKeys.has(k)),'buds have a new lineage')
  assert.ok(mature.stats.leaf>0)
  assert.equal(chi(fresh),2); assert.equal(chi(mature),2)
  assert.equal(hash(mature),hash(model('tree',seed,131,[e])))
  // Later cut originally aimed higher on the old intact trunk cannot
  // target a regenerated stem merely because the marker is still present.
  const future=click('tree',seed,110,108,4.10,'bore-through')
  const branch=model('tree',seed,132,[e,future])
  assert.equal(branch.stats.throughBores,0)
  assert.equal(branch.stats.editsApplied,1)
  assert.equal(hash(branch),hash(model('tree',seed,132,[e])))
})
test('Thiên Dung: through bore is open at both ends and matures without becoming a cap',()=>{
  const seed=1731,e=click('tree',seed,95,108,4.10,'bore-through'),at=e.at
  const stage=shape('tree',seed,at),a=stage.base
  let i=1;while(i<a.last&&axisKey(a,i)!==e.bud)i++
  assert.ok(i<a.last)
  const centre=a.p[i],sides=dir(4.10)
  const probes=[centre,centre.clone().addScaledVector(sides,1.15),centre.clone().addScaledVector(sides,-1.15)]
  const native=model('tree',seed,at),after=model('tree',seed,at,[e]),late=model('tree',seed,135,[e])
  for(const p of probes){assert.ok(solid(native,p));assert.ok(!solid(after,p));assert.ok(!solid(late,p))}
  assert.equal(after.stats.throughBores,1);assert.equal(late.stats.throughBores,1)
  assert.equal(chi(native),2);assert.equal(chi(after),0);assert.equal(chi(late),0)
  assert.equal(after.stats.editsApplied,1);assert.equal(after.stats.shoots,0)
  assert.equal(after.stats.woundMaturity,0);assert.ok(late.stats.woundMaturity>.95)
  assert.equal(after.stats.hollows,0)
  assert.equal(hash(model('tree',seed,93,[e])),hash(model('tree',seed,93)))
  assert.ok(after.stats.core<native.stats.core)
  const thick=click('tree',seed,95,37,.21,'bore-through')
  const reject=model('tree',seed,95,[thick])
  assert.equal(reject.stats.editsApplied,0)
  assert.equal(hash(native),hash(reject))
})
test('Thiên Dung: seeded weather has an onset and cannot switch to another branch',()=>{
  const seed=10,m=plannedWeather(seed),at=m+1
  const intact=model('tree',seed,m-1),weather=model('tree',seed,at)
  assert.equal(intact.stats.naturalState,'pending')
  assert.equal(weather.stats.naturalAt,m)
  assert.equal(weather.stats.naturalState,'applied')
  assert.equal(weather.stats.naturalEvents,1)
  assert.equal(weather.stats.editsApplied,0)
  assert.equal(weather.stats.throughBores,0)
  assert.ok(weather.stats.scarMaturity>0)
  assert.equal(hash(weather),hash(model('tree',seed,at)))
  const younger=click('tree',seed,m-1,36,.21,'crosscut')
  const missing=model('tree',seed,at,[younger])
  assert.equal(missing.stats.naturalState,'skipped')
  assert.equal(missing.stats.naturalEvents,0)
  assert.equal(missing.stats.editsApplied,1)
})
for(const [id,row] of [['plant',34],['fantasy',32]]){
  test(id+': stage-specific primary pruning redirects rather than restores the severed axis',()=>{
    const seed=1731,e=click(id,seed,72,row,.43)
    const original=model(id,seed,72),before=model(id,seed,70,[e]),fresh=model(id,seed,72,[e])
    assert.equal(hash(before),hash(model(id,seed,70)))
    assert.equal(fresh.stats.editsApplied,1);assert.equal(fresh.stats.shoots,0);assert.equal(chi(fresh),2)
    assert.ok(fresh.stats.core<original.stats.core)
    const later=model(id,seed,87,[e]),late=model(id,seed,128,[e])
    assert.ok(later.stats.shoots>=1)
    assert.ok(late.stats.shoots>=1&&late.stats.scarMaturity>.95)
    assert.equal(chi(late),2)
    assert.ok(late.stats.core>fresh.stats.core)
    const prev=shape(id,seed,72).base,tip=axisKey(prev,prev.last-1)
    assert.ok(!keys(late).has(tip))
    assert.equal(hash(model(id,seed,128,[e])),hash(late))
    assert.equal(late.stats.phase,128)
    assert.equal(late.stats.throughBores,0)
  })
}

