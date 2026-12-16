import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {catalogue,modes} from '../web/catalog.js';
import {Archive,forForm,initial,normalize} from '../web/archive.js';
import {Navigation} from '../web/navigation.js';
import {Recorder} from '../web/metrics.js';
import {generate} from '../web/generate.js';
import {compose} from '../web/studio.js';
import {pack,unpack} from '../web/wire.js';
import {Vector3} from '../web/vendor/three.module.js';

test('Shell: unique controls, referenced IDs, local assets',()=>{
  const html=readFileSync('web/index.html','utf8'),app=readFileSync('web/app.js','utf8');
  const ids=Array.from(html.matchAll(/\sid="([^"]+)"/g),m=>m[1]);
  assert.equal(ids.length,new Set(ids).size);
  for(const [,key] of app.matchAll(/(?:action|\$)\('([a-zA-Z0-9]+)'/g))assert(ids.includes(key),key);
  for(const [,p] of html.matchAll(/(?:src|href)="\.\/([^"]+)"/g))assert(existsSync('web/'+p),p);
  for(const {id} of catalogue)assert(existsSync('web/thumbs/'+id+'.png'),id);
  assert(!html.includes('https:'));
});
test('State: history, replay, safe defaults, direct link and undo',()=>{
  let data=null;
  const storage={getItem:()=>data,setItem:(_,v)=>{data=v;}};
  const a=new Archive(storage,'');
  assert.equal(a.id,'tree');assert.equal(a.undo,null);
  const edited={...initial(),growth:.57,edits:[{x:1,y:2,z:3,r:.4,bud:44}]};
  a.commit('tree',edited,'edit');
  assert.deepEqual(a.undo,initial());
  const b=new Archive(storage,'?mau=tree&seed=1731');
  assert.deepEqual(b.current,edited);
  b.commit('plant',{...initial(),seed:277},'choose');
  const c=new Archive(storage,'?mau=tree');
  assert.deepEqual(c.current,edited);assert.equal(c.undo.edits.length,0);
  assert.deepEqual(forForm('tree',normalize({seed:-1,growth:45,edits:[{x:0}]})),initial());
  assert.deepEqual(new Archive({getItem:()=>'{bad'},'').current,initial());
});
test('Timing: percentiles, long interval, interruption exclusion',()=>{
  const r=new Recorder();r.active=true;
  for(let i=0;i<=3600;i++)r.tick(i*1000/60,2,4);
  const a=r.report();
  assert.equal(a.fps,60);assert.equal(a.frameMs.p95,16.7);assert.equal(a.minutes.length,1);
  r.pause();r.tick(192000,1,2);assert.equal(r.report().fps,60);
});
test('Camera: low stick remains slow, full stick takes time, release brakes, modes preserve direction',()=>{
  const r=generate('plant',initial()),s=compose(r,'plant',1.3),n=new Navigation(s);
  n.setFlight(true);n.input.ahead=.25;
  for(let i=0;i<100;i++)n.step(1/60);
  assert(n.vel.length()/n.r<.12);
  n.input.ahead=1;n.step(1/60);assert(n.vel.length()/n.r<.17);
  for(let i=0;i<100;i++)n.step(1/60);
  assert(n.vel.length()/n.r>1);
  n.input.ahead=0;for(let i=0;i<120;i++)n.step(1/60);
  assert(n.vel.length()/n.r<.001);
  const q=n.cam.quaternion.clone(),p=n.cam.position.clone();
  n.setFlight(false);n.step(1/60);
  assert(q.angleTo(n.cam.quaternion)<1e-5);
  assert(p.distanceTo(n.cam.position)<.00001);
  s.dispose();
});
test('All families: transfer, portrait/subpixel extrema, inspection restore, no camera-dependent shape swap',()=>{
  for(const {id} of catalogue){
    const src=generate(id,initial()),{payload,transfers}=pack(src),copy=unpack(structuredClone(payload,{transfer:transfers}));
    const s=compose(copy,id,.46),n=new Navigation(s);
    const g=s.model.children[0].geometry,orig=g.attributes.color;
    s.model.traverse(o=>{
      if(!o.isMesh)return;
      assert.equal(o.castShadow,true);
      assert.equal(o.receiveShadow,o.material.userData.cambium!=='canopy');
    });
    for(const ar of [.46,1.7]){
      s.frame(ar);n.takeFrame();n.step(1/60);
      for(const {id:mode} of modes)s.setMode(mode);
      s.setMode('beauty');
      assert.equal(g.attributes.color,orig);
      const pt=new Vector3();let max=0;
      s.model.traverse(o=>{
        if(!o.isMesh)return;
        const pos=o.geometry.attributes.position;
        for(let i=0;i<pos.count;i+=17){
          pt.fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld).project(s.camera);
          max=Math.max(max,Math.abs(pt.x),Math.abs(pt.y));
        }
      });
      assert(max<=.993,id+' frame '+max);
      n.zoom(.12);n.rotate(.8,.2);n.step(1/60);
      assert.equal(s.model.children[0].geometry,g);
    }
    s.dispose();
  }
});
