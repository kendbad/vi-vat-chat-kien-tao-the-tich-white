import {Matrix4,Vector4} from './vendor/three.module.js';

const visible=object=>{
  for(let o=object;o;o=o.parent)if(!o.visible)return false;
  return true;
};
const axes=['x','y','z'],sides=[1,-1];
const finite=v=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)&&Number.isFinite(v.w);
const clamp01=x=>Math.max(0,Math.min(1,x));
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];

function clipVolume(poly){
  // Use homogeneous WebGL clip planes before dividing by w. Rejecting or
  // projecting a vertex behind the near plane would lose the visible part
  // of a touched triangle or paint a giant inverted polygon over open air.
  for(const axis of axes)for(const side of sides){
    if(poly.length<3)return null;
    const clipped=[];
    let a=poly.at(-1),u=a.w+side*a[axis];
    for(const b of poly){
      const v=b.w+side*b[axis];
      if((u<0)!==(v<0)&&u!==0&&v!==0)clipped.push(a.clone().lerp(b,u/(u-v)));
      if(v>=0)clipped.push(b);
      a=b;u=v;
    }
    poly=clipped;
  }
  return poly.length>=3?poly:null;
}

function svgPolygon(poly,rect){
  const p=[];
  for(const q of poly){
    if(!(q.w>0)||!finite(q))return '';
    const x=rect.left+clamp01((1+q.x/q.w)*.5)*rect.width,
          y=rect.top+clamp01((1-q.y/q.w)*.5)*rect.height;
    if(!Number.isFinite(x)||!Number.isFinite(y))return '';
    const pt=[x,y];
    if(!p.length||!same(p.at(-1),pt))p.push(pt);
  }
  if(p.length>2&&same(p[0],p.at(-1)))p.pop();
  if(p.length<3)return '';
  const [x,y]=p[0];let area=0;
  for(let i=1;i<p.length-1;i++)
    area+=(p[i][0]-x)*(p[i+1][1]-y)-(p[i][1]-y)*(p[i+1][0]-x);
  if(!Number.isFinite(area)||Math.abs(area)<1e-12)return '';
  // A nonzero SVG clip rule yields the union only when all input polygons
  // share winding. Camera and source mesh winding can legitimately differ.
  if(area<0)p.reverse();
  return 'M'+p.map(q=>q.join(' ')).join('L')+'Z';
}

// A presentation mask, not an occlusion solver. Inputs are the actual
// first-visible pins established by the stroke validator. SVG space is the
// same CSS viewport coordinate system (including left/top) as projectPin.
export function scoreFaceMask(line,camera,rect){
  if(!Array.isArray(line)||!(camera?.isPerspectiveCamera||camera?.isOrthographicCamera)||
    !['left','top','width','height'].every(k=>Number.isFinite(rect?.[k]))||rect.width<=0||rect.height<=0)return '';
  const view=new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  const meshes=new Map(),paths=[];
  for(const pin of line){
    const o=pin?.object,ids=pin?.indices,pos=o?.geometry?.attributes?.position;
    if(!o?.isMesh||!pos||ids?.length!==3||
       !ids.every(j=>Number.isSafeInteger(j)&&j>=0&&j<pos.count)||
       ids[0]===ids[1]||ids[1]===ids[2]||ids[2]===ids[0])continue;
    let rec=meshes.get(o);
    if(!rec){
      rec={shown:visible(o),matrix:new Matrix4().multiplyMatrices(view,o.matrixWorld),seen:new Set(),points:new Map()};
      meshes.set(o,rec);
    }
    if(!rec.shown)continue;
    const key=Array.from(ids).sort((a,b)=>a-b).join(':');
    if(rec.seen.has(key))continue;
    rec.seen.add(key);
    const tri=Array.from(ids,j=>{
      if(!rec.points.has(j))rec.points.set(j,new Vector4(pos.getX(j),pos.getY(j),pos.getZ(j),1).applyMatrix4(rec.matrix));
      return rec.points.get(j);
    });
    if(!tri.every(finite))continue;
    const clipped=clipVolume(tri),d=clipped&&svgPolygon(clipped,rect);
    if(d)paths.push(d);
  }
  return paths.join('');
}
