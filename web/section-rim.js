// Common, oriented cap for cut wood as well as thin folded leaf margins.
import * as T from './vendor/three.module.js'
function reinsertRimVertices(faces,count){
  // Earcut can omit collinear projected vertices. Still share *every*
  // seam vertex with the original 3D shell, subdividing the cap triangle
  // that owns the corresponding boundary chord.
  const used=new Set(faces.flat())
  for(let i=0;i<count;i++){
    if(!used.has(i))continue
    const arc=[i]
    let j=(i+1)%count
    while(j!==i&&!used.has(j)){arc.push(j);j=(j+1)%count}
    if(arc.length===1||j===i)continue
    arc.push(j)
    let owner=-1,slot=-1
    for(const [n,tri] of faces.entries())for(let e=0;e<3;e++){
      const u=tri[e],v=tri[(e+1)%3]
      if(!((u===i&&v===j)||(u===j&&v===i)))continue
      if(owner!==-1)return false
      owner=n;slot=e
    }
    if(owner===-1)return false
    const old=faces[owner],tip=old[(slot+2)%3]
    if(old[slot]!==i)arc.reverse()
    faces.splice(owner,1,...arc.slice(1).map((v,k)=>[arc[k],v,tip]))
  }
  return faces.length===count-2
}
export function sewCut(s){
  // Follow oriented half edges around each live triangle fan. Two exposed
  // rims may meet an original vertex at a graft; walking by vertex alone
  // would arbitrarily swap the loops.
  const L=s.triangles.length,edges=new Map(),opposite=new Int32Array(L)
  opposite.fill(-1)
  const next=i=>i-i%3+(i+1)%3
  for(let i=0;i<L;i++){
    const u=s.triangles[i],v=s.triangles[next(i)]
    if(u===v)return false
    const k=Math.min(u,v)+':'+Math.max(u,v),j=edges.get(k)
    if(j===undefined)edges.set(k,i)
    else if(opposite[j]!==-1||s.triangles[j]!==v||s.triangles[next(j)]!==u)return false
    else {opposite[j]=i;opposite[i]=j}
  }
  const border=new Set()
  for(let i=0;i<L;i++)if(opposite[i]===-1)border.add(i)
  const get=i=>new T.Vector3().fromArray(s.pos,3*i)
  while(border.size){
    const start=border.values().next().value,loop=[]
    let i=start
    while(border.has(i)){
      loop.push(s.triangles[i]);border.delete(i)
      i=next(i)
      let turns=0
      while(opposite[i]!==-1){
        i=next(opposite[i])
        if(++turns>L)return false
      }
      if(i===start)break
    }
    if(i!==start||loop.length<3)return false
    const origin=get(loop[0]),p=loop.map(j=>get(j).sub(origin)),n=new T.Vector3()
    for(let j=0;j<p.length;j++)n.add(p[j].clone().cross(p[(j+1)%p.length]))
    const d=[Math.abs(n.x),Math.abs(n.y),Math.abs(n.z)],omit=d.indexOf(Math.max(...d))
    const outline=p.map(v=>new T.Vector2(omit===0?v.y:v.x,omit===2?v.y:v.z))
    const tris=n.lengthSq()>1e-24?T.ShapeUtils.triangulateShape(outline,[]):[]
    if(tris.length===loop.length-2||reinsertRimVertices(tris,loop.length)){
      const normal=new T.Vector3()
      for(const [a,b,c] of tris)normal.add(p[b].clone().sub(p[a]).cross(p[c].clone().sub(p[a])))
      const flip=normal.dot(n)>0
      for(const [a,b,c] of tris){
        s.triangles.push(loop[a],loop[flip?c:b],loop[flip?b:c]);s.cutCount+=3
      }
    }else{
      // A welded collar can expose a non-planar ring. Cap its real 3D
      // boundary with radial tissue strips rather than dropping the cut
      // because no one projection can tessellate it.
      const center=p.reduce((sum,v)=>sum.add(v),new T.Vector3()).multiplyScalar(1/p.length).add(origin)
      const k=s.density.length,j=loop[0]
      s.pos.push(center.x,center.y,center.z)
      s.rgb.push(...s.rgb.slice(j*3,j*3+3));s.fibre.push(0,0,-8);s.density.push(s.density[j]);s.buds.push(s.buds[j])
      for(let x=0;x<loop.length;x++){
        const a=loop[x],b=loop[(x+1)%loop.length]
        if(get(a).sub(center).cross(get(b).sub(center)).lengthSq()<1e-26)return false
        s.triangles.push(k,b,a);s.cutCount+=3
      }
    }
  }
  return true
}
