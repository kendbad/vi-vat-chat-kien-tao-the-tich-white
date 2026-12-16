// Witness schedule for a short CSS-space segment in an immutable score ROI.
// Does not decide ownership. All returned positions must still be raycast
// against the original retained and loose model with normal visibility rules.
import {BackSide,DoubleSide,FrontSide} from './vendor/three.module.js';

const MAX_PROJECTED=55000,MAX_ACTIVE=128,MAX_PAIRS=4096,MAX_KNOTS=256,MAX_PROBES=40,MAX_SPAN=4;
const SAME_DEPTH=1e-10; // uncertain ties keep every possible front hit


export function makeScoreSegmentCuts(entries,view,rect,orthographicEye=null,cameraSign=1){
  // For a positive-W triangle both projected silhouette half-planes and
  // the NDC depth of its plane are affine along the screen segment. Cache
  // only the original vertices selected by the existing conservative ROI.
  let projected;
  const count=entries.reduce((n,list)=>n+list.reduce((m,e)=>m+e.candidates,0),0);
  function prepare(){
    if(count>MAX_PROJECTED)return null;
    const p=new Float64Array(count*9),sideOwner=[],signs=new Int8Array(count);let countWritten=0;
    for(const list of entries)for(const {proxy,object} of list){
      // The lab's score rays use the default Layer 0 and range [0,∞).
      // Non-default mesh layers fall back, rather than certify a different
      // transparency/visibility convention than the scoring ray uses.
      if(object.layers.mask!==1)return null;
      const reflection=Math.sign(proxy.matrixWorld.determinant())*cameraSign;
      if(!reflection)return null;

      const g=proxy.geometry,a=g.attributes.position,I=g.index.array;
      const m=view.clone().multiply(proxy.matrixWorld).elements;
      const {left,top,width,height}=rect;
      let group=0;
      for(let i=0;i<I.length;i+=3){
        let s=0,base=countWritten*9;
        for(let j=0;j<3;j++){
          const k=I[i+j],x=a.getX(k),y=a.getY(k),z=a.getZ(k);
          const W=m[3]*x+m[7]*y+m[11]*z+m[15];
          if(!Number.isFinite(W))return null;
          if(W<=0)continue;
          const X=m[0]*x+m[4]*y+m[8]*z+m[12];
          const Y=m[1]*x+m[5]*y+m[9]*z+m[13];
          const Z=m[2]*x+m[6]*y+m[10]*z+m[14];
          if(orthographicEye!==null&&Z/W<orthographicEye)continue;
          s++;
          const at=base+3*j;
          p[at]=left+(1+X/W)*width*.5;
          p[at+1]=top+(1-Y/W)*height*.5;
          p[at+2]=Z/W;
        }
        if(s===0)continue;
        // Mixed positive/negative W needs homogeneous near clipping.
        // Decline this certificate, rather than discard any potential hit.
        if(s!==3||!Number.isFinite(p[base]+p[base+1]+p[base+2]+p[base+3]+
                                   p[base+4]+p[base+5]+p[base+6]+p[base+7]+p[base+8]))return null;
        let mat=proxy.material;
        if(Array.isArray(mat)){
          while(group<g.groups.length&&i>=g.groups[group].start+g.groups[group].count)group++;
          const g0=g.groups[group];
          if(!g0||i<g0.start)return null;
          mat=mat[g0.materialIndex];
        }
        if(!mat)return null;
        signs[countWritten]=reflection;sideOwner[countWritten++]=mat;
      }
    }
    return {vertices:p.subarray(0,countWritten*9),signs,sideOwner};
  }
  return ([x,y],[ex,ey])=>{
    const span=Math.hypot(ex-x,ey-y);
    if(span===0)return [];
    if(span>MAX_SPAN)return;
    if(projected===undefined)projected=prepare();
    if(!projected)return;
    const l=Math.min(x,ex),r=Math.max(x,ex),b=Math.min(y,ey),t=Math.max(y,ey),active=[];
    const {vertices:p,signs,sideOwner}=projected;
    const eps=1e-8; // inclusive screen AABB only; no erasure of thin cells
    for(let j=0;j<p.length;j+=9){
      const ax=p[j],ay=p[j+1],bx=p[j+3],by=p[j+4],cx=p[j+6],cy=p[j+7];
      if(Math.min(ax,bx,cx)>r+eps||Math.max(ax,bx,cx)<l-eps||
         Math.min(ay,by,cy)>t+eps||Math.max(ay,by,cy)<b-eps)continue;
      const area=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);
      if(area===0)continue; // an edge-on plane has no open visibility cell
      const id=j/9,side=sideOwner[id].side,front=area*signs[id]<0;
      if(side!==FrontSide&&side!==BackSide&&side!==DoubleSide)return;
      // Nearly edge-on geometry may have a numerically uncertain facing.
      // Keep it as a probe candidate; never use it to hide other tissue.
      const uncertain=Math.abs(area)<1e-8&&side!==DoubleSide;
      if(!uncertain&&(side===FrontSide&&!front||side===BackSide&&front))continue;
      const w0=((by-cy)*(x-cx)+(cx-bx)*(y-cy))/area;
      const w1=((by-cy)*(ex-cx)+(cx-bx)*(ey-cy))/area;
      const v0=((cy-ay)*(x-cx)+(ax-cx)*(y-cy))/area;
      const v1=((cy-ay)*(ex-cx)+(ax-cx)*(ey-cy))/area;
      const u0=1-w0-v0,u1=1-w1-v1;
      let lo=0,hi=1;
      if(w0<0&&w1<0||v0<0&&v1<0||u0<0&&u1<0)continue;
      if(w0<0)lo=Math.max(lo,w0/(w0-w1));
      if(v0<0)lo=Math.max(lo,v0/(v0-v1));
      if(u0<0)lo=Math.max(lo,u0/(u0-u1));
      if(w1<0)hi=Math.min(hi,w0/(w0-w1));
      if(v1<0)hi=Math.min(hi,v0/(v0-v1));
      if(u1<0)hi=Math.min(hi,u0/(u0-u1));
      if(lo>hi)continue;
      const z0=w0*p[j+2]+v0*p[j+5]+u0*p[j+8];
      const z1=w1*p[j+2]+v1*p[j+5]+u1*p[j+8];
      if(!Number.isFinite(z0)||!Number.isFinite(z1)||active.length>=MAX_ACTIVE)return;
      active.push({id,lo,hi,z:z0,dz:z1-z0,uncertain});
    }
    const events=new Set([0,1]);let pairs=0;
    active.sort((a,b)=>a.lo-b.lo);
    for(let i=0;i<active.length;i++){
      const a=active[i];events.add(a.lo);events.add(a.hi);
      for(let j=i+1;j<active.length;j++){
        const c=active[j];
        if(c.lo>=a.hi)break;
        if(++pairs>MAX_PAIRS)return;
        if(a.dz===c.dz)continue;
        const crossing=(c.z-a.z)/(a.dz-c.dz);
        if(crossing>c.lo&&crossing<Math.min(a.hi,c.hi))events.add(crossing);
      }
      if(events.size>MAX_KNOTS)return;
    }
    const knots=[...events].sort((a,b)=>a-b),out=[];
    let start=0,previous=null;
    for(let i=1;i<knots.length;i++){
      const from=knots[i-1],to=knots[i],middle=(from+to)*.5;
      if(!(middle>from&&middle<to))continue;
      let nearest=Infinity;
      for(const a of active)if(!a.uncertain&&middle>a.lo&&middle<a.hi)
        nearest=Math.min(nearest,a.z+a.dz*middle);
      const possible=[];
      for(const a of active)if(middle>a.lo&&middle<a.hi&&a.z+a.dz*middle<=nearest+SAME_DEPTH)
        possible.push(a.id);
      if(previous===null){previous=possible;continue;}
      if(possible.length===previous.length&&possible.every((n,j)=>n===previous[j]))continue;
      const mid=(start+from)*.5;
      if(mid>start&&mid<from)out.push(mid);
      if(from>0&&from<1)out.push(from);
      if(out.length>=MAX_PROBES)return;
      start=from;previous=possible;
    }
    if(start<1){
      const mid=(start+1)*.5;if(mid>start&&mid<1)out.push(mid);
    }
    return out;
  };
}
