import {disambiguate,connected,spall} from './geohistory.js';
/*
 * Matter. Coordinates are metres (+Y). The seed, rock family, exposure age
 * and ordered cuts are authoritative. The grid below is a transient query
 * cache of an oriented folded deposit, never the other way round.
 */
const {sin,cos,sqrt,abs,max,min,floor,exp,pow}=Math;
export const clamp=x=>min(1,max(0,x));
export const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
export const mix=(a,b,t)=>a+(b-a)*t;
export const rand32=seed=>()=>{
  seed=(seed+0x9e3779b9)|0; let p=Math.imul(seed^(seed>>>16),0x21f0aaad);
  p=Math.imul(p^(p>>>15),0x735a2d97);
  return ((p^(p>>>15))>>>0)*2.3283064365386963e-10;
};
const sq=x=>x*x;
const gauss=t=>exp(-t*t);
const pleat=x=>1-2*abs(x-2*floor((x+1)*.5));
const smin=(a,b,k)=>{const h=max(k-abs(a-b),0);return min(a,b)-h*h/(4*k)};
function lattice(h){
  h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);
  return ((h^(h>>>16))>>>0)*4.656612873077393e-10-1;
}
export function noise3(x,y,z,s=0) {
  const i=floor(x),j=floor(y),k=floor(z);
  const u=smooth(x-i),v=smooth(y-j),w=smooth(z-k);
  const h=(Math.imul(i,15731)+Math.imul(j,789221)+Math.imul(k,1376312589)+s)|0;
  const xy=b=>mix(mix(lattice(b),lattice(b+15731),u),
                   mix(lattice(b+789221),lattice(b+804952),u),v);
  return mix(xy(h),xy(h+1376312589),w);
}

export const GEO_VERSION='lithic-3';
export const BEDS={
  dense:{unit:2,      top:.74,  depth:.94,cells:[82,33,64],name:'Bích Tuyền'},
  rock:{unit:6.45,   top:1.72, depth:.95,cells:[100,76,74],name:'Ngọc Khuyết'},
  cliff:{unit:790,   top:1.95, depth:1,  cells:[114,96,86],name:'Vân Nhai'},
  mineral:{unit:.36,top:.70, depth:.95, cells:[74,32,59],name:'Tụ Tinh'}
};
// Finite, authored exposure doses for these specimen experiments, not a
// maximum clock for the lab. Each entry also bounds its material equation.
const CARBONATE_DRAINOUT=100, RIDGE_UPLIFT_END=95, RIDGE_RUNOFF_END=100, TUFA_FEED_END=100;
const BED_EXPOSURES={
  rock:[CARBONATE_DRAINOUT], cliff:[RIDGE_UPLIFT_END,RIDGE_RUNOFF_END],
  dense:[TUFA_FEED_END], mineral:[]
};
const firstPhase=15;
const finiteExposure=(growth,end)=>min(growth,end/100);
// Material damage is applied in 3D before surface extraction; even cavities
// not yet exposed remain. New edits are disjoint from earlier missing matter.
export const agePercent=growth=>Math.round(max(0,growth)*100);
export function prepareCuts(edits) {
  if(!Array.isArray(edits))return [];
  const out=[];
  for(const e of edits){
    if(!e||![e.x,e.y,e.z,e.r].every(Number.isFinite)||e.r<=0)continue;
    const {x,y,z,r,at}=e,q={x,y,z,r};
    // Timestamp-free archive entries predate Diễn hóa and stay present.
    if(at!==undefined){
      if(!Number.isSafeInteger(at)||at<0)continue;
      q.at=at;
    }
    out.push(q);
  }
  return out;
}
export function damage(x,y,z,edits){
  let d=Infinity;
  for(let j=0;j<edits.length;j++){
    const e=edits[j];
    const a=x-e.x,b=y-e.y,c=z-e.z;
    d=min(d,sqrt(a*a+b*b+c*c)-e.r);
  }
  return d;
}

// Geological coordinates vary throughout the specimen. The same folded
// interfaces govern material ID, resistance to erosion and optical properties.
function deposition(id,seed,age){
  const R=rand32(seed^912579);
  const a=R()*6.28,b=R()*6.28,c=R()*6.28,
    tilt=(R()-.5)*.31, bend=.8+R()*.6, archCX=(R()-.5)*.32,
    strike=(R()-.5)*.36, shear=R()>.5?1:-1, v=R()*.24;
  const n=(x,y,z)=>noise3(x,y,z,seed);
  const cliff=id==='cliff',dense=id==='dense',matrix=id==='mineral';
  const V=cliff?1:.56;
  // The original form at 95% stays the reference datum. Water initially
  // advances slowly through weak seams, then reaches a connected outlet.
  // Uplift completes ahead of maximal fracture exposure. These curves
  // alter the same bed in place; no extra per-phase seed or coordinate warp.
  const drained=finiteExposure(age,CARBONATE_DRAINOUT);
  const erosion=.95*pow(drained/.95,1.55);
  const jointAge=.95*pow(finiteExposure(age,RIDGE_RUNOFF_END)/.95,1.92);
  const upliftAge=.95*(1-sq(1-finiteExposure(age,RIDGE_UPLIFT_END)/.95));
  const mature=drained-.95;
  const gapPhase=.24*sin(b),summitPhase=.51*sin(a);
  const stratum=(x,y,z)=>{
    const q=x+strike*z-.13*y;
    const slip=V*(.086*smooth((q+.43)/.06)-.068*smooth((q-.16)/.052));
    return y+x*tilt+.058*sin(4.9*x+z*1.8+a)+.044*cos(4*z-b+1.9*x)
      +.015*sin(10*x-1.8*z+2*y+b)+slip;
  };
  const veinAt=(x,y,z)=>x+.248*sin(3.2*y-2*z+c)+.08*sin(7*z+b-4*y)
    +.037*sin(17*y-9*z+a)-.36*z-.13;
  const lamination=(f)=>sin(34*f+c)+.52*sin(63*f-a)+.23*sin(109*f+b);
  function mineralogy(x,y,z) {
    const f=stratum(x,y,z),band=lamination(f);
    const seam=veinAt(x,y,z),crack=abs(sin(5.1*seam));
    const mossiness=n(x*4,y*3,z*4);
    const vein=smooth(1-crack*5.2);
    const wet=clamp(.49-.34*y+V*.28*cos(3*z+4*x-3*y+b)+.32*mossiness+vein*.16
      +(dense?.35:0));
    const hard=clamp(.50+band*.23+.15*cos(f*16+a)+.08*n(x*6,y*8,z*7));
    const ion=clamp(.4*vein+.35+.25*n(x*4,y*5,z*6)+.17*sin(f*18+a));
    const type=vein>.55?3:hard>.66?2:hard>.29?1:0;
    const names=dense?['Tuf xốp','Vôi nguồn','Canxit','Thạch anh']:matrix?
      ['Phiến sét','Diệp thạch','Đá biến chất','Mạch ngọc']:cliff?
      ['Bột kết','Đá phiến','Thạch anh kết','Mạch đồng']:['Đá phấn','Đá vôi','Dolomit','Mạch ngọc'];
    return {material:names[type],type,wet,vein,hard,ion,bed:f,
      density:clamp((dense?.28:.46)+.36*hard+.12*vein-.07*wet)};
  }
  // These are normalized pressures, not Euclidean distances. Inside is +.
  function pressure(x,y,z) {
    const foot=y-.023-.038*(x*x+z*z)-.023*n(4*x,1.9,4*z)-.013*cos(10*x+5*z+a);
    if(foot<-.11) return foot;
    const f=stratum(x,y,z),bed=lamination(f);
    const q=n(3*x+1.7,3.5*y,3*z-.54);
    const m=n(8*x,7*y,8*z),grain=n(22*x,25*y,22*z);
    const u=x+.053*q+.017*m+.045*sin(4.2*z+b)+.06*cos(4*y+a);
    const w=z+.072*q+.024*m+u*strike;
    const ridge=sqrt(u*u+2.02*w*w);
    const wrinkle=.055*m+.022*grain;
    let body;
    if(dense||matrix){
      // Spring-sinter successive spill ledges. In the matrix stress bands
      // resist abrasion; the two facies share compression, not silhouettes.
      const bank=.30+.079*cos(3.9*x+a)-.13*z+.084*q+.048*m+.025*grain;
      const dome=matrix? .16*cos(x*3.7+a*.38)*cos(z*3+c*.21)+.024*bed:
        .057*sin(4*x+z+a)+.047*cos(6*z+b)+.015*bed;
      const t=matrix?bank+dome: (.45+.55*finiteExposure(age,TUFA_FEED_END))*(bank+dome);
      const shelf=matrix?t:t-.017*sin(35*t)-.006*cos(64*t);
      body=smin(shelf-y, .99-ridge-.50*y*y+wrinkle+.025*bed,.19);
    } else if(!cliff){
      // A yielding bed is leached along a bent drainage path through the
      // compressed rock. The inner lip and outer rim weather at different rates.
      const top=1.06+.235*cos(3.5*u+a*.44)+.12*pleat(2.93*u+.62*z+c)+.112*q+.062*m+.034*grain;
      const buttress=.096*cos(5.4*u-3.8*w+b)+.062*sin(11*w-y*2+c);
      const joint=abs(pleat(4.8*x+.68*y+1.54*z+b+.10*q));
      const micro=abs(pleat(9.3*stratum(x*.68,y,z*.67)+a));
      const flanks=.969-ridge-.265*y*y+buttress+.065*q+.67*wrinkle+.019*bed
        -.072*erosion*gauss((y-.23)/.12)-.047*gauss(joint/.17)-.049*gauss(micro/.21);
      const gap=(x-archCX+.18*z*shear+.062*sin(5*z+2*y+a))/.87;
      const throat=y-.472-.088*sin(3*x+2.9*z+b)-.037*q-.045*x;
      const pore=sqrt(.86*gap*gap+1.30*throat*throat)
          -(.066+.276*erosion)-.146*abs(w)+.016*bed+.018*m+.024*grain
          -.033*mature*(1-.42*bed)*gauss((throat+.036)/.26);
      const flute=abs(x+strike*z-.20*y-.42+.031*q+.012*m);
      body=smin(smin(top-y,flanks,.079),pore,.063)
         -.078*erosion*gauss(flute/.046)*smooth((y-.60)*5);
    } else {
      // Fault-block uplift, resistant caprock, lateral buttress roots, hanging
      // gullies. Ridge orientation folds through the thickness of the stone.
      const uplift=.66+.34*upliftAge;
      const r=x+strike*z-.104*y+.014*q+.006*m, p=x*shear+.15*z+.04*q;
      // Axial joints follow near-vertical, differently oriented stress families.
      const joint=pleat(5.6*r+.35*z+gapPhase+.09*q);
      const flutes=pleat(13.8*r+.47*z+.06*m+c+.05*sin(7*y+b));
      const strikeB=z-.29*x-.063*y+.025*q+.009*m;
      const cross=pleat(9.3*strikeB+a);
      const strat=pleat(9.6*f+.033*m);
      const slots=(.94*gauss((r+.42)/.055)+.84*gauss((r-.185)/.043)
        +.46*gauss((r+.174)/.021)+.63*gauss((r-.53)/.031));
      const hills=.52*cos(3.17*p+summitPhase)+.164*pleat(3.8*p+.72*w+c)+.083*joint;
      const head=1.135+hills-.415*abs(strikeB)-.23*sq(w-.06)
           +.085*q+.046*m+.020*grain+.034*flutes+.037*cross;
      const cap=uplift*head-(.11+.58*jointAge)*slots-.105*gauss((joint+.85)/.23);
      // Smoothed arching of the ridge is confined to strong central beds.
      // Flanks inherit joint-oriented buttresses and fine planar fault faces.
      const lateral=.52+.12*cos(7.2*r+a)+.087*joint+.046*flutes;
      const apron=(1-smooth(y*2.42))*(.235+.12*joint+.049*cos(6*x+c))
        +.11*(.95-jointAge)*gauss((r-.22)/.29)*(1-smooth(2.3*y));
      const shearA=z+.026*q+.019*m+strike*x-.07*cos(3.2*r+b);
      const delam=(.06+.078*gauss((f-.45)/.09))*gauss((strat+.93)/.32);
      const ridgeX=abs(p+.084*cos(5*strikeB+b)-.055*y);
      const shoulder=.069*cross+.032*pleat(17.4*strikeB+.48*y+.07*m);
      const flank=1.105-ridgeX-.154*y-.72*abs(shearA)+.33*apron+shoulder;
      const front=lateral-shearA-.066*y+.037*pleat(3.6*f+.06*x);
      const back=.42+.092*pleat(3.6*r+b)+.072*flutes+.096*joint+shearA-.058*y;
      const wall=smin(front,back,.067)+apron-.13*ridgeX*ridgeX-.20*jointAge*slots;
      body=smin(smin(wall,flank,.080),cap-y,.062)+.020*q+.015*m+.014*grain
           +.011*bed-(.43+.175*(jointAge-.95))*delam-.023*gauss((flutes+.89)/.22);
    }
    return smin(foot,body,.066);
  }
  return {pressure,mineralogy,stratum,veinAt};
}

export function makeBed(id,{seed=1731,growth=.95,edits=[],detail=1,previewPhase}={}){
  const info=BEDS[id];
  if(!info)throw new Error('Unknown specimen: '+id);
  const {unit,depth,top}=info;
  if(!Number.isFinite(growth)||!Number.isSafeInteger(agePercent(growth)))
    throw new RangeError('Mốc địa chất không hợp lệ.');
  const savedAge=max(0,growth),preview=previewPhase!==undefined;
  if(preview&&(!Number.isFinite(previewPhase)||previewPhase<15||
    !Number.isSafeInteger(floor(previewPhase))))
    throw new RangeError('Mốc xem địa chất không hợp lệ.');
  // Fractional material exposure is evaluated at the true play cursor.
  // Historical integer journal events remain abrupt at their authored date.
  const age=preview?previewPhase/100:savedAge;
  const timeline=preview?floor(previewPhase):agePercent(savedAge);
  const clock=preview?previewPhase:timeline,history=prepareCuts(edits);
  const cuts=history.map((edit,i)=>({edit,i})).filter(({edit})=>edit.at===undefined||edit.at<=clock)
    // Legacy marks belong to an unknown previous phase. New marks are
    // chronological, with edit order as the tiebreaker within one phase.
    .sort((a,b)=>(a.edit.at??-1)-(b.edit.at??-1)||a.i-b.i);
  const geology=deposition(id,seed,age);
  const bounds=[-1.33*unit,-.10*unit,-depth*unit,1.33*unit,top*unit,depth*unit];
  const cells=info.cells.map(n=>Math.max(12,Math.round(n*detail)));
  const [nx,ny,nz]=cells,[x0,y0,z0,x1,y1,z1]=bounds;
  const dx=(x1-x0)/nx,dy=(y1-y0)/ny,dz=(z1-z0)/nz;
  const row=nx+1,slab=row*(ny+1);
  const data=new Float32Array(slab*(nz+1));
  let count=0,removed=0,idx=0;
  function bounded(formation,x,y,z){
    const xx=x/unit,yy=y/unit,zz=z/unit;
    let v=formation.pressure(xx,yy,zz);
    v=smin(v,1.31-abs(xx)-.12*zz*zz-.05*yy*yy,.06);
    v=smin(v,depth-.029-abs(zz)-.10*xx*xx-.055*yy*yy,.092);
    return smin(v,top-.03-yy-.16*xx*xx-.18*zz*zz,.08)*unit;
  }
  for(let k=0;k<=nz;k++)for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
    const x=x0+i*dx,y=y0+j*dy,z=z0+k*dz;
    // Compact finite support prevents an open outer boundary. Lateral
    // taper is a gradual concentration falloff, not a box at the edge.
    const v=bounded(geology,x,y,z);

    if(v>0)count++;
    data[idx++]=v;
  }
  // Resolve an unbiased unedited baseline once, then account for loss so
  // coarse/fine regeneration and redrawing the same cut cannot mint matter.
  const oldLoss=(id==='cliff'?spall(data,cells):0)+disambiguate(data,cells)+connected(data,cells);
  count-=oldLoss;
  const applied=new Set();
  let detached=0;
  if(cuts.length) {
    const scars=[];
    for(const {edit:cut,i:editIndex} of cuts) {
      const before=removed;
      const i0=max(1,floor((cut.x-cut.r-x0)/dx)-2),i1=min(nx-1,floor((cut.x+cut.r-x0)/dx)+3);
      const j0=max(1,floor((cut.y-cut.r-y0)/dy)-2),j1=min(ny-1,floor((cut.y+cut.r-y0)/dy)+3);
      const k0=max(1,floor((cut.z-cut.r-z0)/dz)-2),k1=min(nz-1,floor((cut.z+cut.r-z0)/dz)+3);
      // A strike on empty air in the past cannot reserve a future hole.
      // Query the same material coordinates at the event, not another
      // nearby current surface. A genuine imprint retains its swept void.
      const old=Number.isInteger(cut.at)&&cut.at!==clock?deposition(id,seed,cut.at/100):null;
      const r2=sq(cut.r);
      let touched=false;
      verify:for(let k=k0;k<=k1;k++)for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
        const x=x0+i*dx,y=y0+j*dy,z=z0+k*dz;
        if(sq(x-cut.x)+sq(y-cut.y)+sq(z-cut.z)>r2)continue;
        if(old){
          if(bounded(old,x,y,z)<=0)continue;
          if(scars.some(s=>sq(x-s.x)+sq(y-s.y)+sq(z-s.z)<=sq(s.r)))continue;
        }else if(data[i+j*row+k*slab]<=0)continue;
        touched=true;break verify;
      }
      if(!touched)continue;
      scars.push(cut);
      for(let k=k0;k<=k1;k++)for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++) {
        const ii=i+j*row+k*slab;
        const r=sqrt(sq(x0+i*dx-cut.x)+sq(y0+j*dy-cut.y)+sq(z0+k*dz-cut.z))-cut.r;
        if(data[ii]>0&&r<=0)removed++;
        data[ii]=min(data[ii],r);
      }
      if(removed>before)applied.add(editIndex);
    }
    if(scars.length)detached=disambiguate(data,cells)+connected(data,cells);
    removed+=detached;
    count-=removed;
  }
  const materialAt=(x,y,z)=>geology.mineralogy(x/unit,y/unit,z/unit);
  function field(x,y,z){
    const u=(x-x0)/dx,v=(y-y0)/dy,w=(z-z0)/dz;
    const i=floor(u),j=floor(v),k=floor(w);
    if(i<0||i>=nx||j<0||j>=ny||k<0||k>=nz)return -unit;
    const b=i+j*row+k*slab;
    const t=u-i,s=v-j;
    const xy=p=>mix(mix(data[p],data[p+1],t),mix(data[p+row],data[p+row+1],t),s);
    return mix(xy(b),xy(b+slab),w-k);
  }
  function normalAt(x,y,z){
    const a=field(x-dx*.55,y,z)-field(x+dx*.55,y,z);
    const b=field(x,y-dy*.55,z)-field(x,y+dy*.55,z);
    const c=field(x,y,z-dz*.55)-field(x,y,z+dz*.55);
    const p=a/dx,q=b/dy,r=c/dz,L=sqrt(p*p+q*q+r*r);
    return L>1e-8?[p/L,q/L,r/L]:[0,1,0];
  }
  function sample(x,y,z){
    const d=field(x,y,z),m=materialAt(x,y,z);
    if(d<=0){m.material='Khoảng rỗng';m.density=0;}
    return {...m,solid:d>0,value:d};
  }
  function surfaceY(x,z){
    if(x<=x0||x>=x1||z<=z0||z>=z1)return NaN;
    let last=-unit;
    for(let j=ny-1;j>=0;j--){
      const y=y0+dy*j,v=field(x,y,z);
      if(v>0)return y+dy*v/(v-last);
      last=v;
    }
    return NaN;
  }
  const volume=count*dx*dy*dz;
  const recipe={id,version:GEO_VERSION,seed,growth:savedAge,edits:history,detail,...(preview?{previewPhase}:{})};
  const evolutionEnd=max(firstPhase,...BED_EXPOSURES[id]);
  const evolution=id==='rock'?
    (timeline<34?'Nước thấm vào khe đá yếu':timeline<68?'Khe rửa trôi nối thành khoang':'Vòm mở, lớp đá mềm tiếp tục lùi'):
    id==='cliff'?(timeline<44?'Khối đá nâng trên nền cũ':timeline<73?'Khe nứt nới rộng theo thớ':'Rãnh xẻ sâu vào vách, chân sườn lùi'):
    undefined;
  return {recipe,age,info,unit,bounds,cells,data,field,materialAt,sample,normalAt,surfaceY,geology,activeCuts:cuts,applied,
    stats:{volume,detached:detached*dx*dy*dz,removed:removed*dx*dy*dz,revision:cuts.length,
      phase:timeline,...(preview?{previewPhase}:{}),evolutionEnd,editsApplied:applied.size,appliedEditIndices:[...applied],evolution,samples:data.length,
      method:1,materials:4,cellVolume:dx*dy*dz}};
}
