import { generate } from '../web/generate.js';
import { pack,unpack } from '../web/wire.js';
import { Raycaster } from '../web/vendor/three.module.js';
export const ids=['tree','plant','fantasy','rock','mineral','cliff','dense'];
export const modes=['beauty','clay','density','cut','network'];
export async function specimen(id,seed=1731,growth=.95,edits=[],opts={}){
  if(!ids.includes(id))throw new Error('Specimen: '+id);
  const data=generate(id,{seed,growth,edits,...opts});
  if(process.env.MATTER_DIRECT==='1')return data;
  const {payload,transfers}=pack(data);
  const rebuilt=unpack(structuredClone(payload,{transfer:transfers}));
  rebuilt.sample=data.sample;
  return rebuilt;
}
export function incision(w,test){
  // Try a real ray against the support skin at and below the camera center.
  // Place the edit within the solid, not in air. For plants an edit can
  // instead prune a descendant without removing the center of the blade.
  const ray=new Raycaster();
  for(const y of [-.18,-.35,-.46,.04,.27,.41]){
    for(const x of [0,.05,-.05,.11,-.11,.18,-.18,.26,-.26]){
      ray.setFromCamera({x,y},w.camera);
      const hit=ray.intersectObject(w.model.children[0],true)[0];
      if(!hit)continue;
      for(const k of [.008,.019,.003,.001,.04]){
        const p=hit.point.clone().addScaledVector(ray.ray.direction,k*w.radius);
        if(test(...p.toArray()).solid)return {x:p.x,y:p.y,z:p.z,r:w.radius*.114};
      }
    }
  }
  throw Error('Failed to find sampleable core');
}
