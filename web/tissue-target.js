import {validBud} from './edits.js';
import {denseOrganAtHit} from './dense-target.js';

export function tissueTarget(id,hit,response,radius=0){
  if(!response||!hit?.face||!['tree','plant','fantasy','dense'].includes(id))return null;
  const point=hit.point?.toArray(),part=hit.object?.name;
  if(!part||point?.length!==3||!point.every(Number.isFinite))return null;
  const organ=id==='dense'?denseOrganAtHit(hit):null;
  const bud=id==='dense'?null:hit.object.geometry?.getAttribute('bud')?.getX(hit.face.a);
  if(id==='dense'?!organ:!validBud(bud))return null;
  const reach=response.reach>0?response.reach:Math.max(0,radius)*.025;
  // A bud identifies the exact growth ring for a cut, not the whole
  // visible wall under a swipe. Keep it intact for replay and extraction.
  const target={id,part,bud,organ,point,tolerance:Math.max(.00005,reach*.12)};
  const span=id==='tree'&&hit.object.userData?.trunkFaces;
  if(span&&Number.isInteger(hit.faceIndex)&&hit.faceIndex>=span[0]&&hit.faceIndex<span[1])
    target.scoreAxis='trunk';
  return target;
}
export const scoreOwner=t=>t&&JSON.stringify([t.id,t.part,t.scoreAxis??t.bud,t.organ]);
export function sameTissueTarget(original,replayed){
  return !!original&&!!replayed&&
    original.id===replayed.id&&original.part===replayed.part&&original.bud===replayed.bud&&
    original.organ===replayed.organ&&original.scoreAxis===replayed.scoreAxis&&
    Math.hypot(...original.point.map((x,i)=>x-replayed.point[i]))<=original.tolerance;
}

