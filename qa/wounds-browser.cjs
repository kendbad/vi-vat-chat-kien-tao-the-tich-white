// Built application, real Worker and WebGL2. Use visible ray witnesses
// only to choose points on the rendered specimens; CDP provides events.
const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||'dist');
const realistic=new Set(['approach','edgeGrip','thumbDrift','settledShort','farStart']);
const all='grip,release,press,nearPinch,blank,partial,dense,live,mouse,approach,edgeGrip,thumbDrift,settledShort,farStart';
const requested=!process.argv[3]||process.argv[3]==='all'?all:process.argv[3];
const MIME={'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{
 const f=path.resolve(root,'.'+(req.url.split('?')[0]==='/'?'/index.html':req.url.split('?')[0]));
 if(!f.startsWith(root+'/')||!fs.existsSync(f)||!fs.statSync(f).isFile())return res.writeHead(404).end();
 res.writeHead(200,{'content-type':MIME[path.extname(f)]??'application/octet-stream'});fs.createReadStream(f).pipe(res);
});
const authKey='vmm.formlab.1';
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 const outcome=[],url='http://127.0.0.1:'+server.address().port;
 try{for(const test of requested.split(',')){
  const id=test==='dense'?'dense':'plant',seed=id==='dense'?1731:6787;
  const ctx=await browser.newContext({viewport:{width:390,height:704},deviceScaleFactor:1,hasTouch:true,isMobile:true}),page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  const state=()=>page.evaluate(({id,authKey})=>{
   const saved=JSON.parse(localStorage.getItem(authKey)).variants[id], fragments=stage?.fragments;
   return {edits:saved.edits,wounds:saved.woundV1??[],held:fragments?.held?.key??null,active:fragments?.active.length,
     pieces:fragments?.records.map(f=>[f.key,f.motion.position.toArray()]),
     scopes:window.scopes,zoom:window.zooms,orbit:window.orbits,events:window.angles,
     line:!document.getElementById('cutScore').hidden,
     contact:document.getElementById('lab').classList.contains('holding-tissue'),
     note:document.getElementById('message').textContent};
  },{id,authKey});
  try{
   await page.addInitScript(({id,seed,authKey})=>{
    localStorage.setItem(authKey,JSON.stringify({version:2,id,variants:{[id]:{seed,growth:1,edits:[]}}}));
    window.scopes=[];
    const post=Worker.prototype.postMessage;
    Worker.prototype.postMessage=function(d,...args){
     if(d?.guard?.stat==='editsApplied'||d?.guard?.stat==='editSignature'){
      const seen=({data:x})=>{
       if(x.req!==d.req)return;
       this.removeEventListener('message',seen);
       window.scopes.push(x.payload?.profile?.rebuildScope??null);
      };
      this.addEventListener('message',seen);
     }
     return post.call(this,d,...args);
    };
   },{id,seed,authKey});
   await page.goto(url+'/?mau='+id+'&seed='+seed);
   await page.waitForSelector('#lab.has-scene:not(.loading)',{timeout:30000});
   await page.evaluate(async()=>{
    const {Navigation}=await import('/navigation.js'),T=await import('/vendor/three.module.js');
    const take=Navigation.prototype.takeFrame;
    Navigation.prototype.takeFrame=function(...args){window.stage=this.studio;return take.apply(this,args);};
    window.angles=[];
    for(const t of ['pointerdown','pointercancel','pointerup','pointermove']){
     document.getElementById('scene').addEventListener(t,e=>angles.push([t,e.pointerId,e.clientX,e.clientY,Math.round(e.timeStamp),e.width,e.height,e.isTrusted]),{capture:true});
    }
    window.setSpeed=x=>{
     const e=document.getElementById('realmSpeed');e.value=String(x);e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'));
    };
    window.zooms=0;window.orbits=0;
    for(const [k,count] of [['zoom','zooms'],['rotate','orbits']]){
     const f=Navigation.prototype[k];Navigation.prototype[k]=function(...a){window[count]++;return f.apply(this,a);};
    }
    setSpeed(0);document.getElementById('home').click();
    window.meshAt=(x,y)=>{
     const ray=new T.Raycaster(),{camera,model}=stage;
     ray.setFromCamera({x:x/innerWidth*2-1,y:1-y/innerHeight*2},camera);
     return ray.intersectObject(model,true)[0]??null;
    };
   });
   await page.waitForTimeout(250);
   const plan=await page.evaluate(async test=>{
    const T=await import('/vendor/three.module.js'),{prepareScoreRays}=await import('/score-rays.js'),
      {sectionFor}=await import('/organ-section.js'),{surfacePin}=await import('/score-surface.js'),
      {tissueTarget,scoreOwner}=await import('/tissue-target.js'),{tissuePressSection}=await import('/tissue-press.js');
    const {camera,model}=stage, rect=document.querySelector('#scene').getBoundingClientRect(),ray=new T.Raycaster();
    const pane=p=>document.elementFromPoint(...p)?.id==='scene';
    const cache=prepareScoreRays(camera,rect,[142,325],[model],151);
    const at=p=>{
     if(!pane(p))return null;
     ray.setFromCamera({x:2*(p[0]-rect.left)/rect.width-1,y:1-2*(p[1]-rect.top)/rect.height},camera);
     const h=cache?.hit(ray,p,rect);
     return h===undefined?ray.intersectObject(model,true)[0]??false:h??false;
    };
    const plantLeaf=h=>h?.object?.name==='Phiến lá';
    const sample=(p)=>{
     const h=at(p);
     if(h===false)return {screen:p,air:true};
     const target=tissueTarget('plant',h,{reach:0},stage.radius);
     if(!target)return null;
     const pin=surfacePin(h,p,scoreOwner(target));
     return pin&&{...pin,target,hit:h,faceIndex:h.faceIndex};
    };
    if(test==='dense'){
     const capture={};
     for(let y=162;y<438;y+=5)for(let x=50;x<280;x+=5){
      const p=[x,y],h=at(p);
      if(h?.object?.material?.userData?.lithic)capture.rock??=p;
      else if(h?.object?.material?.userData?.surface){
       capture.a??=p;
       if(Math.hypot(x-capture.a[0],y-capture.a[1])>29)capture.b??=p;
      }
      if(capture.a&&capture.b&&capture.rock)return capture;
     }
     return capture;
    }
    const grip=[92,316], blank=[50,353];
    if(test==='press'){
     for(let y=225;y<=371;y+=2)for(let x=72;x<=223;x+=2){
      const end=[x,y],pin=sample(end);
      if(!plantLeaf(pin?.hit))continue;
      const n=tissuePressSection({pin,sample,camera,rect,radius:stage.radius});
      if(!n)continue;
      for(let k=0;k<16;k++){
       const θ=k*Math.PI/8,dx=Math.cos(θ),dy=Math.sin(θ);
       const a=[x+dx*9,y+dy*9],b=[x-dx*3.9,y-dy*3.9];
       const q=sample(a),v=sample(b);
       if(q?.owner===pin.owner&&v?.owner===pin.owner)return {a,b,end,bud:pin.target.bud,edges:n.section.edges.length};
      }
     }
     return null;
    }
    function across(c,d){
     const path=[];let gap=false,terminated=false;
     for(let u=-48;u<=48;u+=.48){
      const point=[c[0]+d[0]*u,c[1]+d[1]*u],q=sample(point);
      if(plantLeaf(q?.hit)){
       if(gap||path.length&&q.owner!==path[0].owner){
        if(terminated)break;
        path.length=0;gap=false;
       }
       path.push(q);
       if(path.length>=5)terminated=true;
      }else if(path.length){
       if(terminated)break;
       gap=true;
      }
     }
     if(path.length<5||path[0].owner!==sample(grip)?.owner&&test!=='mouse')return null;
     const site=sectionFor({line:path},camera,rect);
     if(!site||site.layer!=='leaf')return null;
     const head=path[0].screen,tail=path.at(-1).screen;
     const b=[head[0]-1.2*d[0],head[1]-1.2*d[1]],end=[tail[0]+4*d[0],tail[1]+4*d[1]];
     if(!pane(b)||!pane(end)||Math.hypot(end[0]-b[0],end[1]-b[1])<10)return null;
     let support=null;
     for(let y=210;y<423&&!support;y+=5)for(let x=90;x<308;x+=5){
      const h=at([x,y]);
      if(h?.object?.name==='Thân · mạch nước'){support=[x,y];break;}
     }
     let nearGrip=null;
     if(test==='edgeGrip')for(const distance of [5,6,7,8])for(let t=0;t<16;t++){
      const a=[grip[0]+Math.cos(t*Math.PI/8)*distance,grip[1]+Math.sin(t*Math.PI/8)*distance];
      if(at(a)===false)nearGrip??=a;
     }
     return {a:test==='release'||test==='partial'?support:grip,nearGrip,b,end,head,tail,blank,bud:path[0].target.bud,edges:site.edges.length};
    }
    return across([112,304],[0,1])??across([112,304],[0,-1]);
   },test);
   assert(plan,'rendered contact plan');console.log(test,plan);
   const cdp=await ctx.newCDPSession(page),wait=ms=>page.waitForTimeout(ms),P=(id,p)=>[id,...p];
   const pad=realistic.has(test)?10:1;
   const touch=(type,ps=[],timestamp)=>cdp.send('Input.dispatchTouchEvent',{type,timestamp,touchPoints:ps.map(([id,x,y])=>({id,x,y,radiusX:pad,radiusY:pad,force:1}))});
   const point=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
   const slip=async(a,b,end,t=Date.now()/1000)=>{
    await touch('touchStart',[P(1,a),P(2,b)],t);
    for(let i=1;i<=5;i++)await touch('touchMove',[P(1,a),P(2,point(b,end,i/5))],t+i*.040);
   };
   const load=()=>page.waitForFunction(({id,authKey})=>JSON.parse(localStorage.getItem(authKey)).variants[id].edits.length===1,{id,authKey},{timeout:12000});
   async function start(a){await touch('touchStart',[P(1,a)]);await wait(130);}
   if(realistic.has(test)){
    const clock=Date.now()/1000;
    const a=test==='edgeGrip'?plan.nearGrip:plan.a;
    assert(a,'one actual leaf near the contact');
    await touch('touchStart',[P(1,a)],clock);
    await wait(115);
    const drift=test==='thumbDrift'?[a[0]+4,a[1]+2]:a;
    if(drift!==a)await touch('touchMove',[P(1,drift)],clock+.14);
    const b=test==='approach'||test==='farStart'?[plan.b[0],plan.b[1]-(test==='farStart'?43:20)]:plan.b;
    const t=test==='settledShort'?clock+.064:clock+.23;
    await slip(drift,b,plan.end,t);
    const before=await state();
    await touch('touchEnd',[P(2,plan.end)]);
    if(process.env.EXPECT_BASELINE||test==='farStart'){
     await wait(700);const after=await state();
     assert.equal(after.edits.length,0,'verified old failure: no sever');
     assert.equal(after.wounds.length,0,'verified old failure: no visible underlying mark');
     console.log(test==='farStart'?'too far to arm':'old miss',test,'contact:',before.contact,'preview:',before.line,'cancel:',after.events.filter(x=>x[0]==='pointercancel').length,
       'native samples:',after.events.slice(0,4));
    }else{
     assert(before.contact&&before.line,'actual grasp and preview');
     await load();const after=await state();
     assert.equal(after.edits[0].bud,plan.bud);
     assert.equal(after.edits[0].sectionV1?.layer,'leaf');
     assert.equal(after.scopes[0],'single-leaf');
     assert.equal(after.pieces.length,1);
     assert.equal(after.events.filter(x=>x[0]==='pointercancel').length,0);
     console.log('native-shaped cut',test,'bud:',after.edits[0].bud,'scope:',after.scopes[0]);
    }
    await touch('touchEnd');
   }else if(test==='nearPinch'){
    const a=plan.a,b=[243,337],clock=Date.now()/1000;
    await touch('touchStart',[P(1,a),P(2,b)],clock);
    await touch('touchMove',[P(1,[a[0]-17,a[1]]),P(2,[b[0]+17,b[1]])],clock+.030);
    assert((await state()).zoom>0);
    await touch('touchEnd',[P(1,[a[0]-17,a[1]])]);await touch('touchEnd');
   }else if(test==='blank'){
    await start(plan.blank);
    await slip(plan.blank,plan.b,plan.end);
    assert(!(await state()).line);
    await touch('touchEnd',[P(1,plan.blank)]);await touch('touchEnd');
   }else if(test==='dense'){
    assert(plan.a&&plan.b&&plan.rock);
    await start(plan.a);
    assert((await state()).contact);
    await slip(plan.a,plan.b,[plan.b[0]+26,plan.b[1]+2]);
    await touch('touchEnd',[P(1,plan.a)]);
    await touch('touchMove',[P(1,[plan.a[0]+7,plan.a[1]+3])]);
    await touch('touchEnd');
    assert(!(await state()).line);
    assert.equal((await state()).edits.length,0);
    assert(await page.locator('#edit').isVisible(),'rock tool untouched');
   }else if(test==='mouse'){
    // A sub-pixel silhouette is accepted only close to its real surface.
    await page.mouse.move(...plan.b);await page.keyboard.down('Shift');
    await page.mouse.down();await page.mouse.move(...plan.end,{steps:7});
    await page.mouse.up();await page.keyboard.up('Shift');
    await load();
   }else{
    if(test==='live')await page.evaluate(()=>setSpeed(4));
    await start(plan.a);assert((await state()).contact);
    if(test==='partial'){
     await slip(plan.a,point(plan.head,plan.tail,.17),point(plan.head,plan.tail,.77));
     const tip=point(plan.head,plan.tail,.77);
     await touch('touchEnd',[P(2,tip)]);
     await page.waitForFunction(()=>JSON.parse(localStorage.getItem('vmm.formlab.1')).variants.plant.woundV1?.length);
     const now=await state();assert.equal(now.edits.length,0);assert.equal(now.wounds[0]?.kind,'scar');
     await touch('touchEnd');
    }else{
     await slip(plan.a,plan.b,plan.end);
     const preview=await state();
     assert.equal(preview.edits.length,0,'preview cannot alter matter');
     if(test!=='press')assert(preview.line,'mark stays on actual tissue');
     await touch('touchEnd',[P(2,plan.end)]);
     await load();
     const cut=await state();console.log('cut',test,cut.edits[0]?.bud,cut.held,cut.active,cut.scopes);
     assert.equal(cut.edits[0]?.bud,plan.bud);
     assert.equal(cut.edits[0]?.sectionV1?.layer,'leaf');
     assert.equal(cut.pieces.length,1);assert.equal(cut.scopes[0],'single-leaf');
     if(test==='grip'||test==='live'){
      assert(cut.held&&!cut.active,'the actually held distal half does not fall');
      const first=cut.pieces[0][1];
      await touch('touchMove',[P(1,[plan.a[0]-19,plan.a[1]-24])]);
      await page.waitForFunction(first=>stage.fragments.held.motion.position.distanceToSquared(
        stage.fragments.held.motion.position.clone().fromArray(first))>1e-5,first);
      if(test==='live'){
       await page.evaluate(()=>window.heldFrame=stage);
       await page.waitForFunction(key=>stage!==heldFrame&&stage.fragments.held?.key===key&&
          stage.wounds.resolved.some(w=>w.progress>0),cut.held,{timeout:35000});
      }
     }else if(test==='release')assert.equal(cut.held,null);
     await touch('touchEnd');
     if(test==='grip'||test==='live'){
      const after=await state();assert.equal(after.held,null);
      assert(after.active>0,'ordinary gravity after finger up');
     }
    }
   }
   await wait(120);const final=await state();
   if(test==='blank'||test==='nearPinch'||test==='dense')assert.equal(final.edits.length,0);
   assert.deepEqual(errors,[]);
   if(process.env.PICS)await page.screenshot({path:path.join(process.env.PICS,test+'.png')});
   outcome.push([test,'pass']);
  }catch(e){console.error(test,e,await state().catch(()=>null),errors);outcome.push([test,'fail']);}
  finally{await ctx.close();}
 }}finally{await browser.close();}
 console.log(outcome);if(outcome.some(x=>x[1]!=='pass'))process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());
