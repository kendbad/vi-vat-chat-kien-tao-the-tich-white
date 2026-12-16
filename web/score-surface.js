import {Triangle,Vector3} from './vendor/three.module.js';

const vector2=v=>v?.length===2&&Array.from(v).every(Number.isFinite);
const lower=.00001;

// The overlay follows actual face vertices if the inspected surface bends.
// The source hit and its material owner are immutable scoring evidence.
export function surfacePin(hit,screen,owner){
  const object=hit?.object,positions=object?.geometry?.getAttribute('position');
  const f=hit?.face,indices=f&&[f.a,f.b,f.c];
  if(!vector2(screen)||!hit?.point?.isVector3||!positions||
     !indices?.every(i=>Number.isSafeInteger(i)&&i>=0&&i<positions.count))return null;
  const vertices=indices.map(i=>new Vector3().fromBufferAttribute(positions,i).applyMatrix4(object.matrixWorld));
  const weights=Triangle.getBarycoord(hit.point,...vertices,new Vector3());
  if(!weights||weights.toArray().some(w=>!Number.isFinite(w)||w< -lower||w>1+lower))return null;
  return {screen:[...screen],owner,object,indices,weights:weights.toArray(),point:hit.point.toArray()};
}

export function projectPin(pin,camera,rect){
  const positions=pin.object.geometry.getAttribute('position'),v=new Vector3(),w=new Vector3();
  for(let i=0;i<3;i++)v.addScaledVector(w.fromBufferAttribute(positions,pin.indices[i]),pin.weights[i]);
  v.applyMatrix4(pin.object.matrixWorld).project(camera);
  if(![v.x,v.y,v.z].every(Number.isFinite)||Math.abs(v.z)>1)return null;
  return [rect.left+(1+v.x)*rect.width*.5,rect.top+(1-v.y)*rect.height*.5];
}

const distanceToLine=([x,y],path)=>{
  let best=Infinity;
  for(let i=1;i<path.length;i++){
    const [ax,ay]=path[i-1],[bx,by]=path[i],dx=bx-ax,dy=by-ay,d2=dx*dx+dy*dy;
    const t=d2?Math.min(1,Math.max(0,((x-ax)*dx+(y-ay)*dy)/d2)):0;
    best=Math.min(best,Math.hypot(x-ax-t*dx,y-ay-t*dy));
  }
  return best;
};

// Scoring and pulling are separately observable physical gestures. Merely
// travelling along a line (or holding the endpoint) cannot be the pull.
export function scorePull(line,grip,kind){
  const path=line?.map(p=>p.screen);
  if(!vector2(grip)||!(path?.length>=2)||!path.every(vector2))return null;
  const origin=[...grip],initial=distanceToLine(origin,path),threshold=kind==='touch'?10:8;
  return p=>vector2(p)&&Math.hypot(p[0]-origin[0],p[1]-origin[1])>=threshold&&
    distanceToLine(p,path)-initial>=threshold;
}
