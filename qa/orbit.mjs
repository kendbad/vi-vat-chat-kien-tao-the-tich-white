/** Off-screen motion proof, never a recording of user input or of a physical device.
 * node qa/orbit.mjs tree /tmp/qa_motion 1731
 * ffmpeg -framerate 24 -i /tmp/qa_motion/%04d.png -codec:v libx264 -crf 16 -pix_fmt yuv420p -movflags faststart /tmp/orbit.mp4
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { specimen } from './sample.mjs';
import { compose,createRenderer } from '../web/studio.js';
import { Navigation } from '../web/navigation.js';
import { openMesa } from './mesa.mjs';

const [id='tree',path='/tmp/qa_motion',seed='1731']=process.argv.slice(2);
const width=720,height=672,count=144;
mkdirSync(path,{recursive:true});
const native=openMesa(width,height);
try {
  const result=await specimen(id,+seed,.95);
  const s=compose(result,id,width/height);
  const renderer=createRenderer({canvas:native.canvas, context:native.context,preserveDrawingBuffer:true});
  renderer.debug.onShaderError=(gl,p,v,f)=>{throw Error(gl.getShaderInfoLog(v)+'\n'+gl.getShaderInfoLog(f));};
  const nav=new Navigation(s);
  let previousAngle=0,previousHeight=0,previousZoom=1;
  let initialTriangles=null,lastPosition=null,maxStep=0;
  const hashes=new Set();
  const frameData=[];
  for(let i=0;i<count;i++){
    const t=i/(count-1);
    const ease=t*t*(3-2*t);
    const angle=ease*Math.PI*.58;
    const height=Math.sin(t*Math.PI)*.17;
    const zoom=1-.61*Math.sin(t*Math.PI)**2;
    nav.rotate((previousAngle-angle)/4,(previousHeight-height)/4);
    nav.zoom(zoom/previousZoom);
    nav.step(1/24);
    previousAngle=angle;previousHeight=height;previousZoom=zoom;
    const {position}=s.camera;
    if(lastPosition) maxStep=Math.max(maxStep,lastPosition.distanceTo(position)/s.radius);
    lastPosition=position.clone();
    renderer.render(s.scene,s.camera);
    const info=renderer.info.render;
    if(initialTriangles===null)initialTriangles=info.triangles;
    assert.equal(info.triangles,initialTriangles,'Triangle count changed during orbit');
    const file=join(path,String(i).padStart(4,'0')+'.png');
    native.capture(file);
    hashes.add(createHash('sha256').update(readFileSync(file)).digest('hex'));
    frameData.push([i,...position.toArray(),info.calls,info.triangles]);
    if(i%24===0) console.log(i,info.triangles);
  }
  assert(hashes.size>=count*.98,'Repeated pixels');
  assert(maxStep<.13,'Abrupt camera jump');
  console.log(JSON.stringify({device:native.metadata,id,seed,count,framesDistinct:hashes.size,triangles:initialTriangles,maxStepInRadii:maxStep,first:frameData[0],last:frameData.at(-1)}));
  s.dispose();
} finally { native.close(); }
