import {growCrystals,gemBuffers} from './geocrystal.js';
import * as THREE from './vendor/three.module.js';
import {makeBed,BEDS,GEO_VERSION,rand32} from './geomatter.js';
import {surfaceNet} from './geosurface.js';
import {bedSkin,attachMineralogy} from './geoskin.js';
export {attachMineralogy};
export {makeBed} from './geomatter.js';

// Recipes contain only logical state. Do not deserialize mutable buffers.
export function restoreField(recipe,{detail=recipe?.detail}={}){
  if(!recipe||!(recipe.version===GEO_VERSION||recipe.version==='lithic-2')||!Object.hasOwn(BEDS,recipe.id))
    throw new Error('Unsupported geology recipe');
  if(!Number.isFinite(detail)||detail<.1||detail>2||!Number.isFinite(recipe.seed)||
     !Number.isFinite(recipe.growth)||!Array.isArray(recipe.edits))
    throw new Error('Invalid geology recipe');
  return makeField(recipe.id,{...recipe,detail});
}

// Trace internal paths of the actually compressed layers; these lines are
// diagnostic only and are excluded from physics, occupancy and shadows.
function sections(bed){
  const p=[],c=[],{bounds,unit,field,materialAt,geology}=bed;
  const ink=new THREE.Color();
  const zRange=bed.info.depth*.80;
  for(let i=-2;i<=2;i++){
    const zz=zRange*i/2;
    const m=bed.recipe.id==='dense'||bed.recipe.id==='mineral'?10:19;
    for(let b=-2;b<m+3;b++){
      const y0=bed.info.top*b/m;
      let prev=null;
      for(let j=0;j<=134;j++){
        const u=(j-67)*.019;
        let v=y0;
        for(let p=0;p<4;p++)v+=y0-geology.stratum(u,v,zz);
        const x=u*unit,y=v*unit,z=zz*unit;
        if(field(x,y,z)<=0){prev=null;continue}
        if(prev){
          const mat=materialAt(x,y,z);
          ink.set(mat.vein>.35?0xffb24c:mat.hard>.6?0xb9f2e2:0x5a99a6);
          p.push(...prev,x,y,z);c.push(ink.r,ink.g,ink.b,ink.r,ink.g,ink.b);
        }
        prev=[x,y,z];
      }
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
  const line=new THREE.LineSegments(g,new THREE.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.80}));
  line.name='Nếp uốn nội tầng';return line;
}

export function makeField(id,options={}) {
  const bed=makeBed(id,options),geometry=surfaceNet(bed),material=bedSkin(bed,geometry);
  bed.stats.seed=bed.recipe.seed;
  const object=new THREE.Group(),structure=new THREE.Group();
  object.name=bed.info.name;structure.name=object.name+' · Mặt địa tầng';
  const rock=new THREE.Mesh(geometry,material);
  rock.name=object.name+' · Nền rắn';rock.castShadow=rock.receiveShadow=true;
  object.add(rock);structure.add(sections(bed));
  let sample=bed.sample;
  if(id==='mineral'){
    const growth=growCrystals(bed),B=gemBuffers(growth.gems);
    if(B.pos.length) {
      const geo=new THREE.BufferGeometry();
      for(const [key,channel,size] of [['position','pos',3],['normal','normal',3],['color','color',3],
                     ['density','density',1],['wet','wet',1],['vein','vein',1]]){
        geo.setAttribute(key,new THREE.Float32BufferAttribute(B[channel],size));
      }
      const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.31,metalness:.13});
      mat.name='Lăng thể · Bích Tinh';
      mat.userData.lithic={scale:bed.unit,seed:bed.recipe.seed%997*.004,crystal:true};
      attachMineralogy(mat);
      const crystal=new THREE.Mesh(geo,mat);crystal.castShadow=crystal.receiveShadow=true;
      crystal.name='Diện kết tinh';object.add(crystal);
      const net=new THREE.BufferGeometry();
      net.setAttribute('position',new THREE.Float32BufferAttribute(B.structure,3));
      const path=new THREE.LineSegments(net,new THREE.LineBasicMaterial({color:0xfbe198}));
      path.name='Hướng kết tinh';structure.add(path);
    }
    sample=growth.sample;
    Object.assign(bed.stats,{method:2,nuclei:growth.count,facets:growth.sections,
      crystalVolume:growth.crystalVolume,crystalRemoved:growth.crystalRemoved,
      materials:6,removed:bed.stats.removed+growth.crystalRemoved,
      naturalVolume:growth.naturalVolume,naturalAt:growth.naturalAt,naturalState:growth.naturalState,
      evolution:growth.evolution,evolutionEnd:growth.evolutionEnd,
      editsApplied:growth.editsApplied,appliedEditIndices:growth.appliedEditIndices,
      volume:bed.stats.volume+growth.crystalVolume});
  }
  return {object,structure,stats:bed.stats,recipe:bed.recipe,sample,
    surfaceY:bed.surfaceY,materialAt:bed.materialAt,normalAt:bed.normalAt};
}


// Interior fold coordinate is identical to stratum(), not a UV decoration.
// No section surface is drawn outside the current bed's exact stencil.
// Crystal and cover sections are separate passes in inspection.js.
export function attachGeoSection(material,id,seed=1731){
  if(!BEDS[id]||!material?.isMeshStandardMaterial)return material;
  const R=rand32(seed^912579),a=R()*6.28,b=R()*6.28,c=R()*6.28,tilt=(R()-.5)*.31;
  R();R();
  const strike=(R()-.5)*.36,unit=BEDS[id].unit;
  material.customProgramCacheKey=()=> 'vmm-cut-fold-2';
  material.onBeforeCompile=sh=>{
    sh.uniforms.fold0={value:new THREE.Vector4(a,b,c,tilt)};
    sh.uniforms.fold1={value:new THREE.Vector3(strike,id==='cliff'?1:.56,unit)};
    sh.vertexShader='varying vec3 sectionPosition;\n'+
      sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nsectionPosition=(modelMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader='varying vec3 sectionPosition;uniform vec4 fold0;uniform vec3 fold1;\n'+
      sh.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 P=sectionPosition/fold1.z;
        float ax=fold0.x,bx=fold0.y,cx=fold0.z;
        float q=P.x+fold1.x*P.z-.13*P.y;
        float slip=fold1.y*(.086*smoothstep(-.43,-.37,q)-.068*smoothstep(.16,.212,q));
        float bandY=P.y+P.x*fold0.w+.058*sin(4.9*P.x+P.z*1.8+ax)+.044*cos(4.*P.z-bx+1.9*P.x)
              +.015*sin(10.*P.x-1.8*P.z+2.*P.y+bx)+slip;
        float bedForm=sin(34.*bandY+cx)+.52*sin(63.*bandY-ax)+.23*sin(109.*bandY+bx);
        float seam=P.x+.248*sin(3.2*P.y-2.*P.z+cx)+.08*sin(7.*P.z+bx-4.*P.y)
          +.037*sin(17.*P.y-9.*P.z+ax)-.36*P.z-.13;
        float vSeam=abs(sin(5.1*seam));
        float e=1.-smoothstep(.01,.16+fwidth(vSeam),vSeam);
        float phase=clamp(.47+.24*bedForm+.14*cos(16.*bandY+ax),0.,1.);
        vec3 earth=mix(vec3(.137,.052,.026),vec3(.87,.58,.266),phase);
        earth=mix(earth,vec3(.92,.79,.51),smoothstep(.77,.96,phase));
        earth=mix(earth,vec3(.032,.29,.275),e);
        earth+=vec3(.11,.32,.19)*(1.-smoothstep(0.,.028+fwidth(vSeam),vSeam));
        earth*=.95+.05*sin(246.*bandY)*(1.-smoothstep(.003,.012,fwidth(bandY)));
        diffuseColor.rgb=earth;
      `);
  };
  return material;
}
