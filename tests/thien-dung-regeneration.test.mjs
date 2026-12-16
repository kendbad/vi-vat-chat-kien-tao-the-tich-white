import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {Box3,Raycaster,Vector3} from '../web/vendor/three.module.js'
import {makeForm} from '../web/forms.js'
import {hitEdit} from '../web/edits.js'
import {phaseName} from '../web/phases.js'
import {growMatter,axisKey,dir} from '../web/living-growth.js'

function click(seed,at,row,theta){
  const opts={seed,growth:at/100}
  const w=growMatter('tree',opts),sample=makeForm('tree',opts)
  const heading=dir(theta),p=w.base.p[row]
  const wood=sample.object.children[0]
  const ray=new Raycaster(p.clone().addScaledVector(heading,22),heading.clone().negate())
  const hit=ray.intersectObject(wood)[0]
  assert.ok(hit)
  const bud=wood.geometry.attributes.bud.getX(hit.face.a)
  const i=Array.from({length:w.base.last+1},(_,n)=>n).find(n=>axisKey(w.base,n)===bud)
  assert.ok(i>=5&&i<=27,'actual face of a basal trunk section, not a distant branch')
  return {...hit.point,r:3.65,bud,at,tool:'crosscut'}
}
function fingerprint(sample){
  const hash=createHash('sha256')
  for(const m of sample.object.children){
    hash.update(m.geometry.attributes.position.array)
    hash.update(m.geometry.index.array)
  }
  return hash.digest('hex')
}
function joined(shell){
  const g=shell.geometry,n=g.attributes.position.count,tr=g.index.array
  assert.equal(n-tr.length/6,2,'a single closed shell cannot enclose a separate floating branch')
  // Euler alone is not enough: both the component graph and edge pairing.
  const link=new Int32Array(n),used=new Float64Array(tr.length)
  for(let i=0;i<n;i++)link[i]=i
  function leader(i){while(link[i]!==i){link[i]=link[link[i]];i=link[i]}return i}
  let components=n
  const edge=(a,b)=>a<b?2*(a*n+b):2*(b*n+a)+1
  for(let i=0;i<tr.length;i+=3){
    const a=tr[i],b=tr[i+1],c=tr[i+2]
    used[i]=edge(a,b);used[i+1]=edge(b,c);used[i+2]=edge(c,a)
    const x=leader(a),y=leader(b),z=leader(c)
    if(x!==y){link[y]=x;components--}
    if(x!==z&&y!==z){link[z]=x;components--}
  }
  assert.equal(components,1)
  used.sort()
  for(let i=0;i<used.length;i+=2)if(used[i]%2!==0||used[i+1]!==used[i]+1||used[i+2]===used[i])
    assert.fail('geometric stem seam has unmatched directions')
}
const descendants=(a,nodes=[])=>{
  nodes.push(a.seed)
  for(const c of a.children)if(c.tag==='root')descendants(c,nodes)
  return nodes
}
const rootIDs=w=>w.base.children.filter(c=>c.tag==='root').flatMap(c=>descendants(c)).sort((a,b)=>a-b)
const opts=(seed,phase,edit)=>({seed,growth:phase/100,edits:[edit]})
test('Basal cut: early recovered shoot extends without changing its original lineage',()=>{
  const seed=1731,at=15,edit=click(seed,at,14,3.73),phase=[at+8,at+19,at+35,at+52]
  const scars=growMatter('tree',opts(seed,at,edit))
  const sameRootIDs=rootIDs(scars)
  let tag,previous=0,previousRows=0
  for(const step of phase){
    const input=opts(seed,step,edit),w=growMatter('tree',input),r=makeForm('tree',input)
    assert.equal(r.stats.replacements,1)
    if(tag===undefined)tag=r.stats.leaderTag
    assert.equal(tag,r.stats.leaderTag)
    assert.ok(r.stats.leaderHeight>previous)
    assert.ok(r.stats.leaderInternodes>previousRows)
    assert.deepEqual(rootIDs(w),sameRootIDs,'no original root cohort added after the cut')
    assert.equal(w.base.last,scars.base.last)
    assert.equal(r.stats.crosscuts,1)
    const parent=w.base.children.find(c=>c.seed===tag)
    assert.deepEqual(parent.p[0].toArray(),w.base.p[parent.at].toArray(),'bud still starts in the living stump')
    if(step===phase.at(-1)){
      joined(r.object.children[0])
      assert.ok(r.stats.leaderHeight>72&&r.stats.leaderBoughs>=8&&r.stats.leaderMaturity===1)
      assert.ok(r.stats.leaf>1500)
      const bud=r.object.children[0].geometry.attributes.bud.array
      const oldApex=axisKey(scars.base,157)
      assert.ok(!bud.includes(oldApex))
      assert.equal(fingerprint(r),fingerprint(makeForm('tree',input)))
    }
    previous=r.stats.leaderHeight;previousRows=r.stats.leaderInternodes
  }
})
test('Basal cut at 100: existing stages survive and the timeline now follows the rooted leader',()=>{
  const seed=1731,at=100,edit=click(seed,at,16,0)
  const before=makeForm('tree',opts(seed,99,edit))
  const intact=makeForm('tree',{seed,growth:.99})
  assert.equal(fingerprint(before),fingerprint(intact))
  const early=makeForm('tree',opts(seed,112,edit)),middle=makeForm('tree',opts(seed,126,edit)),late=makeForm('tree',opts(seed,140,edit))
  assert.equal(early.stats.leaderTag,middle.stats.leaderTag)
  assert.equal(early.stats.leaderTag,late.stats.leaderTag)
  assert.equal(late.stats.phase,140)
  assert.ok(early.stats.leaderHeight<5&&middle.stats.leaderHeight>20&&late.stats.leaderHeight>62)
  assert.ok(late.stats.leaderBoughs>=6)
  assert.ok(late.stats.scarMaturity>.9)
  const future=makeForm('tree',opts(seed,192,edit))
  assert.equal(future.stats.phase,192)
  assert.equal(future.stats.evolutionEnd,152)
  assert.equal(future.stats.leaderMaturity,1)
  const settled=makeForm('tree',opts(seed,152,edit))
  assert.equal(fingerprint(future),fingerprint(settled),'the shape stops at the leader’s real recovery limit')
  assert.notEqual(fingerprint(late),fingerprint(settled),'the old 140 limit cannot truncate a developing stump')
  const w=growMatter('tree',opts(seed,140,edit)),grafted=w.base.children.find(a=>a.replacement)
  assert.ok(grafted.graft.collar>=1.3,'adult shoulder, not a toothpick joint')
  assert.ok(grafted.graft.collar>=grafted.base*.35)
  joined(late.object.children[0])
})
test('Three other basal cuts mature before the existing ceiling, with no hidden detached shell',()=>{
  const cases=[[25931,52,16,0],[10,74,16,0],[111,82,16,0]]
  for(const [seed,at,row,theta] of cases){
    const edit=click(seed,at,row,theta)
    const fresh=makeForm('tree',opts(seed,at,edit)),half=makeForm('tree',opts(seed,at+26,edit)),mature=makeForm('tree',opts(seed,at+52,edit))
    assert.equal(fresh.stats.replacements??0,0)
    assert.equal(half.stats.replacements,1)
    assert.equal(mature.stats.replacements,1)
    assert.equal(half.stats.leaderTag,mature.stats.leaderTag)
    assert.equal(mature.stats.leaderMaturity,1)
    assert.ok(mature.stats.leaderHeight>75&&mature.stats.leaderBoughs>=8)
    joined(mature.object.children[0])
    const faces=mature.object.children.reduce((acc,m)=>acc+m.geometry.index.count/3,0)
    assert.ok(faces<545000,'a replacement does not duplicate full tree render cost')
  }
})


function surfaceClick(seed,at,row,theta,tool='surface'){
  const options={seed,growth:at/100}
  const w=growMatter('tree',options),form=makeForm('tree',options),wood=form.object.children[0]
  const dirn=dir(theta),point=w.base.p[row]
  const ray=new Raycaster(point.clone().addScaledVector(dirn,32),dirn.clone().negate())
  const hit=ray.intersectObject(wood)[0]
  assert.ok(hit,'the reproduction hits an actual rendered triangle')
  const radius=new Box3().setFromObject(form.object,true).getSize(new Vector3()).length()*.5
  const event=hitEdit('tree',tool,hit,radius,at/100)
  assert.ok(event)
  return {event,w}
}

test('19218 dated surface cut through the basal trunk resumes the same mature shoot as a full-cut tool',()=>{
  const seed=19218,at=31,{event,w}=surfaceClick(seed,at,11,1.57)
  assert.equal(event.tool,undefined,'saved Tỉa mạch retains its historical tool field')
  assert.equal(event.bud,axisKey(w.base,11),'ray hit principal trunk wood, not a root or an organ')
  const explicit={...event,tool:'crosscut'}
  const previous=makeForm('tree',opts(seed,30,event)),fresh=makeForm('tree',opts(seed,31,event))
  assert.equal(fingerprint(previous),fingerprint(makeForm('tree',{seed,growth:.3})))
  assert.ok(fresh.object.children[0].geometry.boundingBox.max.y<12,'crown was actually removed')
  const early=makeForm('tree',opts(seed,40,event)),mature=makeForm('tree',opts(seed,140,event))
  assert.equal(mature.stats.replacements,1,'a real same-date severance should not stop at short coppice shoots')
  assert.equal(mature.stats.leaderTag,early.stats.leaderTag)
  assert.ok(mature.stats.leaderHeight>75&&mature.stats.leaderBoughs>=8)
  assert.equal(phaseName('tree',140,mature.stats),'Thân mới trưởng thành')
  assert.equal(mature.stats.editsApplied,1)
  assert.equal(fingerprint(mature),fingerprint(makeForm('tree',opts(seed,140,explicit))))
  assert.deepEqual(rootIDs(growMatter('tree',opts(seed,140,event))),rootIDs(growMatter('tree',opts(seed,at,event))))
  joined(mature.object.children[0])
})

test('Cuts under the last root seat leave a sealed remnant, never a rootless new tree',()=>{
  for(const [seed,at,row,theta,cut] of [[34281,15,5,1.57,5],[34281,15,7,.23,8],[19218,31,2,1.57,2],[1731,15,7,1.57,7]]){
    const {event,w}=surfaceClick(seed,at,row,theta)
    assert.equal(event.bud,axisKey(w.base,cut),'actual render hit below all surviving root seats')
    const fresh=makeForm('tree',opts(seed,at,event)),q=makeForm('tree',opts(seed,140,event))
    assert.equal(q.stats.crosscuts,1)
    assert.equal(q.stats.shoots,0)
    assert.equal(q.stats.replacements??0,0)
    assert.equal(q.stats.growthHaltedAt,at)
    assert.equal(q.stats.age,fresh.stats.age,'a severed piece cannot gain a century of age')
    assert.equal(rootIDs(growMatter('tree',opts(seed,140,event))).length,0)
    assert.ok(q.object.children[0].geometry.boundingBox.max.y<8)
    joined(q.object.children[0])
    assert.equal(fingerprint(makeForm('tree',opts(seed,at-1,event))),fingerprint(makeForm('tree',{seed,growth:(at-1)/100})))
  }
})

test('A dated trunk cut at old phase 140 is initially fresh, then can mature',()=>{
  const seed=19218,at=140,{event}=surfaceClick(seed,at,11,3.73),result=makeForm('tree',opts(seed,at,event))
  assert.equal(result.stats.crosscuts,1)
  assert.equal(result.stats.replacements??0,0)
  assert.equal(result.stats.shoots,0)
  assert.equal(phaseName('tree',140,result.stats),'Gốc còn dấu cắt')
  const later=makeForm('tree',opts(seed,192,event))
  assert.equal(later.stats.evolutionEnd,192)
  assert.equal(later.stats.leaderMaturity,1)
  assert.notEqual(fingerprint(result),fingerprint(later))
})

test('Pruning an ordinary branch cannot launch a replacement of its intact parent trunk',()=>{
  const seed=19218,at=95,growth=.95
  const original=makeForm('tree',{seed,growth}),w=growMatter('tree',{seed,growth})
  const wood=original.object.children[0],geo=wood.geometry,bough=w.base.children.find(b=>b.tag==='bough')
  const ids=new Set(Array.from({length:18},(_,i)=>axisKey(bough,16+i)))
  let hit
  for(let t=0;t<geo.index.count&&!hit;t+=3){
    const corners=[0,1,2].map(j=>geo.index.getX(t+j))
    if(!ids.has(geo.attributes.bud.getX(corners[0])))continue
    const [a,b,c]=corners.map(k=>new Vector3().fromBufferAttribute(geo.attributes.position,k))
    const n=b.clone().sub(a).cross(c.clone().sub(a)).normalize()
    const p=a.clone().add(b).add(c).multiplyScalar(1/3)
    hit=new Raycaster(p.clone().addScaledVector(n,.02),n.negate(),0,.03).intersectObject(wood)[0]
  }
  assert.ok(hit)
  const e=hitEdit('tree','surface',hit,100,growth)
  assert.ok(ids.has(e.bud),'ray hit an ordinary branch')
  const r=makeForm('tree',opts(seed,140,e)),mature=growMatter('tree',{seed,growth:1.4})
  assert.equal(r.stats.editsApplied,1)
  assert.equal(r.stats.crosscuts,0)
  assert.equal(r.stats.replacements??0,0)
  assert.ok(r.object.children[0].geometry.attributes.bud.array.includes(axisKey(mature.base,158)))
  assert.ok(!r.object.children[0].geometry.attributes.bud.array.includes(axisKey(bough,42)))
})

// Ray into a visible triangle close to the collar of a root, not a graph-only injection.
// The remaining short wood stub still has a root tag, but not its bed uptake path.
function severNearRoot(seed,at,edits,rank){
  const options={seed,growth:at/100,edits}
  const form=makeForm('tree',options),w=growMatter('tree',options)
  const root=w.base.children.filter(c=>c.tag==='root')[rank],wood=form.object.children[0]
  const geo=wood.geometry,attr=geo.attributes.bud,indices=new Set(attr.array)
  const earliest=Array.from({length:root.last},(_,i)=>i+1).find(i=>indices.has(axisKey(root,i)))
  assert.ok(earliest>1&&earliest<root.last-2)
  const bud=axisKey(root,earliest)
  for(let t=0;t<geo.index.count;t+=3){
    const ids=[0,1,2].map(i=>geo.index.getX(t+i))
    if(attr.getX(ids[0])!==bud)continue
    const [a,b,c]=ids.map(k=>new Vector3().fromBufferAttribute(geo.attributes.position,k))
    const n=b.clone().sub(a).cross(c.clone().sub(a)).normalize()
    const p=a.clone().add(b).add(c).multiplyScalar(1/3)
    const hit=new Raycaster(p.clone().addScaledVector(n,.024),n.negate(),0,.032).intersectObject(wood)[0]
    if(hit&&attr.getX(hit.face.a)===bud)return {root,event:hitEdit('tree','surface',hit,10,at/100),earliest}
  }
  assert.fail('no actual ray hit on the visible root')
}

test('Live root tissue, not the presence of root ids, supplies the replacement; the last root cut stops at that phase',()=>{
  const seed=19218,at=31,{event:pole}=surfaceClick(seed,at,11,1.57)
  const rootA=severNearRoot(seed,50,[pole],0)
  const earlier=[pole,rootA.event],rootB=severNearRoot(seed,61,earlier,1),edits=[...earlier,rootB.event]
  const a=(phase,events=edits)=>({seed,growth:phase/100,edits:events})
  const intactProgress=makeForm('tree',a(140,earlier))
  assert.equal(intactProgress.stats.replacements,1,'one remaining soil-connected root can sustain one real leader')
  assert.ok(intactProgress.stats.leaderHeight>75)
  const whileRooted=makeForm('tree',a(60))
  assert.equal(fingerprint(whileRooted),fingerprint(makeForm('tree',a(60,earlier))))
  const fresh=makeForm('tree',a(61)),frozen=makeForm('tree',a(140))
  assert.equal(frozen.stats.growthHaltedAt,61)
  assert.equal(fresh.stats.editsApplied,3)
  assert.equal(frozen.stats.editsApplied,3)
  assert.equal(frozen.stats.leaderTag,whileRooted.stats.leaderTag)
  assert.equal(frozen.stats.leaderInternodes,fresh.stats.leaderInternodes)
  assert.equal(frozen.stats.leaderHeight,fresh.stats.leaderHeight,'keep the wood formed by the time of loss, not a later growing stem')
  assert.equal(frozen.stats.leaderBoughs,fresh.stats.leaderBoughs)
  assert.ok(frozen.stats.leaderHeight<.8*intactProgress.stats.leaderHeight)
  const shape=growMatter('tree',a(140))
  const stumps=shape.base.children.filter(c=>c.tag==='root')
  assert.equal(stumps.length,2,'two retained stubs alone are not evidence of a living root bed')
  assert.deepEqual(stumps.map(r=>r.last),[rootA.earliest,rootB.earliest])
  assert.ok(!stumps.some(r=>r.children.length),'no severed root limbs were put back')
  joined(frozen.object.children[0])
  assert.equal(phaseName('tree',140,frozen.stats),'Mất rễ sống · ngừng lớn')
  const repeat=makeForm('tree',a(140))
  assert.equal(fingerprint(repeat),fingerprint(frozen))
})

test('Seed 34281 at phase 15: a slightly higher cut leaves small connected juvenile roots and they can support a new stem',()=>{
  const seed=34281,at=15,{event,w}=surfaceClick(seed,at,9,3.73)
  assert.equal(event.bud,axisKey(w.base,9))
  const fresh=growMatter('tree',opts(seed,at,event)),late=growMatter('tree',opts(seed,140,event))
  assert.equal(fresh.base.children.filter(a=>a.tag==='root').length,2)
  assert.deepEqual(rootIDs(late),rootIDs(fresh),'do not create uninjured-future root lineages')
  const grown=makeForm('tree',opts(seed,140,event))
  assert.equal(grown.stats.growthHaltedAt,undefined)
  assert.equal(grown.stats.replacements,1)
  assert.ok(grown.stats.leaderHeight>75&&grown.stats.leaderBoughs>=8)
  joined(grown.object.children[0])
})
