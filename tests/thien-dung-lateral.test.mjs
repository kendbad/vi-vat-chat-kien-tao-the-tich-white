import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {Box3,Raycaster,Vector3} from '../web/vendor/three.module.js'
import {makeForm} from '../web/forms.js'
import {growMatter,axisKey,dir} from '../web/living-growth.js'
import {hitEdit} from '../web/edits.js'
import {Archive} from '../web/archive.js'
import {phaseName} from '../web/phases.js'

const options=(seed,at,edits=[],treeBehavior='original')=>({seed,growth:at/100,edits,treeBehavior})
const axes=w=>{
  const result=[]
  const walk=a=>{result.push(a);a.children.forEach(walk)}
  walk(w.base)
  return result
}
const mainBranch=w=>w.base.children.find(a=>a.tag==='bough')
const bySeed=(w,k)=>axes(w).find(a=>a.seed===k)
const freshShoot=w=>axes(w).find(x=>x.lateralRenewal)
const shape=(seed,at,e=[],behavior='original')=>makeForm('tree',options(seed,at,e,behavior))
const grow=(seed,at,e=[],behavior='original')=>growMatter('tree',options(seed,at,e,behavior))
function rayOn(phase,model,branch,row,window=1){
  const r=new Box3().setFromObject(model.object).getSize(new Vector3()).length()*.5
  const mesh=model.object.children[0],R=branch.r[row],centre=branch.p[row]
  const axis=branch.p[row+1].clone().sub(branch.p[row-1]).normalize()
  const nearby=new Set(Array.from({length:window*2+1},(_,j)=>axisKey(branch,row+j-window)))
  for(let i=0;i<32;i++){
    const out=dir(.17+2*Math.PI*i/32)
    out.addScaledVector(axis,-out.dot(axis)).normalize()
    const from=centre.clone().addScaledVector(out,Math.max(.14,R*4))
    const hit=new Raycaster(from,out.clone().negate()).intersectObject(mesh)[0]
    const e=hitEdit('tree','surface',hit,r,phase/100)
    if(e&&nearby.has(e.bud))return e
  }
  assert.fail('Expected real visible ray on wood '+branch.seed+' row '+row)
}
function fingerprint(r){
  const h=createHash('sha256')
  for(const m of [...r.object.children,...r.structure.children]){
    if(m.geometry.index)h.update(m.geometry.index.array)
    for(const attr of Object.values(m.geometry.attributes))h.update(attr.array)
  }
  return h.digest('hex')
}
function area(r,branch){
  const g=r.object.children[0].geometry,pos=g.attributes.position,bud=g.attributes.bud
  const keys=new Set(Array.from({length:branch.last},(_,i)=>axisKey(branch,i+1)))
  let count=0
  for(let i=0;i<pos.count;i++)if(keys.has(bud.getX(i)))count++
  return count
}
test('A real branch heading cut sprouts from a living retained internode, with delay and stable identity',()=>{
  const seed=1731,at=100,stem=mainBranch(grow(seed,at)),uncut=shape(seed,at),e=rayOn(at,uncut,stem,23)
  const snap=t=>shape(seed,t,[e]),world=t=>grow(seed,t,[e])
  const cut=snap(at),paused=snap(at+3),later=snap(at+17)
  assert.equal(cut.stats.editsApplied,1)
  assert.equal(cut.stats.lateralShoots??0,0)
  assert.equal(paused.stats.lateralShoots??0,0)
  assert.ok(cut.stats.evolutionEnd>at+20,'a real pending bud opens time beyond the mature baseline')
  assert.equal(fingerprint(cut),fingerprint(paused),'no fabricated geometry moving during dormancy')
  const regrown=world(at+17),bud=freshShoot(regrown)
  assert.equal(later.stats.lateralShoots,1)
  assert.match(phaseName('tree',at+17,later.stats,true),/Chồi.*cành/i)
  const parent=bySeed(regrown,stem.seed)
  assert.ok(parent.cut&&bud.at<parent.last-1)
  assert.ok(parent.children.includes(bud))
  assert.deepEqual(bud.p[0].toArray(),parent.p[bud.at].toArray())
  assert.ok(area(later,bud)>18,'new model has actual wood triangles')
  const mature=snap(cut.stats.evolutionEnd),oldStem=bySeed(world(cut.stats.evolutionEnd),stem.seed)
  assert.equal(freshShoot(world(cut.stats.evolutionEnd)).seed,bud.seed)
  assert.equal(oldStem.last,parent.last,'removed leader never resumes')
  assert.ok(mature.stats.lateralMaturity>.99)
  assert.ok(mature.stats.leaf>paused.stats.leaf)
  assert.equal(mature.stats.crosscuts,0)
  assert.equal(mature.stats.replacements??0,0)
  assert.notEqual(fingerprint(later),fingerprint(mature))
  assert.equal(fingerprint(mature),fingerprint(snap(cut.stats.evolutionEnd+5)))
  assert.equal(fingerprint(snap(at-1)),fingerprint(shape(seed,at-1)))
  const stored=new Map(),storage={getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v)}
  const book=new Archive(storage)
  book.commit('tree',options(seed,at,[e]),'edit')
  const reopened=new Archive(storage)
  assert.deepEqual(reopened.current.edits,[e])
  reopened.commit('tree',options(seed,cut.stats.evolutionEnd,[e]),'seek')
  assert.equal(fingerprint(makeForm('tree',reopened.view)),fingerprint(mature))
  assert.equal(reopened.current.growth,at/100,'inspection did not rewrite the original cut date')
  reopened.commit('tree',reopened.undo,'undo')
  assert.equal(reopened.current.edits.length,0)
  assert.equal(fingerprint(makeForm('tree',reopened.view)),fingerprint(shape(seed,95)))
})

test('Cut to the collar or sever the primary stem: no daughter sprout, and no fake growth tail',()=>{
  const seed=1731,at=100,w=grow(seed,at),uncut=shape(seed,at),b=mainBranch(w)
  const collar=rayOn(at,uncut,b,5,2)
  const actualIndex=Array.from({length:b.last+1},(_,i)=>i).find(i=>axisKey(b,i)===collar.bud)
  assert.ok(actualIndex<=7)
  const r=shape(seed,140,[collar])
  assert.equal(r.stats.editsApplied,1)
  assert.equal(r.stats.lateralShoots??0,0)
  assert.equal(r.stats.evolutionEnd,100)
  const bole=rayOn(at,uncut,w.base,23,4),root=shape(seed,150,[bole])
  assert.equal(root.stats.editsApplied,1)
  assert.equal(root.stats.shoots,0)
  assert.equal(root.stats.evolutionEnd,100)
})

test('Repeating a heading cut does not duplicate buds; a subsequent lower real cut removes its support',()=>{
  const seed=1731,at=100,a=mainBranch(grow(seed,at)),e=rayOn(at,shape(seed,at),a,23)
  const fresh=shape(seed,140,[e,e])
  const recovered=freshShoot(grow(seed,140,[e]))
  assert.ok(recovered)
  assert.equal(fresh.stats.lateralShoots,1)
  assert.equal(fresh.stats.editsApplied,1)
  const current=shape(seed,113,[e]),currentAxis=bySeed(grow(seed,113,[e]),a.seed)
  const remove=rayOn(113,current,currentAxis,5,2),pruned=shape(seed,165,[e,remove])
  assert.equal(pruned.stats.editsApplied,2)
  assert.equal(pruned.stats.evolutionEnd,113)
  assert.equal(pruned.stats.lateralShoots??0,0)
  assert.equal(freshShoot(grow(seed,165,[e,remove])),undefined)
  assert.equal(fingerprint(shape(seed,112,[e,remove])),fingerprint(shape(seed,112,[e])),'rewind restores the pre-removal lineage')
})

test('Two classic variants keep new shoot ownership while saved V7 branch histories stay untouched',()=>{
  for(const seed of [96023,34281]){
    const at=100,w=grow(seed,at),before=shape(seed,at),host=mainBranch(w)
    const e=rayOn(at,before,host,24)
    const r=shape(seed,150,[e])
    assert.equal(r.stats.lateralShoots,1)
    const v7=shape(seed,150,[e],'v7')
    assert.equal(v7.stats.lateralShoots??0,0)
    const duplicate=shape(seed,150,[JSON.parse(JSON.stringify(e))])
    assert.equal(fingerprint(duplicate),fingerprint(r))
  }
})
