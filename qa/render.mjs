/* Developer tool, not shipped. See README for scope and real-device caveats. */
import { openMesa } from './mesa.mjs';
import { ids,modes,specimen,incision } from './sample.mjs';
import { createRenderer,compose } from '../web/studio.js';
import { Vector3 } from '../web/vendor/three.module.js';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const [names='tree',seed='1731',passes='beauty',resolution='800x640',stage='.95',directory='/tmp/matter-checks-V1',rotation='0',zoom='1',cut='.5']=process.argv.slice(2);
const [width,height]=resolution.split('x').map(Number);
mkdirSync(directory,{recursive:true});
const device=openMesa(width,height);
try{
  console.log(device.metadata);
  const renderer=createRenderer({canvas:device.canvas,context:device.context,preserveDrawingBuffer:true});
  renderer.debug.onShaderError=(gl,program,vs,fs)=>{
    throw Error([gl.getProgramInfoLog(program),gl.getShaderInfoLog(vs),gl.getShaderInfoLog(fs)].join('\n'));
  }
  for(const id of names==='all'?ids:names.split(',')){
    const buildStart=performance.now();
    const sample=await specimen(id,+seed,+stage);
    const w=compose(sample,id,width/height),{camera,target}=w;
    console.log(id,seed,'sample and compose in Node:',Math.round(performance.now()-buildStart),'ms');
    if (passes==='thumbnail') {
      // Export this exact scene, omitting the laboratory floor and cyclorama.
      w.environment.visible=false;
      renderer.setClearColor(0x000000,0);
      w.frame(width/height,{w:.91,h:.91});
    }
    const original=camera.position.clone().sub(target);
    for(const pass of passes==='all'?modes:passes.split(',')){
      if(pass!=='thumbnail'&&pass!=='edited'&&!modes.includes(pass))throw Error('Pass: '+pass);
      camera.position.copy(original).add(target);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      let shot=w;
      if(pass==='edited'){
        const edit=incision(w,sample.sample);
        const revised=await specimen(id,+seed,+stage,[edit]);
        console.log('edit',id,JSON.stringify({edit,from:sample.stats.volume,to:revised.stats.volume}));
        shot=compose(revised,id,width/height);
      }
      shot.setMode(pass==='thumbnail'||pass==='edited'?'beauty':pass,+cut);
      if(pass==='thumbnail')w.ground.visible=false;
      renderer.shadowMap.needsUpdate=true;
      for(const angle of rotation.split(',')){
        camera.position.copy(original).applyAxisAngle(new Vector3(0,1,0),(+angle)*Math.PI/180).divideScalar(+zoom).add(target);
        camera.lookAt(target);
        renderer.render(shot.scene,camera);
        const path=join(directory,(pass==='thumbnail'?id:[id,seed,pass,angle].join('-'))+'.png');
        console.log(path,device.capture(path),'B',renderer.info.render.calls,'draws',renderer.info.render.triangles,'triangles');
      }
      if(shot!==w)shot.dispose();
    }
    w.dispose();
  }
}catch(err){console.error(err.stack);process.exitCode=1}
finally{device.close()}
