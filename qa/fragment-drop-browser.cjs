// Runs in wounds-browser.cjs after a real Trúc Liên cut and drag by A.
// Observe the same scene and actual frames. Never move objects in the test.
const assert=require('node:assert/strict');
module.exports=async function testDrop({p,state,touch,P,save}){
  const next=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  const same=(a,b)=>assert(a.every((x,k)=>Math.abs(x-b[k])<1e-7),JSON.stringify({a,b}));
  await p.evaluate(async()=>{
    const T=await import('/vendor/three.module.js');
    window.readPiece=()=>{
      const {fragments:f,scene,model}=stage,[r]=f.records;
      return {key:r.key,held:f.held===r,active:f.active.length,count:f.records.length,
        body:r.object.uuid,shared:model.parent===scene&&f.layer.parent===scene&&r.motion.parent===f.layer,
        p:r.motion.position.toArray(),q:r.motion.quaternion.toArray(),
        bottom:new T.Box3().setFromObject(r.motion,true).min.y};
    };
    window.pickVisible=()=>{
      const {fragments:f,model,camera}=stage,[r]=f.records;
      const ray=new T.Raycaster(),bounds=new T.Box2();
      r.motion.updateWorldMatrix(true,true);
      r.motion.traverse(o=>{
        if(!o.isMesh)return;
        const a=o.geometry.attributes.position,v=new T.Vector3();
        for(let j=0;j<a.count;j++){
          v.fromBufferAttribute(a,j).applyMatrix4(o.matrixWorld).project(camera);
          bounds.expandByPoint(new T.Vector2((v.x+1)*innerWidth/2,(1-v.y)*innerHeight/2));
        }
      });
      const center=bounds.getCenter(new T.Vector2()),pts=[];
      for(let y=Math.ceil(bounds.min.y);y<=bounds.max.y;y++)
        for(let x=Math.ceil(bounds.min.x);x<=bounds.max.x;x++)pts.push([x,y,Math.hypot(x-center.x,y-center.y)]);
      for(const [x,y] of pts.sort((a,b)=>a[2]-b[2])){
        if(document.elementFromPoint(x,y)?.id!=='scene')continue;
        ray.setFromCamera({x:x/innerWidth*2-1,y:1-y/innerHeight*2},camera);
        if(f.pick(ray,model)?.record===r)return [x,y];
      }
      return null;
    };
  });
  const sample=()=>p.evaluate(()=>window.readPiece());
  const release=async(label,action,reduced=false)=>{
    const before=await sample();
    assert.ok(before.held&&before.bottom>.01);assert.equal(before.active,0);
    await p.evaluate(()=>{
      window.dropAudit=[];
      document.getElementById('scene').addEventListener('pointerup',()=>{
        const watch=()=>{
          const f=window.readPiece();window.dropAudit.push(f);
          if(f.active)requestAnimationFrame(watch);
        };
        watch();
      },{once:true});
    });
    await action();
    await p.waitForFunction(()=>window.dropAudit.length&&!window.dropAudit.at(-1).active,undefined,{timeout:18000});
    const frames=await p.evaluate(()=>window.dropAudit),end=frames.at(-1);
    console.log(label,JSON.stringify({start:before.p,trajectory:frames.map(f=>f.p[1]),end:end.p,bottom:end.bottom,key:end.key}));
    assert(frames.every(f=>f.key===before.key&&f.count===1&&f.shared&&!f.held&&f.body===before.body));
    if(reduced)assert.equal(frames.length,1,'accessibility settles at the same physical contact');
    else{
      same(frames[0].p,before.p);same(frames[0].q,before.q);
      assert(frames.some(f=>f.active&&f.p[1]<before.p[1]&&f.p[1]>end.p[1]),'at least one actual intermediate pose');
    }
    if(label!=='birth'){
      for(const [i,f] of frames.entries()){
        same(f.q,before.q);same([f.p[0],f.p[2]],[before.p[0],before.p[2]]);
        assert(f.bottom>=-1e-6&&(!i||f.p[1]<=frames[i-1].p[1]));
      }
    }
    assert(Math.abs(end.bottom)<1e-6);
    await next();await save(label+'-rest');
    return end;
  };
  const key=(await state()).held;
  const first=await release('birth',()=>touch('touchEnd'));
  let start=await p.evaluate(()=>window.pickVisible());
  if(!start){await p.keyboard.press('h');await next();start=await p.evaluate(()=>window.pickVisible());}
  assert(start,'settled mesh has a visible hittable point');
  const goal=[start[0]+63,start[1]-141];
  console.log('regrab',start,'to',goal);
  const old=await state();
  await touch('touchStart',[P(3,start)]);
  assert.equal((await state()).held,key);
  await touch('touchMove',[P(3,goal)]);await next();
  const raised=await sample();
  assert(raised.p[1]>first.p[1]+.01,'a vertical finger slide lifts instead of sliding along a ground plane');
  same(raised.q,first.q);assert.deepEqual((await state()).placements,old.placements);
  await save('regrab-lifted');
  const end=await release('regrab',()=>touch('touchEnd'));
  const after=await state();
  assert.equal(after.edits.length,1);assert.equal(after.placements.length,1);
  same([after.placements[0].x,after.placements[0].z],[end.p[0],end.p[2]]);
  assert.deepEqual(after.motion,old.motion);
  assert.equal(after.workers,1);assert.equal(end.key,key);
  const grab=await p.evaluate(()=>window.pickVisible());assert(grab);
  await p.mouse.move(...grab);await p.mouse.down();
  await p.mouse.move(grab[0]+17,grab[1]-91);await next();
  assert((await sample()).p[1]>end.p[1]+.01);
  await p.keyboard.press('Escape');await p.mouse.up();await next();
  const cancelled=await sample();
  same(cancelled.p,end.p);same(cancelled.q,end.q);
  assert(!cancelled.held&&!cancelled.active);assert.deepEqual((await state()).placements,after.placements);
  await p.emulateMedia({reducedMotion:'reduce'});
  await p.mouse.move(...grab);await p.mouse.down();await p.mouse.move(grab[0]-12,grab[1]-88);await next();
  const landed=await release('reduced',()=>p.mouse.up(),true);
  await p.reload();await p.waitForSelector('#lab.has-scene:not(.loading)',{timeout:30000});
  const loaded=await p.evaluate(async()=>{
    const {Navigation}=await import('/navigation.js'),take=Navigation.prototype.takeFrame;
    Navigation.prototype.takeFrame=function(...args){window.stage=this.studio;return take.apply(this,args);};
    const e=document.getElementById('realmSpeed');e.value='0';e.dispatchEvent(new Event('input'));
    window.obs=[];document.getElementById('home').click();
    const f=stage.fragments,[r]=f.records;
    return {key:r.key,count:f.records.length,p:r.motion.position.toArray(),q:r.motion.quaternion.toArray(),
      held:!!f.held,active:f.active.length};
  });
  assert.equal(loaded.key,key);assert.equal(loaded.count,1);assert(!loaded.held&&!loaded.active);
  same(loaded.p,landed.p);same(loaded.q,landed.q);
  await p.locator('#undo').click();
  await p.waitForFunction(v=>stage.fragments.records[0]?.motion.position.distanceTo(
    stage.camera.position.clone().fromArray(v))<1e-7,end.p);
  assert.equal((await state()).fragments.length,1);
};
