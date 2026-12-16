/*
 * A kinetic Wulff-type growth front. Each orientation has its own rate and
 * terminal nucleation time. Intersections of advancing growth half-spaces,
 * rather than copies of a prism, determine the visible crystal habit.
 * This is an authored fantasy growth law, not calibrated thermodynamics.
 */
import {clamp,mix,rand32,makeBed} from './geomatter.js';
const {sqrt,cos,sin,abs,min,max,PI}=Math;
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const add=(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k];
const sub=(a,b)=>add(a,b,-1);
const len=a=>sqrt(dot(a,a));
const norm=a=>{const l=len(a)||1;return [a[0]/l,a[1]/l,a[2]/l]};
const tangent=n=>norm(cross(n,abs(n[1])<.91?[0,1,0]:[1,0,0]));

function clip(poly,{n,d}){
  const out=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],l=dot(a,n)-d,r=dot(b,n)-d;
    if(l<=0)out.push(a);
    if((l>0)!==(r>0))out.push(add(a,sub(b,a),l/(l-r)));
  }
  return out;
}
function facets(root,planes,span,retry=0){
  const faces=[],joints=[];
  let reachesGuide=false;
  // Clip the supporting planes independently, then weld sliver corners before
  // exporting faceted normals. One per-face tolerance alone leaves T-junctions.
  function weld(v){
    for(const a of joints){
      const dx=a[0]-v[0],dy=a[1]-v[1],dz=a[2]-v[2];
      if(dx*dx+dy*dy+dz*dz<=1e-14)return a;
    }
    joints.push(v);return v;
  }
  for(let i=0;i<planes.length;i++){
    const {n,d,kind}=planes[i];
    const a=tangent(n),b=cross(n,a),mid=add(root,n,d-dot(root,n));
    let poly=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>add(add(mid,a,u*span),b,v*span));
    for(let j=0;j<planes.length&&poly.length>=3;j++)if(i!==j)poly=clip(poly,planes[j]);
    if(poly.length<3)continue;
    // The guide square is not a material boundary. On a strongly sloped
    // host a young, broad nucleus can extend deeper than its first guide.
    if(poly.some(v=>{
      const q=sub(v,mid);
      return max(abs(dot(q,a)),abs(dot(q,b)))>=span*(1-1e-11);
    }))reachesGuide=true;
    poly=poly.map(weld).filter((v,k,p)=>v!==p[(k+1)%p.length]);
    if(poly.length<3)continue;
    faces.push({n,kind,poly});
  }
  if(reachesGuide&&retry<2)return facets(root,planes,span*3,retry+1);
  return faces;
}
function volume(faces,root){
  let result=0;
  for(const f of faces)for(let i=1;i<f.poly.length-1;i++){
    result+=dot(sub(f.poly[0],root),cross(sub(f.poly[i],root),sub(f.poly[i+1],root)));
  }
  return abs(result/6);
}

function loci(bed){
  const {unit,recipe:{seed}}=bed;
  const R=rand32(seed^9124051),rotation=(R()-.5)*.68,radial=R()*2*PI;
  const roots=[];
  // Chemistry and crack shape choose permanent positions before any phase is
  // evaluated. These IDs and facets do not depend on view, age or intervention.
  for(let size=0;size<3;size++){
    const want=[5,24,115][size];
    let n=0;
    for(let j=0;j<want*28&&n<want;j++){
      const u=(2*R()-1)*[.57,.71,.82][size];
      const w=-.13+.19*cos(4.7*u+radial)+u*rotation+(R()-.5)*[.32,.68,.89][size];
      const x=u*unit,z=w*unit,y=bed.surfaceY(x,z);
      if(!Number.isFinite(y)||y<unit*.145)continue;
      const m=bed.materialAt(x,y,z),N=bed.normalAt(x,y,z);
      if(N[1]<.33)continue;
      const bath=clamp(.44*m.ion+.32*m.vein+.22*m.wet+.18*(1-abs(u)));
      if(R()>.50+bath)continue;
      const base=unit*[.141,.064,.024][size]*(.74+.47*R());
      const root=[x,y,z];
      if(roots.some(o=>len(sub(root,o.root))<.76*(o.base+base)))continue;
      const germ=R(),start=[0,.17,.31][size]*germ;
      const reference=clamp((.95-start)/(1-start));
      const birth=.018+germ*[.105,.25,.36][size];
      const spread=R()*2*PI;
      const growthRate=(.75+.52*bath)*[6.8,4.85,3.65][size]*(.68+.58*R());
      const H0=base*growthRate*(.12+.88*reference**1.33);
      const W0=base*(.30+.70*sqrt(reference));
      const lean=.14+.51*R();
      const axis=norm([u*.55+N[0]*.29+cos(spread)*lean,1.03+N[1]*.16,w*.68+N[2]*.27+sin(spread)*lean]);
      const T=tangent(axis),B=cross(axis,T);
      const frame=[],angle=R()*PI,accent=R()>.84&&size!==0;
      function plane(n,w,h,kind){
        const l=len(n);n=norm(n);
        frame.push({n,anchor:dot(root,n),w:w/l,h:h/l,d:0,kind});
      }
      plane(N.map(v=>-v),.53,0,'seed');
      const tilt=.028+R()*.037;
      for(let i=0;i<6;i++){
        const theta=angle+i*PI/3+(R()-.5)*.032;
        const normal=add(T.map(v=>v*cos(theta)),B,sin(theta));
        const widthRatio=(.86+.28*R())*(i%3===0?1.15:.95);
        // Asymmetric oblique rhombohedra terminate individual faces.
        plane(add(normal,axis,tilt),widthRatio,0,'primary');
        const c=i%2===0?.80+R()*.27:1.25+R()*.33;
        plane(add(axis,normal,c),(R()-.5)*.26,1,'tip');
        const half=theta+PI/6;
        const nd=add(T.map(v=>v*cos(half)),B,sin(half));
        plane(add(nd,axis,tilt*.92),1.025+.16*R(),0,'edge');
      }
      if(R()<.43)plane(add(axis,T,(R()-.5)*.46),-(.16+.42*R()),1,'table');
      const ref=R()-.5, id=roots.length;
      const bond=add(root,N,-W0*.29);
      roots.push({id,root,base,H0,W0,axis,N,bond,bath,birth,accent,size,ref,frame});
      n++;
    }
  }
  // Each seed has a capture region that persists throughout accretion.
  // Competition never abruptly moves a facet when a neighbor is born.
  // Only the early-to-mid development where the fronts haven't met remains
  // unaffected by these bounds. Final strike positions are V2's 95% bounds.
  for(const a of roots)for(const b of roots){
    if(a===b)continue;
    const d=sub(b.root,a.root),D=len(d);
    if(D>(a.W0+b.W0)*1.45)continue;
    const n=norm(d),radius=D*a.W0/(a.W0+b.W0);
    if(dot(n,a.axis)<.22)a.frame.push({n,anchor:dot(n,a.root)+radius*.998,w:0,h:0,kind:'suture'});
  }
  return roots;
}

// One finite precipitation bath is the V9 experiment. Cleavage may have a
// different date and is not coupled to the end of crystal feed.
const MINERAL_FEED_END=100;
function accrete(o,growth){
  const feed=min(growth,MINERAL_FEED_END/100);
  if(feed<=o.birth)return null;
  const t=(feed-o.birth)/(.95-o.birth);
  // Bath supplies axial flux faster than lateral accretion. Short crystallites
  // widen at the beginning; asymmetric faces extend into prisms thereafter.
  const h=.024+.976*t**1.44, w=.075+.925*sqrt(t);
  const H=o.H0*h,width=o.W0*w;
  const p=o.frame.map(f=>({n:f.n,d:f.anchor+width*f.w+H*f.h,kind:f.kind}));
  const span=H*3.3+width*4.7;
  // A mineral's tapered prism cannot advance indefinitely backwards into
  // its mother rock. This support plane completes the solid even when the
  // original slanted contact is nearly parallel to the crystal axis.
  const back=o.axis.map(v=>-v);
  p.push({n:back,d:dot(o.root,back)+span,kind:'seed'});
  return {...o,H,width,p,span,reach:span*1.19+width*2.5,age:Math.min(1,t)};
}

function policy(host,roots){
  const {recipe:{seed}}=host,R=rand32(seed^721698);
  // This seed supplies the abundance of rapid-growth, stressed crystallites.
  // A lower concentration makes cleavage possible, not compulsory.
  if(R()>.46)return null;
  const at=68+Math.floor(R()*18);
  const grown=roots.filter(o=>o.size===0).map(o=>accrete(o,at/100)).filter(o=>o!==null);
  // A tall exposed front sheds a tip only when its slenderness is high.
  grown.sort((a,b)=>b.H/b.width*(2-b.axis[1])-a.H/a.width*(2-a.axis[1]));
  const g=grown[0];
  if(!g||g.H/g.width<3.7)return null;
  const n=norm(add(g.axis,tangent(g.axis),.27+.21*R()));
  const d=dot(g.root,n)+g.H*(.53+.16*R());
  return {id:g.id,at,n,d,kind:'cleavage'};
}

function sphereTouches(o,poly,center,r){
  if(len(sub(o.root,center))>o.reach+r)return false;
  const r2=r*r;
  for(const f of poly){
    const toFace=dot(sub(center,f.poly[0]),f.n);
    if(abs(toFace)>=r)continue;
    const p=add(center,f.n,-toFace);
    let inside=true;
    for(let i=0;i<f.poly.length;i++){
      const a=f.poly[i],b=f.poly[(i+1)%f.poly.length],ab=sub(b,a),ap=sub(p,a);
      if(dot(cross(ab,ap),f.n)<-1e-12)inside=false;
      const v=sub(center,add(a,ab,clamp(dot(sub(center,a),ab)/(dot(ab,ab)||1))));
      if(dot(v,v)<r2)return true;
    }
    if(inside)return true;
  }
  // If the sphere is fully enclosed by a single post-cut crystal it has no
  // intersecting boundary. Containment is also a material hit.
  return poly.length>0&&poly.every(f=>dot(sub(center,f.poly[0]),f.n)<=0);
}
function constrain(planes,q) {
  const same=planes.findIndex(p=>p.kind==='cleavage'&&dot(p.n,q.n)>1-1e-13);
  if(same<0)return [...planes,q];
  if(q.d>=planes[same].d)return planes;
  return planes.map((p,i)=>i===same?q:p);
}
const distanceSq=(a,b)=>{const x=a[0]-b[0],y=a[1]-b[1],z=a[2]-b[2];return x*x+y*y+z*z};

export function growCrystals(bed) {
  const {recipe:{seed,detail},age:growth,activeCuts}=bed;
  // A coarser surface mesh cannot move a nucleation position or retarget a
  // strike. Always choose crystallographic nuclei on the canonical matrix.
  const host=(activeCuts.length||detail!==1)?makeBed('mineral',{seed,growth:.95,detail:1}):bed;
  const support0=activeCuts.length&&detail!==1?makeBed('mineral',{seed,growth:.95,detail}):host;
  const roots=loci(host),natural=policy(host,roots),changes=new Map();
  const applied=new Set(bed.applied),gems=[];
  // A smooth feed can move at subphases. A discrete fracture can never
  // appear before the authored timestamp, despite a rounded UI label.
  const threshold=bed.stats.previewPhase??bed.stats.phase;
  const events=activeCuts.map(e=>({at:e.edit.at??threshold,i:e.i,edit:e.edit,
    legacy:e.edit.at===undefined}));
  if(natural&&natural.at<=threshold)events.unshift(natural);
  // Older un-stamped archive cuts still apply, with unknown historical phase.
  // Co-stage manual cuts happen after natural events at that same stage.
  events.sort((a,b)=>(a.legacy?-1:a.at)-(b.legacy?-1:b.at)||
    (a.edit?1:0)-(b.edit?1:0)||(a.i??-1)-(b.i??-1));
  let naturalState=natural?'pending':'not-scheduled';
  for(const event of events){
    const {edit}=event;
    const candidates=edit?roots:[roots[event.id]];
    let affected=false;
    for(const root of candidates){
      const prior=changes.get(root.id);
      if(prior===null)continue;
      const o=accrete(root,event.legacy?growth:event.at/100);
      if(!o)continue;
      let plane;
      if(edit){
        const c=[edit.x,edit.y,edit.z],r=edit.r,r2=r*r;
        if(distanceSq(o.bond,c)<r2&&host.field(...o.bond)>0){
          changes.set(o.id,null);affected=true;continue;
        }
        if(distanceSq(o.root,c)>(o.reach+r)**2)continue;
        const n=norm(sub(c,o.root)),d=dot(c,n)-r;
        plane={n,d,kind:'cleavage'};
      }else plane={n:event.n,d:event.d,kind:event.kind};
      const planes=prior?.length?o.p.concat(prior):o.p;
      const before=facets(o.root,planes,o.span);
      if(edit&&!sphereTouches(o,before,[edit.x,edit.y,edit.z],edit.r))continue;
      const history=prior||[],scars=constrain(history,plane);
      if(scars===history)continue;
      const after=facets(o.root,o.p.concat(scars),o.span);
      const oldVolume=volume(before,o.root),nextVolume=volume(after,o.root);
      if(!(oldVolume-nextVolume>1e-10))continue;
      changes.set(o.id,nextVolume>1e-11?scars:null);affected=true;
    }
    if(edit&&affected)applied.add(event.i);
    if(!edit)naturalState=affected?'applied':'skipped';
  }

  let original=0,unworked=0,current=0,sections=0;
  for(const root of roots){
    const o=accrete(root,growth);
    if(!o)continue;
    const raw=facets(o.root,o.p,o.span),amount=volume(raw,o.root);
    original+=amount;
    // Reference for the removal ledger includes any natural break at this
    // phase, so user loss is not charged for a previous natural event.
    const naturalPlane=natural&&natural.id===o.id&&natural.at<=threshold?natural:null;
    unworked+=naturalPlane?volume(facets(o.root,o.p.concat(naturalPlane),o.span),o.root):amount;
    const scars=changes.get(o.id);
    if(scars===null||(activeCuts.length&&support0.field(...o.bond)>0&&bed.field(...o.bond)<=0))continue;
    const p=scars?.length?o.p.concat(scars):o.p;
    const faces=p===o.p?raw:facets(o.root,p,o.span);
    if(faces.length<4)continue;
    current+=volume(faces,o.root);sections+=faces.length;
    gems.push({...o,p,faces});
  }
  const probe=gems.map(g=>({p:g.p,density:.78+.18*g.bath,accent:g.accent,id:g.id}));
  const sample=(x,y,z)=>{
    const v=[x,y,z];
    for(const g of probe)if(g.p.every(({n,d})=>dot(v,n)<=d+1.e-8))
      return {solid:true,density:g.density,material:g.accent?'Hoàng phách':'Bích tinh',
        wet:.16,vein:1,hard:.86,nucleus:g.id};
    return bed.sample(x,y,z);
  };
  const evolution=threshold<30?'Mầm bám theo mạch giàu khoáng':
    threshold<61?'Mặt tinh thể nhận thêm vật chất':'Tinh thể vươn trục, các diện kề chặn nhau';
  const evolutionEnd=max(bed.stats.evolutionEnd,roots.length?MINERAL_FEED_END:0,natural?.at??0);
  return {gems,sample,count:gems.length,crystalVolume:current,crystalRemoved:max(0,unworked-current),
    naturalVolume:max(0,original-unworked),naturalAt:natural?.at??null,naturalState,editsApplied:applied.size,
    appliedEditIndices:[...applied],evolutionEnd,
    sections,evolution};
}

export function gemBuffers(gems){
  const pos=[],color=[],normal=[],density=[],wet=[],vein=[],structure=[];
  function emit(o,f,p,exposure){
    const t=clamp(dot(sub(p,o.root),o.axis)/o.H);
    const factor=(.84+.17*abs(f.n[0])+.13*f.n[2])*
      (f.kind==='edge'?1.42:f.kind==='cleavage'?1.75:1);
    const a=o.accent?[.21,.072,.035]:[.021,.066,.101];
    const b=o.accent?[.88,.42,.14]:[.057+o.ref*.07,.43+o.bath*.18,.49-o.ref*.10];
    const c=o.accent?[1,.88,.59]:[.68,.97,.86];
    const zoom=clamp(1.12*t)**.72;
    const glint=clamp((t-.51)*2.15)**1.73;
    for(let k=0;k<3;k++)color.push(mix(mix(a[k],b[k],zoom),c[k],glint)*factor*exposure);
    pos.push(...p);normal.push(...f.n);density.push(.78+.18*o.bath);wet.push(.16);vein.push(1);
  }
  for(const o of gems){
    let tip=o.root;
    for(const f of o.faces){
      const poly=f.poly,n=poly.length;
      const mid=[0,0,0];
      for(const p of poly){
        for(let k=0;k<3;k++)mid[k]+=p[k]/n;
        if(dot(o.axis,p)>dot(o.axis,tip))tip=p;
      }
      const zone=1.15+o.ref*.24;
      for(let i=0;i<n;i++){
        emit(o,f,poly[i],1);emit(o,f,poly[(i+1)%n],1);emit(o,f,mid,zone);
      }
    }
    structure.push(...o.root,...tip);
  }
  return {pos,color,normal,density,wet,vein,structure};
}
