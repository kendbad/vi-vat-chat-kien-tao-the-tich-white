import * as THREE from './vendor/three.module.js'

function quantize(geo,key,Constructor,scale,lo){
  const a=geo.attributes[key], packed=new Constructor(a.array.length)
  for(let i=0;i<packed.length;i++)packed[i]=Math.round(Math.max(lo,Math.min(1,a.array[i]))*scale)
  geo.setAttribute(key,new THREE.BufferAttribute(packed,a.itemSize,true))
}
export function renderTissueGeometry(data,kind){
  const geo=new THREE.BufferGeometry()
  if(kind)geo.setAttribute('fibre',new THREE.Float32BufferAttribute(data.fibre,3))
  geo.setAttribute('position',new THREE.Float32BufferAttribute(data.xyz,3))
  geo.setAttribute('color',new THREE.Float32BufferAttribute(data.rgb,3))
  geo.setAttribute('density',new THREE.Float32BufferAttribute(data.d,1))
  geo.setAttribute('bud',new THREE.Uint32BufferAttribute(data.buds,1))
  // Ownership is independent of vertex order after a local cut.
  if(data.ordinals.some(i=>i>=65536))throw Error('Quá nhiều đỉnh trên cùng một mắt mô.')
  geo.setAttribute('tissueOrdinal',new THREE.Uint16BufferAttribute(data.ordinals,1))
  geo.setIndex(Array.isArray(data.tris)?data.tris:Array.from(data.tris))
  geo.computeVertexNormals()
  if(kind==='canopy'){
    quantize(geo,'fibre',Int16Array,32767,-1)
    quantize(geo,'normal',Int16Array,32767,-1)
    quantize(geo,'color',Uint16Array,65535,0)
  }
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return geo
}
