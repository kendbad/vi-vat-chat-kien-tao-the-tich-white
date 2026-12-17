// Pointer, multitouch and keyboard adapter. No camera access or tracker.
// A held specimen and the transient cutting tip can be different pointers.
const scoreReleaseSlop=2, coDownMs=48;
export function attachInput(canvas,{navigation,onTap,onInteraction,onShortcut,onGrab,onTissue,onBlankAnchor,onOrbitAnchor,canScore=()=>true,isBlankAt=()=>false}){
  const pointers=new Map(),keys=new Set(),parked=new Map(),releases=[];
  const pads={move:[0,0],look:[0,0]};
  let gesture=null,freeTrial=null,pairConsumed=false,grab=null,parkedFinish=null,lastTap=0,lastX=0,lastY=0;
  function tapAt(x,y,t,callback=onTap){
    const twice=lastTap&&t-lastTap<320&&Math.hypot(x-lastX,y-lastY)<28;
    lastTap=twice?0:t;lastX=x;lastY=y;
    callback?.(x,y,!!twice);
  }
  const newGrab=(id,kind,x,y,at,handles,enhanced,loose=false)=>({
    id,kind,enhanced,handles,sx:x,sy:y,x,y,at,loose,started:false,score:null,
    paired:false,touchedPair:false,second:null
  });
  const finishGrab=(commit,x=grab?.x,y=grab?.y,reason='cancel',stamp)=>{
    if(!grab)return;
    const current=grab;grab=null;
    releaseCapture(current.id);
    if(current.second)releaseCapture(current.second.id);
    const moreHeld=parked.size>0&&(reason==='tap'||reason==='drag');
    if(moreHeld)parkedFinish=current.handles.releaseScoreHold??null;
    current.handles.finish(commit,x,y,reason,moreHeld);
    if(reason==='tap'&&!current.loose&&!current.touchedPair&&current.handles.tap&&stamp-current.at<470)
      tapAt(x,y,stamp,current.handles.tap);
    else lastTap=0;
  };
  const releaseCapture=id=>{
    if(canvas.hasPointerCapture?.(id))canvas.releasePointerCapture(id);
  };
  const cancelGrab=()=>finishGrab(false);
  const releaseParkedScore=normal=>{
    const finish=parkedFinish;parkedFinish=null;
    finish?.(normal);
  };
  function endScore(current,normal,point,pullOrigin){
    if(current.score===null)return;
    current.score=null;
    current.handles.endScore?.(normal,point,pullOrigin);
  }
  function scoreRelease(e,last){
    return e.type==='pointerup'&&Math.hypot(e.clientX-last.x,e.clientY-last.y)<=scoreReleaseSlop;
  }
  const clear=()=>{
    cancelGrab();
    const anchors=[...parked.keys()];parked.clear();releaseParkedScore(false);
    for(const id of anchors)releaseCapture(id);
    const free=[...pointers.keys()];pointers.clear();
    for(const id of free)releaseCapture(id);
    keys.clear();gesture=null;freeTrial=null;pairConsumed=false;
    for(const release of releases)release();
    for(const p of Object.keys(pads))pads[p]=[0,0];
    for(const el of document.querySelectorAll('.stick i'))el.style.transform='';
    navigation()?.stop();
  };
  const pair=()=>{
    const [a,b]=[...pointers.values()];
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)};
  };
  function orbit(dx,dy){
    const n=navigation();if(!n||!dx&&!dy)return;
    const unit=canvas.clientHeight||1;
    n.rotate(dx/unit,dy/unit);onInteraction();
  }
  // A surviving finger is still captured. Resume from its latest screen
  // position, never from the initial pinch centre or former cut endpoint.
  function survivor(tip){
    pointers.set(tip.id,{x:tip.x,y:tip.y,t:tip.at,d:99,pan:false,touch:true});
    freeTrial=gesture=null;pairConsumed=false;onInteraction();
  }
  function movePair(n,prior,next){
    const unit=canvas.clientHeight||1;
    n.pan((next.x-prior.x)/unit,(next.y-prior.y)/unit);
    n.zoom(Math.max(prior.d,3)/Math.max(next.d,3));
  }
  function touchMotion(a,b,ax,ay,bx,by){
    const dx=a.x-ax,dy=a.y-ay,ex=b.x-bx,ey=b.y-by;
    const vx=bx-ax,vy=by-ay,d=Math.max(.0001,Math.hypot(vx,vy));
    const ux=vx/d,uy=vy/d,radialA=dx*ux+dy*uy,radialB=ex*ux+ey*uy;
    const opposed=radialA*radialB<0&&Math.min(Math.abs(radialA),Math.abs(radialB))>=2.25;
    return {d,drift:Math.hypot(dx,dy),stroke:Math.hypot(ex,ey),crossB:Math.abs(ex*uy-ey*ux),
      pinch:d>=8&&opposed&&Math.abs(Math.hypot(a.x-b.x,a.y-b.y)-d)>=6};
  }
  function traceSamples(current,samples){
    for(const p of samples){
      if(current.handles.scoreMove?.(p.clientX,p.clientY,p.timeStamp)===false){
        endScore(current,false);
        if(current.second)current.handles.scoreMiss?.('path');
        return;
      }
    }
  }
  function startSecondScore(current,second,samples=[]){
    if(!current.enhanced)return;
    if(current.handles.startScore?.(second.sx,second.sy,true,second.at)===true){
      current.score=second.id;current.paired=true;traceSamples(current,samples);
    }else current.handles.scoreMiss?.('target');
  }
  function choosePair(current,e,primary){
    const second=current.second,trial=second.trial;
    if(!primary){
      for(const p of [...e.getCoalescedEvents?.()??[],e]){
        const last=trial.samples.at(-1)??{clientX:second.sx,clientY:second.sy};
        if(last.clientX===p.clientX&&last.clientY===p.clientY)continue;
        if(trial.samples.length>=32){trial.overflow=true;break;}
        trial.samples.push({clientX:p.clientX,clientY:p.clientY,timeStamp:p.timeStamp});
      }
      if(Math.hypot(second.x-trial.bx,second.y-trial.by)>=1){
        trial.bMoves++;trial.bx=second.x;trial.by=second.y;
      }
    }
    const {d,drift,stroke,crossB,pinch}=touchMotion(current,second,trial.ax,trial.ay,second.sx,second.sy);
    if(pinch){
      // Transfer the two captured contacts; never send a score sample on
      // a pinch. Restore the original tentative tissue touch first.
      grab=null;second.trial=null;
      current.handles.finish(false,current.x,current.y,'cancel',false);
      pointers.set(current.id,{x:current.x,y:current.y,t:current.at,d:99,pan:false,touch:true});
      pointers.set(second.id,{x:second.x,y:second.y,t:second.at,d:99,pan:false,touch:true});
      pairConsumed=true;
      const n=navigation();gesture=pair();
      if(n)movePair(n,{x:(trial.ax+second.sx)/2,y:(trial.ay+second.sy)/2,d},gesture);
      onInteraction();return;
    }
    if(current.enhanced&&stroke>=3&&drift<3.5&&(crossB>=2.4||trial.bMoves>=2)){
      second.trial=null;
      if(!trial.overflow)startSecondScore(current,second,trial.samples);
    }
  }
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  canvas.addEventListener('pointerdown',e=>{
    if(!navigation())return;
    if(pointers.size>=2||parked.size){if(e.pointerType==='touch')e.preventDefault();return;}
    // A first finger owns the camera until a later touch claims a slash.
    // A real orbit is already decided: the new pair cannot be a pinch,
    // even when both downs were within the timing window. A neutral
    // camera anchor is never a new grip on the material now under A.
    if(!grab&&!pairConsumed&&pointers.size===1&&e.pointerType==='touch'&&!pointers.has(e.pointerId)){
      const [[id,a]]=pointers;
      if(a.touch&&!a.pan&&canScore()){
        const claim=a.orbiting?onOrbitAnchor:a.blank&&e.timeStamp-a.t>coDownMs?onBlankAnchor:null;
        const handles=claim?.(a.x,a.y);
        if(handles){
          pointers.delete(id);
          grab=newGrab(id,'touch',a.x,a.y,a.t,handles,true);
          grab.started=!!a.orbiting;
        }
      }
    }
    if(grab){
      const current=grab;
      if(current.id===e.pointerId||current.second?.id===e.pointerId)return;
      if(e.pointerType==='touch')e.preventDefault();
      if(current.loose||current.handles.carrying?.()||current.handles.scoreTaken?.())return;
      current.touchedPair=true;
      if(e.pointerType!=='touch'||current.kind!=='touch'||current.second){
        if(current.enhanced&&current.score!==null)cancelGrab();
        return;
      }
      const second={id:e.pointerId,x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY,at:e.timeStamp};
      const offset=e.timeStamp-current.at;
      const coDown=!current.started&&!current.paired&&offset>=0&&offset<=coDownMs;
      const regrip=current.enhanced&&!coDown&&current.handles.regripScore?.(second.x,second.y);
      if(regrip==='ready'){
        // Only the finger on the scored part can pull, carry and drop it.
        parked.set(current.id,{x:current.x,y:current.y});
        Object.assign(current,second,{started:false,paired:true});
        canvas.setPointerCapture(second.id);return;
      }
      // A first pointer already in use is always a grab, never a pinch.
      // Only truly near-co-down contacts wait for movement evidence.
      const undecided=!regrip&&coDown;
      if(!current.enhanced&&!undecided)return;
      current.second=second;
      if(regrip==='miss')current.handles.scoreMiss?.('grip');
      else if(undecided)second.trial={ax:current.x,ay:current.y,bx:second.x,by:second.y,bMoves:0,samples:[]};
      else{
        second.pullTrial=regrip==='trial';
        startSecondScore(current,second);
      }
      canvas.setPointerCapture(second.id);return;
    }
    const enhanced=canScore();
    if(!pointers.size&&e.button===0&&(enhanced||!e.shiftKey)){
      const loose=onGrab?.(e.clientX,e.clientY);
      const anchor=()=>enhanced&&e.pointerType!=='touch'&&e.shiftKey&&isBlankAt(e.clientX,e.clientY)===true&&
        onBlankAnchor?.(e.clientX,e.clientY,e.pointerType);
      const handles=loose||onTissue?.(e.clientX,e.clientY,e.pointerType)||anchor();
      if(handles){
        e.preventDefault();
        grab=newGrab(e.pointerId,e.pointerType,e.clientX,e.clientY,e.timeStamp,handles,enhanced,!!loose);
        if(enhanced&&!loose&&e.pointerType!=='touch'&&e.shiftKey&&handles.startScore?.(grab.x,grab.y,false,e.timeStamp)===true)
          grab.score=grab.id;
        canvas.setPointerCapture(e.pointerId);if(loose||!handles.tap)lastTap=0;return;
      }
    }
    canvas.setPointerCapture(e.pointerId);
    const touch=e.pointerType==='touch',blank=touch&&!pointers.size&&enhanced&&isBlankAt(e.clientX,e.clientY)===true;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,t:e.timeStamp,d:0,pan:e.button===2||e.shiftKey,touch,blank});
    if(pointers.size===2){
      pairConsumed=true;
      const [a,b]=pointers.values(),offset=b.t-a.t;
      // The same timing and opposing-motion proof applies everywhere.
      // A late contact cannot promote an orbit or a hold into a zoom.
      const coDown=a.touch&&b.touch&&a.d<=3&&offset>=0&&offset<=coDownMs;
      freeTrial=coDown?{ax:a.x,ay:a.y,bx:b.x,by:b.y}:null;
      gesture=null;
      for(const p of pointers.values())p.d=99;
      if(e.pointerType==='touch')e.preventDefault();
    }
    onInteraction();
  });
  canvas.addEventListener('pointermove',e=>{
    const anchor=parked.get(e.pointerId);
    if(anchor){
      if(!grab)orbit(e.clientX-anchor.x,e.clientY-anchor.y);
      anchor.x=e.clientX;anchor.y=e.clientY;return;
    }
    if(grab){
      const current=grab,primary=e.pointerId===current.id,second=current.second;
      if(!primary&&e.pointerId!==second?.id)return;
      const part=primary?current:second,dx=e.clientX-part.x,dy=e.clientY-part.y;
      part.x=e.clientX;part.y=e.clientY;
      if(second?.trial){choosePair(current,e,primary);return;}
      if(primary){
        if(!current.started)current.started=Math.hypot(current.x-current.sx,current.y-current.sy)>3;
        // On some platforms the first pointermove without Shift arrives
        // before keyup. That still ends the line, never authors a cut.
        if(current.score===current.id&&!e.shiftKey){
          endScore(current,true,undefined,[current.x,current.y]);return;
        }
      }
      if(current.score===e.pointerId){
        traceSamples(current,[...e.getCoalescedEvents?.()??[],e]);
        if(!primary&&second.pullTrial&&current.score===e.pointerId&&current.handles.takeRegrip?.(e.clientX,e.clientY)){
          // An outward pull is now real. The former anchor remains down
          // but cannot move the piece held by the newly captured finger.
          endScore(current,false);
          parked.set(current.id,{x:current.x,y:current.y});
          Object.assign(current,second,{started:true,paired:true,second:null});
          current.handles.move(current.x,current.y);
        }
      }else if(primary&&(current.started||current.paired||current.resuming)){
        current.handles.move(current.x,current.y);
        // A live surface can flex AND orbit. Only an actual loose piece
        // or deliberate pull owns the drag; a contact alone never does.
        if(!current.loose&&!current.second&&!parked.size&&current.handles.allowOrbit?.()&&
           !current.handles.carrying?.()&&!current.handles.scoreTaken?.())orbit(dx,dy);
      }
      return;
    }
    const n=navigation(),p=pointers.get(e.pointerId);if(!p||!n)return;
    const dx=e.clientX-p.x,dy=e.clientY-p.y,unit=canvas.clientHeight||1;
    p.d+=Math.hypot(dx,dy);p.x=e.clientX;p.y=e.clientY;
    if(pointers.size===2){
      if(freeTrial){
        const [a,b]=pointers.values(),{ax,ay,bx,by}=freeTrial;
        const {d,pinch}=touchMotion(a,b,ax,ay,bx,by);
        if(!pinch)return;
        freeTrial=null;gesture={x:(ax+bx)/2,y:(ay+by)/2,d};
      }
      if(!gesture)return;
      const next=pair();movePair(n,gesture,next);gesture=next;
    }else if(!pairConsumed&&p.d>3){
      if(p.pan)n.pan(dx/unit,dy/unit);
      else if(dx||dy){p.orbiting=true;n.rotate(dx/unit,dy/unit);}
    }
  });
  const release=e=>{
    if(parked.delete(e.pointerId)){
      releaseCapture(e.pointerId);
      const normal=e.type==='pointerup';
      if(!normal)cancelGrab();
      if(!parked.size)releaseParkedScore(normal);
      return;
    }
    if(grab){
      const current=grab;
      if(e.pointerId===current.second?.id){
        const second=current.second,normal=scoreRelease(e,second);
        if(second.trial&&normal&&!second.trial.overflow&&
          Math.hypot(current.x-second.trial.ax,current.y-second.trial.ay)<3.5&&
          Math.hypot(second.x-second.sx,second.y-second.sy)>=3){
          // A lone radial packet cannot distinguish the gestures while
          // both are down. At genuine lift, with A never moving, it may
          // finish a fully witnessed score, but never zoom or time-cut.
          const samples=second.trial.samples;second.trial=null;
          startSecondScore(current,second,samples);
        }
        current.second=null;
        current.resuming=true;
        endScore(current,normal,[e.clientX,e.clientY]);
        releaseCapture(e.pointerId);return;
      }
      if(e.pointerId!==current.id)return;
      const moved=current.started||current.paired||current.score!==null||
        Math.hypot(e.clientX-current.sx,e.clientY-current.sy)>3;
      const reason=e.type==='pointerup'?(moved?'drag':'tap'):'cancel';
      if(reason!=='cancel'){
        if(current.score===current.id)endScore(current,scoreRelease(e,current),[e.clientX,e.clientY]);
        else if(current.second)endScore(current,false); // Only lift of the scoring finger locks its line.
      }
      const other=reason!=='cancel'&&current.second;
      if(other)current.second=null;
      finishGrab(reason==='drag',e.clientX,e.clientY,reason,e.timeStamp);
      if(other)survivor(other);
      return;
    }
    const p=pointers.get(e.pointerId);if(!p)return;
    pointers.delete(e.pointerId);gesture=null;freeTrial=null;releaseCapture(e.pointerId);
    pairConsumed=false;
    if(!p.pan&&e.type==='pointerup'&&p.d<7&&e.timeStamp-p.t<470)
      tapAt(p.x,p.y,e.timeStamp);
  };
  for(const event of ['pointercancel','lostpointercapture','pointerup'])canvas.addEventListener(event,release);
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();
    if(grab)return;
    onInteraction();
    navigation()?.zoom(Math.exp(Math.max(-1,Math.min(1,e.deltaY*.0016*(e.deltaMode?22:1)))));
  },{passive:false});
  for(const el of document.querySelectorAll('[data-stick]')){
    const key=el.dataset.stick,thumb=el.querySelector('i');
    let active=null;
    releases.push(()=>{active=null;});
    const move=e=>{
      if(active!==e.pointerId)return;
      const box=el.getBoundingClientRect(),r=box.width*.355;
      const dx=e.clientX-(box.x+box.width/2),dy=e.clientY-(box.y+box.height/2);
      const d=Math.max(1,Math.hypot(dx,dy)/r);
      thumb.style.transform='translate('+dx/d+'px,'+dy/d+'px)';
      pads[key]=[dx/(d*r),-dy/(d*r)];
    };
    el.addEventListener('pointerdown',e=>{
      if(active!==null)return;
      active=e.pointerId;el.setPointerCapture(active);move(e);onInteraction();
    });
    el.addEventListener('pointermove',move);
    for(const event of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(event,e=>{
      if(active!==e.pointerId)return;
      thumb.style.transform='';pads[key]=[0,0];active=null;
    });
  }
  window.addEventListener('blur',clear);
  document.addEventListener('visibilitychange',clear);
  window.addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||(typeof e.target?.closest==='function'&&e.target.closest('input,textarea,select,[contenteditable]')))return;
    if(document.querySelector('dialog[open]'))return;
    if(grab){
      if(e.code==='Escape'){e.preventDefault();cancelGrab();onShortcut(e.code);}
      return;
    }
    if(['KeyW','KeyS','KeyA','KeyD','KeyE','KeyQ','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.code)){
      if(e.target.tagName==='BUTTON'&&e.code.startsWith('Arrow'))return;
      keys.add(e.code);e.preventDefault();onInteraction();
    }else if(!e.repeat)onShortcut(e.code);
  });
  window.addEventListener('keyup',e=>{
    keys.delete(e.code);
    if(grab&&grab.score===grab.id&&!e.shiftKey&&
       (e.key==='Shift'||e.code==='ShiftLeft'||e.code==='ShiftRight'))endScore(grab,true);
  });
  const axis=(a,b,p=0)=>Math.max(-1,Math.min(1,Number(keys.has(a))-Number(keys.has(b))+p));
  function update(dt){
    const n=navigation();if(!n)return;
    const yaw=axis('ArrowRight','ArrowLeft',pads.look[0]), pitch=axis('ArrowUp','ArrowDown',pads.look[1]);
    const ahead=axis('KeyW','KeyS',pads.move[1]),side=axis('KeyD','KeyA',pads.move[0]),up=axis('KeyE','KeyQ');
    if(n.flight)Object.assign(n.input,{ahead,side,up,yaw,pitch});
    else if(keys.size){
      if(yaw||pitch)n.rotate(-yaw*dt*.48,pitch*dt*.38);
      if(ahead)n.zoom(Math.exp(-ahead*dt*1.6));
      if(side||up)n.pan(-side*dt*.4,up*dt*.4);
    }
  }
  return {update,clear,cancelGrab,refresh:()=>grab?.handles.refresh?.(),grabbing:()=>!!grab,active:()=>!!grab||pointers.size>0||keys.size>0};
}

