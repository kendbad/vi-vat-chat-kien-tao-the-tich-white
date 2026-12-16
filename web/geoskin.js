import * as THREE from './vendor/three.module.js';
import {noise3,clamp,smooth,mix} from './geomatter.js';

// Linear-light reference albedos for each phase. Compositional zoning, wetness,
// surface orientation and micro-occlusion modulate them before lighting.
const ROCKS={
  rock:['5b483b','927865','bfad93','93a58f','708146','7f8070'],
  cliff:['3d4141','716d6e','b2a38d','cbbf94','628650','5b6266'],
  dense:['4b4339','9d876d','ccb779','bccdac','788654','70664e'],
  mineral:['262735','494957','8b777a','9a8884','6f8b80','494354']
};
const layers={};
for(const id in ROCKS)layers[id]=ROCKS[id].map(x=>new THREE.Color('#'+x));
const color=new THREE.Color();

export function bedSkin(bed,geometry) {
  const {unit,materialAt,field,recipe:{id,seed},cells}=bed;
  const pal=layers[id],phase=geometry.attributes.position.array,
    normal=geometry.attributes.normal.array,count=phase.length/3;
  const colors=new Float32Array(count*3);
  const D=new Float32Array(count),W=new Float32Array(count),V=new Float32Array(count);
  const scale=2.60*unit/cells[0];
  const grain=(x,y,z)=>noise3(x,y,z,seed);
  for(let j=0;j<count;j++){
    const k=j*3,x=phase[k],y=phase[k+1],z=phase[k+2];
    const u=x/unit,v=y/unit,w=z/unit;
    const m=materialAt(x,y,z),nx=normal[k],ny=normal[k+1],nz=normal[k+2];
    D[j]=m.density; W[j]=m.wet; V[j]=m.vein;
    const sand=grain(u*31,v*34,w*32),bloom=grain(u*13,v*12,w*13);
    const edge=clamp(.18+.6*ny+v*.12);
    const conductivity=m.ion*.28+.04*bloom;
    const moisture=clamp(m.wet+Math.min(0,ny)*-.18);
    const lichen=smooth((edge+.75*moisture+bloom*.28+conductivity-1.03)*2.3);
    let occlusion=0;
    // Five occupied-neighbor tests across the current ledge normal. The
    // probe is in metres; it spends no cycles during flight or orbit.
    const ox=x+nx*scale*1.04,oy=y+ny*scale*1.04,oz=z+nz*scale*1.04;
    const r=scale*1.96;
    occlusion+=(field(ox+r,oy,oz)>0)+(field(ox-r,oy,oz)>0);
    occlusion+=(field(ox,oy,oz+r)>0)+(field(ox,oy,oz-r)>0);
    occlusion+=2*(field(ox,oy+r*2.3,oz)>0);
    const h=clamp(.5+(m.hard-.5)*.61+.05*bloom+.061*sand);
    color.copy(pal[0]).lerp(pal[1],smooth(h*2)).lerp(pal[2],smooth(2*h-1))
      .lerp(pal[5],.26+.22*Math.sin(9*m.bed+3*u))
      .lerp(pal[3],m.vein*.28).lerp(pal[4],lichen*(id==='mineral'?.08:id==='dense'?.18:.63))
      .multiplyScalar((.78+.096*sand+.086*bloom+.18*edge)*(1-.18*moisture)*
        Math.max(.34,1-.137*occlusion)*(ny<0?1+.27*ny:1));
    color.toArray(colors,k);
  }
  geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
  geometry.setAttribute('density',new THREE.BufferAttribute(D,1));
  geometry.setAttribute('wet',new THREE.BufferAttribute(W,1));
  geometry.setAttribute('vein',new THREE.BufferAttribute(V,1));
  const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.81,metalness:.025});
  mat.name='Lộ tầng · '+bed.info.name;
  mat.userData.lithic={scale:unit,seed:(seed%1000)*.0029,crystal:false,cliff:id==='cliff',mineral:id==='mineral'};
  return attachMineralogy(mat);
}

// Fine strands and pores live in local volume coordinates. Each contribution
// fades out BEFORE reaching Nyquist; no screen-anchored stipple or texture wiggle.
const source=`
varying vec3 geoPos;
varying vec3 geoMix;
uniform vec2 geoSpec;
vec3 geoHash(vec3 p){
  vec3 c=fract(p*.1031+geoSpec.y);
  c+=dot(c,c.yzx+33.33);
  return fract((c.xxy+c.yxx)*c.zyx);
}
float geoCrack(float phase,float radius){
  float f=fwidth(phase)*.6;
  float d=abs(fract(phase)-.5);
  return (1.-smoothstep(max(0.,radius-f),radius+.002+f,d))*
    (1.-smoothstep(.055,.32,f));
}
float geoSignal(float phase){
  return sin(phase)*(1.-smoothstep(.7,3.05,fwidth(phase)));
}
`;
// Independent 3D lattice noise with eight shared corners.
const value3=`
// The derivative is evaluated analytically, not dFdx of fragment brightness.
// This avoids visible 2x2 GPU quad blocks when flying close to the stone.
vec4 geoGrain(vec3 q,vec3 scale) {
  vec3 p=q*scale,i=floor(p),r=fract(p),f=r*r*(3.-2.*r);
  float a=geoHash(i).x,b=geoHash(i+vec3(1,0,0)).x,
    c=geoHash(i+vec3(0,1,0)).x,d=geoHash(i+vec3(1,1,0)).x;
  i.z+=1.;
  float e=geoHash(i).x,g=geoHash(i+vec3(1,0,0)).x,
    h=geoHash(i+vec3(0,1,0)).x,k=geoHash(i+vec3(1,1,0)).x;
  float ab=mix(a,b,f.x),cd=mix(c,d,f.x),eg=mix(e,g,f.x),hk=mix(h,k,f.x);
  float lo=mix(ab,cd,f.y),hi=mix(eg,hk,f.y);
  vec3 grad=vec3(mix(mix(b-a,d-c,f.y),mix(g-e,k-h,f.y),f.z),
         mix(cd-ab,hk-eg,f.z),hi-lo)*(6.*r*(1.-r))*scale;
  float footprint=length(fwidth(geoPos)*scale);
  return vec4(grad,mix(lo,hi,f.z)-.5)*(1.-smoothstep(.35,1.16,footprint));
}
float geoNoise(vec3 p){
  return geoGrain(p,vec3(1.)).w*(1.-smoothstep(.4,1.12,length(fwidth(p))));
}
`;
const lithic=`
  // Rock grains elongated in slip direction; narrow veins die out into
  // the solid where the local stress is below the fracture threshold.
  vec3 gq=geoPos;
  float wall=geoSource.x;
  float gm=geoNoise(gq*vec3(7.1,3.75,8.3));
  float lane=geoNoise(gq*vec3(2.9,4.7,3.8)+13.);
  gq.y+=.12*gq.x+.017*sin(12.*gq.z+gq.x*8.)+.033*gm+.029*lane;
  vec4 GB=geoGrain(gq,mix(vec3(21.,40.,22.),vec3(37.,15.,35.),wall));
  vec4 GC=geoGrain(gq,vec3(65.,90.,71.));
  vec4 GD=geoGrain(gq,vec3(136.,144.,141.));
  vec4 GF=geoGrain(gq,vec3(339.,430.,377.));
  vec4 GA=geoGrain(gq,mix(vec3(58.,173.,53.),vec3(144.,51.,120.),wall));
  float gb=GB.w,gc=GC.w,gd=GD.w,gf=GF.w,grained=GA.w;
  float gl=geoSignal(152.*gq.y+4.7*gb+1.32*gc);
  float gs=geoSignal(375.*gq.y+6.2*gb+1.72*gc);
  float gt=geoSignal(112.*gq.x+9.*gq.z+gb*6.+gc);
  float striated=geoNoise(gq*vec3(8.3,1.7,8.)+vec3(0.,7.,0.)+gm*.27);
  float tension=striated+.47*lane+.15*gb+.045*gc+.022*gd;
  float fw=max(.001,fwidth(tension));
  float veins=1.-smoothstep(0.,.021+fw,abs(tension));
  float crack=veins*(1.-smoothstep(.049,.19,fw))*smoothstep(-.14,.21,gm+.33*gb);
  float slip=geoCrack(9.8*gq.y+.51*lane+.22*gm+.16*gb+.09*gc,.019)
    *smoothstep(.016,.26,lane-.71*gm+.29*gb);
  float mineralBand=(1.-smoothstep(.011,.048+fw,abs(tension+.16)))*geoMix.z;
  float gr=gb*.45+gc*.97+gd*1.11+gf*.99+gl*.064+gs*.037+gt*.038+grained*.81;
  float ghard=geoMix.x;
  float geoGaps=crack*.45+slip*.27;
  vec3 grainSlope=.0038*(.88*GB.xyz+.74*GC.xyz+.64*GD.xyz+.28*GF.xyz+.41*GA.xyz)
      *(1.-geoMix.y*.39);
  diffuseColor.rgb*=max(.28,1.+gr-geoGaps);
  diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.14,.31,.24),vec3(.46,.31,.18),wall),mineralBand);
  diffuseColor.rgb+=vec3(.076,.068,.044)*geoMix.z*smoothstep(.11,.51,gr);
  diffuseColor.rgb+=vec3(.052,.049,.027)*smoothstep(.54,.75,ghard)*smoothstep(.28,.72,gb+gc);
`;
const gem=`
  vec3 gq=geoPos;
  vec4 GC=geoGrain(gq,vec3(90.));float gc=GC.w;
  float haze=geoNoise(gq*vec3(9.,14.,9.));
  vec3 eye=normalize(vViewPosition);
  float rim=pow(1.-abs(dot(eye,normalize(vNormal))),3.);
  float seam=geoCrack(gq.y*15.+gq.x*3.4+gq.z*2.5+.45*haze,.033);
  float gl=geoSignal(112.*gq.y+17.*gq.x+4.*sin(gq.z*11.));
  float gs=geoSignal(860.*gq.y+37.*gq.z);
  float gr=gc*.29+gl*.056+gs*.087+haze*.31+seam*.15;
  vec3 grainSlope=.00023*GC.xyz;
  diffuseColor.rgb*=max(.54,1.+gr);
  diffuseColor.rgb+=vec3(.47,.76,.72)*rim;
`;

export function attachMineralogy(material){
  const conf=material?.userData?.lithic;
  if(!conf||!material.isMeshStandardMaterial)return material;
  material.customProgramCacheKey=()=>conf.crystal?'vmm-gem-03':'vmm-stone-04';
  material.onBeforeCompile=sh=>{
    sh.uniforms.geoSource={value:new THREE.Vector2(conf.cliff?1:0,conf.mineral?1:0)};
    sh.uniforms.geoSpec={value:new THREE.Vector2(conf.scale,conf.seed)};
    sh.vertexShader=`attribute float density;attribute float wet;attribute float vein;
      varying vec3 geoPos; varying vec3 geoMix; uniform vec2 geoSpec;\n`+
      sh.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        geoPos=position/geoSpec.x;
        geoMix=vec3(density,wet,vein);`);
    sh.fragmentShader='uniform vec2 geoSource;\n'+source+value3+sh.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>\n'+(conf.crystal?gem:lithic))
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor-.20*geoMix.y-.10*geoMix.z-.09*gr,.13,.98);`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 qdx=dFdx(-vViewPosition),qdy=dFdy(-vViewPosition);
        vec3 gx=cross(qdy,normal),gy=cross(normal,qdx);
        float area=dot(qdx,gx);
        vec3 ggrad=sign(area)*(dot(grainSlope,dFdx(geoPos))*gx+
             dot(grainSlope,dFdy(geoPos))*gy)*geoSpec.x;
        normal=normalize(max(1.0e-12,abs(area))*normal-ggrad);`);
  };
  return material;
}



