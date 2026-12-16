// Pointer, multitouch and keyboard adapter. No camera access or tracker.
export function attachInput(canvas,{navigation,onTap,onInteraction,onShortcut,onGrab,onTissue}){
  const pointers=new Map(),keys=new Set(),releases=[];
  const pads={move:[0,0],look:[0,0]};
  let gesture=null,grab=null,lastTap=0,lastX=0,lastY=0;
  function tapAt(x,y,t,callback=onTap){
    const twice=lastTap&&t-lastTap<320&&Math.hypot(x-lastX,y-lastY)<28;
    lastTap=twice?0:t;lastX=x;lastY=y;
    callback?.(x,y,!!twice);
  }
  const finishGrab=(commit,x=grab?.x,y=grab?.y,reason='cancel',stamp)=>{
    if(!grab)return;
    const current=grab;grab=null;
    if(canvas.hasPointerCapture?.(current.id))canvas.releasePointerCapture(current.id);
    current.handles.finish(commit,x,y,reason);
    if(reason==='tap'&&!current.loose&&current.handles.tap&&stamp-current.at<470)
      tapAt(x,y,stamp,current.handles.tap);
    else lastTap=0;
  };
  const cancelGrab=()=>finishGrab(false);
  const clear=()=>{
    cancelGrab();
    pointers.clear();keys.clear();gesture=null;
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
    if(!navigation()||pointers.size>=2)return;
    if(grab){
      if(grab.loose||grab.started||e.pointerType!=='touch'||grab.id===e.pointerId)return;
      // A second finger before any manipulation is an intentional zoom.
      // Cancel the soft press rather than cutting or stranding old input.
      const first=grab;
      cancelGrab();
      canvas.setPointerCapture(first.id);
      pointers.set(first.id,{x:first.x,y:first.y,t:first.at,d:99,pan:false});
    }
    if(!pointers.size&&e.button===0&&!e.shiftKey){
      const loose=onGrab?.(e.clientX,e.clientY);
      const handles=loose||onTissue?.(e.clientX,e.clientY,e.pointerType);
      if(handles){
        e.preventDefault();
        grab={id:e.pointerId,handles,sx:e.clientX,sy:e.clientY,x:e.clientX,y:e.clientY,
          at:e.timeStamp,loose:!!loose,started:false};
        canvas.setPointerCapture(e.pointerId);if(loose||!handles.tap)lastTap=0;return;
      }
    }
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,t:e.timeStamp,d:0,pan:e.button===2||e.shiftKey});
    if(pointers.size===2){gesture=pair();for(const p of pointers.values())p.d=99;}
    onInteraction();
  });
  canvas.addEventListener('pointermove',e=>{
    if(grab){
      if(e.pointerId!==grab.id)return;
      grab.x=e.clientX;grab.y=e.clientY;
      if(!grab.started)grab.started=Math.hypot(grab.x-grab.sx,grab.y-grab.sy)>3;
      if(grab.started)grab.handles.move(grab.x,grab.y);
      return;
    }
    const n=navigation(),p=pointers.get(e.pointerId);if(!p||!n)return;
    const dx=e.clientX-p.x,dy=e.clientY-p.y,unit=canvas.clientHeight||1;
    p.d+=Math.hypot(dx,dy);p.x=e.clientX;p.y=e.clientY;
    if(pointers.size===2){
      const next=pair();
      n.pan((next.x-gesture.x)/unit,(next.y-gesture.y)/unit);
      n.zoom(Math.max(gesture.d,3)/Math.max(next.d,3));gesture=next;
    }else if(p.d>3){
      if(p.pan)n.pan(dx/unit,dy/unit);
      else n.rotate(dx/unit,dy/unit);
    }
  });
  const release=e=>{
    if(grab){
      if(e.pointerId!==grab.id)return;
      const moved=grab.started||Math.hypot(e.clientX-grab.sx,e.clientY-grab.sy)>3;
      const reason=e.type==='pointerup'?(moved?'drag':'tap'):'cancel';
      finishGrab(reason==='drag',e.clientX,e.clientY,reason,e.timeStamp);return;
    }
    const p=pointers.get(e.pointerId);if(!p)return;
    pointers.delete(e.pointerId);gesture=null;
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
    if(e.metaKey||e.ctrlKey||e.altKey||e.target.closest('input,textarea,select,[contenteditable]'))return;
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
  window.addEventListener('keyup',e=>keys.delete(e.code));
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

