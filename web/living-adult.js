// Adult age is relative to an immutable history epoch. Each visible cohort
// is solved directly; time does not append layers of unbounded mesh objects.
export const adultEpoch=x=>Number.isSafeInteger(x)&&x>=15?x:null;
export function boundedAdultEnd(x,epoch){
  const end=adultEpoch(x);
  return epoch!==null&&end!==null&&end>=epoch?end:null;
}
export function adultTime(t,from){
  return from===null?0:Math.max(0,t-from);
}
export function preservingHoldfast(w,hasRootSupply){
  if(w.adultHaltedAt!==undefined||w.growthHaltedAt!==undefined)return false;
  if(w.id!=='fantasy')return hasRootSupply(w);
  // The reef-like symbiont needs a connected basal holdfast. Its outward
  // holdfast blades are support tissue, not terrestrial feeder roots.
  const a=w.base,reaching=a.p[0].y<0;
  return reaching&&a.children.some(b=>b.tag==='root'&&b.at<a.last-1&&
    b.last>2&&b.p[b.last].distanceToSquared(b.p[0])>1e-5*w.unit*w.unit);
}
export function lostSupportAnatomy(w){
  const a=w.base;
  return !a.children.some(b=>b.tag==='root'&&b.at<a.last-1&&b.last>=2&&
    b.p[b.last].distanceToSquared(b.p[0])>1e-8*w.unit*w.unit);
}
const season=(age,slot,period,smooth)=>{
  const actual=age-slot;
  if(actual<=0)return null;
  const generation=Math.floor(actual/period),t=actual-generation*period;
  const growth=smooth(t/(period*.38)),loss=smooth((t-period*.78)/(period*.22));
  const strength=growth*(1-loss);
  return strength>.0001?{generation,t,growth,loss,strength}:null;
};
function identity(seed,serial,lane,{key}){
  const lo=serial>>>0,hi=Math.floor(serial/4294967296);
  return key(key(seed^key(hi,857441),lo^170913391),lane);
}
function departure(a,i,spin,UP,V,dir){
  const T=a.p[i+1].clone().sub(a.p[i-1]).normalize(),up=UP.clone().addScaledVector(T,-UP.dot(T));
  if(up.lengthSq()<.17){
    const d=dir(spin);
    up.copy(d).addScaledVector(T,-d.dot(T));
  }
  if(up.lengthSq()<1e-8)up.copy(V(0,0,1)).addScaledVector(T,-T.z);
  up.normalize().applyAxisAngle(T,.46*Math.sin(spin));
  return {T,up,side:T.clone().cross(up).normalize()};
}
export function growAdultCohorts(w,h){
  const {UP,V,GA,TAU,dir,rand,key,min,max,mix,smooth,newAxis,append}=h;
  const a=w.base,age=w.adultAge;
  if(!(age>0))return;
  if(w.id==='tree'){
    const suitable=a.children.filter(b=>b.tag==='bough'&&b.last>=20),lanes=[.10,.38,.68,.93];
    const unique=new Set();
    for(let j=0;j<lanes.length;j++){
      const host=suitable[Math.floor(lanes[j]*(suitable.length-1))];
      if(!host||unique.has(host))continue;
      unique.add(host);
      const lived=age-(2.8+j*5.9);
      if(lived<=0)continue;
      const span=28+Math.floor(rand(host.seed,600)*11);
      const foliage=season(lived,4,span,smooth),mature=smooth(lived/17);
      // A permanent wooden axis stays in place. It can be pruned once;
      // subsequent seasons replace only its leaves, not the removed wood.
      const k=identity(host.seed,0,820+j,h),spin=rand(k,1)*TAU;
      // Existing lateral forks keep their old sockets. Select a free port
      // on retained wood below the growing tip before producing anatomy.
      const first=max(8,Math.floor(host.last*.57)),target=first+Math.floor(rand(k,2)*min(5,host.last-4-first));
      const order=[target,target-2,target+2,target-4,target+4];
      const i=order.find(q=>q>=first-4&&q<host.last-3&&host.r[q]>.15&&
        !host.children.some(x=>Math.abs(x.at-q)<2));
      if(i===undefined)continue;
      const p=host.p[i],R=host.r[i],{T,up,side}=departure(host,i,spin,UP,V,dir);
      const senior=Math.log1p(lived/77),reach=(2.1+2.6*rand(k,3))*(.45+.55*mature)+senior*.29;
      const live=mix(.14,1,mature);
      const at=(rad,long,splay)=>p.clone().addScaledVector(up,rad).addScaledVector(T,long).addScaledVector(side,splay);
      const node=newAxis(host,i,[p,at(R*.61,reach*.025,0),at(R*1.66,reach*.08,reach*.07),
        at(R*1.75+reach*.28*live,reach*.32*live,reach*.29*live),
        at(R*1.82+reach*.69*live,reach*.74*live,reach*.39*live)],
        21,10,min(.39,R*.29)*(mix(.16,1,mature)+.059*senior),'shoot',k,.51+.49*mature,3);
      node.adultCohort='wood';node.adultWeld=true;
      if(!foliage)continue;
      const leafKey=identity(k,foliage.generation,8127,h);
      for(let n=0;n<7;n++){
        const row=7+2*n,l=(.55+.84*rand(leafKey,91+n))*foliage.strength*(.89+.11*n/6);
        if(row>=node.last-1||l<.04)continue;
        append(node,row,{type:'leaf',a:spin+n*GA,len:l,w:l*(.25+rand(leafKey,n+68)*.08),
          phase:rand(leafKey,n+31),tone:.48+.45*foliage.growth,turn:.30+.65*rand(leafKey,40+n),fresh:foliage.loss<.6});
      }
    }
    return;
  }
  if(w.id==='plant'){
    for(let j=0;j<2;j++){
      const span=29+Math.floor(rand(w.seed,520+j)*7);
      const s=season(age,1.2+j*13,span,smooth);
      if(!s)continue;
      const i=29+j*23;
      if(i>=a.last-3)continue;
      const seed=identity(a.seed,s.generation,4012+j,h),az=rand(seed,1)*TAU+j*GA;
      const p=a.p[i],R=a.r[i],d=dir(az),side=dir(az+Math.PI/2);
      const L=(.156+.13*rand(seed,47)+.021*Math.log1p(age/94))*(.34+.66*s.growth),live=mix(.32,1,s.strength);
      const at=(rad,y,x=0)=>p.clone().addScaledVector(d,rad).addScaledVector(UP,y).addScaledVector(side,x);
      const node=newAxis(a,i,[p,at(R*.58,.011),at(R*1.59+.13*L,.15*L,.022*L),
        at(R*1.64+.48*L*live,.47*L*live,.25*L*live),
        at(R*1.58+.95*L*live,L*live,.26*L*live)],23,10,.0062*mix(.18,1,s.strength),
        'stalk',seed,.50+.50*s.growth,1);
      node.adultCohort='plant';node.adultWeld=true;
      const leaf=(.094+.075*rand(seed,62))*s.strength;
      if(leaf>.022&&node.last>9)append(node,8,{type:'blade',a:az-.55,len:leaf,w:leaf*.19,
        phase:rand(seed,87),age:s.growth,tone:.64,turn:.47});
      const emergence=smooth((s.growth-.16)/.54)*(1-s.loss);
      const Lb=(.044+.064*smooth((s.t/span-.18)/.35))*emergence;
      if(Lb>.001)append(node,node.last,{type:'bloom',a:az,len:Lb,w:Lb*.41,
        phase:rand(seed,72),age:smooth((s.t/span-.16)/.34)*(1-.83*s.loss),adultCohort:true});
    }
    return;
  }
  // A mist-filtering colony buds fresh lamellae on existing siphons; the
  // mineralized keel can deposit new structure without becoming a plant.
  const arms=a.children.filter(b=>b.tag==='siphon');
  for(let j=0;j<min(6,arms.length);j++){
    const host=arms[j],span=19+Math.floor(rand(host.seed,522)*9);
    const s=season(age,.7+j*3.43,span,smooth);
    if(!s)continue;
    const k=identity(host.seed,s.generation,486+j,h);
    const first=Math.floor(host.last*.48)+Math.floor(rand(k,1)*9);
    let i=first;
    while(i<host.last-2&&host.organs.some(o=>o.i===i))i++;
    if(i>=host.last-2)continue;
    const d=host.p[i].clone().sub(a.p[host.at]),angle=Math.atan2(d.z,d.x);
    const len=(.32+.40*rand(k,89))*s.strength;
    if(len<.005)continue;
    for(const side of [-1,1]){
      append(host,i,{type:'fin',a:angle+side*(.74+rand(k,9)*.24),len:len*(side<0?.9:1),w:len*.179,
        phase:rand(k,7+side),turn:mix(.62,.27,s.growth)+.1*s.loss,side,tone:.30+.47*s.growth,
        age:s.growth,host:true,adultCohort:true});
    }
  }
}
