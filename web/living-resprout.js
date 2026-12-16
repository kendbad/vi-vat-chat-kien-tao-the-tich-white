// Causal continuation of one stump bud. The first 32 internodes belong
// to the original small resprout; a continuous second growth zone acquires
// a tapered leader and smaller lateral tiers. Never reuse the lost crown.
export const TREE_REGENERATION_SPAN=52

export function extendLeader(w,stump,stem,event,elapsed,turn,helpers){
  const {V,UP,GA,PI,sat,smooth,min,max,sin,cos,mix,rand,key,dir,frame,offset,smoothPath,newAxis,makeFans,terminalLeaves}=helpers
  const maturity=sat(elapsed/TREE_REGENERATION_SPAN)
  const seed=stem.seed,J=stem.n,juvenileLast=stem.last
  const cells=104
  const oldEnd=stem.p[J],up=oldEnd.clone().sub(stem.p[J-1]).normalize()
  const [D,E]=frame(turn+.22+.28*(rand(seed,8112)-.5))
  const rising=max(18,88+10*rand(seed,8113)-oldEnd.y)
  const reach=(9+10*rand(seed,8115))*(.68+.32*sat(rising/51))
  const posture=2*rand(seed,8170)-1
  // One early outward sweep followed by an asymmetric return toward
  // vertical; it does not climb along the old trunk's seed alignment.
  const passage=(p,y,x)=>offset(oldEnd,D,reach*p,rising*y,E,reach*x*posture)
  const path=[oldEnd,oldEnd.clone().addScaledVector(up,2.15+.033*rising),
    passage(.42,.19,.35),passage(.76,.35,.52),passage(1.06,.51,.23),
    passage(1.01,.67,-.11),passage(.82,.82,-.29),passage(.75,.93,-.43),passage(.89,1,-.29)]
  const measures=smoothPath(path,cells)
  stem.p.push(...measures.slice(1))
  stem.n=J+cells
  const swell=smooth((elapsed-15)/35)
  const elongation=smooth((elapsed-9)/(TREE_REGENERATION_SPAN-9))
  const promotion=smooth((elapsed-15)/13)
  stem.last=min(stem.n,max(juvenileLast,Math.round(mix(juvenileLast,J+cells*elongation,promotion))))
  const support=stump.r[stem.at],budRadius=stem.base
  const base=stem.p[0],tangent=stump.p[stem.at+1].clone().sub(stump.p[stem.at-1]).normalize()
  const shift=stem.p[4].clone().sub(base)
  const trunkRadius=min(4.76,.74*support,max(3.22,event.R*.65))
  // A coppice collar first appears soft; it develops a broad shoulder
  // roughly half the adult trunk diameter. Its seat direction never moves.
  const collar=max(budRadius,min(support*.49,mix(budRadius,max(budRadius,.65*trunkRadius),swell)))
  for(let i=1;i<J;i++)stem.p[i].y-=swell*min(1.55,.18*support)*sin(PI*i/J)**1.05
  let clearRow=J
  for(let i=1;i<=J;i++){
    const heading=stem.p[i].clone().sub(base)
    if(heading.addScaledVector(tangent,-heading.dot(tangent)).length()>=support+collar*.37){clearRow=i;break}
  }
  stem.graft={radius:budRadius,collar,clearRow,shift}
  stem.base=mix(stem.base,trunkRadius,swell)
  stem.ring=30
  stem.age=stem.last/stem.n
  stem.replacement={phase:event.at,maturity,formComplete:stem.last===stem.n}
  // Leaves on the juvenile axis are suspended from their original buds
  // and will age. New crowns recruit on the extended wood.
  if(stem.last<=J+9)return
  // New leaf positions on the leader's extension. A short sector of
  // primordia above the oldest bough reads separately from its silhouette.
  for(let i=J+7;i<=stem.last;i+=9){
    const terminal=key(seed,2911+i)
    const L=(1.19+rand(terminal,3)*1.22)*(.66+.34*maturity)
    stem.organs.push({i,type:'leaf',a:turn+i*GA,len:L,w:L*.227,turn:.32+.45*rand(terminal,4),
      phase:rand(terminal,9),tone:.67})
  }
  const count=9
  for(let j=0;j<count;j++){
    const u=j/(count-1),at=J+Math.round(cells*(.19+.744*u))
    if(at>=stem.last-5)continue
    const K=key(seed,920+j),angle=turn+j*GA+(rand(K,4)-.5)*.63,[d,t]=frame(angle),p=stem.p[at]
    const age=sat(.24+(stem.last-at)/41)
    const width=(21+14*rand(K,2))*(1-.73*u**1.62)
    const height=(9+11*rand(K,3))*(1-.73*u)+2
    const lean=(rand(K,44)-.5)*width*.58
    const sweep=(f,h,z)=>offset(p,d,f*width,h*height,t,lean*f+z)
    const bough=newAxis(stem,at,[p,sweep(.21,.32,-1),sweep(.38,.54,-.65),sweep(.60,.69,1.3),
      sweep(.81,.81,2.2),sweep(1.,1.,.5)],36,19,(1.83+rand(K,5)*.62)*(1-.60*u),'bough',K,age,1)
    for(let m=0;m<5;m++){
      const i=8+m*5,stalk=key(K,215+m)
      if(i>=bough.last-2||rand(stalk,6)>.76+.26*w.moisture)continue
      const ang=angle+(m%2?-1:1)*(.53+.70*rand(stalk,2)),[x,z]=frame(ang),q=bough.p[i]
      const L=(6.8+8.1*rand(stalk,11))*(1-.23*u)
      const H=3.0+6.1*rand(stalk,12)
      const side=newAxis(bough,i,[q,offset(q,x,L*.31,H*.28),offset(q,x,L*.54,H*.53,z,-.78),
        offset(q,x,L*.79,H*.69,z,1.09),offset(q,x,L,H,z,1.52)],18,11,
        .74*(1-.42*i/bough.n)*(1-.22*u),'branch',stalk,sat(.33+(bough.last-i)/13),2)
      makeFans(side,ang,w,.69+.24*maturity)
    }
    if(bough.last>=20)makeFans(bough,angle,w,.62+.21*maturity)
    if(bough.last<26)terminalLeaves(bough,angle,w,.58)
  }
  if(stem.last>J+cells*.72)makeFans(stem,turn+1.04,w,.63)
}

