// Closed, folded vascular tissues. The two skins meet on a continuously
// curved rim, with a midvein, fluting, taper and an independently folded tip.
// There is no alpha texture, billboard, intersecting leaf card or face copy.
import {organKey,V,UP,dir,PI,TAU,GA,sin,cos,min,max,abs,pow,mix,sat,smooth,rand} from './living-growth.js'
import {Skin,blend,tint} from './living-skin.js'
import {splitSection,appendSurface} from './organ-section.js'
import {growCanopyBlade} from './living-foliage.js'
const palette={
  leaf:[[.012,.073,.042],[.16,.37,.101],[.44,.59,.135]],
  fern:[[.021,.096,.045],[.239,.422,.101],[.593,.647,.148]],
  fungus:[[.126,.036,.006],[.56,.172,.031],[1,.734,.363]],
  blade:[[.006,.057,.037],[.016,.28,.149],[.262,.507,.157]],
  petal:[[.397,.042,.023],[.974,.406,.269],[1,.897,.676]],
  cherry:[[.452,.07,.013],[.997,.315,.057],[1,.805,.353]],
  filament:[[.281,.075,.002],[.86,.321,.028],[1,.67,.094]],
  fin:[[.013,.047,.097],[.024,.317,.363],[.392,.833,.523]],
  sensor:[[.022,.087,.094],[.22,.511,.376],[.962,.543,.092]]
}
export function makeOrgans(w){
  let leaf=new Skin(),bloom=new Skin()
  const isTree=w.id==='tree'
  function unfurl(o,centre,stats,line){
    const {a,phase,len,w:width,type}=o
    const floral=['petal','cherry','filament','sensor','fungus'].includes(type)
    const skin=floral?bloom:leaf
    const fine=type==='leaf'||type==='fern',fin=type==='fin',bracket=type==='fungus'
    const petal=type==='petal'||type==='cherry',stamen=type==='filament',sense=type==='sensor'
    const compact=type==='cherry'
    const n=fine?4:compact?4:fin?14:stamen?7:bracket?14:sense?15:petal?21:o.sepal?10:28
    const m=fine?5:compact?5:fin?14:stamen?6:bracket?16:sense?7:petal?24:o.sepal?12:36
    const [low,mid,hi]=palette[type],base=centre.clone(),fold=o.turn
    const heading=dir(a),cross=dir(a+PI*.5),bias=phase-.5
    const tier=o.tone||0
    const age=sat(o.age??1)
    let previous,tip
    const P=t=>{
      let pitch=fold,bow=0,s=0,h=0
      if(sense){
        s=t*.55;h=.62*t+.27*sin(t*PI)+.15*t*t
        bow=.18*sin(t*TAU)*t
      }else if(stamen){
        s=t*t*.63;h=t*.79;bow=bias*.18*t
      }else if(bracket){
        s=t;h=.106*sin(t*PI)+.062*t;bow=t*t*.11*bias
      }else if(petal){
        s=cos(pitch)*t*(.69+.31*t)+.09*sin(PI*t)
        h=t*sin(pitch)+.16*sin(PI*t)-.065*t*t
        bow=.21*bias*t*t
      }else{
        const sag=fin?.17+.21*phase:fine?.29:.44
        s=cos(pitch)*t+max(0,sin(pitch))*sag*t*t*.66
        h=sin(pitch)*t-sag*t*t*t+.13*sin(t*PI)
        bow=fin?(o.side||1)*(.038*sin(t*PI)+.23*t*t+.13*t*t*t):bias*.34*t*t+.06*t*sin(PI*t)
      }
      return base.clone().addScaledVector(heading,s*len).addScaledVector(cross,bow*len).addScaledVector(UP,h*len)
    }
    const start=skin.add(base,low,.71,0,0,phase)
    for(let i=1;i<n;i++){
      const t=i/n, θ=t*PI
      const p=P(t),tangent=P(t+.008).sub(P(t-.008)).normalize()
      const u=cross.clone().multiplyScalar(-1)
      u.addScaledVector(tangent,-u.dot(tangent)).normalize()
      u.applyAxisAngle(tangent,(.30+bias*.94)*sin(θ*.73)+(fin?(o.side||1)*(.3-.68*t):0))
      const v=tangent.clone().cross(u).normalize()
      let curve=sin(θ)**(bracket?.56:petal?.54:fin?.66:stamen?.36:.81)
      if(petal||bracket)curve*=.44+.86*t
      if(fin)curve*=1.23+.12*sin(14*t+phase*4)-.65*t
      if(type==='blade')curve*=(.41+.64*smooth(t/.41))*(1.03-.13*t)
      if(stamen||sense)curve=(.26+.74*Math.exp(-((t-.88)**2)/.011))
      const W=width*curve,thickness=W*(stamen||sense?1:bracket?.213:fin?.122:fine?.128:petal?.068:.075)
      const ring=[]
      for(let j=0;j<m;j++){
        const β=TAU*j/m,q=cos(β),z=sin(β),e=abs(q)
        const ridge=pow(1-e,4)
        const veins=(.5+.5*cos(39*t-6.5*e+phase*3))**5
        let relief
        if(stamen||sense)relief=0
        else if(bracket)relief=.13*cos(q*11+θ)+.13*sin(q*5.8+phase)-.28*q*q
        else if(fin)relief=e*e*(.41*sin(t*TAU*1.27+phase)+.12*cos(14*t+2*q))+.14*ridge
        else if(petal)relief=(.51-.27*age)*q*q+.061*sin(11*q+2*θ)*t-.1*ridge+.13*sin(14*t+q*5)*e**3
        else relief=.20*ridge+q*q*(.28+.17*sin(θ*2)+.22*(1-age))+.065*veins*(1-e)+.093*sin(θ*7+phase*4+q)*e**3
        const widthScale=1+.064*e*sin(21*t+3*phase)+(bracket?.086*cos(q*6+phase):0)
        const point=p.clone().addScaledVector(u,q*W*widthScale).addScaledVector(v,relief*W+z*thickness*(1+.61*ridge))
        if(bracket||petal)point.addScaledVector(tangent,-len*.125*e*e*t)
        const light=.76+.20*z+.04*cos(β*5+θ*3)+.11*t
        let p0=blend(low,mid,sat((fine?.48:.07)+1.18*t+.21*tier))
        let brightness=0
        if(fine)brightness=.13*tier+.24*t*t+.06*e*e
        else if(bracket)brightness=.72*smooth((t-.82)*7)+.23*veins
        else if(fin)brightness=.1*veins+.42*e**3+.42*t*t+.13*ridge
        else if(petal)brightness=.13*veins+.54*smooth((t-.26)*1.6)+.26*e*e
        else if(stamen||sense)brightness=smooth((t-.35)*2)
        else brightness=.44*ridge+.13*veins+.14*e**4+.13*t
        const c=tint(blend(p0,hi,sat(brightness)),light*(.96+.19*bias))
        ring.push(skin.add(point,c,.23+.23*(1-e)+.19*(1-t)+.06*z,q,t,phase))
      }
      if(!previous)skin.seal(start,ring,true);else skin.link(previous,ring)
      previous=ring
    }
    tip=P(1)
    skin.seal(skin.add(tip,hi,.23,0,1,phase),previous)
    if(!fine||o.phase>.73)line(base,tip,floral?[1,.33,.14]:[.17,.61,.38])
    stats.organs++
    stats[type]=(stats[type]||0)+1
  }
  function grow(o,c,axis,i,stats,line,attachment){
    leaf.owner=bloom.owner=organKey(axis,o)
    if(isTree&&o.type==='leaf'&&attachment){
      growCanopyBlade(leaf,o,axis,i,attachment,stats,line);return
    }
    if(o.type!=='bloom'){unfurl(o,c,stats,line);return}
    const small=o.cherry,age=o.age??1
    const len=o.len*(.43+.57*age),layers=small?1:3
    const count=small?5:7
    // A widening floret receptacle grows around the last stalk internode.
    if(!small){
      const root=axis.p[max(0,i-1)]
      for(let j=0;j<6;j++)unfurl({type:'blade',sepal:true,len:len*.52,w:o.w*.30,
        a:o.a+j*TAU/6,phase:rand(axis.seed,400+j),turn:1.23-.87*age,age,tone:.88},root,stats,line)
    }
    for(let h=0;h<layers;h++){
      const n=count-h
      for(let j=0;j<n;j++){
        const spin=o.a+TAU*j/n+h*GA,phase=rand(axis.seed,j+h*7+51)
        unfurl({type:small?'cherry':'petal',len:len*(1-.147*h)*(.91+.15*phase),
          w:o.w*(.36+.64*age)*(1-.19*h),a:spin,phase,
          turn:1.44-age*(1.29-.38*h)+(phase-.5)*.14,age,tone:phase*.34},c,stats,line)
      }
    }
    if(!small&&age>.14)for(let j=0;j<25;j++){
      const phase=rand(axis.seed,300+j)
      unfurl({type:'filament',len:len*(.29+.11*phase),w:o.w*.063,a:j*GA,phase,turn:1},c,stats,line)
    }
  }
  function emit(o,c,axis,i,stats,line,attachment){
    if(!o.sections?.length)return grow(o,c,axis,i,stats,line,attachment)
    // Isolate only this bud, not the rest of the canopy. Earlier scars and
    // detached pieces retain original per-owner ordinal identities.
    const prior={leaf,bloom},lines=[]
    leaf=new Skin();bloom=new Skin()
    grow(o,c,axis,i,stats,(a,b,color)=>lines.push({a,b,color}),attachment)
    const tissue={leaf,bloom}
    leaf=prior.leaf;bloom=prior.bloom
    for(const {site,elapsed} of o.sections){
      const section=splitSection(tissue[site.layer],site)
      if(!section){stats.unresolvedSections=(stats.unresolvedSections||0)+1;continue}
      const {retained,detached}=section
      tissue[site.layer]=retained
      stats.sections=(stats.sections||0)+1
      // The vascular line cannot continue into the released tip. Clip only
      // a line whose own terminal point left, not every sibling in a bloom.
      const rim=new Set(retained.tris.slice(-retained.cutCount)),centre=V()
      for(const v of rim){
        centre.add(V().fromArray(retained.xyz,v*3))
        const age=smooth(Math.min(1,elapsed/14)),shade=[.29-.16*age,.18-.11*age,.059-.03*age]
        for(let k=0;k<3;k++)retained.rgb[3*v+k]=mix(retained.rgb[3*v+k],shade[k],.45)
      }
      centre.multiplyScalar(1/rim.size)
      const lost=p=>detached.d.some((_,v)=>V().fromArray(detached.xyz,v*3).distanceToSquared(p)<1e-18)
      // The petiole centre at the second ring is not itself a rendered
      // vertex. When its entire collar departs, terminate both analytic
      // lines at the seam, instead of leaving an invisible phantom link.
      const collarLeft=isTree&&o.type==='leaf'&&[4,5,6,7].every(i=>detached.ordinals.includes(i))
      if(collarLeft&&lines.length===2){lines[0].b=centre;lines[1].gone=true}
      for(const path of lines)if(!path.gone){
        if(lost(path.a))path.gone=true
        else if(lost(path.b))path.b=centre
      }
    }
    appendSurface(leaf,tissue.leaf);appendSurface(bloom,tissue.bloom)
    for(const path of lines)if(!path.gone)line(path.a,path.b,path.color)
  }
  return {emit,leaf,bloom}
}
