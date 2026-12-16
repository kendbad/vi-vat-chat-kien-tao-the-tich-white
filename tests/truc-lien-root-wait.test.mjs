import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {Raycaster,Vector3,Box3} from '../web/vendor/three.module.js'
import {hitEdit} from '../web/edits.js'
import {phaseName} from '../web/phases.js'
import {makeForm} from '../web/forms.js'
import {growMatter,axisKey} from '../web/living-growth.js'
import {plantFeeding} from '../web/living-plant-rooting.js'
import {Archive} from '../web/archive.js'

const seed=6787,fixtures=JSON.parse(readFileSync(new URL('./fixtures/truc-lien-6787.json',import.meta.url)))
const opts=(at,edits=[])=>({seed,growth:at/100,edits})
const model=(at,edits=[])=>makeForm('plant',opts(at,edits))
const graph=(at,edits=[])=>growMatter('plant',opts(at,edits))
function actualPick(f,prior=[]){
  const specimen=model(f.edit.at,prior),eye=new Vector3().fromArray(f.from),
    d=new Vector3().fromArray(f.aim).sub(eye).normalize()
  const hit=new Raycaster(eye,d).intersectObjects(specimen.object.children)[0]
  const radius=new Box3().setFromObject(specimen.object).getSize(new Vector3()).length()*.5
  const e=hitEdit('plant','surface',hit,radius,f.edit.at/100)
  assert.ok(e)
  assert.equal(e.bud,f.edit.bud,'same first visible V11 cut')
  return e
}
function shape(r){
  const h=createHash('sha256')
  for(const m of r.object.children){
    h.update(m.geometry.index.array)
    for(const k of Object.keys(m.geometry.attributes).sort())h.update(m.geometry.attributes[k].array)
  }
  return h.digest('hex')
}
const buds=r=>new Set(r.object.children.slice(1).flatMap(m=>Array.from(m.geometry.attributes.bud.array)))
for(const role of ['terminal','side-organ','side-stem'])
  test('Seed6787 raw62 '+role+' waits for juvenile roots, then makes a new flower',()=>{
    const e=actualPick(fixtures.find(f=>f.role===role&&f.edit.at===62))
    const t=62,start=model(t,[e]),preContact=model(73,[e]),contact=model(74,[e])
    assert.equal(start.stats.editsApplied,1)
    assert.ok(start.stats.renewalPending>0&&start.stats.renewalAwaitingRoot>0)
    assert.match(phaseName('plant',t,start.stats),/rễ/)
    const early=graph(t,[e])
    assert.equal(early.base.children.filter(a=>a.tag==='root').length,7)
    assert.equal(early.renewalStoppedAt,undefined)
    assert.deepEqual(early.plantRootWindows,[[74,Infinity]])
    assert.equal(start.stats.shoots,0)
    assert.equal(preContact.stats.shoots,0)
    assert.equal(contact.stats.renewalAwaitingRoot??0,0)
    assert.equal(contact.stats.shoots,0,'ordinary seed wait still starts only from physical root contact')
    const end=start.stats.evolutionEnd,finished=model(end,[e])
    assert.equal(finished.stats.shoots,1)
    assert.equal(finished.stats.renewalBlooms,1)
    assert.ok(!buds(finished).has(e.bud)||role==='side-stem')
    assert.equal(shape(finished),shape(model(end+8,[e])))
    assert.equal(shape(model(t-1,[e])),shape(model(t-1)))
    const local=new Map(),storage={getItem:k=>local.get(k),setItem:(k,v)=>local.set(k,v)}
    const a=new Archive(storage,'?mau=plant&seed=6787')
    a.commit('plant',opts(t,[e]),'edit')
    const b=new Archive(storage)
    b.commit('plant',opts(end,[e]),'seek')
    assert.equal(b.current.edits[0].at,62)
    assert.equal(b.current.growth,.62)
    assert.equal(shape(makeForm('plant',b.view)),shape(finished))
  })

test('A real basal loss before soil contact cancels the juvenile bud instead of extending the future',()=>{
  const e=actualPick(fixtures.find(f=>f.role==='terminal'&&f.edit.at===62)),at=65
  const form=model(at,[e]),w=graph(at,[e]),stem=w.base,tip=stem.p[1]
  const radius=new Box3().setFromObject(form.object).getSize(new Vector3()).length()*.5
  let cut
  for(let i=0;i<32;i++){
    const d=new Vector3(Math.cos(i*.196),.014,Math.sin(i*.196)).normalize()
    const hit=new Raycaster(tip.clone().addScaledVector(d,.12),d.clone().negate()).intersectObject(form.object.children[0])[0]
    const action=hitEdit('plant','surface',hit,radius,at/100)
    if(action&&action.bud===axisKey(stem,1)){cut=action;break}
  }
  assert.ok(cut)
  const q=model(at,[e,cut]),end=q.stats.evolutionEnd,later=model(end,[e,cut])
  assert.equal(q.stats.editsApplied,2)
  assert.equal(q.stats.renewalPending??0,0)
  assert.equal(later.stats.renewalBlooms??0,0)
  assert.equal(later.stats.shoots,0)
  const orphan=graph(end,[e,cut])
  assert.equal(orphan.base.children.filter(a=>a.tag==='root').length,0)
  assert.equal(orphan.renewalStoppedAt,65)
  assert.equal(shape(later),shape(model(end+8,[e,cut])))
  assert.equal(shape(model(at-1,[e,cut])),shape(model(at-1,[e])))
})

test('Mature seed6787 and close-collar cuts retain V11 behaviour',()=>{
  const e=actualPick(fixtures.find(f=>f.role==='terminal'&&f.edit.at===122))
  assert.equal(model(122,[e]).stats.evolutionEnd,153)
  assert.equal(model(128,[e]).stats.shoots,0)
  assert.equal(model(129,[e]).stats.shoots,1)
  assert.equal(model(153,[e]).stats.renewalBlooms,1)
  const collar=actualPick(fixtures.find(f=>f.role==='side-collar'&&f.edit.at===62))
  assert.equal(model(62,[collar]).stats.renewalPending??0,0)
  assert.equal(model(150,[collar]).stats.renewalBlooms??0,0)
})

test('A root contact gap consumes none of the rooted bud growth clock',()=>{
  const w={plantRootWindows:[[74,77],[80,Infinity]]}
  assert.equal(plantFeeding(w,62,73,18).elapsed,0)
  assert.equal(plantFeeding(w,62,79,18).elapsed,3)
  assert.deepEqual(plantFeeding(w,62,84,18),{elapsed:7,possible:Infinity,end:95,awaiting:false})
  assert.deepEqual(plantFeeding({...w,renewalStoppedAt:77},62,84,18),
    {elapsed:3,possible:3,end:77,awaiting:true})
})
