import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SweepForce,WindSlash} from '../web/wind-slash.js';
import {PerspectiveCamera,Scene,Vector3} from '../web/vendor/three.module.js';

test('wind strength uses speed at the visible hit; dwell, jitter, and later swishing through air add no force',()=>{
  const hit={end:{}};
  for(const [dt,expect] of [[40,true],[310,false],[800,false]]){
    const f=new SweepForce([0,0],0,{width:390,height:740});
    f.advance([65,0],dt,hit);assert.equal(f.heavy,expect);
    f.advance([65,0],dt+2000,hit);assert.equal(f.heavy,expect);
    f.advance([190,0],dt+2010,hit);assert.equal(f.heavy,expect);
  }
  const j=new SweepForce([0,0],0,{width:390,height:740});
  for(let i=1;i<=62;i++)j.advance([7*(i%2),0],i*4,{end:{}});
  assert.equal(j.heavy,false);
});

test('a missed slash is a real depth-tested ribbon in space; it moves inward and expires without editing material',()=>{
  const wind=new WindSlash(),camera=new PerspectiveCamera(36,1,0.01,200);
  camera.position.z=6;camera.updateMatrixWorld();
  const stage={camera,target:new Vector3(),scene:new Scene()};
  wind.draw(stage,{left:0,top:0,width:400,height:400},[[60,190],[130,194],[189,198]],null,.7);
  assert(wind.active);assert.equal(stage.scene.children[0],wind.mesh);
  const a=wind.mesh.geometry.attributes.position;
  assert(a.getZ(4)>a.getZ(3)&&wind.mesh.material.depthTest&&!wind.mesh.material.depthWrite);
  assert(wind.mesh.userData.visualOnly);
  wind.release(500);wind.step(stage,615);assert(wind.mesh.position.z<0);
  wind.step(stage,800);assert.equal(stage.scene.children.length,0);
});

test('an explicit cancel removes only temporary gesture visuals and revokes the pending ticket',()=>{
  const source=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
  const cancelPlacement=source.slice(source.indexOf('function cancelPlacement('),source.indexOf('function sceneRay('));
  const run=Function(`
    const wound={id:1,persisted:true};
    let pendingScore={},visual=true,trail=true,grabbing=true;
    const drawScore=()=>{visual=false;},clearTrail=()=>{trail=false;};
    ${cancelPlacement}
    const adapter={cancelGrab:()=>{grabbing=false;}};
    cancelPlacement();
    return {pendingScore,visual,trail,grabbing,wound};
  `);
  assert.deepEqual(run(),{pendingScore:null,visual:false,trail:false,grabbing:false,wound:{id:1,persisted:true}});
  assert.match(source,/if\(!normal&&ticket&&pendingScore===ticket\)pendingScore=null;/);
  assert.match(source,/gripRequired,canCatch:live/);
});
