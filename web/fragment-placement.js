// Ground a previously detached piece without resettling, rotating or
// regenerating it. Source vertices are still in specimen coordinates.
// At draw: worldPoint = Q * (sourcePoint - anchor) + [x, heightAt(x,z), z].
function flatSupport(y){
  return (x,z)=>Number.isFinite(x)&&Number.isFinite(z)?y:NaN;
}

export function preparePlacement({points,anchor,quaternion,groundY=0,groundAt}){
  if(!Array.isArray(points)&&!ArrayBuffer.isView(points))
    throw new TypeError('Cần đỉnh thật của mảnh cây.');
  const raw=Array.isArray(points[0])?points.flat():points;
  if(raw.length<3||raw.length%3!==0)
    throw new RangeError('Tọa độ mảnh cây phải là các bộ XYZ.');
  if(!Number.isFinite(groundY)||groundAt!=null&&typeof groundAt!=='function')
    throw new RangeError('Cao độ nền không hợp lệ.');
  const q=Array.from(quaternion??[]);
  if(q.length!==4||!q.every(Number.isFinite)||Math.abs(Math.hypot(...q)-1)>1e-6)
    throw new RangeError('Hướng cố định của mảnh cây không hợp lệ.');

  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<raw.length;i++){
    const x=raw[i],a=i%3;
    if(!Number.isFinite(x))throw new RangeError('Đỉnh mảnh cây không hữu hạn.');
    if(anchor==null){min[a]=Math.min(min[a],x);max[a]=Math.max(max[a],x);}
  }
  const A=anchor==null?min.map((x,j)=>(x+max[j])*.5):Array.from(anchor);
  if(A.length!==3||!A.every(Number.isFinite))
    throw new RangeError('Tâm xoay không hợp lệ.');

  // Same unit-quaternion rotation coefficients as the draw transform; do
  // not replace the real silhouette with corners of a rotated AABB.
  const [a,b,c,d]=q,a2=2*a,b2=2*b,c2=2*c;
  const aa=a*a2,ab=a*b2,ac=a*c2,bb=b*b2,bc=b*c2,cc=c*c2,da=d*a2,db=d*b2,dc=d*c2;
  const xy=ab-dc,xz=ac+db,yx=ab+dc,yz=bc-da,zx=ac-db,zy=bc+da;
  const xx=1-(bb+cc),yy=1-(aa+cc),zz=1-(aa+bb);
  let bottom=Infinity;
  // Keep a private, small position-only cache only if the caller requests
  // local retained rock support. Flat moves use one scalar per piece.
  const contact=groundAt?new Float64Array(raw.length):null;
  for(let i=0;i<raw.length;i+=3){
    const u=raw[i]-A[0],v=raw[i+1]-A[1],w=raw[i+2]-A[2];
    const y=yx*u+yy*v+yz*w;
    bottom=Math.min(bottom,y);
    if(contact){
      contact[i]=xx*u+xy*v+xz*w;
      contact[i+1]=y;
      contact[i+2]=zx*u+zy*v+zz*w;
    }
  }
  const flat=groundY-bottom;
  const heightAt=contact?hostSupport(contact,flat,groundY,groundAt):flatSupport(flat);
  return {heightAt,anchor:A,quaternion:q};
}

function hostSupport(contact,flat,floor,groundAt){
  return (x,z)=>{
    if(!Number.isFinite(x)||!Number.isFinite(z))return NaN;
    let y=flat;
    for(let i=0;i<contact.length;i+=3){
      const rock=groundAt(x+contact[i],z+contact[i+2]);
      if(Number.isFinite(rock)&&rock>floor)y=Math.max(y,rock-contact[i+1]);
    }
    return y;
  };
}
