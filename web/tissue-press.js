import {Vector3} from './vendor/three.module.js';
import {sectionFor} from './organ-section.js';

const leaves=new Set(['Lá · dương xỉ','Phiến lá','Mang lọc']);
const gap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const scale=(p,d,t)=>[p[0]+d[0]*t,p[1]+d[1]*t];
const EPS=1e-8;
const MAX_SCREEN=12, STEP=.45;
const world=x=>new Vector3().fromArray(x);

/** One deliberately short squeeze after the first contact is established.
 * Co-down and long pointer sweeps are decided independently by the adapter. */
export function isTissuePress(first,second,finalFirst,finalSecond){
  if([first,second,finalFirst,finalSecond].some(p=>p?.length!==2||!p.every(Number.isFinite)))return false;
  const start=gap(first,second),travel=gap(second,finalSecond),end=gap(finalFirst,finalSecond);
  if(start<5||start>28||gap(first,finalFirst)>2.5||travel<2.5||travel>8)return false;
  return end>=2&&start-end>=2.4&&(start-end)/travel>=.72;
}

/** The finger supplies the point and owner. The authored fibres supply the
 * transverse direction. Both rims must be near, visible and on that owner.
 * No guessed discard at a petiole and no radius-only tool. */
export function tissuePressSection({pin,sample,camera,rect,radius}){
  const {object:o,indices,weights,screen,owner}=pin??{};
  const g=o?.geometry,f=g?.getAttribute('fibre'),pos=g?.getAttribute('position');
  if(!o||!leaves.has(o.name)||!f||!pos||indices?.length!==3||weights?.length!==3||!(radius>0))return null;
  const ts=indices.map(i=>f.getY(i));
  const station=ts.reduce((s,v,i)=>s+v*weights[i],0);
  if(station<.47||station>=.995)return null; // no base/petiole and no blunt stem tear
  const coords=indices.map(i=>{
    const p=new Vector3().fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld).project(camera);
    return [rect.left+(p.x+1)*rect.width/2,rect.top+(1-p.y)*rect.height/2];
  });
  if(coords.some(p=>!p.every(Number.isFinite)))return null;
  const [a,b,c]=coords,d1=ts[1]-ts[0],d2=ts[2]-ts[0];
  const x1=b[0]-a[0],x2=c[0]-a[0],y1=b[1]-a[1],y2=c[1]-a[1];
  const det=x1*y2-y1*x2;
  if(Math.abs(det)<EPS)return null;
  const gx=(d1*y2-d2*y1)/det,gy=(x1*d2-x2*d1)/det;
  const l=Math.hypot(gx,gy);
  if(!(l>EPS))return null;
  const d=[-gy/l,gx/l];
  function rim(sign){
    const through=[];
    let pre=pin;
    for(let u=STEP;u<=MAX_SCREEN*.76;u+=STEP){
      const p=scale(screen,d,u*sign);
      const h=sample(p,undefined,pre);
      if(h?.air)return through;
      if(!h||h.owner!==owner||h.object!==o){
        if(sample(p)?.air)return through;
        return null;
      }
      through.push(h);pre=h;
    }
    return null;
  }
  const left=rim(-1),right=rim(1);
  if(!left||!right)return null;
  const line=[...left.reverse(),pin,...right];
  if(line.length<4||gap(line[0].screen,line.at(-1).screen)>MAX_SCREEN||
     world(line[0].point).distanceTo(world(line.at(-1).point))>radius*.031)return null;
  const selection={line,end:pin};
  const section=sectionFor(selection,camera,rect);
  return section?.layer==='leaf'?{selection,section}:null;
}
