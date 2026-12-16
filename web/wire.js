// Binary hand-off for a single procedurally generated specimen.
// Geometry stays typed rather than passing through JSON-encoded arrays.
import * as T from './vendor/three.module.js';
import * as fields from './fields.js';
import * as forms from './forms.js';
import * as dense from './dense.js';
export function pack(result){
  const transfers=new Set(),geometries=new Map(),materials=new Map();
  function attribute(a){
    if(!a)return null;
    if(a.isInterleavedBufferAttribute)throw Error('Dữ liệu xen kẽ cần bộ chuyển đổi riêng.');
    transfers.add(a.array.buffer);
    return {array:a.array,size:a.itemSize,normalized:a.normalized};
  }
  function geometry(g){
    if(!g)return null;
    if(!geometries.has(g)){
      const attrs=Object.entries(g.attributes).map(([k,a])=>[k,attribute(a)]);
      geometries.set(g,{attrs,index:attribute(g.index),groups:g.groups,range:g.drawRange});
    }
    return geometries.get(g);
  }
  function material(m){
    if(!m)return null;
    if(Array.isArray(m))return m.map(material);
    if(!materials.has(m)){
      if(Object.values(m).some(v=>v?.isTexture))throw Error('Giữ kết cấu vật liệu trên luồng chính.');
      const colors=Object.entries(m).filter(([,v])=>v?.isColor).map(([k,v])=>[k,v.toArray()]);
      materials.set(m,{json:m.toJSON(),colors});
    }
    return materials.get(m);
  }
  function encode(node){
    if(!node)return null;
    if(node.matrixAutoUpdate)node.updateMatrix();
    return {
      type:node.isInstancedMesh?'InstancedMesh':node.type,name:node.name,
      data:node.userData,order:node.renderOrder,visible:node.visible,
      matrix:node.matrix.toArray(),geometry:geometry(node.geometry),
      material:material(node.material),children:node.children.map(encode),
      count:node.count,instances:attribute(node.instanceMatrix),colors:attribute(node.instanceColor)
    };
  }
  const eco=result.ecology,ground=result.fragmentGround;
  if(ground?.length)transfers.add(ground.buffer);
  const payload={
    object:encode(result.object),structure:encode(result.structure),
    ...(ground?.length?{fragmentGround:ground}:{}),
    ...(result.detached?.length?{detached:result.detached.map(({key,at,editIndex,anchor,object})=>
      ({key,at,editIndex,anchor,object:encode(object)}))}:{}),
    ...(result.detachedOmitted>0?{detachedOmitted:result.detachedOmitted}:{}),
    ...(result.detachedIssues?.length?{detachedUnavailable:result.detachedIssues.length}:{}),
    stats:result.stats||{},profile:result.profile,
    ecology:eco?{species:eco.species,layers:eco.layers,triangles:eco.triangles,mantleVertices:eco.mantleVertices,pores:eco.pores,occupied:eco.occupied,sources:eco.sources,count:eco.roots?.length||0}:null
  };
  return {payload,transfers:[...transfers]};
}

export function unpack(payload){
  const geometries=new Map(),materials=new Map(),loader=new T.MaterialLoader();
  function attribute(a){return new T.BufferAttribute(a.array,a.size,a.normalized);}
  function geometry(q){
    if(!q)return null;
    if(!geometries.has(q)){
      const g=new T.BufferGeometry();
      for(const [k,a] of q.attrs)g.setAttribute(k,attribute(a));
      if(q.index)g.setIndex(attribute(q.index));
      g.groups=q.groups;g.drawRange=q.range;
      geometries.set(q,g);
    }
    return geometries.get(q);
  }
  function material(q){
    if(!q)return null;
    if(Array.isArray(q))return q.map(material);
    if(!materials.has(q)){
      const m=loader.parse(q.json);
      for(const [k,arr] of q.colors)m[k].fromArray(arr);
      if(m.userData.lithic)fields.attachMineralogy?.(m);
      dense.attachSurfaceMaterial?.(m);
      materials.set(q,m);
    }
    return materials.get(q);
  }
  function decode(n){
    if(!n)return null;
    const g=geometry(n.geometry),m=material(n.material);
    let o;
    switch(n.type){
      case 'Mesh':o=new T.Mesh(g,m);break;
      case 'LineSegments':o=new T.LineSegments(g,m);break;
      case 'Line':o=new T.Line(g,m);break;
      case 'LineLoop':o=new T.LineLoop(g,m);break;
      case 'Points':o=new T.Points(g,m);break;
      case 'InstancedMesh':
        o=new T.InstancedMesh(g,m,n.count);
        o.instanceMatrix.array.set(n.instances.array);
        if(n.colors)o.instanceColor=new T.InstancedBufferAttribute(n.colors.array,3);
        break;
      case 'Object3D':case 'Group':o=new T.Group();break;
      default:throw Error('Dạng hiển thị chưa hỗ trợ: '+n.type);
    }
    if(o.geometry?.hasAttribute("fibre"))forms.dressLiving?.(o);
    o.name=n.name;o.userData=n.data;o.renderOrder=n.order;o.visible=n.visible;
    o.matrix.fromArray(n.matrix);o.matrix.decompose(o.position,o.quaternion,o.scale);
    for(const child of n.children)o.add(decode(child));
    return o;
  }
  return {...payload,object:decode(payload.object),structure:decode(payload.structure),
    ...(payload.detached?{detached:payload.detached.map(p=>({...p,object:decode(p.object)}))}:{})};
}

