// Non-destructive inspection passes. Density is a display of sample data,
// never inferred from the texture. Neutral grey denotes missing attributes.
import * as T from './vendor/three.module.js';
import * as fields from './fields.js';
const densityPalette=['#254666','#32c2b2','#cae4a0','#ffb45c','#ff7259'].map(c=>new T.Color(c));
const seamPalette=['#182739','#356272','#52998a','#e1c986','#ff8846'].map(c=>new T.Color(c));
const neutral = new T.Color('#81939c');
function paint(g,kind){
  const d=g.attributes[kind],n=g.attributes.position.count;
  const a=new T.BufferAttribute(new Float32Array(n*3),3);
  const p=kind==='density'?densityPalette:seamPalette, c=neutral.clone();
  for(let i=0;i<n;i++){
    if(d){
      const t=T.MathUtils.clamp(d.getX(i),0,1)*4, k=Math.min(3,t|0);
      c.lerpColors(p[k],p[k+1],t-k);
    }
    a.setXYZ(i,c.r,c.g,c.b);
  }
  return a;
}
function stencilMaterial(plane,side,op){
  return new T.MeshBasicMaterial({
    side, clippingPlanes:[plane],depthWrite:false,depthTest:false,colorWrite:false,
    stencilWrite:true,stencilFunc:T.AlwaysStencilFunc,stencilFail:op,
    stencilZFail:op,stencilZPass:op
  });
}
function duplicate(mesh,material,order){
  let pass;
  if(mesh.isInstancedMesh){
    pass=new T.InstancedMesh(mesh.geometry,material,mesh.count);
    pass.instanceMatrix.copy(mesh.instanceMatrix);
  }else pass=new T.Mesh(mesh.geometry,material);
  pass.matrix.copy(mesh.matrixWorld);pass.matrixAutoUpdate=false;
  pass.renderOrder=order;
  return pass;
}

export class Inspection {
  constructor({scene,model,structure,box,center,radius,result,id}){
    Object.assign(this,{scene,model,box,center,radius,id});
    this.mode='beauty';
    this.plane=new T.Plane(new T.Vector3(0,0,-1),center.z);
    this.layers=[];
    this.geos=new Map();
    model.traverse(mesh=>{
      if(!mesh.isMesh)return;
      this.layers.push({mesh,original:mesh.material,order:mesh.renderOrder});
      if(!this.geos.has(mesh.geometry))this.geos.set(mesh.geometry,{color:mesh.geometry.attributes.color});
    });
    this.structure=structure?.isObject3D?structure:null;
    if(this.structure){
      scene.add(this.structure);
      this.structure.visible=false;
    }
    this.mat={
      clay:new T.MeshStandardMaterial({color:0xd6c8ac,roughness:.79,metalness:0,side:T.DoubleSide}),
      ramp:new T.MeshStandardMaterial({vertexColors:true,roughness:.95,metalness:0,side:T.DoubleSide}),
      xray:new T.MeshBasicMaterial({color:0xb4d9d1,transparent:true,opacity:.09,depthWrite:false,side:T.FrontSide}),
      back:stencilMaterial(this.plane,T.BackSide,T.IncrementWrapStencilOp),
      front:stencilMaterial(this.plane,T.FrontSide,T.DecrementWrapStencilOp),
      core:new T.MeshStandardMaterial({
        color:0xe89a4c,roughness:.89,side:T.DoubleSide,
        stencilWrite:true,stencilRef:0,stencilFunc:T.NotEqualStencilFunc,
        stencilFail:T.ReplaceStencilOp,stencilZFail:T.ReplaceStencilOp,stencilZPass:T.ReplaceStencilOp
      })
    };
    if(['rock','cliff','dense','mineral'].includes(id)) fields.attachGeoSection?.(this.mat.core,id,result.stats?.seed??1731);
  }
  ensureCutaway(){
    if(this.section)return;
    const sect=this.section=new T.Group();
    // Back and front winding counts must precede the cap, which also clears
    // the stencil for the next draw. No per-frame triangle reconstruction.
    sect.renderOrder=-2;
    // The host and colonising tissues occupy different volumes. Clear each
    // winding class independently so mineral facets never draw rock strata.
    const multi=this.id==='dense'||this.id==='mineral';
    const groups=[[],[]];
    for(const {mesh,original} of this.layers){
      const host=original.userData?.lithic;
      if(mesh.visible)groups[multi&&(!host||host.crystal)?1:0].push(mesh);
    }
    this.caps=[];
    for(const [idx,list] of groups.entries()){
      if(!list.length)continue;
      for(const mesh of list)sect.add(duplicate(mesh,this.mat.back,1+idx*3),duplicate(mesh,this.mat.front,2+idx*3));
      const m=idx?this.mat.core.clone():this.mat.core;
      if(idx)m.color.set(this.id==='dense'?0xc1cd72:0x69dacc);
      const cap=new T.Mesh(new T.PlaneGeometry(this.radius*2.1,this.radius*2.1),m);
      cap.position.copy(this.center);cap.renderOrder=3+idx*3;
      cap.receiveShadow=false;this.caps.push(cap);sect.add(cap);
    }
    this.cap=this.caps[0];this.scene.add(sect);
  }
  apply(mode='beauty',cut=.5){
    const section=mode==='cut', xray=mode==='network'&&this.structure;
    const ramp=mode==='density'?'density':mode==='network'&&!this.structure?'vein':'';
    if(section){
      this.ensureCutaway();
      this.plane.constant=T.MathUtils.lerp(this.box.min.z,this.box.max.z,cut);
      for(const cap of this.caps)cap.position.z=this.plane.constant;
    }
    if(mode===this.mode)return;
    if(this.section)this.section.visible=section;
    if(this.structure)this.structure.visible=!!xray;
    for(const [g,d] of this.geos){
      if(ramp)g.setAttribute('color',d[ramp]??=paint(g,ramp));
      else if(d.color)g.setAttribute('color',d.color);
      else g.deleteAttribute('color');
    }
    for(const {mesh,original,order} of this.layers){
      const mat=mode==='clay'?this.mat.clay:xray?this.mat.xray:ramp?this.mat.ramp:null;
      mesh.material=mat||original;
      mesh.renderOrder=order;
      if(section || this.mode==='cut'){
        for(const m of [original].flat()){
          m.clippingPlanes=section?[this.plane]:null;
          m.clipShadows=section;
          m.needsUpdate=true;
        }
      }
    }
    this.mode=mode;
  }
  dispose(freeMaterial=m=>m.dispose()){
    this.apply('beauty');
    for(const m of Object.values(this.mat))freeMaterial(m);
    // GPU attributes detached by mode changes are not reachable during
    // geometry.dispose(); free the alternate attributes through each original geometry.
    for(const [g,d] of this.geos){
      if(d.density)g.setAttribute('_disposeDensity',d.density);
      if(d.vein)g.setAttribute('_disposeVein',d.vein);
    }
  }
}

