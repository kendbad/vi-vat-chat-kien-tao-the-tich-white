// Forms from continuous pressure fields. One owned vertex in each active cell,
// placed by averaging the actual zero crossings. Positive = occupied.
// The edge winding follows the positive side, independently of camera pose.
import * as THREE from './vendor/three.module.js';

const edges=[];
for(let i=0;i<8;i++)for(let d=1;d<8;d*=2)if(!(i&d))edges.push(i,i+d);
const cuts=Array.from({length:256},(_,m)=>{
  const e=[];for(let j=0;j<edges.length;j+=2){
    const l=edges[j],r=edges[j+1]; if(((m>>l)^(m>>r))&1)e.push(l,r);
  }
  return e;
});

export function surfaceNet({field,bounds,cells,data,normalAt}){
  const [nx,ny,nz]=cells,[x0,y0,z0,x1,y1,z1]=bounds;
  const sx=(x1-x0)/nx,sy=(y1-y0)/ny,sz=(z1-z0)/nz;
  const row=nx+1,slab=row*(ny+1),stride=nx*ny;
  if(!data) {
    data=new Float32Array((nz+1)*slab);let k=0;
    for(let z=0;z<=nz;z++)for(let y=0;y<=ny;y++)for(let x=0;x<=nx;x++)
      data[k++]=field(x0+x*sx,y0+y*sy,z0+z*sz);
  }
  const idx=new Int32Array(2*stride).fill(-1),pos=[],faces=[];
  const v=new Float32Array(8);
  function bridge(positive,oi,ou,ov){
    const a=idx[oi],b=idx[oi-ou],c=idx[oi-ou-ov],d=idx[oi-ov];
    if(min(a,b,c,d)<0)throw Error('Pressure field crosses outside net');
    // Favor the shorter diagonal in the deformed grid.
    const ac=(pos[3*a]-pos[3*c])**2+(pos[3*a+1]-pos[3*c+1])**2+(pos[3*a+2]-pos[3*c+2])**2;
    const bd=(pos[3*b]-pos[3*d])**2+(pos[3*b+1]-pos[3*d+1])**2+(pos[3*b+2]-pos[3*d+2])**2;
    if(ac<=bd){if(positive)faces.push(a,b,c,a,c,d);else faces.push(a,c,b,a,d,c);}
    else {if(positive)faces.push(a,b,d,b,c,d);else faces.push(a,d,b,b,d,c);}
  }
  for(let k=0;k<nz;k++){
    const blk=(k&1)*stride,prev=k&1?stride:-stride;
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
      const p=i+j*row+k*slab,ci=i+j*nx+blk;
      const a=data[p],b=data[p+1],c=data[p+row],d=data[p+row+1];
      const e=data[p+slab],f=data[p+slab+1],g=data[p+slab+row],h=data[p+slab+row+1];
      const m=+(a>0)|((b>0)<<1)|((c>0)<<2)|((d>0)<<3)|((e>0)<<4)|((f>0)<<5)|((g>0)<<6)|((h>0)<<7);
      if(m===0||m===255){idx[ci]=-1;continue;}
      v[0]=a; v[1]=b; v[2]=c; v[3]=d; v[4]=e; v[5]=f; v[6]=g; v[7]=h;
      const indexes=cuts[m];let x=0,y=0,z=0;
      for(let t=0;t<indexes.length;t+=2){
        const l=indexes[t],r=indexes[t+1],u=v[l]/(v[l]-v[r]);
        x+=l&1?1:r-l===1?u:0;
        y+=l&2?1:r-l===2?u:0;
        z+=l&4?1:r-l===4?u:0;
      }
      const inv=2/indexes.length;
      idx[ci]=pos.length/3;
      pos.push(x0+(i+x*inv)*sx,y0+(j+y*inv)*sy,z0+(k+z*inv)*sz);
      if(k&&j&&((a>0)!==(b>0)))bridge(a>0,ci,nx,prev);
      if(i&&k&&((a>0)!==(c>0)))bridge(a>0,ci,prev,1);
      if(i&&j&&((a>0)!==(e>0)))bridge(a>0,ci,1,nx);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  if(normalAt){
    const norm=geo.getAttribute('normal').array;
    for(let t=0;t<norm.length;t+=3){
      const v=normalAt(pos[t],pos[t+1],pos[t+2]);
      const x=norm[t]+v[0]*2.7,y=norm[t+1]+v[1]*2.7,z=norm[t+2]+v[2]*2.7;
      const inv=1/Math.sqrt(x*x+y*y+z*z);
      norm[t]=x*inv;norm[t+1]=y*inv;norm[t+2]=z*inv;
    }
  }
  geo.computeBoundingSphere();
  return geo;
}
const min=Math.min;

