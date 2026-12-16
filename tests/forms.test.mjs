import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {makeForm} from '../web/forms.js'
import {growMatter} from '../web/living-growth.js'

// Verify the actual welded triplets. A surface that merely overlaps two
// open branches fails this test. Geometric self-intersection is a separate issue.
function verify(body,part){
  const geom=body.geometry,p=geom.attributes.position.array,f=geom.index.array
  const n=p.length/3,corners=new Float64Array(f.length)
  const edge=(a,b)=>a<b?2*(a*n+b):2*(b*n+a)+1
  assert.ok(f.length && f.length%6===0)
  for(const [name,a] of Object.entries(geom.attributes)){
    assert.equal(a.count,n,name)
    assert.ok(a.array.every(Number.isFinite),name)
  }
  assert.ok(geom.attributes.density.array.every(x=>x>=0&&x<=1))
  // The first shell must be a single graph, from roots through the crown.
  const links=new Uint32Array(n)
  for(let i=0;i<n;i++)links[i]=i
  const find=i=>{while(links[i]!==i){links[i]=links[links[i]];i=links[i]}return i}
  let components=n
  const merge=(a,b)=>{const x=find(a),y=find(b);if(x!==y){links[x]=y;components--}}
  let minArea=Infinity
  for(let i=0;i<f.length;i+=3){
    const a=f[i],b=f[i+1],c=f[i+2]
    merge(a,b);merge(b,c)
    corners[i]=edge(a,b);corners[i+1]=edge(b,c);corners[i+2]=edge(c,a)
    const x=p[a*3]-p[c*3],y=p[a*3+1]-p[c*3+1],z=p[a*3+2]-p[c*3+2]
    const u=p[b*3]-p[c*3],v=p[b*3+1]-p[c*3+1],w=p[b*3+2]-p[c*3+2]
    const sqArea4=(y*w-v*z)**2+(z*u-w*x)**2+(x*v-u*y)**2
    minArea=Math.min(minArea,sqArea4)
  }
  assert.ok(minArea>0&&isFinite(minArea),'nonzero finite area')
  corners.sort()
  for(let i=0;i<f.length;i+=2){
    if(corners[i]%2!==0||corners[i]+1!==corners[i+1]||corners[i]===corners[i+2])
      assert.fail(body.name+': non-paired oriented edge at '+i)
  }
  if(!part)assert.equal(components,1,'vascular surface is a single connected shell')
  else assert.equal(2*components,n-f.length/6,'each organ is a connected spherical shell')
  return n-f.length/6
}
function fingerprint(r){
  const h=createHash('sha256')
  for(const mesh of r.object.children){
    h.update(mesh.geometry.attributes.position.array)
    h.update(mesh.geometry.attributes.density.array)
    h.update(mesh.geometry.index.array)
  }
  return h.digest('hex')
}
function countSinks(a){
  return a.organs.length+a.children.reduce((n,ch)=>n+countSinks(ch),0)
}
for(const id of ['tree','plant','fantasy']){
  const seed=1731,growth=.95,opts={seed,growth}
  test(id+' • orientable sealed growth surfaces, three unrelated seeds',()=>{
    for(const [seed,growth] of [[1731,.95],[922,.15],[84903,.65]]){
      const r=makeForm(id,{seed,growth})
      const [core,...organs]=r.object.children.map(verify)
      assert.equal(core,2,'closed vascular shell, intact wood')
      assert.equal(organs.reduce((a,b)=>a+b,0),r.stats.organs*2,'one sealed shell per lamina')
      assert.ok(r.stats.volume>r.stats.core && r.stats.core>0)
      assert.ok(r.structure.children[0].geometry.attributes.position.count>0)
    }
  })
  test(id+' • deterministic growth, climate, nonuniform seed variation',()=>{
    const sample=(seed,growth)=>makeForm(id,{seed,growth})
    const r=sample(seed,.27)
    assert.equal(fingerprint(r),fingerprint(sample(seed,.27)))
    assert.notEqual(fingerprint(r),fingerprint(sample(seed+1,.27)))
    const young=growMatter(id,{seed,growth:.15}).base
    const mature=growMatter(id,opts).base
    assert.ok(mature.last>young.last && countSinks(mature)>countSinks(young))
    const dry=growMatter(id,{...opts,moisture:0}).base
    const wet=growMatter(id,{...opts,moisture:1}).base
    assert.ok(countSinks(wet)>countSinks(dry),'moisture changes number of recruited organs')
  })
  test(id+' • clipped graph, connected tissue, probe remains valid after transfer',()=>{
    const w=growMatter(id,opts),a=w.base,at=t=>a.p[Math.round(t*a.last)]
    const r=makeForm(id,opts)
    const pruned=makeForm(id,{...opts,edits:[{...at(.61),r:w.unit}]})
    assert.equal(pruned.stats.cuts,1)
    assert.ok(r.stats.volume>pruned.stats.volume)
    assert.ok(r.stats.organs>pruned.stats.organs)
    const [core,...organs]=pruned.object.children.map(verify)
    assert.equal(core,2)
    assert.equal(organs.reduce((a,b)=>a+b,0),pruned.stats.organs*2)
    const arrays=r.object.children.flatMap(m=>[m.geometry.index,...Object.values(m.geometry.attributes)].map(a=>a.array.buffer))
    structuredClone(arrays,{transfer:arrays})
    assert.equal(arrays[0].byteLength,0)
    assert.equal(r.sample(0,0,0).solid,true)
    assert.equal(pruned.sample(0,0,0).solid,true)
    assert.equal(r.sample(...at(.84).toArray()).solid,true)
    assert.equal(pruned.sample(...at(.84).toArray()).solid,false)
    assert.equal(r.sample(9000,0,0).solid,false)
    if(id==='tree')assert.equal(r.sample(...a.p[36].toArray()).solid,true,'intact trunk')
  })
}

for(const id of ['tree','plant','fantasy']){
  const opts={seed:1731,growth:.95}
  test(id+' • a picked blade retains its key; no accidental stem removal',()=>{
    const r=makeForm(id,opts)
    const blade=r.object.children[1].geometry.getAttribute('bud')
    const bud=blade.getX(Math.floor(blade.count*.44))
    const q=makeForm(id,{...opts,edits:[{x:0,y:0,z:0,r:.1,bud}]})
    assert.equal(q.stats.cuts,1)
    assert.equal(q.stats.organs,r.stats.organs-1)
    assert.equal(q.stats.forks,r.stats.forks)
    assert.equal(q.object.children[1].geometry.attributes.bud.array.includes(bud),false)
    assert.ok(q.sample(0,0,0).solid)
  })
}
