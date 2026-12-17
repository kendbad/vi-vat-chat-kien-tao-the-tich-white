import {cleanSection} from './organ-section.js'
// Matter layer. All coordinates in metres. No scene/camera/GPU objects.
// A strand is a history of internodes, not a draw command. Its envelope
// depends on active distal sinks. Buds of the same lineage keep their IDs.
import {Vector3} from './vendor/three.module.js'
import {preserveLiving,phaseOf,previewTick} from './living-history.js'
import {extendLeader,TREE_REGENERATION_SPAN} from './living-resprout.js'
import {planInduced,expressInduced} from './living-induced.js'
import {plantRootWindows,plantFeeding} from './living-plant-rooting.js'
import {adultEpoch,adultTime,boundedAdultEnd,preservingHoldfast,lostSupportAnatomy,growAdultCohorts} from './living-adult.js'
export const V=(x=0,y=0,z=0)=>new Vector3(x,y,z)
export const UP=V(0,1,0), TAU=2*Math.PI, GA=Math.PI*(3-Math.sqrt(5))
export const {sin,cos,pow,sqrt,PI,max,min,abs}=Math
export const dir=a=>V(cos(a),0,sin(a))
export const sat=t=>min(1,max(0,t))
export const smooth=t=>sat(t)**2*(3-2*sat(t))
export const mix=(a,b,t)=>a+(b-a)*t
export function hash(x){
  x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b)
  return (x^(x>>>16))>>>0
}
export const rand=(a,n=0)=>hash(a+Math.imul(n,0x9e3779b9))/4294967296
export const key=(a,n)=>hash(a^Math.imul(n,0x85ebca77))
export const offset=(base,d,dx,h,t,dy=0)=>base.clone().addScaledVector(d,dx).addScaledVector(UP,h).addScaledVector(t||UP,dy)
export const frame=a=>[dir(a),dir(a+PI*.5)]
// Stable replay keys are independent of geometry order. Initiating a
// wound on a young branch keeps that cut on the same lineage as it ages.
export function axisKey(a,i){return key(a.seed,Math.max(1,i)+9631)}
export function organKey(a,o){return key(a.seed^hash(Math.round(o.phase*2147483647)),Math.round(o.a*4096)+1337)}
const smoothPath=(p,n)=>{
  const samples=[]
  for(let i=0;i<=n;i++){
    let f=(p.length-1)*i/n,j=min(p.length-2,Math.floor(f)),t=f-j
    const a=p[max(0,j-1)],b=p[j],c=p[j+1],d=p[min(j+2,p.length-1)]
    samples.push(b.clone().multiplyScalar(1-2.5*t*t+1.5*t*t*t)
      .addScaledVector(a,-.5*t+t*t-.5*t*t*t)
      .addScaledVector(c,.5*t+2*t*t-1.5*t*t*t).addScaledVector(d,-.5*t*t+.5*t*t*t))
  }
  return samples
}
function newAxis(parent,at,guides,n,ring,base,tag,seed,age=1,order=0){
  const p=smoothPath(guides,n),last=max(2,min(n,Math.floor(age*n+.5)))
  const a={p,last,n,ring,base,tag,seed,order,at,age,children:[],organs:[],cut:false}
  if(parent)parent.children.push(a)
  return a
}
function append(a,i,part){
  if(i<=a.last)a.organs.push({i,...part})
}
function setSink(a,world){
  let carry=0
  a.children.forEach(c=>{setSink(c,world)})
  let initial=0
  const load=new Float32Array(a.last+1)
  for(const c of a.children)load[c.at]+=c.base*c.base*(.25+.75*c.age)
  for(const o of a.organs)load[o.i]+=o.w*o.len*.001
  for(let i=a.last;i>=0;i--){carry+=load[i];load[i]=carry}
  initial=max(a.base*a.base*.4,carry)
  const radii=[],tissue=[]
  const isRoot=a.tag==='root',isWood=world.id==='tree'
  // Carry dwindles along the vascular trace. The old core stays in place even
  // after loss of an apex; cuts alter only the living sapwood allocation.
  for(let i=0;i<=a.last;i++){
    const t=i/a.n, taper=pow(max(.002,1-t),isRoot?.78:.73)
    const down=load[i]/initial, relAge=world.growth
    const shape=(.82+taper*.18)*(.8*taper+.16*sqrt(down)+.075)
    const flare=a.tag==='trunk'?1+.45*Math.exp(-t*13)+.068*sin(9*t+1):1
    const mature=.70+.30*sqrt(sat(a.age))
    // Unfurling tips remain fine even before their final length is reached.
    // Distal anatomy survives a pruning stroke as a broad exposed wound.
    const apical=a.cut?1:.25+.75*smooth((a.last-i)/min(6,.24*a.n))
    let r=a.base*mature*shape*flare*apical*(1+(isWood?.022:.012)*sin(17*t+rand(a.seed,11)*6))
    if(a.tag==='trunk'&&a.juvenile){
      const y=(a.p[i].y-a.p[0].y)/max(.001,a.p[a.last].y-a.p[0].y)
      r*=mix(1,.84-.65*sat(y)**.88,a.juvenile)
    }
    if(a.graft){
      // A wide trunk grows up and around a perennial birth collar.
      // Never use adult girth to relocate or close the small origin.
      const exit=smooth((i-a.graft.clearRow)/29)
      r=mix(min(r,a.graft.collar*(.90+.20*sqrt(i/a.n))),r,exit)
    }
    if(world.adultAge>0&&!a.adultCohort){
      const age=Math.log1p(world.adultAge/78)
      const wood=a.tag==='trunk'||a.tag==='bough'||a.tag==='branch'||a.tag==='root'
      if(isWood&&wood)r*=1+age*(a.tag==='root'?.064:.079)*(.64+.36*(1-t)**1.4)
      if(world.id==='plant')r*=1+age*.105*Math.exp(-t*(isRoot?3:11))
      if(world.id==='fantasy')r*=1+age*(a.tag==='keel'?.129:.055)*(.79-.30*t)
    }
    const neck=a.tag==='stem'||a.tag==='stalk'||a.tag==='keel'
    radii.push(max(a.memory?.[i]||0,neck?max(r,a.base*.29):r));tissue.push(min(.98,(isWood?.39:.28)+.27*shape+.19*relAge+.065*down))
  }
  a.r=radii;a.tissue=tissue;a.active=carry
}
const atFraction=(a,t)=>max(1,min(a.n-1,Math.round(t*a.n)))
function roots(stem,world){
  const k=world.seed,tree=world.id==='tree',fan=world.id==='fantasy'
  const vigor=wScale(world),total=tree?11:fan?9:7,young=stem.juvenile||0,
    live=tree?Math.round(5+6*vigor):fan?Math.round(5+4*vigor):7,size=tree?vigor:fan?.08*vigor:.006
  const reach=size*(1-.42*young),girth=size*(1-.57*young)
  for(let j=0;j<total;j++){
    const rank=j%2===0?j/2:Math.ceil(total/2)+(j-1)/2
    if(rank>=live)continue
    const seed=key(k,500+j),phi=j*TAU/total+rand(seed,2)*.22
    const [d,t]=frame(phi),i=tree?7+(j%3)*4:3+j%2
    if(i>=stem.last-1)continue
    const p=stem.p[i],len=reach*(25+rand(seed,3)*25)*(.65+.35*world.moisture)
    const e=(rand(seed,10)-.5)*.42,rock=rand(seed,5)
    const point=(s,h,side)=>offset(p,d,len*s,h-p.y,t,len*side)
    const root=newAxis(stem,i,[p,point(.27,p.y*.78+reach*2.2,0),
      point(.45,reach*(2.0+rock*3.0),e*.42),point(.63,reach*1.6,e*.82-.08),
      point(.82,reach*(.42+rock*1.2),e),point(1,-reach*.14,e*1.15+.04)],
      tree?37:19,tree?20:12,girth*(tree?3.0:2.1)*(1+.36*rock),'root',seed,.7+.3*world.growth)
    if(!tree)continue
    if(young)root.juvenile=young
    for(let h=0;h<4;h++){
      const i=13+h*6,K=key(seed,h+1)
      if(i>=root.last-1)continue
      const [e2,t2]=frame(phi+(h%2?-1:1)*(.55+rand(K)*.70))
      const b=root.p[i], L=(4+rand(K,2)*9)*(world.youth??1)*(1-.47*young), turn=rand(K,3)-.5
      const lateral=newAxis(root,i,[b,offset(b,e2,L*.35,-b.y*.43,t2,L*turn*.22),
        offset(b,e2,L*.65,-b.y*.88,t2,L*turn*.56),
        offset(b,e2,L,-b.y-.15,t2,L*turn*.77)],14,10,1.04*(1-.15*h)*(world.youth??1)*(1-.57*young),'root',K)
      if(young)lateral.juvenile=young
    }
  }
}
const wScale=w=>w.youth??1
// Ancient crown: broad horizontal fans in alternating tiers. Resource availability
// determines which lateral meristems activate, not just the final size.
function growTree(w){
  const {seed:k,growth:g,wind,moisture}=w
  const body=smooth((g-.14)/.58)
  const vigor=w.youth=.18+.82*body
  const lean=(rand(k,8)-.5)*7, b=wind*3
  const rise=mix(.113+.48*max(0,g-.15),.44+.56*sqrt(g),body)
  const axis=newAxis(null,0,[V(0,-.21,0),V(-2,9,1.4),V(2+lean,19,2),
    V(6+lean,29,-.2),V(3+lean,40,-3),V(-4+b,50,-1),V(-2+b,59,3),
    V(7+b,68,1),V(9+b,75,-4),V(6+b,83,-3),V(11+b,90,0)],
    170,78,7.65*vigor,'trunk',k,rise)
  // Only the upper leader lays down these additional axial increments;
  // established collar, roots and the lower wood do not get scaled up.
  if(w.adultAge>0){
    const extension=3.8*Math.log1p(w.adultAge/64);
    for(let i=1;i<=axis.n;i++)axis.p[i].y+=extension*smooth((i/axis.n-.58)/.42);
  }
  const young=w.treeBehavior==='original'&&g>=.15?1-smooth((g-.15)/.27):0
  if(young){
    // Form a short root collar before the long soft leader. Mesh rings
    // retain their old lineage IDs; only young tissue proportions change.
    axis.juvenile=young
    const old=axis.p.slice(),nut=old[0],last=axis.last,curve=dir(rand(k,869)*TAU)
    axis.base*=1-.67*young
    for(let i=1;i<=last;i++){
      const t=i/last,row=t**4.28*last,j=Math.floor(row)
      const q=old[j].clone().lerp(old[min(j+1,last)],row-j)
      const slender=q.sub(nut)
      slender.set(slender.x*.85,slender.y*.70,slender.z*.85)
      slender.addScaledVector(curve,.27*sin(t*PI)*t).add(nut)
      axis.p[i]=old[i].clone().lerp(slender,young)
    }
  }
  roots(axis,w)
  const n=10+Math.floor(2*rand(k))
  const phase=-.21+rand(k,2)*.7
  for(let i=0;i<n;i++){
    const s=key(k,i+32),a=phase+i*GA+rand(s,1)*.24,u=i/(n-1)
    const at=atFraction(axis,.345+u*.58)
    if(at>=axis.last-4)continue
    const age=sat(.24+(axis.last-at)/69), p=axis.p[at],[d,t]=frame(a)
    const L=(41+rand(s,2)*19)*(1-.65*pow(u,2.1))*vigor
    const h=(19+16*rand(s,4)-u*15)*vigor, drift=(rand(s,8)-.5)*L*.51
    const limbPoint=(v,y,r)=>offset(p,d,L*v,h*y,t,drift*v+r).addScaledVector(V(1),v*v*wind*8)
    const limb=newAxis(axis,at,[p,limbPoint(.18,.22,0),limbPoint(.32,.55,-2.4),
      limbPoint(.5,.68,.2),limbPoint(.71,.69,2.6),limbPoint(.83,.78,1.3),
      limbPoint(.93,.94,-1),limbPoint(1,1.03,0)],44,24,3.1*(1-.55*u)*vigor,'bough',s,age,1)
    for(let m=0;m<7;m++){
      const j=10+m*5,K=key(s,100+m)
      if(j>=limb.last-2 || rand(K,40)>.80+.26*moisture)continue
      const bend=(m%2?-1:1)*(.60+rand(K,2)*.76)
      const [D,E]=frame(a+bend),A=a+bend
      let q=limb.p[j], l=(10+rand(K,11)*10-j*.065)*vigor, y=(4.5+rand(K)*11)*vigor
      const twig=newAxis(limb,j,[q,offset(q,D,l*.26,y*.32),offset(q,D,l*.54,y*.45,E,(rand(K,6)-.5)*4),
        offset(q,D,l*.75,y*.74,E,1.5),offset(q,D,l,y,E,1.0)],19,12,
        1.25*(1-.58*j/limb.n)*(1-.35*u)*vigor,'branch',K,sat(.3+(limb.last-j)/15),2)
      makeFans(twig,A,w,1)
    }
    makeFans(limb,a,w,.72)
    if(age<.94)terminalLeaves(limb,a,w,.93)
    // Air roots and damp lianas get longer on the lee side.
    if(i<7 && g>.37){
      for(let j=0;j<2;j++){
        const K=key(s,770+j),q=10+Math.floor(rand(K)*20)
        if(q>=limb.last-2 || rand(K,4)>.45+.64*moisture)continue
        const b=limb.p[q], l=(8+rand(K,2)*20)*(.76+.38*moisture),tw=rand(K,11)*5
        const pts=[b]
        for(let h=1;h<=9;h++)pts.push(offset(b,d,1.2+.48*sin(tw+h),-l*h/9,t,.54*cos(tw+h*.91)))
        const vine=newAxis(limb,q,pts,42,8,.21,'vine',K,.65+.35*g,3)
        for(let z=6;z<vine.last;z+=2)append(vine,z,{
          type:'fern',a:z*GA+tw,len:.4+rand(K,z)*.78,w:.15,turn:-.6,phase:rand(K,z+3)})
      }
    }
  }
  // Seedling leaves belong to older primary nodes, not a tiny copy of
  // the later crown. At later phases their individual lifetimes resolve to
  // zero as the bough architecture takes over, taking no wood with them.
  for(let j=0;j<11;j++){
    const i=8+j*3, S=key(k,447+j),drop=.38+.015*j+rand(S,5)*.038
    const youth=smooth((drop-g)/.11)
    if(i>axis.last||youth<.016)continue
    const L=(1.17+1.24*rand(S,8))*(.29+.71*youth)*(1-.54*young)
    append(axis,i,{type:'leaf',a:phase+j*GA,len:L,w:L*.268,turn:.36+.78*rand(S,10),phase:rand(S,3),tone:youth,fresh:true})
  }
  // The expanding tip recruits successive (fixed) nodes for new
  // leaves. Older leaves remain attached to their own node until they
  // fade, so pruning one never pops it up a more recent internode.
  const tipLeaves=young?1-smooth((g-.31)/.10):0
  if(tipLeaves>.012){
    const nodes=[16,17,18,18,22,24,27,30,34,38,41,45,49,53,57,62,67,72,77,82]
    const height=axis.p[axis.last].y-axis.p[0].y
    for(const [j,i] of nodes.entries()){
      const elapsed=axis.last-i
      if(elapsed<1)continue
      const life=tipLeaves*(1-smooth((elapsed-7)/11))
      if(life<.012)continue
      const K=key(k,7911+j),a=phase+1.09+j*GA
      const len=(1.18+.39*rand(K,2)+.045*height)*(.52+.48*smooth(elapsed/4))*life
      append(axis,i,{type:'leaf',a,len,w:len*(.32+.08*rand(K,3)),
        turn:.19+.84*rand(K,4),phase:rand(K,8),tone:.75+.22*rand(K,3),fresh:true})
    }
  }
  // Old bark sustains host-specific bracket fungi and epiphytic rosettes.
  for(let j=0;j<10&&g>.39;j++){
    const s=key(k,160+j),spin=rand(s,3)*TAU,step=.27+rand(s,7)*.27
    for(let m=0;m<5;m++){
      const i=7+Math.floor(rand(s)*58)+m*2
      if(i>=axis.last-3)continue
      const L=(.64+rand(s,m+22)*1.3)*(1.3-.09*m)
      append(axis,i,{type:'fungus',a:spin+step*m,len:L,w:L*.97,turn:.22,phase:rand(s,m+20),host:true})
    }
    const i=23+Math.floor(rand(s,11)*51)
    if(i>=axis.last-2)continue
    for(let m=0;m<9;m++)append(axis,i,{type:'fern',a:spin+.07*m,len:1.1+rand(s,m+14)*1.9,w:.29,turn:.2+m*.18,phase:rand(s,m+55),host:true})
  }
  // Crown of the leader matures before the upper axils.
  makeFans(axis,phase+1.33,w,.65)
  return axis
}
function makeFans(axis,a,w,f){
  const seed=key(axis.seed,234),count=axis.order===2?5:4
  for(let j=0;j<count;j++){
    const i=Math.min(axis.last-2,atFraction(axis,axis.order===2?.27+.16*j:.77+.06*j))
    if(i<3||axis.last<5||i+1<axis.n*(axis.order===2?.27+.16*j:.77+.06*j)-1)continue
    const K=key(seed,j+1),A=a+(j%2?-1:1)*(.48+rand(K)*.94)
    const [d,t]=frame(A),q=axis.p[i]
    const sf=wScale(w),L=(4.3+rand(K,1)*5.8)*f*sf,H=(1.2+rand(K,3)*4.7)*sf
    const shoot=newAxis(axis,i,[q,offset(q,d,L*.28,H*.52),offset(q,d,L*.55,H*.67,t,.64),
      offset(q,d,L*.76,H*.76,t,.15),offset(q,d,L,H,t,-.64)],
      12,8,(.28+rand(K,8)*.18)*f*sf,'shoot',K,sat(.5+(axis.last-i)/8),3)
    // Alternate pairs of leaves around each secondary rachis.
    terminalLeaves(shoot,A,w,1)
    for(let m=0;m<3;m++){
      const pos=4+m*3,kk=key(K,201+m)
      if(pos>=shoot.last-1 || rand(kk,7)>.46+.62*w.moisture)continue
      const ang=A+(m%2?1:-1)*(.82+rand(kk,9)*.73),[e,b]=frame(ang),p=shoot.p[pos]
      const L2=(2.2+rand(kk,8)*2.6)*sf,H2=(.2+rand(kk)*2.27)*sf
      let twig=newAxis(shoot,pos,[p,offset(p,e,L2*.49,H2*.44,b,.3),offset(p,e,L2,H2)],
        6,6,.114*sf,'twig',kk,1,4)
      terminalLeaves(twig,ang,w,.79)
    }
  }
}
function terminalLeaves(a,angle,w,f){
  const k=a.seed,r=rand(k,33),n=6+Math.floor(3*w.moisture+rand(k,9)*1.6)
  for(let j=0;j<n;j++){
    const i=Math.round((.29+.71*j/(n-1))*a.n)
    if(i>a.last)continue
    const L=(1.69+rand(k,j+2)*1.47)*f*wScale(w)
    append(a,i,{type:'leaf',a:angle+(j%2?-1:1)*(.49+rand(k,j+40)*1.31),
      len:L,w:L*(.195+.075*r),turn:-.15+rand(k,j+23)*1.20,phase:rand(k,81+j),tone:r})
  }
  if(rand(k,74)<.12+.04*w.wind&&a.last===a.n&&w.growth>.36)
    append(a,a.n,{type:'bloom',a:angle,len:.88,w:.30,phase:r,cherry:true})
}
// A corm allocates to a leaf rosette first; once flowering, buds unfold
// in separate rank cohorts. Wet conditions support lateral flowers.
// Baseline stem growth and late flowering are separate clocks.
export const LATERAL_BLOOM_SPANS=Object.freeze([84,103,122])
function growPlant(w){
  const {seed:k,growth:g}=w,aim=rand(k,1)*TAU,[D,T]=frame(aim)
  const age=w.previewPhase??w.phase,flowering=age>100?age/100:g
  let p=[V(0,-.012,0)]
  for(let i=1;i<=8;i++){
    const t=i/8
    p.push(offset(V(),D,.115*t+.064*sin(6*t),.99*t,T,.09*sin(t*5.4)*t))
  }
  const a=newAxis(null,0,p,77,32,.025,'stem',k,.20+.8*smooth(g/.82))
  roots(a,w)
  for(let i=0;i<19;i++){
    const s=key(k,i+20),spin=i*GA+aim
    const age=sat((g+mix(.06,.13,smooth((g-.15)/.29))-i*.029)*4.9)
    if(age<.07)continue
    const L=(.44+rand(s,7)*.29)*(.52+.48*age)*(1-.017*i)
    append(a,6+Math.floor(i*.86),{type:'blade',a:spin,len:L,w:L*(.128+rand(s,2)*.091),
      turn:.5+i*.058+rand(s)*.25,phase:rand(s,4),age,tone:rand(s,6)})
  }
  for(let i=0;i<3;i++){
    const spin=aim+GA*(i+1),K=key(k,192+i),at=22+i*11
    if(at>=a.last-3 || w.moisture<.12+i*.21)continue
    const p=a.p[at],[d,t]=frame(spin)
    const b=newAxis(a,at,[p,offset(p,d,.129,.062),offset(p,d,.21,.142,t,.02),offset(p,d,.245,.266,t,.035),offset(p,d,.266,.36,t,.021)],
      35,15,.014,'stalk',K,sat(.36+(a.last-at)/44),1)
    append(b,15,{type:'blade',a:spin+.43,len:.22,w:.037,turn:.84,phase:rand(K),age:1,tone:.3})
    append(b,b.last,{type:'bloom',a:spin,len:.085,w:.035,phase:rand(K),
      age:smooth((flowering-.46-i*.19)/.38),endsAt:LATERAL_BLOOM_SPANS[i]})
  }
  if(g>.29)append(a,a.last,{type:'bloom',a:aim,len:.169,w:.067,phase:rand(k),age:smooth((g-.17)/.54)})
  return a
}
// Mist-filtering symbiont. Moisture opens its paired combs and funds a cohort
// of outer whorls. Spiralling terminal probes turn in the wind field.
function growFan(w){
  const {seed:k,growth:g,moisture,wind}=w
  const body=smooth((g-.15)/.51),vigor=w.youth=.42+.58*body
  const par=rand(k)*TAU,[D,T]=frame(par)
  const a=newAxis(null,0,[V(0,-.065,0),V(-.08,.68,.11),V(.24,1.65,.05),
    V(.33,2.2,-.13),V(-.05,3.4,-.18),V(-.32,4.5,.20),V(-.11,5.7,.15),V(.15,6.3,-.1)],
    94,39,.52*vigor,'keel',k,mix(.205+.57*max(0,g-.15),.27+.73*sqrt(g),body))
  if(w.adultAge>0){
    // The colony accretes above the settled holdfast. Filtration chambers
    // keep their old substrate attachment, not a larger copy of the root.
    const accretion=.48*Math.log1p(w.adultAge/82);
    for(let i=1;i<=a.n;i++)a.p[i].y+=accretion*smooth((i/a.n-.31)/.69);
  }
  roots(a,w)
  const n=8+Math.floor(3*moisture)
  for(let j=0;j<n;j++){
    const s=key(k,j+71),phi=par+j*GA,at=12+j*7,[d,t]=frame(phi)
    if(at>a.last-5)continue
    const p=a.p[at],H=(2.1+rand(s)*1.43)*vigor,R=(2.4+rand(s,2)*1.66)*(1-.045*j)*vigor
    const curl=wind*(.78+.17*j),pts=[p]
    for(let b=1;b<=16;b++){
      const u=b/16
      const radial=R*(sin(u*PI*.96)*.64+u*.36)+R*.12*sin(u*TAU*1.1)
      pts.push(offset(p,d,radial,H*(.65*u+.38*(1-cos(u*PI))-.11*u*u),t,curl*sin(u*PI*.87)))
    }
    const arm=newAxis(a,at,pts,64,18,.179*(1-.032*j)*vigor,'siphon',s,sat(.33+(a.last-at)/40),1)
    for(let m=0;m<23;m++){
      const i=9+Math.floor(m*2.36),S=key(s,m+820),f=m/22
      const L=(.22+1.19*sin(PI*f)**.71)*(.58+.44*moisture)*(1-.036*j)*(.67+.4*rand(S,66))*vigor
      if(i>arm.last)continue
      for(const sign of [-1,1])append(arm,i,{type:'fin',a:phi+sign*(.86+.51*moisture+.34*sin(j+f*7)+rand(S,105)*.24),len:L*(.86+.37*rand(S,32+sign)),
        w:L*(.159+.031*f),phase:rand(S),turn:.03+.67*f+.47*rand(S,42),side:sign,tone:f})
      if(rand(S,12)<.42)append(arm,i,{type:'sensor',a:phi,len:L*(.67+.8*rand(S,3)),w:.028,phase:rand(S,2),turn:.53+f*.83})
    }
    for(let h=0;h<Math.round(2+3*body);h++)append(arm,arm.last,{type:'sensor',a:phi+h*1.19,len:.45+rand(s,h+5)*.98,w:.022,phase:rand(s,h+2),turn:.66+h*.19})
  }
  for(let i=0;i<Math.round(3+14*body);i++)append(a,a.last,{type:'fin',a:par+i*GA,len:(.49+rand(k,i+37)*.81)*vigor,w:.18,
    phase:rand(k,i),turn:.59+.76*i/17,side:i%2?-1:1,tone:i/17})
  return a
}
function prune(world,edit){
  if(world.treeBehavior==='original'&&edit.tool)return
  const p=V(edit.x,edit.y,edit.z),r=Math.max(0,Number(edit.r)||0)
  let best=Infinity,pick,inStem=false,direct
  if(Number.isInteger(edit.bud)){
    const visit=a=>{
      if(direct)return
      for(let i=1;i<=a.last;i++)if(axisKey(a,i)===edit.bud){direct={a,i};return}
      for(const organ of a.organs)if(organKey(a,organ)===edit.bud){direct={a,i:organ.i,organ};return}
      a.children.forEach(visit)
    }
    visit(world.base)
    // When a specific meristem has yet to develop, do not prune another.
    if(!direct)return
  }
  function walk(a){
    for(let i=1;i<=a.last;i++){
      const v=a.p[i].clone().sub(a.p[i-1]),l=v.lengthSq()
      const t=sat(p.clone().sub(a.p[i-1]).dot(v)/max(.00001,l))
      const hit=v.multiplyScalar(t).add(a.p[i-1])
      const radius=mix(a.r[i-1],a.r[i],t),distance=p.distanceTo(hit)-radius
      const inner=distance<-.31*radius
      if(inner&&!inStem || distance<best && (!inStem || inner)){
        best=distance;pick={a,i};inStem=inner
      }
    }
    if(!inStem)for(const o of a.organs){
      const point=offset(a.p[o.i],dir(o.a),o.len*.58*cos(o.turn||0),o.len*.58*sin(o.turn||0))
      const distance=point.distanceTo(p)-o.len*.42
      if(distance<best){best=distance;pick={a,i:o.i,organ:o}}
    }
    a.children.forEach(walk)
  }
  if(edit.tool==='matter'){
    if(direct&&direct.a===world.base&&world.id==='tree'&&!direct.organ&&r>0&&[edit.x,edit.y,edit.z].every(Number.isFinite))
      world.wounds.push({p,r,i:direct.i})
    return
  }
  if(direct)pick=direct
  else {
    walk(world.base)
    if(!pick||best>r+world.unit*.3)return
  }
  const {a,i,organ}=pick
  if(organ){
    a.organs=a.organs.filter(o=>o!==organ&&(direct||a.p[o.i].distanceTo(p)>r))
  }else{
    a.last=max(a===world.base?3:2,i)
    a.cut=true;a.organs=a.organs.filter(o=>o.i<a.last)
    a.children=a.children.filter(c=>c.at<a.last-1)
  }
  world.cuts++;world.applied++
  setSink(world.base,world)
}
function baseline(id,{seed=1731,growth=1,moisture,wind,treeBehavior,previewPhase,adultStart,adultTick,finiteAdultEnd}={}){
  const tick=previewTick(previewPhase),epoch=adultEpoch(adultStart)
  const w={id,seed:seed>>>0,growth:sat(tick===null?growth:tick/100),
    phase:tick===null?phaseOf(growth):Math.floor(tick),...(tick===null?{}:{previewPhase:tick}),
    cuts:0,wounds:[],crosscuts:0,applied:0,
    unit:id==='tree'?1:id==='plant'?.015:.14,
    moisture:sat(moisture??(.46+.46*rand(seed,289))),wind:wind??(.25+.61*rand(seed,18))}
  if(id==='tree'&&treeBehavior==='original')w.treeBehavior=treeBehavior
  if(epoch!==null){
    const end=boundedAdultEnd(finiteAdultEnd,epoch),clock=adultTick??tick??w.phase
    w.adultStart=epoch;w.adultAge=adultTime(Math.min(clock,end??clock),epoch)
    if(end!==null)w.finiteAdultEnd=end
  }
  w.base=id==='plant'?growPlant(w):id==='fantasy'?growFan(w):growTree(w)
  setSink(w.base,w)
  if(w.adultAge>0&&adultViable(w)){
    growAdultCohorts(w,{UP,V,GA,TAU,dir,rand,key,min,max,mix,smooth,newAxis,append})
    setSink(w.base,w)
  }
  return w
}

export function plannedWeather(seed){
  const s=seed>>>0
  // The historic studio specimen is intact. Natural weather may break an
  // existing branch in other lineages; no weather operation drills a hole.
  if(s===1731||rand(s,53271)>.45)return null
  return 33+Math.floor(rand(s,53272)*44)
}
function naturalStage(id,opts){
  if(id!=='tree')return null
  const seed=opts.seed??1731,at=plannedWeather(seed)
  if(at==null)return null
  if((previewTick(opts.previewPhase)??phaseOf(opts.growth))<at)return {at,e:{bud:null}}
  const a=baseline('tree',{...opts,growth:at/100,previewPhase:undefined}).base
  const limbs=a.children.filter(b=>b.tag==='bough'&&b.last>=18)
  const b=limbs[Math.floor(rand(seed,53273)*limbs.length)]
  if(!b)return {at,e:{bud:null}}
  const i=max(5,min(b.last-3,Math.floor(b.last*(.53+.12*rand(seed,53274)))))
  return {at,e:{bud:axisKey(b,i),...b.p[i],r:.8}}
}
function exactTarget(a,bud,parent=null){
  if(!Number.isInteger(bud))return null
  for(let i=1;i<=a.last;i++)if(axisKey(a,i)===bud)return {a,i,parent}
  for(const organ of a.organs)if(organKey(a,organ)===bud)return {a,i:organ.i,organ,parent}
  for(const child of a.children){
    const found=exactTarget(child,bud,a)
    if(found)return found
  }
  return null
}
function stampGrowth(w,{e,at,source},hit){
  const {a,i,organ,parent}=hit,tool=e.tool??'prune'
  const classic=w.treeBehavior==='original'
  if(classic&&tool!=='prune')return null
  if(Object.hasOwn(e,'sectionV1')&&(!organ||tool!=='prune'||!cleanSection(e.sectionV1)))return null
  if(tool==='matter'||tool==='bore-through'||tool==='crosscut'){
    // The explicit trunk tools never become ordinary pruning on a miss.
    if(w.id!=='tree'||a!==w.base||organ||i<5||i>a.last-3)return null
  }
  const R=a.r[i]
  if(tool==='bore-through'&&(R<.51||R>min(4.8,e.r*1.18)))return null
  if(!organ&&Math.max(a===w.base?3:2,i)>=a.last)return null // no further stem to sever
  // Tỉa mạch on the primary wood already removes the entire stem above
  // the hit. Its living remainder must receive the same growth response as
  // Cắt ngang. Keep the selected tool and timestamp in the saved action.
  const role=!classic&&tool==='prune'&&w.id==='tree'&&a===w.base&&!organ?'crosscut':tool
  // Keep root lineages that were alive below the cut, not the roots
  // that the intact seed would have added at some future age.
  const roots=role==='crosscut'?[]:null
  if(roots){
    const appendRoots=q=>{roots.push(q.seed);for(const c of q.children)if(c.tag==='root')appendRoots(c)}
    for(const c of a.children)if(c.tag==='root'&&c.at<i-1)appendRoots(c)
  }
  const serial=key(e.bud,100513+at*2137)
  const induced=!e.sectionV1&&source==='manual'&&role==='prune'&&w.renewalStoppedAt===undefined&&
    (w.id==='plant'?hasPlantRootAnatomy(w):hasRootSupply(w))?
    planInduced(w,a,parent,i,organ,serial,{UP,V,TAU,rand,key,min,max,sat,mix}):null
  return {...e,role,at,source,i,axis:a.seed,R,root:a===w.base,roots,induced,
    rootPruned:w.id==='tree'&&a.tag==='root'&&!organ,
    ...(w.adultStart===undefined?{}:{adultSupportEdit:!organ&&(a===w.base||a.tag==='root')&&
      role!=='matter'&&role!=='bore-through'}),
    ...(w.id==='plant'&&!organ&&(a===w.base||a.tag==='root')?{plantRootEdit:true}:{}),
    serial,wasOrgan:!!organ,
    memory:(classic&&source==='manual')||organ||role==='matter'||role==='bore-through'?undefined:a.r.slice(0,i+1)}
}
function hasRootSupply(w){
  // The living circuit needs a continuous root with an extant amount of
  // tissue in its bed (the model's substrate starts at Y=0). A severed
  // collar touching the bed is not a root, and a root label alone proves
  // nothing. Juvenile or subsurface tissue needn't be prominent in the view.
  const feeds=parent=>parent.children.some(root=>{
    if(root.tag!=='root'||root.at>=parent.last-1)return false
    const seat=parent.p[root.at],neck=parent.r[root.at]
    const direction=parent.p[root.at+1].clone().sub(parent.p[max(0,root.at-1)]).normalize()
    const inBed=(p,foot)=>{
      if(p.y<0)return true
      // Don't count an overlapping internal flare of the stump/root
      // socket as fresh uptake. The outward root skin must leave that
      // socket and touch substrate. No dependency on mesh visibility.
      if(p.y>=foot)return false
      const d=p.clone().sub(seat),along=d.dot(direction)
      return d.lengthSq()-along*along>neck*neck
    }
    for(let i=1;i<=root.last;i++){
      const a=root.p[i-1],b=root.p[i],length=a.distanceTo(b)
      if(length<=1e-6*w.unit)continue
      const vertical=sqrt(max(0,1-((b.y-a.y)/length)**2))
      if(inBed(a,root.r[i-1]*vertical)||inBed(b,root.r[i]*vertical))return true
    }
    return feeds(root)
  })
  return feeds(w.base)
}
export function adultViable(w){return preservingHoldfast(w,hasRootSupply)}
function hasPlantRootAnatomy(w){
  return w.base.children.some(r=>r.tag==='root'&&r.at<w.base.last-1&&r.last>=2&&
    r.p[r.last].distanceToSquared(r.p[0])>1e-8*w.unit*w.unit)
}
function preparePlantRooting(w,log,legacy,options){
  const structural=log.filter(e=>e.plantRootEdit)
  w.plantRootWindows=plantRootWindows(options,structural,legacy,t=>{
    const test=baseline('plant',{...options,growth:t/100,previewPhase:undefined})
    for(const e of legacy)prune(test,e)
    for(const e of structural){
      if(e.at>t)break
      const hit=exactTarget(test.base,e.bud)
      if(!hit||hit.a.seed!==e.axis||hit.i!==e.i||hit.organ)continue
      const {a,i}=hit
      a.last=Math.min(a.last,max(a===test.base?3:2,i))
      a.cut=true;a.memory=e.memory
      a.organs=a.organs.filter(o=>o.i<a.last)
      a.children=a.children.filter(c=>c.at<a.last-1)
      setSink(test.base,test)
    }
    return hasRootSupply(test)
  })
}
function canTreeContinue(w,event){
  if(w.id!=='tree'||w.treeBehavior==='original'||event.role!=='crosscut'&&!event.rootPruned)return true
  return hasRootSupply(w)
}
function canRenewAfter(w,event){
  if(w.id==='plant')return !event.plantRootEdit||hasPlantRootAnatomy(w)
  if(w.id==='tree'&&w.treeBehavior!=='original'||event.wasOrgan||event.role==='matter'||event.role==='bore-through')return true
  if(!event.root&&!event.rootPruned&&w.id==='tree')return true
  return hasRootSupply(w)
}
function emerging(w,a,event,elapsed,phase){
  const age=elapsed
  // Defensive recovery is a different axis lineage, not restoration of
  // the severed apex. Other cuts taken on these buds remain replayable.
  const isTree=w.id==='tree',fan=w.id==='fantasy'
  if(!event.root&&event.source!=='weather')return
  // The lowest surface cut can leave only three host rings. Its narrow
  // living collar has room for one bud at ring 1, not four side sockets.
  const lowest=isTree&&event.role==='crosscut'&&a.last===3
  const n=isTree?(lowest?1:event.source==='weather'?2:4):2
  const yr=isTree?4:fan?5:3,rate=isTree?31:fan?18:16
  for(let j=0;j<n;j++){
    const K=key(event.serial,731+j),delay=yr+j*(isTree?1.7:.8)+2*rand(K,2)
    const tau=age-yr-j*(isTree?1.7:.8)-2*rand(K,2)
    if(tau<=0)continue
    const s=sat(tau/rate),turn=rand(K,3)*.5+j*GA+rand(event.serial,7)*TAU
    const [D,E]=frame(turn),at=lowest?1:max(2,a.last-3-j*(isTree?2:1))
    if(at>=a.last-1)continue
    const p=a.p[at],R=a.r[at],height=(isTree?7.6:fan?1.5:.56)*(0.75+.54*rand(K,8))
    const spread=(isTree?2.95:fan?1.23:.18)*(.75+.70*rand(K,19))
    const stem=newAxis(a,at,
      [p,offset(p,D,R*1.14,height*.115,E,spread*.10),offset(p,D,R*1.26+spread*.45,height*.33,E,spread*.36),
        offset(p,D,R*1.23+spread*.73,height*.66,E,spread*.57),offset(p,D,R*1.21+spread,height,E,spread*.67)],
      isTree?32:22,isTree?12:fan?12:9,
      (isTree?.67:fan?.12:.016)*(.71+.29*rand(K,45))*(.74+.26*s),
      isTree?'coppice':fan?'renewal':'rhizome-shoot',K,.29+.71*s,1)
    stem.regrowth=true;stem.recovery=s;stem.recoveryEvent=event.serial
    stem.regrowthEndsAt=w.id==='plant'?plantFeeding(w,event.at,phase,Math.ceil(delay+rate)).end:
      event.at+Math.ceil(delay+rate)
    if(isTree){
      terminalLeaves(stem,turn,w,.37+.34*s)
      if(j===0&&event.role==='crosscut')
        extendLeader(w,a,stem,event,elapsed,turn,{V,UP,GA,PI,sat,smooth,min,max,sin,cos,mix,rand,key,dir,frame,offset,smoothPath,newAxis,makeFans,terminalLeaves})
      else if(s>.56)makeFans(stem,turn,w,.41)
    }else if(fan){
      for(let i=4;i<=stem.last;i+=2){
        const plantKey=key(K,i),f=i/stem.n,L=.26+.35*s+.19*rand(plantKey)
        for(const side of [-1,1])append(stem,i,{type:'fin',a:turn+side*(1.1+.23*f),len:L,
          w:L*(.09+.087*s),phase:rand(plantKey,5+side),turn:.26+.46*f,tone:.31+.44*s,side})
        if(i===stem.last-1)append(stem,i,{type:'sensor',a:turn,len:.14+.37*s,w:.017,phase:rand(plantKey,8),turn:.77})
      }
    }else{
      for(let i=4;i<=stem.last;i+=3){
        const K2=key(K,i),L=.16+.29*s+.055*rand(K2)
        append(stem,i,{type:'blade',a:turn+i*.85,len:L,w:L*(.127+.056*rand(K2,4)),
          phase:rand(K2,3),turn:.47+.41*rand(K2,7),age:s,tone:.49})
      }
      if(s>.74)append(stem,stem.last,{type:'bloom',a:turn,len:.062+.061*s,w:.041,phase:rand(K,11),age:smooth((s-.74)/.26)})
    }
  }
}
function applyGrowth(w,event,phase){
  const hit=exactTarget(w.base,event.bud)
  // A terminal bloom/fin moves to the newest ring as its host grows.
  // Its bud and host are the same identity; retain an organ edit instead
  // of making it reappear. A ring/wood action still requires the exact ring.
  if(!hit||hit.a.seed!==event.axis||!!hit.organ!==event.wasOrgan||(!event.wasOrgan||w.id==='tree')&&hit.i!==event.i)return false
  const {a,i,organ}=hit
  const classicManual=w.treeBehavior==='original'&&event.source==='manual'
  const elapsed=max(0,phase-event.at)
  if(event.role==='matter'||event.role==='bore-through'){
    w.wounds.push({p:V(event.x,event.y,event.z),r:event.r,i,form:'timeline',
      through:event.role==='bore-through',at:event.at,extent:event.R,elapsed,serial:event.serial})
    return true // final addressability checked against the visible wood in Form.
  }
  if(organ&&event.sectionV1){
    // A cut across the blade does not evict its socket or start an unrelated
    // replacement shoot. Only the detached side leaves the conducting graph.
    ;(organ.sections??=[]).push({site:event.sectionV1,elapsed})
  }else if(organ){
    a.organs=a.organs.filter(o=>o!==organ)
  }else {
    if(a.last===i)return false
    a.last=max(a===w.base?3:2,i)
    a.cut=true
    a.trauma=classicManual?undefined:{duration:elapsed,phase:event.at,cause:event.source,event:event.serial}
    a.memory=event.memory
    a.organs=a.organs.filter(o=>o.i<a.last)
    a.children=a.children.filter(c=>c.at<a.last-1)
    if(a.localInducedBud?.seat>=a.last-1)delete a.localInducedBud
    if(event.role==='crosscut'){
      w.crosscuts++
      const retained=new Set(event.roots)
      const keepRoots=q=>{
        q.children=q.children.filter(c=>c.tag!=='root'||retained.has(c.seed))
        for(const c of q.children)if(c.tag==='root')keepRoots(c)
      }
      keepRoots(a)
      w.recoveryDue=Math.max(w.recoveryDue||0,event.at+TREE_REGENERATION_SPAN)
    }
    // Hold the pre-injury wood section. New allocation feeds tissue only.
    for(let j=0;j<=a.last;j++)a.r[j]=max(a.r[j],event.memory?.[j]||0)
    // A cut above an already attached replacement does not create a
    // second competing skeleton. If the old bud was severed our usual
    // attachment filter removed it; then a new lineage may emerge.
    if(!classicManual&&(event.role!=='crosscut'||!a.children.some(c=>c.replacement))&&(w.id==='tree'||w.id==='plant'&&hasPlantRootAnatomy(w)||w.id==='fantasy'&&hasRootSupply(w))){
      const livingElapsed=w.id==='plant'?plantFeeding(w,event.at,phase,38).elapsed:
        w.growthHaltedAt===undefined?elapsed:max(0,min(phase,w.growthHaltedAt)-event.at)
      emerging(w,a,event,livingElapsed,phase)
    }
  }
  if(event.induced)expressInduced(w,a,event,phase,{UP,V,PI,TAU,min,max,rand,key,mix,sat,smooth,newAxis,append})
  if(event.source==='manual')w.applied++
  w.cuts++
  setSink(w.base,w)
  return true
}
export function growMatter(id,options={}){
  const edits=Array.isArray(options.edits)?options.edits:[]
  // V1/V2 edits with no event stamp still refer to the original baseline.
  // Do not enable a simulated accident on documents with such an edit,
  // but fresh seeds keep their reproducible seeded accident/no accident.
  if(edits.some(e=>e?.at!=null)||id==='tree'&&plannedWeather(options.seed??1731)!=null&&!edits.some(e=>e?.at==null)){
    return preserveLiving(options,{
      id,baseline:(growth,previewPhase,adultTick)=>baseline(id,{...options,growth,previewPhase,adultTick}),
      prune,target:exactTarget,stamp:stampGrowth,apply:applyGrowth,canContinue:canTreeContinue,canRenewAfter,
      keepAdultSupport:adultEpoch(options.adultStart)===null?undefined:
        (w,e)=>!e.adultSupportEdit||
          (e.at>=w.adultStart?adultViable(w):!lostSupportAnatomy(w)),
      observeCut:options.observeCut,
      prepare:id==='plant'?(w,log,legacy)=>preparePlantRooting(w,log,legacy,options):undefined,
      natural:opts=>edits.some(e=>e?.at==null)?null:naturalStage(id,opts)
    })
  }
  const w=baseline(id,options)
  for(const edit of edits)prune(w,edit)
  return w
}
