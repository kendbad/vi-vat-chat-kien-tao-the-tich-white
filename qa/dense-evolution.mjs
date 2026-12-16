// Bích Tuyền timeline evidence only. Uses the shipping generator, model
// buffers and shaders on Mesa, not a latency or phone/device claim.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateDense } from '../web/dense.js';
import { pack, unpack } from '../web/wire.js';
import { createRenderer, compose } from '../web/studio.js';
import { Vector3 } from '../web/vendor/three.module.js';
import { openMesa } from './mesa.mjs';

const out=process.argv[2]??'/tmp/bich-tuyen-evolution';
const open=process.argv[3]==='--open';
const seed=1731, width=840,height=640,aspect=width/height;
const control=generateDense({seed}),seat=control.ecology.roots.find(p=>p.id===2897&&p.kind==='Rêu mầm');
assert.ok(seat,'Pick a pore on the visible wet right-hand ledge');
const edit={x:seat.x,y:seat.y-.024,z:seat.z,r:.335,at:open?control.stats.evolutionEnd:50};
const cutAge=edit.at;
const finalAge=open?generateDense({seed,growth:cutAge/100,edits:[edit]}).stats.evolutionEnd:100;
const phases=[15,open?100:34,cutAge-1,cutAge,cutAge+9,cutAge+22,cutAge+35,finalAge];
assert.ok(control.sample(edit.x,edit.y,edit.z).solid);
mkdirSync(out,{recursive:true});
const device=openMesa(width,height);
try{
  const renderer=createRenderer({canvas:device.canvas,context:device.context,preserveDrawingBuffer:true});
  renderer.debug.onShaderError=(gl,program,vs,fs)=>{
    throw Error([gl.getProgramInfoLog(program),gl.getShaderInfoLog(vs),gl.getShaderInfoLog(fs)].join('\n'));
  };
  const first=compose(control,'dense',aspect);
  const pose=first.camera.position.clone(), rotation=first.camera.quaternion.clone();
  const direction=pose.clone().sub(first.target).normalize();
  const focus=new Vector3(edit.x,edit.y-.06,edit.z+.018);
  first.dispose();
  const table=[];
  for(const phase of phases){
    const r=generateDense({seed,growth:phase/100,edits:[edit]});
    const {payload,transfers}=pack(r);
    const m=compose(unpack(structuredClone(payload,{transfer:transfers})),'dense',aspect);
    const {stats:s}=r;
    table.push({phase,stoneM3:s.volume,editedVolume:s.removed,occupancy:s.occupied,
      scarPores:s.scarPores,recolonizedPores:s.recolonizedPores,coverTriangles:s.coverTriangles,
      physicalHorizon:s.evolutionEnd,cutSolid:r.sample(edit.x,edit.y,edit.z).solid});
    for(const suffix of ['full',...(phase>=cutAge-1?['scar']:[])]){
      m.camera.position.copy(pose);m.camera.quaternion.copy(rotation);
      if(suffix==='scar'){m.camera.position.copy(focus).addScaledVector(direction,1.86);m.camera.lookAt(focus);}
      m.camera.updateMatrixWorld();
      renderer.shadowMap.needsUpdate=true;renderer.render(m.scene,m.camera);
      device.capture(join(out,phase+'-'+suffix+'.png'));
    }
    m.dispose();
  }
  assert.ok(table[2].cutSolid&&!table[3].cutSolid&&!table.at(-1).cutSolid);
  assert.equal(table[3].stoneM3,table.at(-1).stoneM3);
  assert.equal(table[3].recolonizedPores,0);assert.ok(table.at(-1).recolonizedPores>0);
  const report={seed,edit,renderer:device.metadata,scenes:table};
  writeFileSync(join(out,'evidence.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
}finally{device.close()}
