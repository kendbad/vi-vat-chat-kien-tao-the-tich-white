import {STEM_SCAR_SPAN,BORE_RIM_SPAN} from './living-history.js'
// Form layer. Inflate conducting internodes into a single two-manifold.
// A fork removes cells from the *parent differential surface*, then
// reparameterizes those boundary vertices into the outgoing vascular annulus.
// No primitive stems, collared tube ends, voxels or per-branch meshes.
import {axisKey,V,UP,dir,PI,TAU,sin,cos,max,min,pow,abs,mix,sat,smooth,rand} from './living-growth.js'
export class Skin {
  xyz=[];rgb=[];d=[];tris=[];fibre=[];buds=[];ordinals=[]
  #owner=0;#ordinal=0;#end=new Map()
  get owner(){return this.#owner}
  set owner(next){
    if(next===this.#owner)return
    if(this.#ordinal)this.#end.set(this.#owner,this.#ordinal)
    this.#owner=next;this.#ordinal=this.#end.get(next)||0
  }
  add(p,c,d,f=0,h=0,k=0){
    this.xyz.push(p.x,p.y,p.z);this.rgb.push(c[0],c[1],c[2]);this.d.push(d)
    this.fibre.push(f,h,k);this.buds.push(this.owner);this.ordinals.push(this.#ordinal++)
    return this.d.length-1
  }
  pos(i){return V().fromArray(this.xyz,i*3)}
  tri(i,j,k){this.tris.push(i,j,k)}
  link(a,b){
    // Zipper unequal section counts while keeping the local winding.
    const n=a.length,m=b.length
    let i=0,j=0
    while(i<n||j<m){
      if((i+1)*m<=(j+1)*n){this.tri(a[i%n],a[(i+1)%n],b[j%m]);i++}
      else{this.tri(a[i%n],b[(j+1)%m],b[j%m]);j++}
    }
  }
  seal(centre,ring,first=false){
    for(let j=0;j<ring.length;j++)first?this.tri(centre,ring[(j+1)%ring.length],ring[j]):this.tri(centre,ring[j],ring[(j+1)%ring.length])
  }
}
export const blend=(a,b,f)=>[mix(a[0],b[0],f),mix(a[1],b[1],f),mix(a[2],b[2],f)]
export const tint=(c,f)=>[c[0]*f,c[1]*f,c[2]*f]
const mod=(i,n)=>(i%n+n)%n
const project=(p,n)=>p.clone().addScaledVector(n,-p.dot(n)).normalize()
function firstRing(axis,socket){
  if(!socket)return 0
  for(let i=1;i<=axis.last;i++){
    const v=axis.p[i].clone().sub(socket.c)
    const relief=v.addScaledVector(socket.T,-v.dot(socket.T)).length()
    const needed=axis.lateralRenewal||axis.inducedStalk||axis.adultWeld?socket.R*1.33+axis.r[i]*1.32:
      socket.R+(axis.graft?axis.graft.collar*.37:axis.base*.53)
    if(relief>=needed)return i
  }
  return -1
}
function frames(axis,begin,socket){
  const result=[],{p,last}=axis
  let u
  for(let i=begin;i<=last;i++){
    const tangent=p[min(last,i+1)].clone().sub(p[max(i-1,0)]).normalize()
    let guide=u||socket?.guide||V(1)
    if(abs(tangent.dot(guide))>.999)guide=abs(tangent.z)>.85?V(1):V(0,0,1)
    u=project(guide,tangent)
    result[i]={T:tangent,u,v:tangent.clone().cross(u)}
  }
  return result
}
function skinPigment(w,a,theta,t,girth,rad,carve,stretch){
  const {id,moisture}=w
  const ridge=sat(.49+.44*carve)
  const speckle=1+.06*sin(theta*23+stretch*1.03)+.035*cos(t*93+theta*31)
  if(id==='tree'){
    if(a.tag==='coppice'){
      const young=blend([.095,.076,.028],[.13,.238,.064],ridge*.71*(1.04-.42*a.recovery))
      const lignified=smooth(((a.replacement?.maturity||0)-.35)/.65)
      return tint(blend(young,blend([.088,.048,.023],[.253,.145,.074],ridge),lignified),speckle)
    }
    const vine=a.tag==='vine'
    const wood=blend(vine?[.040,.047,.015]:[.079,.048,.035],vine?[.31,.33,.063]:[.301,.195,.126],ridge)
    const green=.5+.25*sin(3*theta+sin(stretch*.16))+.17*cos(14*theta+stretch*.51)+.13*sin(7*theta-stretch*.41)
    const wet=sat((green-.85+moisture*.17+rad.y*.24+(a.tag==='root'?.12:0))*4.5)
    const lichen=blend([.032,.078,.017],[.29,.37,.091],ridge)
    const cambium=tint(blend(wood,lichen,.41*wet),(.71+.27*max(0,rad.y)+.12*max(0,rad.x))*speckle*(a.order>=3?.82:1.03))
    if(!a.juvenile)return cambium
    const sky=rad.y*.2+.44+.14*cos(theta*2+stretch*.63)
    const young=a.tag==='root'?blend([.09,.099,.053],[.229,.254,.106],sky):
      blend([.088,.187,.050],[.241,.356,.106],sky)
    const tender=a.tag==='root'?.55:.37+.61*smooth(t*a.n/a.last)
    return blend(cambium,tint(young,.94+.10*ridge),a.juvenile*tender)
  }
  if(id==='plant'){
    const p=a.tag==='root'?[.10,.056,.018]:blend([.009,.114,.046],[.37,.56,.105],sat(.11+ridge*.57+.2*t))
    return tint(p,speckle)
  }
  return tint(blend([.011,.054,.083],[.06,.49,.414],ridge*.62+.24*t),speckle)
}
function makeRings(a,w,begin,F,skin){
  const {seed,ring:n,p,r,last,tag}=a
  const rings=[],length=[],hero=tag==='trunk'||tag==='keel',tree=w.id==='tree'
  const phase=rand(seed,11)*TAU,frequency=hero?7:tag==='root'?5:4
  let L=0
  for(let i=begin;i<=last;i++){
    skin.owner=axisKey(a,i)
    const t=i/a.n,frame=F[i],ids=[]
    if(i>0)L+=p[i].distanceTo(p[i-1])
    length[i]=L
    const twist=phase+t*2.4+.12*sin(12*t+phase)
    for(let j=0;j<n;j++){
      const theta=TAU*j/n,φ=theta+twist
      const u=cos(theta),v=sin(theta)
      const d=frame.u.clone().multiplyScalar(u).addScaledVector(frame.v,v)
      const flute=sin(frequency*φ+.35*cos(11*t+φ*3))+.40*sin(φ*3+5*t+phase)
      const furrow=sin((2*frequency+1)*φ+sin(φ*3+t*5)+phase)+.4*cos(φ*21+phase+.3*t)
      const scar=hero?.057*(.5+.5*cos(3*theta-t*11+phase))**3*cos(t*49+wrinkle(theta,t)):0
      const modulate=hero?.098:tag==='root'?.112:tag==='bough'?.088:.047+.050*smooth(a.replacement?.maturity||0)
      const detail=1-.69*(a.juvenile||0)
      const R=a.juvenile?r[i]*(1+(flute*modulate+scar+(n>=14?furrow*.045:0)+(hero?.017*sin(29*φ+cos(15*t+φ*7)):0))*detail):
        r[i]*(1+flute*modulate+scar+(n>=14?furrow*.045:0)+(hero?.017*sin(29*φ+cos(15*t+φ*7)):0))
      // Secondary cambium compresses roots into supporting fins rather than rings.
      const anisotropy=tag==='root'?.4:tag==='trunk'?.14:tag==='keel'?.19:.09
      const center=p[i].clone().addScaledVector(d,R*(1+anisotropy*.58*sin(theta*2+.82*t+phase)))
      if(tag==='root')center.y+=R*d.y*(.33-.2*t)
      if(tag==='trunk')center.y+=.21*cos(5*t+wrinkle(theta,t))*(1-.88*(a.juvenile||0))
      if(tag==='trunk'||tag==='keel'||tag==='stem')center.y=mix(p[i].y,center.y,sat(i/13))
      if(tag==='root'&&center.y<.3*w.unit)center.y=w.unit*(.48*Math.exp((center.y/w.unit-.3)/.48)-.18)
      const c=skinPigment(w,a,theta,t,R,d,.57*flute+.45*furrow,L)
      const freq=tree?max(.9,a.base*.93):w.id==="fantasy"?max(.98,a.base*7):.62
      ids.push(skin.add(center,c,min(.995,a.tissue[i]+.034*flute),
        freq*cos(φ),freq*sin(φ),L/(w.unit*5.6)))
    }
    rings[i]=ids
  }
  return {rings,length}
}
function wrinkle(theta,t){return 3*theta+sin(theta+t*7)}
function censusOpenings(a,w,F,begin,rings,skin){
  const {last,ring:n,p}=a,cells=new Uint8Array((last+1)*n)
  const reserve=(i,j,rx,ry)=>{
    if(i-ry<begin||i+ry>last)return
    for(let s=i-ry;s<i+ry;s++)for(let r=j-rx;r<j+rx;r++)
      if(cells[s*n+mod(r,n)])return
    for(let s=i-ry;s<i+ry;s++)for(let r=j-rx;r<j+rx;r++)cells[s*n+mod(r,n)]=1
    const loop=[]
    for(let r=j-rx;r<j+rx;r++)loop.push(rings[i-ry][mod(r,n)])
    for(let s=i-ry;s<i+ry;s++)loop.push(rings[s][mod(j+rx,n)])
    for(let r=j+rx;r>j-rx;r--)loop.push(rings[i+ry][mod(r,n)])
    for(let s=i+ry;s>i-ry;s--)loop.push(rings[s][mod(j-rx,n)])
    return loop
  }
  const wounds=[]
  const clear=(i,j,X,Y,margin=1)=>{
    if(i-Y<=begin||i+Y>=last)return false
    for(let si=i-Y-margin;si<i+Y+margin;si++)
      for(let sj=j-X-margin;sj<j+X+margin;sj++)
        if(cells[si*n+mod(sj,n)])return false
    return true
  }
  const reserveWound=edit=>{
    // Discard a wound whose exact host no longer exists. Do not shift a
    // mutilated branch/trunk wound onto the shortened stump.
    const i=edit.i
    if(i<=begin+1||i>=last-1||!F[i])return
    const {p:point,r}=edit,{u,v}=F[i],older=edit.elapsed||0
    const radial=point.clone().sub(a.p[i])
    if(radial.lengthSq()<w.unit*w.unit*.04)return
    const j=Math.round(Math.atan2(radial.dot(v),radial.dot(u))*n/TAU)
    const R=edit.extent||a.r[i],h=p[i-1].distanceTo(p[i+1])*.5
    const width=edit.through?min(r*.48,R*.48):min(r,R*.69)
    const wall=edit.form==='timeline'?a.r[i]:R
    const rx=max(edit.through?1:2,Math.round(width*n/(wall*TAU)))
    const height=min(edit.through?min(r*.61,R*.54):r*.84,Math.min(i-begin,last-i)*h*.86)
    const ry=max(edit.through?1:2,Math.round(height/h))
    const age=smooth(older/BORE_RIM_SPAN)
    for(const scale of [1,.79,.56]){
      const minCells=edit.through?1:2,X=max(minCells,Math.floor(rx*scale)),Y=max(minCells,Math.floor(ry*scale))
      if(!clear(i,j,X,Y)||edit.through&&!clear(i,j+n/2,X,Y))continue
      const loop=reserve(i,j,X,Y)
      if(!loop)continue
      const back=edit.through?reserve(i,j+n/2,X,Y):undefined
      const depth=min(R*.56,r*.91)*scale
      wounds.push({loop,back,X,Y,axis:p[i],i,depth,seed:a.seed,age,j,through:edit.through,form:edit.form,at:edit.at,serial:edit.serial})
      break
    }
  }
  let originalWindow
  if(w.treeBehavior==='original'&&a===w.base&&a.tag==='trunk'&&last>=50){
    // The first emitted relief of Thiên Dung had a built-in through
    // window at these exact rings and sectors. Reserve both sides before
    // new ports so the same branch hierarchy nests around the old form.
    const k=mod(Math.round(n*(.79+rand(a.seed,21)*.07)),n)
    const rim=reserve(36,k,6,10),back=reserve(36,k+n/2,6,10)
    originalWindow={rim,back,k}
  }
  const all=a===w.base&&a.tag==='trunk'?w.wounds:[]
  // An already-opened wound owns its material space before new axillary
  // branches develop. A new tool use may not erase an existing socket.
  for(const edit of all)if(edit.elapsed>0)reserveWound(edit)
  const ports=[]
  for(const child of a.children){
    const i=max(begin+1,min(child.at,last-1))
    if(i>=last)continue
    const {T,u,v}=F[i]
    const r=a.r[i],d=child.graft?.shift??child.p[min(child.last,max(1,Math.round(child.n*.22)))].clone().sub(p[i])
    const j=Math.round(Math.atan2(d.dot(v),d.dot(u))*n/TAU)
    const cs={T,c:p[i],R:r}
    if(firstRing(child,cs)===-1)continue
    const h=p[i-1].distanceTo(p[i+1])*.5
    const neck=child.graft?.collar??child.r[0]
    const rx=max(1,min(Math.round(n*.155),Math.round(n*neck/(TAU*r))))
    const ry=max(1,min(Math.ceil(child.n*.12),Math.round(neck/h)))
    let loop
    const search=child.replacement?[0,1,-1,2,-2,3,-3,5,-5,7,-7]:[0,1,-1,2,-2]
    for(const scale of child.graft?[1,.7,.42,.21,.10]:[1,.65,.4]){
      for(const shift of search){
        loop=reserve(i,j+shift,max(1,Math.round(rx*scale)),max(1,Math.round(ry*scale)))
        if(loop)break
      }
      if(loop)break
    }
    if(!loop)continue
    const centroid=V()
    for(const x of loop)centroid.add(skin.pos(x))
    centroid.multiplyScalar(1/loop.length)
    ports.push({child,socket:{...cs,loop,guide:skin.pos(loop[0]).sub(centroid),centroid}})
  }
  for(const edit of all)if(!edit.elapsed)reserveWound(edit)
  return {ports,cells,wounds,originalWindow}
}
function join(skin,socket,ring,a,index){
  skin.owner=axisKey(a,index)
  const b=socket.loop,count=b.length,dir=socket.centroid.clone().sub(socket.c).normalize()
  const collar=[],n=ring.length
  for(let i=0;i<count;i++){
    const p=skin.pos(b[i]),s=i*n/count,j=Math.floor(s)
    const q=skin.pos(ring[j]).lerp(skin.pos(ring[(j+1)%n]),s-j)
    const v=p.lerp(q,.39).addScaledVector(dir,.029*a.r[index])
    const h=ring[j],u=b[i]
    const c=blend(skin.rgb.slice(u*3,u*3+3),skin.rgb.slice(h*3,h*3+3),.37)
    collar.push(skin.add(v,tint(c,.84),a.tissue[index],...skin.fibre.slice(h*3,h*3+3)))
  }
  skin.link(b,collar);skin.link(collar,ring)
  if((a.order<3||a.tag==="vine"||a.lateralRenewal||a.inducedStalk||a.adultWeld)&&b.length>=8)skin.forks.push(...collar,...b,...ring)
}
// Fair only the exchange tissue, not the entire silhouette. A weighted
// surface diffusion relaxes the seam between parent and new branch. The
// region expands by two *mesh* steps; no mass moves across an air gap.
function fairForks(skin){
  const n=skin.d.length,f=skin.tris,g=skin.xyz
  const weights=new Float32Array(n)
  for(const i of skin.forks)weights[i]=.61
  for(const strength of [.37,.16]){
    const old=weights.slice()
    for(let i=0;i<f.length;i+=3){
      const x=f[i],y=f[i+1],z=f[i+2]
      if(old[x]||old[y]||old[z]){
        if(!weights[x])weights[x]=strength
        if(!weights[y])weights[y]=strength
        if(!weights[z])weights[z]=strength
      }
    }
  }
  const sums=new Float64Array(n*3),fans=new Uint8Array(n),prefix=[],pairs=[]
  for(let i=0;i<f.length;i++){
    const a=f[i]
    if(!weights[a])continue
    // Exactly one oriented use of every edge from a manifold ring.
    const b=f[i%3===2?i-2:i+1]
    if(!fans[a])prefix.push(a)
    fans[a]++
    pairs.push(3*a,3*b)
  }
  for(let pass=0;pass<5;pass++){
    for(let i=0;i<pairs.length;i+=2){
      const a=pairs[i],b=pairs[i+1]
      sums[a]+=g[b];sums[a+1]+=g[b+1];sums[a+2]+=g[b+2]
    }
    for(const v of prefix){
      const k=3*v,avg=1/fans[v],weight=weights[v]
      for(let j=k;j<k+3;j++){
        g[j]+=weight*(sums[j]*avg-g[j])
        sums[j]=0
      }
    }
  }
}
function carveWound(skin,{loop,axis,i,depth,seed,age=0}){
  // Each replacement ring is the *inside* face of the socket. The rim
  // reuses its indices; bore floors are capped, and stop short of the pith.
  const origin=V(),N=loop.length
  for(const j of loop)origin.add(skin.pos(j))
  origin.multiplyScalar(1/N)
  const inward=axis.clone().sub(origin).normalize()
  const raw=blend([.235,.115,.051],[.171,.092,.052],age),late=blend([.255,.127,.066],[.157,.081,.045],age)
  let prev=loop
  for(let k=1;k<=5;k++){
    const f=k/6,edge=min(1,f*6)
    const shrink=(1-f**1.45)**.65*(1-.22*age*(1-f*2)**2)
    const ring=loop.map((j,m)=>{
      const around=m*TAU/N
      const floorVary=.88+.072*cos(around*3+i*.92)+.047*cos(around*7+rand(seed,i)*TAU)
      const point=origin.clone().lerp(skin.pos(j),shrink*(1+.031*sin(around*11+f*7)*edge))
      point.addScaledVector(inward,depth*f*floorVary)
      const c=blend(skin.rgb.slice(j*3,j*3+3),blend(raw,late,.53+.31*sin(around*8)),edge)
      const uv=skin.fibre.slice(j*3,j*3+3)
      return skin.add(point,tint(c,1-.37*f),.81-.10*f,uv[0]*shrink,uv[1]*shrink,uv[2]-f*.30)
    })
    skin.link(prev,ring);prev=ring
  }
  skin.seal(skin.add(origin.clone().addScaledVector(inward,.96*depth),tint(late,.57),.69,0,0,i*.12),prev)
}
function woundTunnel(skin,{loop,back,X,axis,i,seed,age:healed}){
  const N=loop.length,opposite=loop.map((_,k)=>back[mod(2*X-k,N)])
  const ends=[V(),V()]
  for(let m=0;m<N;m++){ends[0].add(skin.pos(loop[m]));ends[1].add(skin.pos(opposite[m]))}
  ends.forEach(c=>c.multiplyScalar(1/N))
  let previous=loop
  // At mature wound age living cambium rolls in from both rims; the
  // narrowed opening still connects the two real ends. Never fill silently.
  for(let k=1;k<13;k++){
    const f=k/13, collar=.33+.18*healed,edge=(abs(f-.5)*2)**4
    const contraction=1-collar*sin(PI*f)**.75-.23*healed*edge
    const center=ends[0].clone().lerp(ends[1],f)
    const tone=blend([.56,.33,.14],[.195,.10,.046],min(1,healed*.92+.24*sin(PI*f)))
    const out=[]
    for(let m=0;m<N;m++){
      const theta=TAU*m/N
      const radius=contraction*(1+.032*sin(theta*3+f*5+rand(seed,i)*TAU)+.018*cos(theta*7))
      const p=skin.pos(loop[m]).lerp(skin.pos(opposite[m]),f)
      const target=center.clone().lerp(p,radius)
      const fresh=tint(tone,.85+.20*cos(theta*5+5*f))
      out.push(skin.add(target,fresh,.85-.13*sin(PI*f),cos(theta)*2,sin(theta)*2,-5.6-healed*.91))
    }
    skin.link(previous,out);previous=out
  }
  skin.link(previous,opposite)
}

function originalHollow(skin,{rim:front,back}){
  const r=6
  let last=front
  const end=front.map((_,i)=>back[mod(2*r-i,front.length)])
  for(let k=1;k<12;k++){
    const f=k/12
    const loop=[],mid=V()
    for(let i=0;i<front.length;i++)mid.add(skin.pos(front[i]).lerp(skin.pos(end[i]),f))
    mid.multiplyScalar(1/front.length)
    for(let i=0;i<front.length;i++){
      const p=skin.pos(front[i]).lerp(skin.pos(end[i]),f),a=i*TAU/front.length
      const u=.47+.18*cos(a*2+.8)+.08*sin(5*a)+.04*cos(a*9+k*.74)
      p.lerp(mid,u*sin(PI*f)**.65)
      p.x+=.86*sin(f*PI)*sin(a*3.2+f)
      p.y+=.43*sin(f*PI)*cos(a*3.8+f)
      loop.push(skin.add(p,tint([.09,.039,.013],1.33-.95*sin(PI*f)),.83,3*cos(a),3*sin(a),f))
    }
    skin.link(last,loop);last=loop
  }
  skin.link(last,end)
}
function woundCap(skin,a,ring,F,i){
  const center=a.p[i],normal=F[i].T,healed=smooth(a.trauma.duration/STEM_SCAR_SPAN),base=a.r[i]
  const raw=[.65,.435,.23],old=[.272,.169,.08],callus=[.176,.119,.052]
  let current=ring
  // Identical rim indices; actual sapwood is continuous around a series of
  // shallow radial bands, instead of coloring a flat triangle fan.
  for(let k=1;k<=10;k++){
    const r=1-k/11,t=k/11,currentRing=[]
    for(let j=0;j<ring.length;j++){
      const theta=TAU*j/ring.length
      const eccentric=1+.022*sin(theta*3+r*11)*sin(PI*r)+.019*cos(theta*5-r*7)*sin(PI*r)
      const height=(.027*healed*base)*pow(r,8)+.0018*base*sin(66*r+theta*3)*sin(PI*r)
      const position=center.clone().lerp(skin.pos(ring[j]),r*eccentric).addScaledVector(normal,height)
      const hue=blend(raw,old,.52*healed+.31*(1-r)),ringBend=r+.04*sin(theta*2.0+r*5)
      const c=blend(tint(hue,.81+.24*sin(62*ringBend+theta*.9)),callus,healed*pow(r,7))
      currentRing.push(skin.add(position,c,.80+.08*r,r*cos(theta),r*sin(theta),-8-healed))
    }
    skin.link(current,currentRing);current=currentRing
  }
  skin.seal(skin.add(center.clone(),blend(raw,old,.72+.21*healed),.88,0,0,-8-healed),current)
}
// The active bud is the closed final part of the same stem, not a
// hovering leaf or a stump cap. Its faces identify the internode below it.
function apical(skin,a,ring,F,i){
  skin.owner=axisKey(a,i-1)
  const {T,u,v}=F[i],p=a.p[i],n=ring.length,r=a.r[i],j=a.juvenile
  const width= .135*j*(.79+.31*rand(a.seed,713))
  const height= .42*j*(.86+.22*rand(a.seed,716))+.51*r
  const shade=rand(a.seed,788)*TAU,scale=[.114,.243,.072],green=[.285,.428,.109],vein=[.178,.249,.071]
  const turn=p.clone().sub(a.p[i-2]).normalize()
  let prev=ring
  for(let k=1;k<9;k++){
    const t=k/9,loop=[]
    const center=p.clone().addScaledVector(T,height*t).addScaledVector(u,.071*j*sin(t*PI*.72))
      .addScaledVector(turn,height*.078*t*t)
    for(let z=0;z<n;z++){
      const phi=z*TAU/n,edge=sin(PI*t)**.82
      const ribs=.9+.106*cos(3*phi+shade+t*3)+.064*sin(5*phi+shade-t*2)
      const R=(r*(1-t)**.68+.86*width*edge)*ribs
      const point=center.clone().addScaledVector(u,cos(phi)*R).addScaledVector(v,sin(phi)*R)
      const color=blend(blend(scale,green,.36+.59*t),vein,.24*(.5+.5*sin(5*phi+t*7))**7)
      loop.push(skin.add(point,color,.49+.22*j*cos(phi),.46*cos(phi),.46*sin(phi),t))
    }
    skin.link(prev,loop);prev=loop
  }
  skin.seal(skin.add(p.clone().addScaledVector(T,height*1.08).addScaledVector(u,.057*j),green,.53,.0,0,1),prev)
}
function cap(skin,a,ring,F,i,first){
  skin.owner=axisKey(a,i)
  if(a.trauma&&!first){woundCap(skin,a,ring,F,i);return}
  if(!first&&!a.cut&&a.tag==='trunk'&&a.juvenile>.007){apical(skin,a,ring,F,i);return}
  const c=a.cut?[.59,.32,.102]:tint(skin.rgb.slice(ring[0]*3,ring[0]*3+3),.87)
  let p=a.p[i].clone()
  if(!first&&!a.cut)p.addScaledVector(a.p[i].clone().sub(a.p[i-1]).normalize(),a.r[i]*.65)
  skin.seal(skin.add(p,c,a.tissue[i]),ring,first)
}
export function skinGrowth(w,emit,observe){
  const skin=new Skin(),nodes=[],stats={nodes:0,organs:0,forks:0,cuts:w.cuts,seed:w.seed,age:w.growth,hollows:0,throughBores:0,crosscuts:w.crosscuts,shoots:0,editsApplied:w.applied,phase:w.phase}
  if(w.treeBehavior==='original')stats.originalWindow=0
  const lines=[],stain=[],attachments=[],apertureEvents=[]
  skin.forks=[]
  function line(a,b,c){
    lines.push(a.x,a.y,a.z,b.x,b.y,b.z);stain.push(...c,...c)
  }
  function emitAt(o,c,a,i,stats,line,attachment){
    const done=observe?.(o,c,a,i,attachment,lines.length);
    emit(o,c,a,i,stats,line,attachment);
    done?.(lines.length);
  }
  function inflate(a,socket){
    const begin=firstRing(a,socket),n=a.ring
    const F=frames(a,begin,socket),{rings}=makeRings(a,w,begin,F,skin)
    const {ports,cells,wounds,originalWindow}=censusOpenings(a,w,F,begin,rings,skin)
    if(originalWindow){
      skin.owner=axisKey(a,36);originalHollow(skin,originalWindow);stats.originalWindow=1
    }
    for(const wound of wounds){
      skin.owner=axisKey(a,wound.i)
      if(wound.through){woundTunnel(skin,wound);stats.throughBores++}
      else{carveWound(skin,wound);stats.hollows++}
      if(wound.at!==undefined)apertureEvents.push({at:wound.at,serial:wound.serial})
      stats.editsApplied++;stats.cuts++
      stats.woundMaturity=Math.max(stats.woundMaturity||0,wound.age)
    }
    if(socket)join(skin,socket,rings[begin],a,begin)
    else cap(skin,a,rings[begin],F,begin,true)
    cap(skin,a,rings[a.last],F,a.last,false)
    if(!a.cut&&a.tag==='trunk'&&a.juvenile>.007)stats.apicalBud=1
    stats.nodes+=a.last-begin+1
    if(a.regrowth)stats.shoots++
    if(a.adultCohort==='wood')stats.adultBranches=(stats.adultBranches||0)+1
    if(a.adultCohort==='plant')stats.adultStalks=(stats.adultStalks||0)+1
    if(a.localInducedBud?.pending){
      stats.renewalPending=(stats.renewalPending||0)+1
      if(a.localInducedBud.awaitingRoot)stats.renewalAwaitingRoot=(stats.renewalAwaitingRoot||0)+1
    }
    if(a.lateralRenewal){
      stats.lateralShoots=(stats.lateralShoots||0)+1
      stats.lateralMaturity=max(stats.lateralMaturity||0,a.recovery)
    }
    if(a.replacement){
      stats.replacements=(stats.replacements||0)+1
      stats.leaderMaturity=Math.max(stats.leaderMaturity||0,Math.min(a.replacement.maturity,a.last/a.n))
      stats.leaderHeight=Math.max(stats.leaderHeight||0,a.p[a.last].y-a.p[0].y)
      stats.leaderInternodes=Math.max(stats.leaderInternodes||0,a.last)
      stats.leaderBoughs=Math.max(stats.leaderBoughs||0,ports.filter(p=>p.child.tag==='bough').length)
      stats.leaderTag=a.seed
    }
    if(a.trauma)stats.scarMaturity=Math.max(stats.scarMaturity||0,smooth(a.trauma.duration/STEM_SCAR_SPAN))
    // Only the outer wall of the primary trunk. Caps, cavities, socket
    // welds and child axes must not inherit its score ownership. The
    // compactor renumbers vertices but never reorders these triangles.
    const wallStart=skin.tris.length/3
    for(let i=begin;i<a.last;i++){
      const A=rings[i],B=rings[i+1]
      for(let j=0;j<n;j++){
        if(cells[i*n+j])continue
        const k=(j+1)%n
        skin.tri(A[j],A[k],B[j]);skin.tri(A[k],B[k],B[j])
      }
    }
    if(w.id==='tree'&&a===w.base)skin.trunkFaces=[wallStart,skin.tris.length/3]
    // Conductive centre remains beneath the carved wall.
    const hue=a.tag==='root'?[.52,.26,.073]:a.order>2?[.25,.78,.47]:[1,.65,.18]
    const tunnels=wounds.filter(q=>q.through)
    for(let i=1;i<=a.last;i++){
      const hole=tunnels.find(x=>abs(x.i-i)<=x.Y+3)
      if(originalWindow&&i>16&&i<=56){
        for(const side of [-1,1]){
          const j=mod(originalWindow.k+Math.round(side*n/4),n)
          const bypass=t=>a.p[t].clone().lerp(skin.pos(rings[t][j]),.77*sat((20-abs(t-36))/9))
          line(bypass(i-1),bypass(i),hue)
        }
      }else if(hole){
        for(const flip of [-1,1]){
          const j=mod(hole.j+flip*Math.round(n/4),n),
            bypass=k=>a.p[k].clone().lerp(skin.pos(rings[k][j]),.76*smooth((hole.Y+3-abs(hole.i-k))/3))
          line(bypass(i-1),bypass(i),hue)
        }
      }else line(a.p[i-1],a.p[i],hue)
    }
    nodes.push(a)
    for(const o of a.organs){
      const i=max(o.i,begin)
      let c=a.p[i]
      if(o.adultCohort){
        const k=o.type==='bloom'?'adultBlooms':'adultFins'
        stats[k]=(stats[k]||0)+1
      }
      if(o.induced){
        const k=o.type==='bloom'?'renewalBlooms':'renewalFins'
        stats[k]=(stats[k]||0)+1
      }
      if(w.id==='tree'&&o.type==='leaf'){
        const {u,v}=F[i],d=dir(o.a)
        const angle=Math.atan2(d.dot(v),d.dot(u))*n/TAU
        const j=Math.floor(angle),blend=angle-j
        const isOpen=k=>cells[i*n+mod(k,n)]&&cells[(i-1)*n+mod(k,n)]
        // Older axils can occupy the same quadrant. The leaf is attached
        // to the nearest intact skin at that axil, not the cell gap.
        let slot=j
        if(isOpen(j)){
          if(!isOpen(j+1))slot=j+1
          else if(!isOpen(j-1))slot=j-1
          else if(!isOpen(j+2))slot=j+2
          else if(!isOpen(j-2))slot=j-2
          else continue
        }
        attachments.push({o,host:rings[i][mod(slot,n)],neighbour:rings[i][mod(slot+1,n)],
          c,a,i,blend:slot===j?blend:.5})
        continue
      }
      if(o.host){
        const {u,v}=F[i],d=dir(o.a)
        const j=mod(Math.round(Math.atan2(d.dot(v),d.dot(u))*n/TAU),n)
        // Skip a bud whose host was consumed by a cavity or an axillary port.
        if(cells[i*n+j]&&cells[i*n+mod(j-1,n)]&&cells[(i-1)*n+j]&&cells[(i-1)*n+mod(j-1,n)])continue
        attachments.push({o,host:rings[i][j],c,a,i});continue
      }
      emitAt(o,c,a,i,stats,line)
    }
    for(const {child,socket} of ports){stats.forks++;inflate(child,socket)}
  }
  inflate(w.base)
  fairForks(skin)
  for(const {o,host,neighbour,c,a,i,blend} of attachments){
    if(neighbour!==undefined){
      const face=skin.pos(host).lerp(skin.pos(neighbour),blend)
      emitAt(o,face,a,i,stats,line,{p:face,outward:face.clone().sub(c).normalize()})
    }else emitAt(o,skin.pos(host).lerp(c,.023),a,i,stats,line)
  }
  return {skin,lines,stain,stats,nodes,apertureEvents}
}
