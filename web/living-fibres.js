// Pigment and micro-relief in transported growth coordinates; unlike UV bark,
// these coordinates follow twist and thinning and never wrap at a seam.
// Geometry, holes, all crown layers and even the folded lamina survive the
// plain-clay pass. Resolution filtering suppresses shimmer on distant fibre.
const wood=`
// Vascular coordinates run with the grain. Moisture passes across forks
// in material space, giving a continuous crust where two growth paths meet.
vec3 barkP=vFibre;
float nA=vmNoise(vTissue*.73);
float nB=vmNoise(vTissue*2.18+7.31);
vec3 rings=barkP+vec3(nA*.25,nB*.18,nA*.41);
float grain=vmNoise(rings*vec3(3.3,3.3,2.1));
float fine=vmNoise(rings*vec3(9.,9.,7.9)+grain*.53);
float salt=vmNoise(vTissue*10.4);
float ridges=.53*grain+.23*fine+.18*nB+.06*salt;
float split=1.-smoothstep(.008,.084,abs(.48-ridges));
float shadowBark=mix(.62,1.23,smoothstep(.125,.81,ridges));
float fissure=.64*split*(.25+.75*fine);
float rind=shadowBark*(1.-fissure)*mix(.62,1.31,salt)*(.56+.72*nB);
float moss=smoothstep(.59,.83,nB*.42+salt*.18+nA*.4+vColor.g*.37);
vec3 cortex=diffuseColor.rgb*rind;
vec3 crust=mix(vec3(.039,.076,.013),vec3(.255,.301,.103),.78*salt+.22*fine);
diffuseColor.rgb=mix(cortex,crust,moss*.81);
float heightFibre=.031*grain+.024*fine-.039*fissure+.041*nB+.027*salt+.019*moss;
// A cross-section exposes sapwood with transverse growth rings, not
// longitudinal bark or lichen. Negative fibre-Z identifies only that disk.
float woundFace=1.-smoothstep(-7.91,-7.30,vFibre.z);
float woodAge=clamp(-8.-vFibre.z,0.,1.);
float pct=length(vFibre.xy);
float ringT=17.4*pct+.37*nB+.31*sin(12.5*pct);
float filterWidth=fwidth(ringT);
float annualMark=(1.-smoothstep(.03,.19+filterWidth,abs(fract(ringT)-.57)))*max(0.,1.-filterWidth*1.5);
vec3 crossGrain=mix(vec3(.56,.325,.14),vec3(.30,.158,.068),woodAge);
crossGrain*=.9+.18*nB+.13*nA-.21*annualMark;
crossGrain=mix(crossGrain,vec3(.224,.123,.06),smoothstep(.80,1.,pct)*(.26+.65*woodAge));
diffuseColor.rgb=mix(diffuseColor.rgb,crossGrain,woundFace);
heightFibre=mix(heightFibre,.008*annualMark+.012*nB,woundFace);
`
const lamina=`
float u=abs(vFibre.x),t=vFibre.y,pivot=vFibre.z;
float cell=vmNoise(vec3(vFibre.x*8.,t*14.,pivot*8.1));
float pore=vmNoise(vec3(vFibre.x*35.,t*57.,pivot*8.1));
float diffusion=vmNoise(vec3(vFibre.x*2.4,t*5.2,pivot*8.1));
float rib=1.-smoothstep(.008,.064,u);
float trace=10.5*t-1.73*u-.41*u*u+cell*.095+pivot;
float varr=.011+fwidth(trace);
float secondary=(1.-smoothstep(.012,varr+.073,abs(fract(trace)-.5)))*clamp(1.-varr*2.,0.,1.);
float crossgrain=.5+.5*sin((t-.092*u+cell*.016)*360.);
crossgrain=mix(crossgrain,.5,clamp(fwidth(t)*76.,0.,1.));
float edge=smoothstep(.75,1.,u);
float heightFibre=.00037*cell+.00016*pore+.0008*rib+.00019*secondary;
diffuseColor.rgb*=(.64+.31*cell+.19*pore+.36*diffusion)*(1.-.063*crossgrain);
`
// Subtle branching veins in material coordinates, filtered in screen
// space. Petiole remains structurally and optically distinct from the blade.
const canopy=`
float t=clamp(vFibre.y,0.,1.),u=abs(vFibre.x),s=vFibre.z;
float chlorophyll=vmNoise(vec3(vFibre.x*4.1,t*6.2,s*72.));
float micro=vmNoise(vec3(vFibre.x*32.,t*53.,s*151.));
float veinT=8.4*t-1.68*u*(.49+.51*t)-.93*u*u+.21*s;
float footprint=fwidth(veinT), blade=smoothstep(-.034,.037,vFibre.y);
float row=(1.-smoothstep(.028,.089+footprint,abs(fract(veinT)-.5)))*max(0.,1.-footprint*1.8);
float branch=(.27+.51*(1.-u))*row;
float rib=(1.-smoothstep(.017,.048+fwidth(u)*.52,u))*(1.-.78*t*t);
float margin=smoothstep(.82,1.,u);
float strands=(branch*.42+rib*.58)*blade;
vec3 subtle=vec3(.093,.162,.038)*(1.+.16*chlorophyll);
diffuseColor.rgb*=.875+.22*chlorophyll+.083*micro;
diffuseColor.rgb=mix(diffuseColor.rgb,subtle,strands*.58);
diffuseColor.rgb*=1.-.064*margin*(chlorophyll+.31);
float heightFibre=blade*(.0019*rib+.0013*branch+.00031*micro);
`
const pigments={
  blade:`diffuseColor.rgb*=vec3(.74+.49*diffusion,.75+.21*cell,.69+.31*pore);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.223,.47,.158),(.63*rib+.29*secondary)*(1.-.37*u));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.548,.39,.07),edge*(.056+.27*pow(cell,3.))); `,
  petal:`diffuseColor.rgb*=mix(vec3(.788,.232,.121),vec3(1.24,1.15,1.018),smoothstep(.03,.87,t+cell*.26));
    diffuseColor.rgb*=.91+.1*crossgrain+.07*secondary; heightFibre*=.5;`,
  comb:`float enamel=sin(3.14159*(t+.23*pivot));
    float leafGold=smoothstep(.843,.991,u)*(.44+.56*pivot)+.96*rib+.43*secondary;
    leafGold+=.18*pow(max(0.,sin(18.*u-9.*t+pivot*2.)),5.)*sin(3.14159*t);
    diffuseColor.rgb*=vec3(.91+.3*cell,.68+.25*pore,.76+.32*diffusion);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.89,.414,.066),clamp(leafGold,.0,.79)*(.42+.58*enamel));
    heightFibre*=3.;`,
  vein:`diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.12,.38,.245),edge*cell*.28);`
}
const noise=`
varying vec3 vFibre,vTissue;
float vmHash(vec3 p){
  p=fract(p*.1031);
  p+=dot(p,p.yxz+33.33);
  return fract((p.x+p.y)*p.z);
}
float vmNoise(vec3 p){
  vec3 i=floor(p),s=fract(p);s=s*s*(3.-2.*s);
  float a=mix(mix(vmHash(i),vmHash(i+vec3(1,0,0)),s.x),
              mix(vmHash(i+vec3(0,1,0)),vmHash(i+vec3(1,1,0)),s.x),s.y);
  float b=mix(mix(vmHash(i+vec3(0,0,1)),vmHash(i+vec3(1,0,1)),s.x),
              mix(vmHash(i+vec3(0,1,1)),vmHash(i+vec3(1,1,1)),s.x),s.y);
  vec3 footprint=fwidth(p);
  float atten=1.-smoothstep(.26,1.37,max(max(footprint.x,footprint.y),footprint.z));
  return mix(.5,mix(a,b,s.z),atten);
}
`
const bump=`
vec3 sigmaX=dFdx(-vViewPosition),sigmaY=dFdy(-vViewPosition);
vec3 rx=cross(sigmaY,normal),ry=cross(normal,sigmaX);
float jacob=dot(sigmaX,rx);
vec3 gradH=dFdx(heightFibre)*rx+dFdy(heightFibre)*ry;
normal=normalize(normal-sign(jacob)*gradH/max(abs(jacob),length(gradH)*1.65+1.e-14));
`
const cortex=`
vec3 stemF=vFibre*vec3(3.3,3.3,2.13);
float silk=vmNoise(stemF*.62);
float ray=vmNoise(stemF*vec3(4.9,4.9,1.4)+silk*.31);
diffuseColor.rgb*=.43+.65*silk+.41*ray;
float widthR=abs(silk-.72);
float metallicRay=1.-smoothstep(.002,.052,widthR);
diffuseColor.rgb+=vec3(.12,.069,.01)*metallicRay*ray;

float heightFibre=.0019*silk+.0011*ray;
`
export function dressLiving(mesh){
  if(Array.isArray(mesh.material)){
    for(const material of mesh.material)dressLiving({geometry:mesh.geometry,material})
    return
  }
  const m=mesh.material,kind=m.userData?.cambium
  if(!kind||!mesh.geometry?.hasAttribute('fibre'))return
  const young=kind==='bark'?m.userData.sapling||0:0
  const old=kind==='bark'?wood:kind==='stem'?cortex:kind==='canopy'?canopy:lamina+pigments[kind]
  const body=young?`vec3 youngPigment=diffuseColor.rgb;
    `+old+`
    float softFiber=vmNoise(vFibre*vec3(14.,14.,6.1));
    diffuseColor.rgb=mix(diffuseColor.rgb,youngPigment*(.82+.27*softFiber),.88*saplingAge);
    heightFibre=mix(heightFibre,.00062*softFiber,saplingAge*.94);
  `:old
  m.customProgramCacheKey=()=>((kind==='bark'?'tissue.v3.':'tissue.v2.')+kind+(young?'.sapling':''))

  m.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec3 fibre; varying vec3 vFibre,vTissue;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvFibre=fibre;vTissue=position;')
    if(young)shader.uniforms.saplingAge={value:young}
    shader.fragmentShader=(young?'uniform float saplingAge;\n':'')+noise+shader.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>\n'+body)
      .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+bump)
  }
}
