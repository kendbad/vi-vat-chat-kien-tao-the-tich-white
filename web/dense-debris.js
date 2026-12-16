// Detached Bích Tuyền tissue only. The source is the actual closed, organic
// mesh at the edit stamp; the fused rock/lichen envelope is never copied.
import * as T from './vendor/three.module.js';

function parts(result){
  const map=new Map();
  for(const section of result.object.userData.denseEmptyParts??[])map.set(section.key,section);
  for(const mesh of result.object.children){
    for(const section of mesh.userData.denseParts??[])map.set(section.key,{mesh,...section});
  }
  return map;
}
const edgeId=(a,b,n)=>Math.min(a,b)*n+Math.max(a,b);
const cornerKey=(p,i)=>p[3*i]+','+p[3*i+1]+','+p[3*i+2];
function faceKey(idx,i,p){
  const a=cornerKey(p,idx[i]),b=cornerKey(p,idx[i+1]),c=cornerKey(p,idx[i+2]);
  return [a,b,c].sort().join('/');
}
function remainder(pre,post){
  const g=pre.mesh.geometry,idx=g.index.array,p=g.attributes.position.array;
  const out=[],alive=new Map(),hasSkin=post?.to>post?.from;
  if(hasSkin){
    const h=post.mesh.geometry,hi=h.index.array,hp=h.attributes.position.array;
    for(let i=post.from;i<post.to;i+=3){
      const k=faceKey(hi,i,hp);
      alive.set(k,(alive.get(k)??0)+1);
    }
  }
  let shared=0;
  for(let i=pre.from;i<pre.to;i+=3){
    const k=hasSkin?faceKey(idx,i,p):null,left=alive.get(k)??0;
    if(left){alive.set(k,left-1);shared++;}
    else out.push([idx[i],idx[i+1],idx[i+2]]);
  }
  // No shared skin at all on a surviving part can mean a shifted pose,
  // not a severed organ. Reject rather than manufacture a whole clone.
  return hasSkin&&!shared?[]:out;
}
function split(faces,n){
  const joins=new Map(),graph=faces.map(()=>[]);
  for(let f=0;f<faces.length;f++){
    const ring=faces[f];
    for(let j=0;j<3;j++){
      const k=edgeId(ring[j],ring[(j+1)%3],n),old=joins.get(k);
      if(old===undefined)joins.set(k,f);
      else {graph[f].push(old);graph[old].push(f);}
    }
  }
  const seen=new Uint8Array(faces.length),bodies=[];
  for(let i=0;i<faces.length;i++){
    if(seen[i])continue;
    const queue=[i],body=[];
    seen[i]=1;
    for(let j=0;j<queue.length;j++){
      const f=queue[j];body.push(faces[f]);
      for(const side of graph[f])if(!seen[side]){seen[side]=1;queue.push(side);}
    }
    bodies.push(body);
  }
  return bodies;
}
function caps(indices,xyz){
  const used=new Map(),n=xyz.length/3;
  for(let i=0;i<indices.length;i+=3)for(let j=0;j<3;j++){
    const a=indices[i+j],b=indices[i+(j+1)%3],key=edgeId(a,b,n);
    if(!used.has(key))used.set(key,[a,b]);
    else{
      const old=used.get(key);
      if(!old||old[0]!==b||old[1]!==a)return false;
      used.set(key,null);
    }
  }
  // Reverse each exposed half-edge to make the cap watertight. Malformed
  // boundaries do not get patched with fake sheets.
  const walks=new Map(),entered=new Set();
  for(const e of used.values())if(e){
    const [a,b]=e;
    if(walks.has(b)||entered.has(a))return false;
    walks.set(b,a);entered.add(a);
  }
  while(walks.size){
    const start=walks.keys().next().value,path=[];
    let a=start;
    do{
      if(!walks.has(a))return false;
      path.push(a);
      const next=walks.get(a);walks.delete(a);a=next;
    }while(a!==start);
    if(path.length<3)return false;
    const normal=new T.Vector3(),u=new T.Vector3(),v=new T.Vector3();
    for(let j=0;j<path.length;j++){
      u.fromArray(xyz,3*path[j]);v.fromArray(xyz,3*path[(j+1)%path.length]);
      normal.add(u.cross(v));
    }
    const axis=[Math.abs(normal.x),Math.abs(normal.y),Math.abs(normal.z)];
    const drop=axis.indexOf(Math.max(...axis));
    if(axis[drop]<1e-11)return false;
    const flat=path.map(i=>new T.Vector2(xyz[i*3+(drop+1)%3],xyz[i*3+(drop+2)%3]));
    const ears=T.ShapeUtils.triangulateShape(flat,[]);
    if(ears.length!==path.length-2)return false;
    // Earcut emits positive planar winding; retain the wound loop winding.
    for(const face of ears){
      const [a,b,c]=face.map(k=>path[k]);
      if(normal.getComponent(drop)>0)indices.push(a,b,c);
      else indices.push(a,c,b);
    }
  }
  return true;
}

function trimmed(pre,faces){
  const g=pre.mesh.geometry,source=g.attributes,positions=source.position.array;
  const old=faces.flat(),skinIndices=old.length;
  if(!caps(old,positions))return null;
  const remap=new Map(),indices=old.map(i=>{
    if(!remap.has(i))remap.set(i,remap.size);
    return remap.get(i);
  });
  const attributes={};
  for(const [k,a] of Object.entries(source)){
    if(k==='normal')continue;
    const array=new Float32Array(remap.size*a.itemSize);
    for(const [i,j] of remap)for(let c=0;c<a.itemSize;c++)array[j*a.itemSize+c]=a.array[i*a.itemSize+c];
    attributes[k]={array,size:a.itemSize};
  }
  const pos=attributes.position.array,low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<pos.length;i++) {
    const c=i%3;low[c]=Math.min(low[c],pos[i]);high[c]=Math.max(high[c],pos[i]);
  }
  const anchor=low.map((x,k)=>(x+high[k])*.5);
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),o=new T.Vector3(...anchor);
  let volume=0;
  for(let i=0;i<indices.length;i+=3){
    a.fromArray(pos,indices[i]*3).sub(o);b.fromArray(pos,indices[i+1]*3).sub(o);c.fromArray(pos,indices[i+2]*3).sub(o);
    volume+=a.dot(b.cross(c))/6;
  }
  if(!(volume>1e-9))return null;
  return {partsKey:pre.key,attributes,indices,anchor,low,high,volume,skinIndices,
    surface:pre.mesh.material.userData.surface,roughness:pre.mesh.material.roughness};
}

/** Select one real coherent piece from this one operation. Organ IDs
    disambiguate surviving anatomy; exact original triangles supply the skin. */
export function extractDenseDebris(before,after,event){
  const incoming=parts(before),current=parts(after);
  let candidate=null,eligible=0,ambiguous=0;
  for(const pre of incoming.values()){
    if(pre.to===pre.from)continue;
    const aft=current.get(pre.key),[x,y,z]=pre.root;
    if(aft){
      if(!aft.hits.includes(event.order))continue;
      if(aft.root.some((v,i)=>v!==pre.root[i])){ambiguous++;continue;}
    }else{
      const supportLost=before.sample(x,y,z).solid&&!after.sample(x,y,z).solid;
      const rootCut=(x-event.x)**2+(y-event.y)**2+(z-event.z)**2<=event.r**2;
      if(!supportLost&&!rootCut){ambiguous++;continue;}
    }
    const faces=remainder(pre,aft);
    for(const component of split(faces,pre.mesh.geometry.attributes.position.count)){
      const piece=trimmed(pre,component);
      if(!piece){ambiguous++;continue;}
      eligible++;
      if(!candidate||piece.volume>candidate.volume)candidate=piece;
    }
  }
  return {piece:candidate,eligible,ambiguous};
}

// Unlike a sphere (which can intersect several bodies), a selected cut
// can release only the one named closed organ. Seal/copy no neighbouring
// or substrate triangles; reject instead of inventing an uncertain piece.
export function extractDenseOrgan(before,event){
  const pre=parts(before).get(event.organ);
  if(!pre?.mesh||pre.to<=pre.from)return null;
  const g=pre.mesh.geometry,index=g.index.array,position=g.attributes.position.array;
  const hit=new T.Vector3(event.x,event.y,event.z),closest=new T.Vector3(),triangle=new T.Triangle();
  const faces=[];let onSkin=false;
  for(let i=pre.from;i<pre.to;i+=3){
    const a=index[i],b=index[i+1],c=index[i+2];
    faces.push([a,b,c]);
    if(!onSkin){
      triangle.a.fromArray(position,a*3);triangle.b.fromArray(position,b*3);triangle.c.fromArray(position,c*3);
      // Ray picks are continuous; model coordinates survive Float32 wire
      // transfer. Sub-millimetre tolerance does not select a nearby body.
      onSkin=triangle.closestPointToPoint(hit,closest).distanceToSquared(hit)<=9e-8;
    }
  }
  if(!onSkin||split(faces,g.attributes.position.count).length!==1)return null;
  const piece=trimmed(pre,faces);
  return piece&&piece.indices.length===piece.skinIndices?{...piece,sourceRoot:pre.root}:null;
}

export function instantiateDenseDebris(data,dress){
  const g=new T.BufferGeometry();
  for(const [k,{array,size}] of Object.entries(data.attributes))
    g.setAttribute(k,new T.BufferAttribute(array.slice(),size));
  g.setIndex(data.indices.slice());
  g.computeVertexNormals();g.computeBoundingSphere();
  const m=new T.MeshStandardMaterial({vertexColors:true,roughness:data.roughness});
  m.userData.surface=data.surface;dress(m);
  const body=new T.Mesh(g,m),object=new T.Group();
  body.castShadow=body.receiveShadow=true;body.name='Mô cây đã tách';
  object.name='Bích Tuyền · Mảnh cây rời';object.add(body);
  return object;
}
