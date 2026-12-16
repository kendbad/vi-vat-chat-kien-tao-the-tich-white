// Each starting touch is classified before any motion. Studio surround,
// floor and shadows are not specimens; hidden decoration is ignored.
import {Vector3} from './vendor/three.module.js';

function shown(object){
  for(let o=object;o;o=o.parent)if(!o.visible)return false;
  return true;
}
function seen(hit){
  const o=hit.object;
  const m=Array.isArray(o.material)?o.material[hit.face?.materialIndex]:o.material;
  return shown(o)&&m?.visible!==false&&m?.colorWrite!==false&&!(m?.transparent&&m.opacity===0);
}
function intersects(ray,root,allow=()=>true){
  return !!root?.visible&&ray.intersectObject(root,true).some(h=>seen(h)&&allow(h));
}
function filledCap(ray,inspection){
  const {section,plane,box,mat}=inspection;
  if(!section?.visible)return false;
  const p=ray.ray.intersectPlane(plane,new Vector3());
  if(!p||!box.containsPoint(p))return false;
  // The square cap itself is not material: Inspection shows it only
  // where its ordered front/back stencil passes have nonzero winding.
  const winding=new Map();
  for(const {object,point} of ray.intersectObject(section,true)){
    if(!shown(object)||plane.distanceToPoint(point)<0)continue;
    const sign=object.material===mat.back?1:object.material===mat.front?-1:0;
    if(!sign)continue;
    const group=Math.floor((object.renderOrder-1)/3);
    winding.set(group,(winding.get(group)??0)+sign);
  }
  return [...winding.values()].some(w=>w%256!==0);
}
export function pinchIsBlank(ray,stage){
  if(!stage?.model)return false;
  const inspection=stage.inspection;
  if(intersects(ray,stage.fragments?.layer)||intersects(ray,inspection?.structure))return false;
  if(inspection?.mode!=='cut')return !intersects(ray,stage.model);
  return !intersects(ray,stage.model,h=>inspection.plane.distanceToPoint(h.point)>=0)&&
    !filledCap(ray,inspection);
}
