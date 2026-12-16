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
  return {id,part,bud,organ,point,tolerance:Math.max(.00005,reach*.12)};
}
export function sameTissueTarget(original,replayed){
  return !!original&&!!replayed&&
    original.id===replayed.id&&original.part===replayed.part&&original.bud===replayed.bud&&
    original.organ===replayed.organ&&
    Math.hypot(...original.point.map((x,i)=>x-replayed.point[i]))<=original.tolerance;
}

