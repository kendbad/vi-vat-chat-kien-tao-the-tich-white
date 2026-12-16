import {plantFeeding} from './living-plant-rooting.js'
// Local renewal needs both the existing donor's live branch and a viable bud
// beneath the cut. This is not full tree replacement, juvenile ageing, or
// making the old organ reappear. New buds carry independent replay identities.
export const INDUCED_SPANS=Object.freeze({tree:35,plant:34,fantasy:27})
const woody=new Set(['bough','branch','shoot','twig','coppice'])

function shootGuides(A,seat,bud,amount,h){
  const {UP,V,TAU,min,max,rand}=h,wood=bud.kind==='wood'
  const seed=bud.seed,R=A.r[seat],p=A.p[seat],heading=(bud.angle??(rand(seed,5)*TAU))+.54*(rand(seed,6)-.5)+.49
  const T=A.p[seat+1].clone().sub(A.p[seat-1]).normalize()
  let D=UP.clone().addScaledVector(T,-UP.dot(T))
  if(D.lengthSq()<.12){D=V(Math.cos(heading),0,Math.sin(heading));D.addScaledVector(T,-D.dot(T))}
  D.normalize().applyAxisAngle(T,.78*(rand(seed,8)-.45)+(bud.departure??0))
  const E=T.clone().cross(D).normalize()
  const length=wood?min(5.15,max(.47,3.8*bud.size)):.085+.055*rand(seed,29)
  const girth=wood?min(.55,R*.32,max(.027,bud.size*.33)):.0056
  const width=girth*(.72+.28*amount),radial=R*1.57+width*1.48
  const at=(d,t,side)=>p.clone().addScaledVector(D,d).addScaledVector(T,t).addScaledVector(E,side)
  return {heading,length,width,guides:[p,at(radial*.57,.025*length,0),at(radial,.047*length,length*.027),
    at(radial+.27*length,.15*length,.08*length),at(radial+.49*length,.32*length,.13*length),
    at(radial+.78*length,.60*length,.084*length),at(radial+.98*length,.90*length,.032*length)]}
}
function departure(w,host,end,bud,h){
  const origin=host.p[bud.seat],initial=shootGuides(host,bud.seat,bud,1,h)
  const radius=initial.guides[6].distanceTo(origin)+initial.width*2
  const neighbours=[]
  // Nearby living wood, including small twigs from earlier side forks,
  // is real material; don't grow through it. The severed crown is not.
  const collect=a=>{
    if(a!==host)for(let i=1;i<=a.last;i++){
      const p=a.p[i-1],y=a.p[i],span=p.distanceTo(y),u=a.r[i-1],v=a.r[i]
      if(p.distanceTo(origin)>radius+span+1.42*Math.max(u,v))continue
      neighbours.push({p,d:y.clone().sub(p),span:span*span,u,v})
    }
    for(const c of a.children)if(a!==host||c.at<end-1)collect(c)
  }
  collect(w.base)
  const offsets=[0,.64,-.64,1.23,-1.23,1.83,-1.83,2.45,-2.45,Math.PI]
  for(const angle of offsets){
    const {guides,width}=shootGuides(host,bud.seat,{...bud,departure:angle},1,h)
    let free=true
    for(let i=1;i<guides.length&&free;i++)for(let j=0;j<4&&free;j++){
      const q=guides[i-1].clone().lerp(guides[i],j/4)
      for(const n of neighbours){
        const d=q.clone().sub(n.p),t=n.span?h.sat(d.dot(n.d)/n.span):0
        const need=width*.92+1.42*h.mix(n.u,n.v,t)
        if(d.addScaledVector(n.d,-t).lengthSq()<need*need){free=false;break}
      }
    }
    if(free)return angle
  }
  return null
}

export function planInduced(w,a,parent,i,organ,serial,h){
  const {rand,key,min,max}=h
  if(organ?.induced||organ?.adultCohort||a.lateralRenewal||a.inducedStalk||a.adultCohort)return null
  const {id}=w
  let kind
  if(id==='tree'){
    if(w.treeBehavior!=='original'||organ||!parent||!woody.has(a.tag)||i<9)return null
    kind='wood'
  }else if(id==='plant'){
    if(organ?organ.type!=='bloom'||organ.i!==a.last:!parent||a.tag!=='stalk')return null
    if(w.moisture<.31)return null
    kind='bloom'
  }else if(id==='fantasy'){
    if(organ?organ.type!=='fin'||a.last-i>14:!parent||a.tag!=='siphon')return null
    kind='fin'
  }else return null
  const end=organ?a.last:i
  let base=0
  if(parent){
    const tangent=parent.p[min(parent.last,a.at+1)].clone().sub(parent.p[max(0,a.at-1)]).normalize()
    const anchor=parent.p[a.at]
    const neck=parent.r[a.at]+a.base*.53
    base=a.p.findIndex((p,j)=>{
      if(j===0||j>end)return false
      const d=p.clone().sub(anchor)
      return d.addScaledVector(tangent,-d.dot(tangent)).length()>=neck
    })
    if(base<1)return null
  }
  // Leave enough wood above the retained port for an unbroken wall and
  // no immediate neighbour sharing that port. Close-collar cuts qualify
  // only as removal, not regrowth.
  const lo=max(base+2,4),hi=organ&&kind==='fin'?min(end-3,i-2):end-3
  if(hi<lo)return null
  const occupied=j=>a.children.some(c=>c.at<end-1&&Math.abs(c.at-j)<2
    &&c.tag!=='root'&&c.seed!==a.localInducedBud?.seed) ||
    kind==='fin'&&a.organs.some(o=>o.type==='fin'&&o.i===j)
  const minimum=id==='tree'?.039:id==='plant'?.0018:.018
  let seat=hi
  while(seat>=lo&&(occupied(seat)||a.r[seat]<minimum))seat--
  if(seat<lo)return null
  const tissue=a.r[seat]
  const k=key(serial,200513+({tree:1,plant:2,fantasy:3}[id])*103)
  const wait=(kind==='fin'?4:5)+Math.floor(rand(k,16)*3)
  const span=(kind==='wood'?23:kind==='bloom'?22:16)+Math.floor(rand(k,17)*6)
  const bud={kind,seat,seed:k,wait,span,size:tissue,side:organ?.side||1,
    angle:organ?.a,host:a.seed,maxSpan:wait+span}
  if(kind==='wood'||kind==='bloom'){
    bud.departure=departure(w,a,end,bud,h)
    if(bud.departure===null)return null
  }
  return bud
}

// Rounded scan views already show a finite new organ on its first whole
// date. Insert its actual local expansion between its physiological birth
// and that first stamp, without modifying either saved endpoint.
function growingOrgan(w,e,phase,birth,elapsed,clock,smooth){
  if(w.previewPhase!==phase||Number.isInteger(phase))return 1
  const left=clock(Math.floor(phase)),right=clock(Math.ceil(phase))
  if(left>=birth||right<=birth)return 1
  return Math.max(.002,smooth((elapsed-birth)/(right-birth)))
}

export function expressInduced(w,a,e,phase,h){
  const bud=e.induced
  if(!bud||bud.seat>=a.last-1||a.localInducedBud||e.at>=(w.renewalStoppedAt??Infinity))return
  const {UP,V,PI,TAU,min,max,rand,key,mix,sat,smooth,newAxis,append}=h
  const fed=bud.kind==='bloom'?plantFeeding(w,e.at,phase,bud.maxSpan):null
  const elapsed=fed?fed.elapsed:min(phase,w.renewalStoppedAt??phase)-e.at
  const end=fed?fed.end:min(e.at+bud.maxSpan,w.renewalStoppedAt??Infinity)
  if(fed&&fed.possible<=bud.wait||w.renewalStoppedAt!==undefined&&elapsed<=bud.wait)return
  a.localInducedBud={...bud,at:e.at,pending:elapsed<=bud.wait,awaitingRoot:!!fed?.awaiting&&elapsed===0}
  if(elapsed<=bud.wait)return
  const stage=sat((elapsed-bud.wait)/bud.span),s=smooth(stage)
  const seed=bud.seed,seat=bud.seat
  const heading=(bud.angle??(rand(seed,5)*TAU))+.54*(rand(seed,6)-.5)+.49
  if(bud.kind==='fin'){
    const clock=t=>min(t,w.renewalStoppedAt??t)-e.at
    const germ=growingOrgan(w,e,phase,bud.wait,elapsed,clock,smooth)
    const len=(.32+.23*rand(seed,30))*(.19+.81*s)*germ
    append(a,seat,{type:'fin',a:heading,len,w:len*(.14+.04*rand(seed,31)),
      turn:.40+.38*s,phase:rand(seed,32),side:bud.side,age:s,tone:.61,induced:true,
      endsAt:end})
    return
  }
  const wood=bud.kind==='wood'
  const {guides,length:L,width}=shootGuides(a,seat,bud,s,h)
  const child=newAxis(a,seat,guides,wood?28:21,wood?12:10,width,
    wood?'coppice':'stalk',seed,.46+.54*s,a.order+1)
  child.lateralRenewal=wood
  child.inducedStalk=!wood
  child.regrowth=true;child.recovery=stage;child.recoveryEvent=e.serial
  child.regrowthEndsAt=end
  if(wood){
    for(let j=0;j<6;j++){
      const i=9+Math.round(3.25*j),K=key(seed,730+j)
      if(i>=child.last)continue
      const rate=smooth((child.last-i)/4)
      const len=min(1.5,max(.21,.42*L))*(.61+.36*rand(K,3))*(.41+.59*s)*rate
      append(child,i,{type:'leaf',a:heading+2.399963*j,len,w:len*(.24+.07*rand(K,5)),
        phase:rand(K,4),tone:.68+.25*rand(K,2),turn:.38+.68*rand(K,5),fresh:true})
    }
  }else{
    // A separate side stalk bears a tight bud first, then a new calyx and
    // unfolding flower. Old terminal organ ID is never reused.
    const bloom=smooth((stage-.33)/.67)
    if(stage>=.33){
      const clock=t=>plantFeeding(w,e.at,t,bud.maxSpan).elapsed
      const germ=growingOrgan(w,e,phase,bud.wait+.33*bud.span,elapsed,clock,smooth)
      const length=mix(.035,.108,bloom)*germ
      append(child,child.last,{type:'bloom',a:heading,len:length,w:length*.4,
        age:bloom,phase:rand(seed,86),induced:true,endsAt:child.regrowthEndsAt})
    }
  }
}
