import test from 'node:test'
import assert from 'node:assert/strict'
import {makeForm} from '../web/forms.js'
import {growMatter,axisKey,V} from '../web/living-growth.js'
import {Raycaster} from '../web/vendor/three.module.js'
import {hitEdit} from '../web/edits.js'
const opts=(seed,phase,edits=[])=>({seed,growth:phase/100,edits,treeBehavior:'original'})
const wood=r=>r.object.children[0].geometry
const stature=a=>a.p[a.last].y-a.p[0].y
const leafy=a=>a.organs.filter(o=>o.type==='leaf'&&a.p[o.i].y>.52*a.p[a.last].y)
test('Established Thiên Dung juveniles are tapered and leafy near the living apex, not young stumps',()=>{
  for(const seed of [1731,34281,19218]){
    const w=growMatter('tree',opts(seed,15)),a=w.base,r=makeForm('tree',opts(seed,15))
    assert.ok(stature(a)/(2*a.r[0])>5,'thin sapling trunk measured in actual metres')
    assert.ok(a.r[a.last]<a.r[0]*.24)
    assert.ok(leafy(a).length>=3&&leafy(a).length<=7)
    assert.equal(r.stats.apicalBud,1,'the apex is part of an actually emitted wood mesh')
    const root=a.children.filter(c=>c.tag==='root')
    assert.ok(root.length>=4&&root.every(c=>c.r[0]<a.r[0]*.73))
    const early=wood(r).boundingBox.getSize(V()),next=wood(makeForm('tree',opts(seed,28))).boundingBox.getSize(V())
    assert.ok(early.x<early.y*1.1)
    assert.ok(next.y>early.y&&next.x>early.x)
    assert.equal(wood(r).attributes.position.count-wood(r).index.count/6,2)
    assert.equal(r.stats.originalWindow,0)
    const mature=makeForm('tree',opts(seed,95))
    assert.equal(mature.stats.originalWindow,1)
    assert.equal(mature.stats.apicalBud??0,0)
  }
})
test('Picking juvenile apical tissue is a dated ordinary cut, not a changed tool or regrowth',()=>{
  const seed=34281,at=15,o=opts(seed,at),w=growMatter('tree',o),a=w.base,f=makeForm('tree',o)
  const p=a.p[a.last],d=p.clone().sub(a.p[a.last-1]).normalize()
  const hit=new Raycaster(p.clone().addScaledVector(d,8),d.clone().negate()).intersectObject(f.object.children[0])[0]
  assert.ok(hit)
  const edit=hitEdit('tree','surface',hit,10,at/100)
  assert.equal(edit.bud,axisKey(a,a.last-1),'true cap pick addresses the cuttable upper internode')
  assert.equal(edit.at,at)
  assert.equal(edit.tool,undefined)
  assert.equal(makeForm('tree',opts(seed,14,[edit])).stats.editsApplied,0)
  const cut=makeForm('tree',opts(seed,at,[edit])),next=makeForm('tree',opts(seed,40,[edit]))
  assert.equal(cut.stats.editsApplied,1)
  assert.equal(cut.stats.apicalBud??0,0)
  assert.equal(next.stats.editsApplied,1)
  assert.equal(next.stats.shoots,0)
  assert.equal(stature(growMatter('tree',opts(seed,40,[edit])).base)<stature(growMatter('tree',opts(seed,40)).base),true)
})
