// Pointer, multitouch and keyboard adapter. No camera access or tracker.
// A held specimen and the transient cutting tip can be different pointers.
const scoreReleaseSlop=2;
export function attachInput(canvas,{navigation,onTap,onInteraction,onShortcut,onGrab,onTissue,canScore=()=>true,canPinchAt=()=>false}){
  const pointers=new Map(),keys=new Set(),parked=new Set(),releases=[];
  const pads={move:[0,0],look:[0,0]};
  let gesture=null,pinchBlocked=false,grab=null,parkedFinish=null,lastTap=0,lastX=0,lastY=0;
  function tapAt(x,y,t,callback=onTap){
    const twice=lastTap&&t-lastTap<320&&Math.hypot(x-lastX,y-lastY)<28;
    lastTap=twice?0:t;lastX=x;lastY=y;
    callback?.(x,y,!!twice);
  }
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
    const anchors=[...parked];parked.clear();releaseParkedScore(false);
    for(const id of anchors)releaseCapture(id);
    pointers.clear();keys.clear();gesture=null;pinchBlocked=false;
    for(const release of releases)release();
    for(const p of Object.keys(pads))pads[p]=[0,0];
    for(const el of document.querySelectorAll('.stick i'))el.style.transform='';
    navigation()?.stop();
  };
  const pair=()=>{
    const [a,b]=[...pointers.values()];
    return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)};
  };
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  canvas.addEventListener('pointerdown',e=>{
    if(!navigation())return;
    if(pointers.size>=2||parked.size){if(e.pointerType==='touch')e.preventDefault();return;}
    if(grab){
      const current=grab;
      if(current.id===e.pointerId||current.second?.id===e.pointerId)return;
      if(e.pointerType==='touch')e.preventDefault();
      if(current.loose||current.handles.carrying?.())return;
      current.touchedPair=true;
      if(!current.enhanced)return;
      if(e.pointerType!=='touch'||current.kind!=='touch'||current.second||current.handles.scoreTaken?.()){
        // Additional input cannot become camera input or complete a cut.
        if(current.score!==null||current.handles.scoreTaken?.())cancelGrab();
        return;
      }
      // The accepted first tissue owns the gesture immediately and
      // throughout flexing. Even an invalid second ray cannot open pinch.
      const second={id:e.pointerId,x:e.clientX,y:e.clientY};
      const regrip=current.handles.regripScore?.(second.x,second.y);
      if(regrip==='ready'){
        // The first finger still touches the specimen, but only the
        // finger on the scored part can now pull, carry and drop it.
        parked.add(current.id);
        Object.assign(current,second,{sx:second.x,sy:second.y,started:false,paired:true});
        canvas.setPointerCapture(second.id);return;
      }
      current.second=second;
      if(regrip==='miss'){
        current.handles.scoreMiss?.('grip');
        canvas.setPointerCapture(second.id);return;
      }
      if(current.handles.startScore?.(second.x,second.y,true)===true){
        current.score=second.id;current.paired=true;
      }else current.handles.scoreMiss?.('target');
      canvas.setPointerCapture(second.id);return;
    }
    const enhanced=canScore();
    if(!pointers.size&&e.button===0&&(enhanced||!e.shiftKey)){
      const loose=onGrab?.(e.clientX,e.clientY);
      const handles=loose||onTissue?.(e.clientX,e.clientY,e.pointerType);
      if(handles){
        e.preventDefault();
        grab={id:e.pointerId,kind:e.pointerType,enhanced,handles,sx:e.clientX,sy:e.clientY,x:e.clientX,y:e.clientY,
          at:e.timeStamp,loose:!!loose,started:false,score:null,paired:false,touchedPair:false,second:null};
        if(enhanced&&!loose&&e.pointerType!=='touch'&&e.shiftKey&&handles.startScore?.(grab.x,grab.y,false)===true)
          grab.score=grab.id;
        canvas.setPointerCapture(e.pointerId);if(loose||!handles.tap)lastTap=0;return;
      }
    }
    canvas.setPointerCapture(e.pointerId);
    const blank=e.pointerType==='touch'&&canPinchAt(e.clientX,e.clientY)===true;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,t:e.timeStamp,d:0,pan:e.button===2||e.shiftKey,blank});
    if(pointers.size===2){
      // Both start rays, not the later positions, decide this gesture.
      pinchBlocked=pinchBlocked||[...pointers.values()].some(p=>!p.blank);
      gesture=pinchBlocked?null:pair();
      for(const p of pointers.values())p.d=99;
      if(e.pointerType==='touch')e.preventDefault();
    }
    onInteraction();
  });
  canvas.addEventListener('pointermove',e=>{
    if(grab){
      const current=grab,primary=e.pointerId===current.id,second=current.second;
      if(!primary&&e.pointerId!==second?.id)return;
      const part=primary?current:second;
      part.x=e.clientX;part.y=e.clientY;
      if(primary){
        if(!current.started)current.started=Math.hypot(current.x-current.sx,current.y-current.sy)>3;
        // On some platforms the first pointermove without Shift arrives
        // before keyup. That still ends the line, never authors a cut.
        if(current.score===current.id&&!e.shiftKey){
          endScore(current,true,undefined,[current.x,current.y]);return;
        }
      }
      if(current.score===e.pointerId){
        const samples=e.getCoalescedEvents?.()??[];
        for(const p of [...samples,e]){
          if(current.handles.scoreMove?.(p.clientX,p.clientY)===false){
            endScore(current,false);
            if(second)current.handles.scoreMiss?.('path');
            break;
          }
        }
      }else if(primary&&(current.started||current.paired)){
        current.handles.move(current.x,current.y);
      }
      return;
    }
    const n=navigation(),p=pointers.get(e.pointerId);if(!p||!n)return;
    const dx=e.clientX-p.x,dy=e.clientY-p.y,unit=canvas.clientHeight||1;
    p.d+=Math.hypot(dx,dy);p.x=e.clientX;p.y=e.clientY;
    if(pointers.size===2){
      if(!gesture)return;
      const next=pair();
      n.pan((next.x-gesture.x)/unit,(next.y-gesture.y)/unit);
      n.zoom(Math.max(gesture.d,3)/Math.max(next.d,3));gesture=next;
    }else if(!pinchBlocked&&p.d>3){
      if(p.pan)n.pan(dx/unit,dy/unit);
      else n.rotate(dx/unit,dy/unit);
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
        const second=current.second;current.second=null;
        endScore(current,scoreRelease(e,second),[e.clientX,e.clientY]);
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
      finishGrab(reason==='drag',e.clientX,e.clientY,reason,e.timeStamp);return;
    }
    const p=pointers.get(e.pointerId);if(!p)return;
    pointers.delete(e.pointerId);gesture=null;releaseCapture(e.pointerId);
    if(!pointers.size)pinchBlocked=false;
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
  return {update,clear,cancelGrab,grabbing:()=>!!grab,active:()=>!!grab||pointers.size>0||keys.size>0};
}

