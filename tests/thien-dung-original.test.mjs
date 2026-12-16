import test from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Raycaster,Vector3} from '../web/vendor/three.module.js'
import {makeForm} from '../web/forms.js'
import {growMatter,axisKey,dir,plannedWeather} from '../web/living-growth.js'
import {hitEdit} from '../web/edits.js'
const options=(seed,phase,edits=[],treeBehavior='original')=>({seed,growth:phase/100,edits,treeBehavior})
const core=s=>s.object.children[0].geometry
const chi=s=>core(s).attributes.position.count-core(s).index.count/6
const solid=(s,p)=>s.sample(...p.toArray()).solid
function cutAt(seed,phase,i,heading){
  const opts=options(seed,phase),w=growMatter('tree',opts),shape=makeForm('tree',opts),d=dir(heading)
  const ray=new Raycaster(w.base.p[i].clone().addScaledVector(d,32),d.clone().negate())
  const hit=ray.intersectObject(shape.object.children[0])[0]
  assert.ok(hit)
  const radius=new Box3().setFromObject(shape.object,true).getSize(new Vector3()).length()*.5
  const edit=hitEdit('tree','surface',hit,radius,phase/100)
  assert.equal(edit.bud,axisKey(w.base,i))
  return edit
}
test('Original Thiên Dung restores the actual V1 tunnel, not a painted hole or hole in seedling roots',()=>{
  for(const seed of [1731,34281,19218]){
    const q=options(seed,95),old=makeForm('tree',q)
    const stem=growMatter('tree',q).base,centre=stem.p[36]
    const v7=makeForm('tree',options(seed,95,[],'v7'))
    assert.equal(old.stats.originalWindow,1)
    assert.equal(chi(old),0,'one topological through-opening')
    assert.equal(chi(v7),2,'historical V7 is still the sealed tree')
    assert.equal(solid(old,centre),false)
    assert.equal(solid(v7,centre),true)
    assert.equal(old.stats.editsApplied,0)
    assert.equal(old.stats.hollows,0);assert.equal(old.stats.throughBores,0)
    const juvenile=makeForm('tree',options(seed,15))
    assert.equal(juvenile.stats.originalWindow,0)
    assert.equal(chi(juvenile),2)
  }
})
test('An ordinary cut retains its date but never spawns a new main trunk in original behavior',()=>{
  const seed=19218,phase=31,e=cutAt(seed,phase,11,1.57)
  const early=makeForm('tree',options(seed,phase-1,[e]))
  const fresh=makeForm('tree',options(seed,phase,[e]))
  const mature=makeForm('tree',options(seed,140,[e]))
  const v7=makeForm('tree',options(seed,140,[e],'v7'))
  assert.equal(early.stats.editsApplied,0)
  assert.equal(fresh.stats.editsApplied,1)
  assert.equal(mature.stats.editsApplied,1)
  assert.ok(core(mature).boundingBox.max.y<12)
  assert.equal(mature.stats.shoots,0)
  assert.equal(mature.stats.replacements??0,0)
  assert.equal(mature.stats.crosscuts,0)
  assert.equal(mature.stats.scarMaturity??0,0)
  assert.equal(mature.stats.growthHaltedAt,undefined)
  assert.equal(chi(mature),2)
  assert.ok(v7.stats.leaderHeight>75&&v7.stats.replacements===1,'the historical data did not lose its V7 semantics')
  for(const tool of ['crosscut','matter','bore-through']){
    const denied=makeForm('tree',options(seed,140,[{...e,tool}]))
    assert.equal(denied.stats.editsApplied,0)
    assert.equal(denied.stats.originalWindow,1)
  }
})
test('Original behavior keeps the existing optional seeded weather event',()=>{
  const seed=10,at=plannedWeather(seed),before=makeForm('tree',options(seed,at-1))
  const current=makeForm('tree',options(seed,at+2)),v7=makeForm('tree',options(seed,at+2,[],'v7'))
  assert.equal(before.stats.naturalState,'pending')
  assert.equal(current.stats.naturalAt,at)
  assert.equal(current.stats.naturalState,v7.stats.naturalState)
  assert.equal(current.stats.naturalEvents,v7.stats.naturalEvents)
  assert.equal(current.stats.naturalEvents,1)
  assert.equal(current.stats.editsApplied,0)
})
