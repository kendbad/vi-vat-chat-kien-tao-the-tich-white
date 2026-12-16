import test from 'node:test'
import assert from 'node:assert/strict'
import {Raycaster,Vector3,Box3} from '../web/vendor/three.module.js'
import {makeForm} from '../web/forms.js'
import {growMatter,organKey,axisKey,dir} from '../web/living-growth.js'
import {hitEdit} from '../web/edits.js'

const opts=(seed,t,edits=[])=>({seed,growth:t/100,edits})
const view=(id,seed,t,edits=[])=>makeForm(id,opts(seed,t,edits))
const graph=(id,seed,t,edits=[])=>growMatter(id,opts(seed,t,edits))
const organKeys=r=>new Set(r.object.children.slice(1).flatMap(m=>Array.from(m.geometry.attributes.bud.array)))
function locate(id,at,model,a,type){
  const o=a.organs.find(o=>o.type===type&&o.i===a.last)
  assert.ok(o)
  const bud=organKey(a,o)
  const radius=new Box3().setFromObject(model.object).getSize(new Vector3()).length()*.5
  for(const mesh of model.object.children.slice(1)){
    const g=mesh.geometry,p=g.attributes.position,k=g.attributes.bud,ix=g.index.array
    for(let i=0;i<ix.length;i+=3){
      if(k.getX(ix[i])!==bud||k.getX(ix[i+1])!==bud||k.getX(ix[i+2])!==bud)continue
      const a=new Vector3().fromBufferAttribute(p,ix[i]),b=new Vector3().fromBufferAttribute(p,ix[i+1]),c=new Vector3().fromBufferAttribute(p,ix[i+2])
      const mid=a.clone().add(b).add(c).divideScalar(3),n=b.sub(a).cross(c.sub(a)).normalize(),d=id==='plant'?.001:.005
      if(!n.lengthSq())continue
      const ray=new Raycaster(mid.addScaledVector(n,d),n.clone().negate())
      const e=hitEdit(id,'surface',ray.intersectObject(mesh)[0],radius,at/100)
      if(e?.bud===bud)return e
    }
  }
  assert.fail('Rendered organ was not picked')
}
for(const [id,type,stat] of [['plant','bloom','renewalBlooms'],['fantasy','fin','renewalFins']])
  test(id+' makes a genuinely different supported replacement, not the clipped organ',()=>{
    const seed=1731,at=id==='plant'?122:100,source=view(id,seed,at),w=graph(id,seed,at),e=locate(id,at,source,w.base,type)
    const now=view(id,seed,at,[e]),later=view(id,seed,at+14,[e]),end=view(id,seed,now.stats.evolutionEnd,[e])
    const dormant=view(id,seed,at+3,[e]),afterEnd=view(id,seed,now.stats.evolutionEnd+10,[e])
    assert.equal(now.stats.editsApplied,1)
    assert.ok(now.stats.evolutionEnd>at+16)
    assert.equal(now.stats[stat]??0,0);assert.equal(dormant.stats[stat]??0,0)
    assert.equal(end.stats[stat],1)
    assert.ok(!organKeys(now).has(e.bud)&&!organKeys(later).has(e.bud)&&!organKeys(end).has(e.bud))
    assert.ok(organKeys(view(id,seed,at-1,[e])).has(e.bud))
    assert.ok([...organKeys(end)].some(k=>!organKeys(source).has(k)))
    assert.notEqual(end.stats.volume,later.stats.volume)
    assert.equal(end.stats.volume,afterEnd.stats.volume)
    assert.equal(end.stats.evolutionEnd,afterEnd.stats.evolutionEnd)
    assert.equal(end.stats.pendingMorphology,false)
    assert.equal(view(id,seed,end.stats.evolutionEnd,[e,e]).stats[stat],1)
  })
