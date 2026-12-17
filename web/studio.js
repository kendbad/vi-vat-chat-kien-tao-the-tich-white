// The studio stages a material sample; it never defines its volume.
// All coordinates, including probes and edits, remain in metres.
import * as T from './vendor/three.module.js';
import { Inspection } from './inspection.js';
import { StageFragments } from './fragments.js';
import { planFragmentFall,fragmentPose,settleFragment } from './fragment-fall.js';
import {woundView} from './wound-surface.js';
const {Vector3: V, MathUtils: M}=T;
const views={
  tree:[18,9], plant:[22,13], fantasy:[-24,11],
  rock:[26,14], mineral:[20,18], cliff:[-16,7], dense:[22,26]
};

export function configureRenderer(renderer){
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.05;
  renderer.localClippingEnabled=true;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate=false;
  renderer.shadowMap.needsUpdate=true;
  return renderer;
}
export function createRenderer(options={}){
  return configureRenderer(new T.WebGLRenderer({
    antialias:true,stencil:true,alpha:true,powerPreference:'high-performance',...options
  }));
}

// Screen-space cyclorama is a test surround, never masquerades as a landscape.
function surround(){
  const material=new T.ShaderMaterial({
    uniforms:{plain:{value:0}},
    depthTest:true,depthWrite:false,toneMapped:false,
    vertexShader:`varying vec2 v;void main(){v=uv; gl_Position=vec4(position.xy,1.,1.);}`,
    fragmentShader:`varying vec2 v; uniform float plain;
      void main(){
        vec2 p=(v-vec2(.495,.48))*vec2(1.4,1.12);
        float beam=exp(-6.2*dot(p,p)), low=exp(-44.*pow(abs(v.y-.225),2.));
        vec3 base=mix(vec3(.0017,.0048,.008),vec3(.031,.079,.092),beam);
        base+=vec3(.024,.02,.012)*low*beam;
        vec2 lamp=(v-vec2(.36,.795))*vec2(1.,1.7);
        base+=vec3(.047,.040,.021)*exp(-10.*dot(lamp,lamp));
        float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))))-.5;
        base*=1.+.032*grain;
        base=mix(base,vec3(.061,.073,.087)*(.76+beam*.35),plain);
        gl_FragColor=vec4(base,1.);
        #include <colorspace_fragment>
      }`
  });
  const screen=new T.Mesh(new T.PlaneGeometry(2,2),material);
  screen.frustumCulled=false; screen.renderOrder=-100;
  screen.name='Phông trưng mẫu';return screen;
}

function lights(scene,c,r){
  const light=(hex,energy,x,y,z)=>{
    const d=new T.DirectionalLight(hex,energy);
    d.position.set(x,y,z).multiplyScalar(r).add(c);
    d.target.position.copy(c);
    scene.add(d,d.target);return d;
  };
  const sky=new T.HemisphereLight(0xd4e9ff,0xbfa19c,1.02);
  scene.add(sky);
  const main=light(0xffe6bd,3.25,-2.8,3.8,1.92);
  const rim=light(0xa6f3ef,3.15,1.6,1.3,-3.1);
  const front=light(0xdde8ff,.48,3,.32,3.8);
  main.castShadow=true;
  main.shadow.mapSize.set(1536,1536);
  main.shadow.bias=-.00019;
  main.shadow.normalBias=.0017*r;
  const k=r*1.07;
  Object.assign(main.shadow.camera,{left:-k,right:k,top:k,bottom:-k,near:r*.1,far:r*9});
  main.shadow.camera.updateProjectionMatrix();
  return {main,rim,sky,front};
}

// Camera placement uses surface extrema, not bounding-box corners. Long
// slender forms and asymmetric tree crowns keep a legible projected size.
function forVertices(model,callback){
  const v=new V(),mt=new T.Matrix4(),local=new T.Matrix4();
  model.traverseVisible(m=>{
    if(!m.isMesh)return;
    const p=m.geometry.attributes.position;
    for(let j=0;j<(m.isInstancedMesh?m.count:1);j++){
      if(m.isInstancedMesh){
        m.getMatrixAt(j,local);mt.multiplyMatrices(m.matrixWorld,local);
      }else mt.copy(m.matrixWorld);
      const step=Math.max(1,Math.floor(p.count/70000));
      for(let i=0;i<p.count;i+=step)callback(v.fromBufferAttribute(p,i).applyMatrix4(mt));
    }
  });
}

// A contact field projected from each sample's lowest geometry, for the
// studio floor only. Generated once per sample, never a baked image.
function contact(model,box,center,radius,fixedY){
  const n=144, a=new Float32Array(n*n), b=new Float32Array(n*n);
  const ground=fixedY??box.min.y-.0004*radius;
  forVertices(model,v=>{
    const h=Math.max(0,(v.y-ground)/radius);if(h>.28)return;
    const x=Math.floor(n*((v.x-center.x)/(radius*2.6)+.5));
    const z=Math.floor(n*(.5-(v.z-center.z)/(radius*2.6)));
    a[x+n*z]=Math.max(a[x+n*z],Math.exp(-h*13));
  });
  for(let pass=0;pass<6;pass++){
    for(let i=3;i<a.length-3;i++) b[i]=(a[i-2]+a[i+2]+a[i-1]+a[i+1]+a[i])*.2;
    for(let i=n*3;i<a.length-n*3;i++) a[i]=(b[i-n*2]+b[i+n*2]+b[i-n]+b[i+n]+b[i])*.2;
  }
  const pix=new Uint8Array(n*n*4);
  for(let i=0;i<a.length;i++){
    pix[i*4]=pix[i*4+1]=pix[i*4+2]=255;
    pix[i*4+3]=Math.round(224*Math.min(1,a[i]*1.7));
  }
  const tex=new T.DataTexture(pix,n,n);
  tex.minFilter=tex.magFilter=T.LinearFilter;
  tex.needsUpdate=true;
  const shadow=new T.Mesh(new T.PlaneGeometry(radius*2.6,radius*2.6),
    new T.MeshBasicMaterial({map:tex,color:0x050b0d,transparent:true,depthWrite:false,toneMapped:false}));
  shadow.position.set(center.x,ground+(fixedY===undefined?0:.0002*radius),center.z);shadow.rotation.x=-Math.PI/2;
  shadow.name='Tiếp xúc nền';
  return shadow;
}
function releaseMaterials(materials){
  // Only the old material objects stay alive for the shader refcounts;
  // this closure does not capture a second scene or any vertex buffers.
  return ()=>{
    for(const m of materials)m.dispose();
    materials.clear();
  };
}

export function compose(result,id,aspect=1.6,{animateEditIndex=-1,holdEditIndex,holdPieceKey,placement,fitCamera=true}={}){
  const scene=new T.Scene(),model=result.object;
  scene.add(model);
  model.updateMatrixWorld(true);
  const wounds=woundView(scene,model,id);
  const box=new T.Box3().setFromObject(model,true);
  if(box.isEmpty() || !Number.isFinite(box.min.x+box.max.x)) throw Error('Hình thái không có thể tích hữu hạn.');
  const center=box.getCenter(new V()),radius=Math.max(.001,box.getSize(new V()).length()/2);
  const camera=new T.PerspectiveCamera(36,aspect,radius*.001,radius*90);
  const environment=surround();
  model.traverse(m=>{
    if(!m.isMesh)return;
    m.castShadow=true;
    // The leaf envelope is thinner than a shadow texel. Keep its cast shadow,
    // but don't project that same atlas onto the two faces of the canopy.
    m.receiveShadow=m.material?.userData?.cambium!=='canopy';
  });
  const pieces=result.detached;
  const host=id==='dense'&&pieces?.length?model.children.find(m=>m.material?.userData?.lithic):null;
  // A biological specimen's physical soil datum is fixed. Its cosmetic
  // framing floor normally follows its lowest mesh vertex; once there is
  // a loose piece use the physical datum for both contact and its shadow.
  const solidPoints=result.fragmentGround;
  let stableFloor=pieces?.length?0:undefined;
  if(host&&solidPoints?.length)
    for(let i=1;i<solidPoints.length;i+=3)stableFloor=Math.min(stableFloor,solidPoints[i]);
  const target=center.clone();
  const inspection=new Inspection({scene,model,structure:result.structure,box,center,radius,result,id});
  const fragments=new StageFragments({scene,pieces,phase:result.stats?.phase,
    groundY:stableFloor??box.min.y-radius*.0006,host,solidPoints,clay:inspection.mat.clay,animateEditIndex,holdEditIndex,holdPieceKey,
    plan:planFragmentFall,pose:fragmentPose,settle:settleFragment,placement});
  const frameBox=box.clone().union(fragments.bounds),frameCenter=frameBox.getCenter(new V());
  let frameRadius=Math.max(.001,frameBox.getSize(new V()).length()/2);
  const wide=frameRadius>radius*1.15,litCenter=wide?frameCenter:center,litRadius=wide?frameRadius:radius;
  const lightRig=lights(scene,litCenter,litRadius);
  const ground=new T.Group();
  const shade=new T.Mesh(new T.PlaneGeometry(litRadius*6,litRadius*6),
    new T.ShadowMaterial({color:0x0b171c,opacity:.44,depthWrite:false}));
  shade.material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 floorUv;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n floorUv=uv;');
    shader.fragmentShader='varying vec2 floorUv;\n'+shader.fragmentShader.replace('#include <tonemapping_fragment>','gl_FragColor.a*=1.-smoothstep(.018,.185,length(floorUv-.5));\n#include <tonemapping_fragment>');
  };
  shade.position.set(litCenter.x,stableFloor??box.min.y-radius*.0006,litCenter.z);
  shade.rotation.x=-Math.PI/2;shade.receiveShadow=true;
  ground.add(shade,contact(model,box,center,radius,stableFloor));
  scene.add(environment,ground);
  function frame(ar=aspect,{w=.79,h=.74,shiftX=0,shiftY=0}={}){
    const [az,el]=views[id]||[21,10];
    const forward=new V().setFromSphericalCoords(1, M.degToRad(90-el),M.degToRad(az));
    const right=new V().crossVectors(camera.up,forward).normalize();
    const up=new V().crossVectors(forward,right).normalize();
    if(ar<.8) w=Math.min(.90,w+.1);
    camera.aspect=ar;camera.updateProjectionMatrix();
    const tan=Math.tan(M.degToRad(camera.fov*.5));
    const lowerX=tan*ar*w, lowerY=tan*h;
    let du=-Infinity,dd=-Infinity,dr=-Infinity,dl=-Infinity;
    const project=v=>{
      v.sub(frameCenter);
      const x=v.dot(right),y=v.dot(up),z=v.dot(forward);
      du=Math.max(du,z+y/lowerY); dd=Math.max(dd,z-y/lowerY);
      dr=Math.max(dr,z+x/lowerX); dl=Math.max(dl,z-x/lowerX);
    };
    forVertices(model,project);
    if(!fragments.bounds.isEmpty()){
      const {min,max}=fragments.bounds,probe=new V();
      for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z])
        project(probe.set(x,y,z));
    }
    const d=Math.max((du+dd)*.5,(dr+dl)*.5,frameRadius*.8);
    target.copy(frameCenter).addScaledVector(up,(du-dd)*lowerY*.5+tan*d*shiftY)
      .addScaledVector(right,(dr-dl)*lowerX*.5+tan*ar*d*shiftX);
    camera.position.copy(target).addScaledVector(forward,d);
    camera.lookAt(target);camera.updateMatrixWorld();
    return d;
  }
  if(fitCamera)frame(aspect);
  function setMode(mode,cut=.5){
    inspection.apply(mode,cut);
    fragments.setMode(mode);
    environment.material.uniforms.plain.value=mode==='beauty'?0:1;
    ground.visible=mode==='beauty'||mode==='clay';
  }
  function refreshPlacementFrame(){
    fragments.updatePlacementBounds();
    frameBox.copy(box).union(fragments.bounds);frameBox.getCenter(frameCenter);
    frameRadius=Math.max(.001,frameBox.getSize(new V()).length()/2);
  }
  let disposed=false;
  function dispose({retainPrograms=false}={}){
    if(disposed)return;
    disposed=true;
    fragments.restore();
    const mats=new Set(),geos=new Set(),tex=new Set();
    inspection.dispose(m=>mats.add(m));
    scene.traverse(n=>{
      if(n.isInstancedMesh)n.dispose();
      if(n.material)for(const m of [n.material].flat()){
        mats.add(m);
        for(const v of Object.values(m))if(v?.isTexture)tex.add(v);
      }
      if(n.geometry)geos.add(n.geometry);
    });
    for(const list of [geos,tex]) for(const v of list)v.dispose();
    lightRig.main.shadow.dispose();
    result.dispose?.();
    const release=releaseMaterials(mats);
    if(retainPrograms)return release;
    release();
  }
  return {scene,camera,target,radius,box,center,get frameRadius(){return frameRadius;},frameCenter,model,ground,environment,lightRig,inspection,fragments,wounds,setMode,frame,refreshPlacementFrame,dispose};
}

