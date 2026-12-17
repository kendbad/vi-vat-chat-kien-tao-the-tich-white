/*
 * Deterministic local rigid-pose sketch for a piece of real detached mesh.
 * No hidden timer, bodies, collisions with other pieces, or generated debris.
 * Input vertices remain the exact authored specimen-space geometry. At draw,
 * rotate p-anchor by quaternion and then add pose.position.
 */
const {abs,acos,cos,exp,hypot,max,min,sin,sqrt,PI}=Math;
const TAU=2*PI, EPS=1.e-12, I=[0,0,0,1], Y=[0,1,0];
const clamp=(x,a=0,b=1)=>min(b,max(a,x));
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=(v,f)=>{const n=hypot(...v);return n>EPS?v.map(x=>x/n):f.slice()};
const ortho=v=>unit(cross(v,abs(v[1])<.86?Y:[1,0,0]),[0,0,1]);
const qdot=(a,b)=>dot(a,b)+a[3]*b[3];
const qfrom=(a,b)=>{
  const w=1+dot(a,b);
  return w>EPS?unit([...cross(a,b),w],I):[...ortho(a),0];
};
const qmul=(a,b)=>[
  a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],
  a[3]*b[1]+a[1]*b[3]+a[2]*b[0]-a[0]*b[2],
  a[3]*b[2]+a[2]*b[3]+a[0]*b[1]-a[1]*b[0],
  a[3]*b[3]-dot(a,b)
];
function slerp(a,b,t){
  let d=qdot(a,b),sign=d<0?-1:1;d=clamp(d*sign);
  const angle=acos(d);
  if(angle<1.e-7)return unit(a.map((x,k)=>(1-t)*x+t*sign*b[k]),I);
  const x=sin((1-t)*angle)/sin(angle),y=sin(t*angle)/sin(angle)*sign;
  return a.map((q,k)=>q*x+b[k]*y);
}
function seedFor(key){
  const s=String(key??'');
  let k=2166136261;
  for(let i=0;i<s.length;i++)k=Math.imul(k^s.charCodeAt(i),16777619);
  return ()=>{
    k=(k+0x9e3779b9)|0;let h=Math.imul(k^(k>>>16),0x21f0aaad);
    h=Math.imul(h^(h>>>15),0x735a2d97);
    return ((h^(h>>>15))>>>0)/4294967296;
  };
}
function acquire(points,anchor){
  if(!Array.isArray(points)&&!ArrayBuffer.isView(points))throw new TypeError('Cần đỉnh thật của mảnh cây.');
  const data=Array.isArray(points[0])?points.flat():points,N=data.length;
  if(N<3||N%3!==0)throw new RangeError('Tọa độ mảnh cây phải là các bộ XYZ.');
  const a=[Infinity,Infinity,Infinity],b=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<N;i++){
    const x=data[i],d=i%3;
    if(!Number.isFinite(x))throw new RangeError('Đỉnh mảnh cây không hữu hạn.');
    a[d]=min(a[d],x);b[d]=max(b[d],x);
  }
  const A=anchor==null?a.map((x,i)=>(x+b[i])*.5):Array.from(anchor);
  if(A.length!==3||!A.every(Number.isFinite))throw new RangeError('Tâm xoay không hợp lệ.');
  const local=new Float64Array(N),mean=[0,0,0];let rr=0;
  for(let i=0;i<N;i+=3){
    const x=data[i]-A[0],y=data[i+1]-A[1],z=data[i+2]-A[2];
    local[i]=x;local[i+1]=y;local[i+2]=z;
    rr=max(rr,x*x+y*y+z*z);mean[0]+=x;mean[1]+=y;mean[2]+=z;
  }
  for(let i=0;i<3;i++)mean[i]*=3/N;
  return {anchor:A,local,mean,radius:sqrt(rr)};
}

/* Estimate a broad support face, not a sum of particle masses. Uses two
 * deterministic covariance directions to roll a stem onto its side or a
 * blade/petal onto its broad plane. Exact floor support is computed below. */
function broadNormal(P,mean,heading){
  let xx=0,xy=0,xz=0,yy=0,yz=0,zz=0;
  for(let i=0;i<P.length;i+=3){
    const x=P[i]-mean[0],y=P[i+1]-mean[1],z=P[i+2]-mean[2];
    xx+=x*x;xy+=x*y;xz+=x*z;yy+=y*y;yz+=y*z;zz+=z*z;
  }
  const size=xx+yy+zz;
  if(size<EPS*EPS)return Y;
  // Normalize, so plant scale cannot silently change iteration precision.
  xx/=size;xy/=size;xz/=size;yy/=size;yz/=size;zz/=size;
  const mv=([x,y,z])=>[xx*x+xy*y+xz*z,xy*x+yy*y+yz*z,xz*x+yz*y+zz*z];
  let a=xx>=yy&&xx>=zz?[1,0,0]:yy>=zz?Y:[0,0,1];
  for(let i=0;i<10;i++)a=unit(mv(a),a);
  let b=ortho(a);
  // Start with the larger of the two perpendicular covariance diagonals.
  const u=unit(cross(a,b),Y);
  if(dot(u,mv(u))>dot(b,mv(b)))b=u;
  for(let i=0;i<10;i++){
    const v=mv(b),k=dot(v,a);
    b=unit(v.map((x,j)=>x-k*a[j]),b);
  }
  let n=unit(cross(a,b),Y);
  if(n[1]<-EPS||abs(n[1])<=EPS&&dot(n,heading)<0)n=n.map(x=>-x);
  return n;
}

function support(P,q,x,z,floor,groundAt){
  const [a,b,c,w]=q;
  const xx=1-2*(b*b+c*c),xy=2*(a*b-w*c),xz=2*(a*c+w*b);
  const yx=2*(a*b+w*c),yy=1-2*(a*a+c*c),yz=2*(b*c-w*a);
  const zx=2*(a*c-w*b),zy=2*(b*c+w*a),zz=1-2*(a*a+b*b);
  let H=-Infinity;
  for(let i=0;i<P.length;i+=3){
    const u=P[i],v=P[i+1],s=P[i+2],y=yx*u+yy*v+yz*s;
    let h=floor;
    if(groundAt){
      const tt=groundAt(x+xx*u+xy*v+xz*s,z+zx*u+zy*v+zz*s);
      if(Number.isFinite(tt))h=max(h,tt);
    }
    H=max(H,h-y);
  }
  return H;
}

function prepare({points,anchor,key,groundY=0,groundAt,gravity=9.81,releasePosition}){
  if(!Number.isFinite(groundY))throw new RangeError('Cao độ nền không hợp lệ.');
  if(!(gravity>0)||!Number.isFinite(gravity))throw new RangeError('Gia tốc rơi không hợp lệ.');
  if(groundAt!=null&&typeof groundAt!=='function')throw new TypeError('Cần hàm cao độ nền.');
  const {anchor:A,local,mean,radius}=acquire(points,anchor);
  // Geometry remains in the original authored frame. A hand-released
  // pivot may begin somewhere else without recentering its actual tissue.
  const carried=releasePosition!=null,R=carried?Array.from(releasePosition):A;
  if(R.length!==3||!R.every(Number.isFinite))throw new RangeError('Vị trí thả mảnh không hợp lệ.');
  if(!Number.isFinite(radius))throw new RangeError('Phạm vi mảnh cây không hợp lệ.');
  const random=seedFor(key),az=random()*TAU,heading=[cos(az),0,sin(az)];
  const roll=(random()-.5)*.42,qYaw=[0,sin(roll/2),0,cos(roll/2)];
  const rest=unit(qmul(qYaw,qfrom(broadNormal(local,mean,heading),Y)),I);
  const y0=support(local,I,R[0],R[2],groundY,groundAt);
  // A small amount of reproducible release slip. No horizontal impulse from
  // external collisions, and no continuous force after the piece settles.
  // A held drop preserves the chosen x/z so the existing placed-piece
  // record can restore the exact same rest. Birth falls keep their slip.
  const drift=carried?0:(.16+.12*random())*radius+.055*sqrt(radius*max(0,R[1]-y0));
  const X=carried?R[0]:R[0]+heading[0]*drift,Z=carried?R[2]:R[2]+heading[2]*drift;
  const yEnd=support(local,rest,X,Z,groundY,groundAt);
  return {A,R,carried,local,radius,groundY,groundAt,gravity,heading,rest,y0,yEnd,drift,X,Z};
}

export function planFragmentFall(input){
  const {A,R,carried,local,radius,groundY,groundAt,gravity,heading,rest,y0,yEnd,drift}=prepare(input);
  const firstContact=max(.11,sqrt(2*max(0,R[1]-min(y0,yEnd))/gravity));
  const relax=.24+min(.29,.065*sqrt(radius));
  const duration=firstContact+relax;
  if(!Number.isFinite(duration))throw new RangeError('Đường rơi vượt phạm vi hữu hạn.');
  // Run the actual vertex support once per key. At runtime only interpolate
  // two rigid poses. No per-leaf draw calls, per-frame body integration or
  // cloud of colliders.
  const N=max(24,min(80,Math.ceil(duration*32)));
  const frames=[];
  for(let i=0;i<=N;i++){
    const t=duration*i/N,u=clamp(t/firstContact),v=clamp((t-firstContact)/relax);
    const turn=.73*u*u*(3-2*u)+.27*v*v*(3-2*v);
    const q=i===0?I:i===N?rest:slerp(I,rest,turn);
    const w=clamp(t/duration),d=(1-exp(-3*w))/(1-exp(-3));
    const x=carried?R[0]:R[0]+heading[0]*drift*d,z=carried?R[2]:R[2]+heading[2]*drift*d;
    const ySupport=i===0?y0:i===N?yEnd:support(local,q,x,z,groundY,groundAt);
    const y=i===0?R[1]:i===N?yEnd:max(R[1]-.5*gravity*t*t,ySupport);
    frames.push({position:[x,y,z],quaternion:q.slice()});
  }
  const curvature=[];
  for(let i=0;i<N;i++){
    const d=clamp(abs(qdot(frames[i].quaternion,frames[i+1].quaternion)));
    const angle=2*acos(d);
    // Bound chord-versus-arc error for every actual vertex. If endpoints
    // clear a plane, intermediate rigid poses cannot dip through it.
    curvature.push(.5*radius*angle*angle);
  }
  // On the standard studio plane this plan holds no vertices or callbacks.
  // A caller who can cheaply query an actual local host height may opt in
  // to support-check those vertices during the transient replay instead.
  return {anchor:A,duration,frames,curvature,groundY,
    conform:groundAt||R[1]<y0?{local,groundAt}:null};
}

// A settled piece is already tilted onto a broad face. Releasing a lift
// without angular impulse must not replay the original cut or rotate the
// piece back upright. Its x/z and attitude stay fixed, so the first real
// contact height computed for the held geometry is valid down the whole
// vertical path. No vertex loops, collision proxy or second rest solve.
export function planLiftDrop({position,quaternion,contactY,gravity=9.81}){
  if(position?.length!==3||!position.every(Number.isFinite)||!Number.isFinite(contactY)||
     contactY>position[1]||quaternion?.length!==4||abs(hypot(...quaternion)-1)>1.e-6||
     !quaternion.every(Number.isFinite)||!(gravity>0)||!Number.isFinite(gravity))
    throw new RangeError('Tư thế thả mảnh không hợp lệ.');
  const duration=sqrt(2*(position[1]-contactY)/gravity);
  if(!Number.isFinite(duration))throw new RangeError('Đường rơi vượt phạm vi hữu hạn.');
  return {duration,lift:{position:Array.from(position),quaternion:Array.from(quaternion),contactY,gravity}};
}

export function fragmentPose(plan,t=Infinity){
  if(plan.lift){
    const {position:[x,y,z],quaternion,contactY,gravity}=plan.lift;
    const settled=t>=plan.duration;
    const height=settled?contactY:t>0?max(contactY,y-.5*gravity*t*t):y;
    return {position:[x,height,z],quaternion:quaternion.slice(),settled};
  }
  const {duration,frames,curvature,groundY,conform}=plan,N=frames.length-1;
  if(!(t>0))return {...clone(frames[0]),settled:false};
  if(t>=duration)return {...clone(frames[N]),settled:true};
  const frame=clamp(t/duration)*N,i=min(N-1,Math.floor(frame)),f=frame-i;
  const {position:a,quaternion:r}=frames[i];
  const {position:b,quaternion:s}=frames[i+1];
  const quaternion=slerp(r,s,f),position=a.map((x,j)=>x+(b[j]-x)*f);
  position[1]+=curvature[i]*f*(1-f);
  if(conform){
    position[1]=max(position[1],support(conform.local,quaternion,
      position[0],position[2],groundY,conform.groundAt));
  }
  return {position,quaternion,settled:false};
}
const clone=({position,quaternion})=>({position:position.slice(),quaternion:quaternion.slice()});

/** For one-off preview or settled placement. Use plan/pose for animation. */
export function settleFragment({t=Infinity,...input}){
  if(t===Infinity){
    // Earlier edits load directly at rest. Do not run an animation for
    // each old cut when revisiting the specimen or reconstructing undo.
    const {X,yEnd,Z,rest}=prepare(input);
    return {position:[X,yEnd,Z],quaternion:rest,settled:true};
  }
  return fragmentPose(planFragmentFall(input),t);
}
