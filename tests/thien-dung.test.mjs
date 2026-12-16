import test from 'node:test'
import assert from 'node:assert/strict'
import {makeForm} from '../web/forms.js'
import {growMatter,dir} from '../web/living-growth.js'
import {Raycaster,Vector3} from '../web/vendor/three.module.js'
import {Archive} from '../web/archive.js'

const compare=(a,b)=>assert.deepEqual(a.object.children.map(n=>n.geometry.attributes.position.array),
  b.object.children.map(n=>n.geometry.attributes.position.array))

test('Thiên Dung: no drilled wood in natural trunk at previous lumen across seeds and maturity',()=>{
  for(const [seed,growth] of [[1731,.95],[922,.15],[208504,.42],[50971621,.74],[881087649,1],[4793567,.38]]){
    const w=growMatter('tree',{seed,growth}),q=makeForm('tree',{seed,growth})
    assert.equal(q.stats.hollows,0)
    const root=q.object.children[0].geometry
    assert.equal(root.attributes.position.count-root.index.count/6,2)
    const {p}=w.base
    for(const i of [1,6,17,26,32,36,43,48].filter(i=>i+2<w.base.last)){
      assert.ok(q.sample(...p[i].toArray()).solid,`seed ${seed} age ${growth} tissue at internode ${i}`)
      const oblique=p[i].clone().addScaledVector(dir(1.2),w.base.r[i]*-.3)
      assert.ok(q.sample(...oblique.toArray()).solid)
    }
    assert.ok(!q.sample(0,-15,0).solid,'air remains outside the wood')
  }
})
test('Legacy Thiên Dung archive: blind cavity is persisted and undone exactly',()=>{
  let persisted=JSON.stringify({id:'tree',variants:{tree:{seed:1731,growth:.95,edits:[]}}})
  const storage={getItem:()=>persisted,setItem:(_k,data)=>{persisted=data}}
  const book=new Archive(storage)
  const q=makeForm('tree',book.current),root=q.object.children[0],out=dir(.21)
  const p=growMatter('tree',book.current).base.p[36]
  const ray=new Raycaster(p.clone().addScaledVector(out,20),out.clone().negate())
  const before=ray.intersectObject(root)[0]
  assert.ok(before)
  const edit={...before.point,r:3.65,tool:'matter',bud:root.geometry.attributes.bud.getX(before.face.a)}
  const near=before.point.clone().addScaledVector(out,-.45)
  const deeper=before.point.clone().addScaledVector(out,-1.45)
  for(const v of [near,deeper,p])assert.ok(q.sample(...v.toArray()).solid)
  book.commit('tree',{...book.current,edits:[edit]},'edit')
  const carved=makeForm('tree',book.current),h=ray.intersectObject(carved.object.children[0])[0]
  assert.equal(carved.stats.hollows,1)
  assert.equal(carved.stats.forks,q.stats.forks)
  assert.ok(carved.stats.core<q.stats.core)
  assert.ok(h.distance>before.distance+1.45)
  const g=carved.object.children[0].geometry
  assert.equal(g.attributes.position.count-g.index.count/6,2)
  assert.ok(!carved.sample(...near.toArray()).solid)
  assert.ok(!carved.sample(...deeper.toArray()).solid)
  assert.ok(carved.sample(...p.toArray()).solid,'rear and central wood not drilled through')
  const reloaded=new Archive(storage)
  compare(carved,makeForm('tree',reloaded.current))
  const aged=makeForm('tree',{...reloaded.current,growth:.68})
  assert.equal(aged.stats.hollows,1)
  reloaded.commit('tree',reloaded.undo,'undo')
  const restored=makeForm('tree',reloaded.current)
  assert.equal(restored.stats.hollows,0)
  assert.ok(restored.sample(...near.toArray()).solid)
  assert.equal(ray.intersectObject(restored.object.children[0])[0].distance,before.distance)
  compare(q,restored)
})
test('Thiên Dung: sampled petiole junctions enter wood, sealed leaf topology and bounded draw geometry',()=>{
  const q=makeForm('tree',{seed:1731,growth:.95}),m=q.object.children[1],g=m.geometry
  const p=g.attributes.position,f=g.attributes.fibre,v=new Vector3(),stems=[]
  for(let i=0;i<p.count;i++)if(f.getY(i)<-.179)stems.push(i)
  assert.equal(stems.length,q.stats.leaf)
  const bud=g.attributes.bud.getX(stems[0])
  const ignored=makeForm('tree',{seed:1731,growth:.95,edits:[{x:0,y:0,z:0,r:3.65,bud,tool:'matter'}]})
  assert.equal(ignored.stats.cuts,0,'the dedicated wood tool cannot silently prune foliage')
  compare(q,ignored)
  let paired=0
  const owner=g.attributes.bud
  for(let i=stems[0];i<owner.count&&owner.getX(i)===bud;i++)
    for(let j=i+1;j<owner.count&&owner.getX(j)===bud;j++)
      if(f.getX(i)===0&&f.getX(j)===0&&f.getY(i)>.15&&f.getY(i)<.89&&f.getY(i)===f.getY(j)){
        const distance=v.fromBufferAttribute(p,i).distanceTo(new Vector3().fromBufferAttribute(p,j))
        assert.ok(distance>1e-5 && distance<.042,'blade has thin nonzero tissue thickness')
        paired++
      }
  assert.ok(paired>0)
  const n=48
  let miss=0
  for(let i=0;i<n;i++){
    const k=stems[Math.floor((i+.5)*stems.length/n)]
    v.fromBufferAttribute(p,k)
    if(q.sample(...v.toArray()).material!=='Lõi gỗ · vỏ già')miss++
  }
  assert.equal(miss,0,'visible foliage should emerge from its supporting branch')
  const faces=q.object.children.reduce((sum,b)=>sum+b.geometry.index.count/3,0)
  assert.ok(faces<545000,'bound triangle cost for default mature specimen')
})

