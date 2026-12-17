// Browser integration: built local Lab A only, no remote calls or secrets.
// The real app and Worker accept captured CDP pointer events. Prototype
// wrappers observe the scene and, in one test, delay the guarded Worker
// packet. They never replace scoring, physics, rendering or persistence.
const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||'dist'),which=process.argv[3]||'all';
const server=http.createServer((req,res)=>{
  const real=path.resolve(root,'.'+(req.url.split('?')[0]==='/'?'/index.html':req.url.split('?')[0]));
  if(!real.startsWith(root+'/')||!fs.existsSync(real)||!fs.statSync(real).isFile())return res.writeHead(404).end();
  res.writeHead(200,{'content-type':({'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.woff2':'font/woff2'})[path.extname(real)]??'application/octet-stream'});
  fs.createReadStream(real).pipe(res);
});
const authKey='vmm.formlab.1';
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 const url='http://127.0.0.1:'+server.address().port;
 const results=[];
 const cases=['quick','blade','bladeGrip','bladeRegrab','bladeLive','resume','orbitSlash','orbitSlashMiss','heavyBlank','heavyExact','heavyWrong','heavyRelease','lightExact','wrongPull','regrip','tipRegrip','repeatExact','separate','heal','reloadUndo','mouse','trucLien','large','dense','tapMiss','noHit','pinch'];
 try{
  for(const test of which==='all'?cases:which.split(',')){
   const id=test==='trucLien'||test.startsWith('blade')||test==='orbitSlashMiss'?'plant':test==='dense'?'dense':'tree',
     seed=id==='plant'?6787:1731;
   const ctx=await browser.newContext({viewport:{width:390,height:704},deviceScaleFactor:1,hasTouch:true,isMobile:true});
   const p=await ctx.newPage(),errors=[];
   p.on('pageerror',e=>errors.push(String(e)));p.on('console',m=>{if(m.type()==='error')console.error(m.text())});
   await p.addInitScript(({id,seed,authKey,delay})=>{
    if(!localStorage.getItem(authKey))localStorage.setItem(authKey,JSON.stringify({
      version:2,id,variants:{[id]:{seed,growth:1,edits:[],...(id==='tree'?{treeBehavior:'original'}:{})}}
    }));
    const raw=Worker.prototype.postMessage;
    window.workerCuts=0;
    Worker.prototype.postMessage=function(data,...args){
      if(data?.guard?.stat==='editsApplied'){
        workerCuts++;
        if(delay){setTimeout(()=>raw.call(this,data,...args),delay);return;}
      }
      return raw.call(this,data,...args);
    };
   },{id,seed,authKey,delay:test==='heavyRelease'?950:0});
   const wait=ms=>p.waitForTimeout(ms), state=()=>p.evaluate(({id,authKey})=>{
     const q=JSON.parse(localStorage.getItem(authKey)).variants[id],wind=window.stage?.scene.children.find(o=>o.name==='Trảm gió'),m=document.getElementById('cutScore');
     const stage=window.stage,mark=stage?.scene.children.find(o=>o.name==='Vết rạch và sẹo mô');
     const tuple=(el)=>el.querySelector('polyline')?.getAttribute('points')?.split(' ');
     return {
       edits:q.edits,
       wounds:q.woundV1??[],
       placements:q.placementV1??[],
       raw:wind?.visible?[0,wind.geometry.attributes.position.count-3].map(k=>{
         const pos=wind.geometry.attributes.position,j=k+1,P=stage.camera.position.clone().fromBufferAttribute(pos,j).project(stage.camera);
         return [Math.round((1+P.x)*innerWidth/2),Math.round((1-P.y)*innerHeight/2)].join(',');
       }):null,clipped:m.hidden?null:tuple(m),
       waiting:false,hint:document.querySelector('#hint').innerText,
       marks:stage?.wounds?.resolved.map(x=>({open:x.open,scar:x.scar,id:x.id,end:x.end?.point,hasSurface:x.hasSurface,hits:x.hits,severed:x.severed})),
       vertices:mark?.visible?mark.geometry.attributes.position?.count:0,
       held:stage?.fragments.held?.key??null,active:stage?.fragments.active.length,
       fragments:stage?.fragments.records.map(f=>({key:f.key,active:stage.fragments.active.includes(f)})),
       motion:window.obs,workers:workerCuts,inContact:document.getElementById('lab').classList.contains('holding-tissue'),
       busy:!document.getElementById('busy').hidden,
       cameraPose:stage?.camera.matrixWorld.elements,
       probeVisible:!document.getElementById('probe').hidden,
       note:document.querySelector('#message').hidden?'':document.querySelector('#message').innerText
     };
   },{id,authKey});
   try{
    await p.goto(url+'/?mau='+id+'&seed='+seed);
    await p.waitForSelector('#lab.has-scene:not(.loading)',{timeout:30000});
    await p.evaluate(async()=>{
      const {Navigation}=await import('/navigation.js'),T=await import('/vendor/three.module.js');
      const take=Navigation.prototype.takeFrame;
      Navigation.prototype.takeFrame=function(...args){window.stage=this.studio;return take.apply(this,args);};
      window.setSpeed=x=>{
        const e=document.getElementById('realmSpeed');e.value=String(x);e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'));
      };
      window.obs=[];for(const k of ['pan','zoom','rotate']){const f=Navigation.prototype[k];Navigation.prototype[k]=function(...a){obs.push([k,...a]);return f.apply(this,a);};}
      setSpeed(0);document.getElementById('home').click();
      window.meshHit=(x,y)=>{
        const ray=new T.Raycaster(),{camera,model}=stage;
        ray.setFromCamera({x:x/innerWidth*2-1,y:1-y/innerHeight*2},camera);
        const h=ray.intersectObject(model,true)[0];
        const t=h?.object.userData.trunkFaces;
        return !h?null:{part:h.object.name,bud:h.object.geometry.attributes.bud?.getX(h.face.a),
          trunk:!!t&&h.faceIndex>=t[0]&&h.faceIndex<t[1]};
      };
    });
    await wait(350);
    const cdp=await ctx.newCDPSession(p);
    // Optional recording of actual compositor frames. Does not inject
    // geometry or pointer marks into the page. Keep original time gaps.
    const film=process.env.FILM&&path.join(process.env.FILM,test),frames=[];
    if(film){
      fs.mkdirSync(film,{recursive:true});
      cdp.on('Page.screencastFrame',({data,metadata,sessionId})=>{
        cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{});
        const file='frame-'+String(frames.length).padStart(4,'0')+'.jpg';
        fs.writeFileSync(path.join(film,file),Buffer.from(data,'base64'));
        frames.push({file,at:metadata.timestamp??Date.now()/1000});
      });
      await cdp.send('Page.startScreencast',{format:'jpeg',quality:95,everyNthFrame:1});
      await wait(550);
    }
    const touch=(type,pairs=[],timestamp)=>cdp.send('Input.dispatchTouchEvent',{type,timestamp,touchPoints:pairs.map(([id,x,y])=>({id,x,y,radiusX:1,radiusY:1,force:1}))});
    const P=(id,xy)=>[id,...xy];
    const A=[80,356],B=[184,350],C=[178,392],start=[146,356],stop=[214,356];
    const checks=await p.evaluate(box=>box.map(([x,y])=>[x,y,meshHit(x,y),document.elementFromPoint(x,y)?.id]),[A,B,C,start,stop]);
    console.log('case',test,'visible contacts',checks);
    let first=A;
    if(['heavyExact','heavyRelease','lightExact','repeatExact'].includes(test))first=B;
    if(['heavyWrong','wrongPull'].includes(test))first=C;
    if(test.startsWith('blade')){
      [start[0],start[1]]=[112,259];[stop[0],stop[1]]=[112,343];
      if(test!=='blade')first=[92,316];
    }
    if(test==='trucLien'){
      const line=await p.evaluate(()=>{
        let best;
        for(let y=143;y<340;y+=10){
          let none=true,start=null,part=null;
          for(let x=95;x<315;x+=3){
            if(document.elementFromPoint(x,y)?.id!=='scene')continue;
            const h=meshHit(x,y),now=h?.part==='Phiến lá'?h.bud:null;
            if(now!==part){
              if(part!=null&&x-start>=20&&(!best||x-start>best.len))best={x:start,y,len:x-start};
              part=now;start=x;
            }
          }
        }
        return best;
      });
      assert(line);start[0]=line.x+1;start[1]=line.y;stop[0]=line.x+Math.min(16,line.len-2);stop[1]=line.y;
    }
    if(test==='large'){
      await p.mouse.move(212,345);await p.mouse.wheel(0,-Math.log(1.8)/.0016);await wait(1300);
      const hit=await p.evaluate(async()=>{
        const T=await import('/vendor/three.module.js'),{prepareScoreRays}=await import('/score-rays.js');
        const {camera,model}=stage,rect=document.querySelector('#scene').getBoundingClientRect();
        const ray=new T.Raycaster(),runs=[];
        for(const [x,y] of [[143,385],[221,385],[143,300],[221,300]]){
          const cache=prepareScoreRays(camera,rect,[x,y],[model],66);
          for(let row=y-49;row<y+54;row+=8){
            let began=null,last=null;
            for(let col=x-61;col<x+61;col+=2){
              ray.setFromCamera({x:col/innerWidth*2-1,y:1-row/innerHeight*2},camera);
              const h=cache?.hit(ray,[col,row],rect),r=h?.object.userData.trunkFaces;
              const kind=r&&h.faceIndex>=r[0]&&h.faceIndex<r[1]?'trunk':h?.object.name??null;
              if(kind===last)continue;
              if(last==='trunk'&&began!==null&&col-began>=28)
                runs.push({left:began,right:col-2,y:row});
              began=kind==='trunk'&&last===null&&col>x-56?col:null;last=kind;
            }
          }
        }
        runs.sort((a,b)=>(b.right-b.left)-(a.right-a.left));
        const anchor=[[35,345],[304,395],[43,392],[292,357],[85,325],[286,410]]
          .find(([x,y])=>!meshHit(x,y)&&document.elementFromPoint(x,y)?.id==='scene');
        return {run:runs[1]??runs[0],anchor};
      });
      assert(hit.run&&hit.anchor);
      first=hit.anchor;[start[0],start[1]]=[hit.run.left-6,hit.run.y];[stop[0],stop[1]]=[hit.run.right+7,hit.run.y];
      await p.evaluate(()=>{window.obs=[];});
    }
    const downA=async()=>{await touch('touchStart',[P(1,first)]);await wait(125);};
    const strike=async({a=start,b=stop,lift=true}={})=>{
      const t=Date.now()/1000,seconds=test.startsWith('heavy')||test.startsWith('blade')?.044:.240;
      await touch('touchStart',[P(1,first),P(2,a)],t);
      const n=Math.min(4,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/5));
      for(let i=1;i<=n;i++){
        const pt=a.map((x,k)=>x+(b[k]-x)*i/n);
        await touch('touchMove',[P(1,first),P(2,pt)],t+seconds*i/n);
      }
      const view=await state();
      if(lift)await touch('touchEnd',[P(2,b)]);
      return view;
    };
    const describe=z=>({edits:z.edits.length,wounds:z.wounds.map(w=>[w.kind,w.at,w.hits]),held:z.held,active:z.active,marks:z.marks,vertices:z.vertices,workers:z.workers,note:z.note});
    const waitCut=async()=>{await p.waitForFunction(id=>JSON.parse(localStorage.getItem('vmm.formlab.1')).variants[id].edits.length,id,{timeout:14000});};
    if(test==='dense'){
      const p0=await p.evaluate(()=>{
        for(let y=225;y<348;y+=3)for(let x=137;x<=255;x+=3)
          if(/^(Bích đái|Rêu|Vân nhĩ|Quyển)/.test(meshHit(x,y)?.part??''))return [x,y];
        return null;
      });
      assert(p0);
      await touch('touchStart',[P(1,p0)]);await touch('touchMove',[P(1,[p0[0]+5,p0[1]+4])]);
      assert((await state()).inContact);
      await wait(120);await touch('touchStart',[P(1,[p0[0]+5,p0[1]+4]),P(2,[p0[0]-14,p0[1]])]);
      await touch('touchMove',[P(1,[p0[0]+5,p0[1]+4]),P(2,[p0[0]+18,p0[1]])]);
      assert.equal((await state()).raw,null);assert.equal((await state()).wounds.length,0);
      await touch('touchEnd');
    }else if(test==='mouse'){
      await p.keyboard.down('Shift');await p.mouse.move(...start);await p.mouse.down();
      await wait(225);await p.mouse.move(...stop,{steps:13});assert((await state()).raw);
      await p.mouse.up();await p.keyboard.up('Shift');await wait(400);
      assert.equal((await state()).wounds.length,1);
    }else if(test==='pinch'){
      const a=[160,356],b=[225,356];
      await touch('touchStart',[P(1,a),P(2,b)]);
      for(let i=1;i<5;i++)await touch('touchMove',[P(1,[a[0]-i*5,356]),P(2,[b[0]+i*5,356])]);
      await touch('touchEnd',[P(2,[245,356])]);
      await touch('touchMove',[P(1,[120,344])]);
      await touch('touchEnd');await wait(180);
      const z=await state();assert.ok(z.motion.some(c=>c[0]==='rotate'));assert.ok(z.motion.some(c=>c[0]==='zoom'));assert.equal(z.wounds.length,0);
    }else if(test==='orbitSlash'||test==='orbitSlashMiss'){
      // Real regression: a camera orbit already claimed the first
      // pointer. Hold that pointer down, slash with the later one.
      assert.equal(checks[0][2],null,'orbit must begin in air, not with a tissue handle');
      const pos=[[88,359],[97,361],[104,366],[112,366]];
      await downA();
      await touch('touchMove',[P(1,pos[0])]);
      await touch('touchMove',[P(1,pos[1])]);
      await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      let q=await state();const navBefore=q.motion.length,poseBefore=q.cameraPose;
      assert.equal(navBefore,2);assert(q.motion.every(c=>c[0]==='rotate'));
      assert.equal(q.wounds.length,0,'one-finger camera motion never attacks');
      assert.equal(q.raw,null);
      const air=test==='orbitSlashMiss'&&await p.evaluate(()=>{
        for(const y of [153,185,220,278,347,392]){
          const clear=Array.from({length:21},(_,i)=>[40+i*4,y+i/20]).every(([x,py])=>
            !meshHit(x,py)&&document.elementFromPoint(x,py)?.id==='scene');
          if(clear)return [[40,y],[120,y+1]];
        }
        return null;
      });
      if(test==='orbitSlashMiss')assert(air,'visible empty stroke path on Trúc Liên');
      const [from,to]=air||[start,stop];
      const t=Date.now()/1000;
      await touch('touchStart',[P(1,pos[1]),P(2,from)],t);
      for(let i=1;i<=5;i++){
        const b=from.map((x,k)=>x+(to[k]-x)*i/5),a=pos[Math.min(i+1,pos.length-1)];
        await touch('touchMove',[P(1,a),P(2,b)],t+.060*i);
      }
      q=await state();console.log('claimed orbit to slash',q.motion,q.raw,q.clipped);
      assert(q.raw,'late B must get a 3D slash even while orbit A was moving');
      assert.equal(q.motion.length,navBefore,'A must stop moving the view during the cut');
      assert(Math.max(...q.cameraPose.map((x,i)=>Math.abs(x-poseBefore[i])))<1e-8,
        'the visible pose must not drift during a stroke');
      if(test==='orbitSlash'){assert(q.clipped,'trunk really intersected');}
      else assert.equal(q.clipped,null,'miss shows wind without a tissue mark');
      await touch('touchEnd',[P(2,to)]);
      q=await state();
      assert.equal(q.wounds.length,test==='orbitSlash'?1:0);assert.equal(q.edits.length,0);
      const last=pos.at(-1),after=[last[0]+2,last[1]-1];
      await touch('touchMove',[P(1,after)]);
      q=await state();
      assert.deepEqual(q.motion.slice(navBefore),[['rotate',2/704,-1/704]],'A resumes from its most recent location');
      await touch('touchEnd',[P(1,after)]);
      q=await state();assert.deepEqual(q.motion.slice(navBefore),[['rotate',2/704,-1/704]],'release cannot ghost click or orbit');
      assert.equal(q.probeVisible,false,'releasing a previously active orbit must not display a tap probe');
    }else if(test==='resume'){
      first=B;await downA();
      assert.ok((await state()).inContact,'initial hold touches actual trunk');
      await touch('touchMove',[P(1,[204,362])]);
      assert.ok((await state()).motion.some(c=>c[0]==='rotate'),'one finger starting on the trunk orbits');
      await touch('touchEnd');
    }else{
      if(test==='bladeLive')await p.evaluate(()=>setSpeed(4));
      await downA();
      if(test.startsWith('blade')){
        const save=async label=>process.env.PICS&&await p.screenshot({path:path.join(process.env.PICS,test+'-'+label+'.png')});
        await save('start');const sweep=await strike({lift:false});
        assert(sweep.raw&&sweep.clipped);await save('wind');
        await touch('touchEnd',[P(2,stop)]);
        await p.waitForFunction(()=>JSON.parse(localStorage.getItem('vmm.formlab.1')).variants.plant.woundV1?.length,undefined,{timeout:14000});
        const a=await state();console.log('blade',describe(a),a.wounds[0]?.trace?.sectionV1?.edges.length);
        assert.equal(a.edits.length,1);
        assert.equal(a.edits[0]?.sectionV1?.layer,'leaf');
        assert.equal(!!a.held,test!=='blade');
        const witness=await p.evaluate(bud=>{
          const owned=root=>{
            const g=root.getObjectByName('Phiến lá').geometry;
            let count=0,tip=false,rooted=false;
            for(let i=0;i<g.attributes.bud.count;i++)if(g.attributes.bud.getX(i)===bud){
              count++;const t=g.attributes.fibre.getY(i);
              if(t===1)tip=true;if(t===0)rooted=true;
            }
            return {count,tip,rooted};
          };
          return {kept:owned(stage.model),loose:owned(stage.fragments.records[0].object)};
        },a.edits[0].bud);
        console.log('section witness',witness);
        assert.ok(!witness.kept.tip&&witness.kept.rooted&&witness.loose.tip&&!witness.loose.rooted);
        if(test==='bladeLive'){
          const started=await p.evaluate(()=>{window.originalStage=stage;return stage.fragments.held.motion.position.toArray();});
          await p.waitForFunction(key=>stage!==originalStage&&stage.fragments.held?.key===key&&
            stage.wounds.resolved.some(w=>w.progress>0),a.held,{timeout:30000});
          const progressed=await p.evaluate(()=>({p:stage.wounds.resolved[0].progress,
            position:stage.fragments.held.motion.position.toArray(),active:stage.fragments.active.length}));
          console.log('live clock advanced with a held fragment',progressed);
          assert.equal(progressed.active,0);assert.deepEqual(progressed.position,started);
          await p.evaluate(()=>{delete window.originalStage;});
        }
        if(test!=='blade'){
          const steps=film?10:1;
          for(let i=1;i<=steps;i++){
            const pos=first.map((x,k)=>x+([58,247][k]-x)*i/steps);
            await touch('touchMove',[P(1,pos)]);
          }
          await wait(film?700:160);await save('carry');
          assert.equal((await state()).held,a.held);
        }
        if(test==='bladeRegrab'){
          await require('./fragment-drop-browser.cjs')({p,state,touch,P,save});
        }else await touch('touchEnd');
        await wait(1200);assert.equal((await state()).held,null);
      }else if(test==='tapMiss'){
        await touch('touchStart',[P(1,first),P(2,B)]);await wait(740);
        await touch('touchEnd',[P(2,B)]);assert.equal((await state()).wounds.length,0);
      }else if(test==='noHit'){
        const progress=await strike({a:[82,316],b:[105,316]});
        assert(progress.raw);assert.equal(progress.clipped,null);
        assert.equal((await state()).wounds.length,0);
      }else if(test.startsWith('heavy')){
        const progress=await strike({lift:false});
        assert(progress.raw);assert(progress.clipped);
        await wait(720);
        assert.equal((await state()).edits.length,0,'time alone does not cut');
        await touch('touchEnd',[P(2,stop)]);
        if(test==='heavyRelease'){
          await p.waitForFunction(()=>workerCuts===1,undefined,{timeout:12000});
          await touch('touchEnd',[P(1,first)]);
        }
        await waitCut();
        const stored=await state();console.log('heavy stored',describe(stored));
        assert.equal(stored.edits.length,1);assert.equal(stored.workers,1);
        assert.equal(stored.wounds.filter(e=>e.kind==='sever').length,1);
        assert.equal(!!stored.held,test==='heavyExact');
        if(test==='heavyExact') assert.equal(stored.active,0);
        else assert.equal(stored.active,1,'unheld piece begins ordinary fall');
        await touch('touchEnd');await wait(120);
        if(test==='heavyExact'){
          const released=await state();
          assert.equal(released.held,null);
          assert.equal(released.placements.length,0,'stationary grab must not silently move the piece');
        }
      }else if(test==='repeatExact'){
        const p1=await strike();
        assert(p1.raw);assert.equal((await state()).wounds.length,1);
        await strike();assert.equal((await state()).wounds.at(-1).hits,2);
        await strike();await waitCut();
        const z=await state();assert(z.held);assert.equal(z.active,0);assert.equal(z.workers,1);assert.equal(z.edits.length,1);
      }else{
        const progress=await strike();
        assert(progress.raw);assert(progress.clipped);
        let z=await state();console.log('stored light',describe(z),progress.raw[0],progress.raw.at(-1),progress.clipped[0],progress.clipped.at(-1));
        assert.equal(z.wounds.length,1);assert.equal(z.edits.length,0);
        assert.equal(z.marks[0].open,true);assert(z.vertices>0);
        if(test==='quick'){
          assert.deepEqual(progress.raw[0],start.join(','));
          assert.deepEqual(progress.raw.at(-1),stop.join(','));
          assert.notEqual(progress.clipped[0],progress.raw[0]);
          assert.notEqual(progress.clipped.at(-1),progress.raw.at(-1));
          await touch('touchMove',[P(1,[61,339])]);
          assert.ok((await state()).motion.some(c=>c[0]==='rotate'),'remaining finger orbits immediately');
        }
        if(test==='lightExact'||test==='wrongPull'){
          for(const i of [14,28,44])await touch('touchMove',[P(1,[first[0]+2,first[1]+(test==='wrongPull'?i:-i)])]);
          if(test==='lightExact'){
            await waitCut();z=await state(); assert(z.held);assert.equal(z.active,0);assert.equal(z.edits.length,1);assert.equal(z.workers,1);
          }else{
            await wait(1100);z=await state();assert.equal(z.edits.length,0);
          }
        }else if(test==='separate'){
          await strike({a:[146,365],b:[202,365]});z=await state();
          assert.equal(z.edits.length,0);assert.equal(z.wounds.filter(w=>w.kind==='scar').length,2);
        }else if(test==='tipRegrip'){
          await touch('touchStart',[P(1,first),P(2,B)]);
          for(const n of [14,29,45])await touch('touchMove',[P(1,first),P(2,[B[0]+2,B[1]-n])]);
          await waitCut();z=await state();assert(z.held);assert.equal(z.edits.length,1);
        }else if(test==='reloadUndo'){
          const snap=JSON.stringify(z.wounds);
          await touch('touchEnd');
          await p.reload();await p.waitForSelector('#lab.has-scene:not(.loading)',{timeout:30000});
          await p.evaluate(async()=>{
            const {Navigation}=await import('/navigation.js'),take=Navigation.prototype.takeFrame;
            Navigation.prototype.takeFrame=function(...a){window.stage=this.studio;return take.apply(this,a);};
            const e=document.getElementById('realmSpeed');e.value='0';e.dispatchEvent(new Event('input'));
            window.obs=[];document.getElementById('home').click();
          });
          assert.equal(JSON.stringify((await state()).wounds),snap);
          assert.ok((await state()).marks[0].hasSurface);
          await p.locator('#undo').click();
          await p.waitForFunction(()=>!JSON.parse(localStorage.getItem('vmm.formlab.1')).variants.tree.woundV1,
            undefined,{timeout:20000});
          assert.equal((await state()).marks.length,0);
        }else if(test==='regrip'){
          await touch('touchEnd');await wait(3400);
          assert((await state()).marks[0].open);assert.equal((await state()).raw,null);
          await touch('touchStart',[P(1,B)]);
          for(const n of [14,29,45])await touch('touchMove',[P(1,[B[0]+2,B[1]-n])]);
          await waitCut();z=await state();assert(z.held);assert.equal(z.edits.length,1);
        }else if(test==='heal'){
          await touch('touchEnd');await wait(3380);
          const snap=JSON.stringify((await state()).wounds);
          await p.evaluate(()=>setSpeed(91));
          await p.waitForFunction(()=>stage.wounds.resolved.some(w=>w.scar&&w.hasSurface),undefined,{timeout:20000});
          await p.evaluate(()=>setSpeed(0));await wait(300);
          z=await state();console.log('mature scar',describe(z));
          assert.equal(JSON.stringify(z.wounds),snap);assert(z.vertices>0);assert(!z.marks[0].open);
          await touch('touchStart',[P(1,B)]);
          for(const n of [17,32])await touch('touchMove',[P(1,[B[0]+2,B[1]-n])]);
          await touch('touchEnd');assert.equal((await state()).edits.length,0);
          await p.evaluate(()=>setSpeed(-91));
          await p.waitForFunction(()=>stage.wounds.resolved.length===0,undefined,{timeout:20000});
          await p.evaluate(()=>setSpeed(0));await wait(300);
          assert.equal(JSON.stringify((await state()).wounds),snap);
          await p.evaluate(()=>setSpeed(91));
          await p.waitForFunction(()=>stage.wounds.resolved.some(w=>w.open),undefined,{timeout:20000});
          await p.evaluate(()=>setSpeed(0));assert.equal(JSON.stringify((await state()).wounds),snap);
        }
      }
    }
    const observed=await state();console.log('final '+test,describe(observed));
    if(test!=='pinch')assert.deepEqual(observed.motion.filter(x=>x[0]==='zoom'),[]);
    await touch('touchEnd').catch(e=>{if(!String(e).includes('Must send a TouchStart'))throw e;});await wait(120);
    assert.deepEqual(errors,[]);
    if(process.env.PICS)await p.screenshot({path:path.join(process.env.PICS,test+'.png')});
    if(film){
      await cdp.send('Page.stopScreencast');
      assert.ok(frames.length>=2);
      const last=frames.at(-1);
      const script=frames.map(({file,at},i)=>
        "file '"+file+"'\nduration "+Math.max(.001,(frames[i+1]?.at??at+.6)-at)+"\n").join('');
      fs.writeFileSync(path.join(film,'capture.ffconcat'),"ffconcat version 1.0\n"+script+"file '"+last.file+"'\n");
    }
    results.push([test,'pass']);
   }catch(e){
    console.error('FAIL',test,e,await state().catch(e=>String(e)),errors);results.push([test,'fail']);
   }finally{await ctx.close();}
  }
 }finally{await browser.close();}
 console.log(results);if(results.some(([,s])=>s==='fail'))process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
