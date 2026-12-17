import {Vector2,Vector3,Raycaster,Plane} from './vendor/three.module.js';
import {catalogue,modes,find,living,pick,lengthLabel,volumeLabel} from './catalog.js';
import {Engine} from './engine.js';
import {Archive,initial,forForm} from './archive.js';
import {loadAdultFrame} from './adult-frame.js';
import {beginTissueTouch} from './tissue-touch.js';
import {SurfaceScore} from './cut-score.js';
import {ScoreDwell,scoreHoldSlop} from './score-dwell.js';
import {surfacePin,projectPin,scorePull} from './score-surface.js';
import {prepareScoreRays} from './score-rays.js';
import {scoreEdgeConnected,proveAdjacentScorePath} from './score-continuity.js';
import {scoreFaceMask} from './score-face-mask.js';
import {captureScoreGrip,matchScoreGrip} from './score-grip.js';
import {tissueTarget,sameTissueTarget,scoreOwner as ownerOf} from './tissue-target.js';
import {hitEdit,editGuard,forkTimeline,agePhase,validPhase,firstPhase} from './edits.js';
import {phaseName,operationName,clockExtent} from './phases.js';
import {RealmClock,rateFromPosition,DEFAULT_RATE_POSITION} from './realm-clock.js';
import {Navigation} from './navigation.js';
import {attachInput} from './input.js';
import {pinchIsBlank} from './pinch-background.js';
import {createRenderer,compose} from './studio.js';
import {fragmentOptions,keepDetachedFraming} from './fragments.js';
import {placementAt,withoutPlacements,maxPlacements} from './placements.js';
import {Recorder,round} from './metrics.js';
import {mountIcons,icon} from './icons.js';
import {revision,payload} from './version.js';

const $=id=>document.getElementById(id), ui=$('lab'), cv=$('scene'), panel=$('drawer');
const rev=revision.startsWith('_')?'':revision,hash=payload.startsWith('_')?'':payload;
const engine=new Engine(),rec=new Recorder();
let storage;
try{storage=window.localStorage;}catch{}
const book=new Archive(storage,location.search);
const ray=new Raycaster(),point=new Vector2();
let renderer,s,n,r,adapter;
let mode='beauty',cut=.5,busy=true,editing=false,counter=0,loadingKey=0;
let toastTimer,probeTimer,probeKey=0,profileMs=0,workerMs=0,saved=false;
let lastFrame=null,animateUntil=0,raf=0,fragmentStart=0,holdingPiece=false,holdingTissue=false,previewMove;
const realmClock=new RealmClock({phase:firstPhase,now:performance.now()});
let timelinePulse=0,timeRun,frameWait,clockEpoch=0,timeLocks=0,timeFault=false;
let evaluatedPhase=firstPhase,drawnPhase=firstPhase,drawnScope=null;
const scoreWindow=3000;
let armedScore=null,pendingScore=null,scoreTimer,tissueInputKind,scoreOverlayTicket=null;
const oldEditHint='Lịch cũ chỉ xem hoặc hoàn tác. Chọn Biến thể mới để tỉa.';
const pressed=(element,on)=>element.setAttribute('aria-pressed',String(!!on));
const active=()=>find(book.id);
const touchableStudy=()=>living(book.id)||book.id==='dense';
const action=(id,fn)=>$(id).addEventListener('click',fn);
const dimensions=()=>s.box.getSize(new Vector3());
const resize=()=>{
  if(!renderer)return;
  cancelPlacement();
  const w=innerWidth,h=innerHeight;
  const ratio=window.devicePixelRatio||1;
  renderer.setPixelRatio(ratio);
  renderer.setSize(w,h,false);
  if(s){
    s.camera.aspect=w/h;s.camera.updateProjectionMatrix();
    if(!n.frameMoved&& !n.flight)reframe();
    dismissProbe();
  }
  requestDraw();
};
function reframe(){
  const w=innerWidth,h=innerHeight;
  const portrait=w<=730&&h>540,short=h<=540;
  const top=portrait?$('modes').getBoundingClientRect().bottom+20:short?57:92;
  const bottom=portrait?Math.max(h-$('specimen').getBoundingClientRect().top+12,178):short?55:82;
  const height=Math.min(.78,Math.max(.31,(h-top-bottom)/h));
  const width=portrait?.8:short?.65:w<=925?.68:.76;
  s.frame(w/h,{w:width,h:height,shiftY:(top-bottom)/h,shiftX:portrait?0:-.018});
  n.takeFrame();pressed($('turn'),false);
}
function toast(message,ms=2850){
  clearTimeout(toastTimer);
  $('message').textContent=message;$('message').hidden=false;
  if(ms)toastTimer=setTimeout(()=>{$('message').hidden=true;},ms);
}
function dismissProbe(){
  clearTimeout(probeTimer);++probeKey;$('probe').hidden=true;
}
function setRange(control,num,span){
  control.value=String(num);
  const min=Number(control.min),spanSize=Number(control.max)-min;
  control.style.setProperty('--value',(spanSize>0?100*(num-min)/spanSize:0)+'%');
  if(span)span.textContent=num+'%';
}
const stableLabel='Đã ổn định theo quy luật hiện tại.';
const phaseScope=()=>book.id+':'+book.view.seed;
const currentTime=()=>drawnScope===phaseScope()?drawnPhase:evaluatedPhase;
function timeExtent(phase=currentTime()){
  const q=book.view;
  return clockExtent(phase,r?.stats,[...q.edits,...(q.placementV1??[])]);
}
function timeEvents(extent){
  const q=book.view,natural=r?.stats;
  const marks=[...q.edits,...(q.placementV1??[])];
  if(Number.isInteger(natural?.naturalAt)&&natural.naturalState!=='skipped'&&natural.naturalState!=='not-scheduled')
    marks.push(natural.naturalAt);
  return {min:extent.start,max:extent.end,events:marks};
}
function canRunTime(){
  return !!s&&!document.hidden&&!busy&&!timeLocks&&!timeFault&&!s.fragments.active.length&&!n.flight&&!editing&&!holdingPiece&&!holdingTissue&&!armedScore&&
    !panel.open&&$('error').hidden&&!renderer.getContext().isContextLost();
}
function hasTimeAhead(extent=timeExtent()){
  const shown=currentTime();
  return realmClock.rate>0?shown<extent.end:realmClock.rate<0&&shown>extent.start;
}
function paintTime(){
  const control=$('realmSpeed'),rate=realmClock.rate,phase=currentTime(),extent=timeExtent(phase);
  const value=(rate>0?'+':rate<0?'−':'')+Math.abs(rate).toLocaleString('vi-VN',{maximumFractionDigits:2})+'×';
  $('realmRate').textContent=value;
  control.setAttribute('aria-valuetext',rate<0?'Lùi '+value:rate>0?'Tiến '+value:'Dừng, 0×');
  control.disabled=!s||renderer.getContext().isContextLost();
  const name=phaseName(book.id,Math.floor(phase),r?.stats,book.view.treeBehavior==='original');
  $('phaseValue').textContent=name;
  $('phaseValue').title=name;
  $('realmStatus').textContent=timeFault?'Chưa đổi được hình':
    pendingScore?'Đang kiểm tra mô':armedScore?'Giữ hình cho vết rạch':editing||holdingPiece||holdingTissue?'Giữ hình để thao tác':
    s?.fragments.active.length?'Mảnh đang rơi':
    rate===0?'Đứng yên':rate<0&&phase<=extent.start?'Đã về trạng thái ban đầu':
    rate>0&&phase>=extent.end?'Đã ổn định':rate<0?'Đang lùi':'Đang tiến';
  const reverse='Đang lùi: chỉ xem. Đưa về 0× để thay đổi.';
  const edit=$('edit'),undo=$('undo');
  edit.hidden=living(book.id);
  edit.disabled=edit.hidden||rate<0||!book.canPrune;
  undo.disabled=rate<0||!book.undo;
  edit.title=rate<0?reverse:!book.canPrune?oldEditHint:
    edit.querySelector('span').textContent+' tại điểm chạm';
  edit.setAttribute('aria-label',edit.title);refreshInteractionHint();
}
function haltTime(){
  clockEpoch++;
  if(timelinePulse)cancelAnimationFrame(timelinePulse);
  timelinePulse=0;
  if(frameWait){
    const wait=frameWait;frameWait=null;
    cancelAnimationFrame(wait.request);wait.resolve(false);
  }
  realmClock.hold(currentTime(),performance.now());
}
function frameSlot(ticket){
  return new Promise(resolve=>{
    if(document.hidden||ticket.epoch!==clockEpoch){resolve(false);return;}
    const request=requestAnimationFrame(()=>{
      frameWait=null;
      resolve(!document.hidden&&ticket.epoch===clockEpoch);
    });
    frameWait={request,resolve};
  });
}
function wakeTime(){
  if(timelinePulse||timeRun||!canRunTime())return;
  if(!hasTimeAhead()){
    if(!realmClock.held)realmClock.hold(currentTime(),performance.now());
    return;
  }
  if(realmClock.held)realmClock.resume(currentTime(),performance.now());
  timelinePulse=requestAnimationFrame(stepTime);
}
function stepTime(now){
  timelinePulse=0;
  if(!canRunTime()){if(!realmClock.held)realmClock.hold(currentTime(),now);return;}
  const shown=currentTime(),extent=timeExtent(shown);
  if(!hasTimeAhead(extent)){realmClock.hold(shown,now);paintTime();return;}
  const raw=realmClock.target({now,shown,...timeEvents(extent)});
  if(raw===null){wakeTime();return;}
  const id=book.id,scope=phaseScope(),epoch=clockEpoch,tick=Math.floor(raw);
  timeRun=rebuild(id,{...book.view,growth:tick/100},'preview',true,undefined,{raw,scope,epoch})
    .then(ok=>{if(ok===false&&epoch===clockEpoch){timeFault=true;haltTime();}return ok;})
    .catch(screenError)
    .finally(()=>{timeRun=null;paintTime();wakeTime();});
}
function afterTimeStops(next,score=null){
  if((holdingTissue||armedScore||pendingScore)&&(!score||score!==pendingScore))cancelPlacement();
  const draining=timeRun;
  timeLocks++;haltTime();
  return Promise.resolve(draining).then(next).catch(screenError).finally(()=>{
    timeLocks--;paintTime();wakeTime();
  });
}
async function lockToWholeShape(score){
  if(!s||busy||realmClock.rate<0)return false;
  const displayed=currentTime();
  return Number.isInteger(displayed)||
    await rebuild(book.id,{...book.view,growth:Math.floor(displayed)/100},'inspect',true,undefined,score&&{score})===true;
}
function installClock(){
  const slider=$('realmSpeed');
  const change=()=>{
    const rate=Math.round(100*rateFromPosition(Number(slider.value)))/100;
    if(rate===realmClock.rate)return;
    haltTime();timeFault=false;
    if(holdingPiece||holdingTissue||armedScore||pendingScore)cancelPlacement();
    if(editing)editTool(false);
    realmClock.setRate(rate,currentTime(),performance.now());
    setRange(slider,Number(slider.value));paintTime();wakeTime();
  };
  slider.addEventListener('input',change);
  slider.addEventListener('change',change);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){haltTime();cancelPlacement();}
    else wakeTime();
    paintTime();
  });
  window.addEventListener('pagehide',()=>{haltTime();cancelPlacement();});
  window.addEventListener('blur',()=>{haltTime();cancelPlacement();paintTime();wakeTime();});
  setRange(slider,DEFAULT_RATE_POSITION);
}
function describe(){
  const a=active(),q=book.view,d=dimensions();
  $('name').textContent=a.name;$('type').textContent=a.type;
  $('dimensions').querySelector('span').textContent='Cao '+lengthLabel(d.y)+' · Rộng '+lengthLabel(d.x);
  $('phaseLabel').textContent='Diễn hóa';
  $('seed').querySelector('span').textContent=q.seed;
  $('edit').querySelector('span').textContent='Đục mẫu';
  $('edit').disabled=!book.canPrune;
  $('edit').title=book.canPrune?$('edit').querySelector('span').textContent+' tại điểm chạm':oldEditHint;
  $('edit').setAttribute('aria-label',$('edit').title);
  $('undo').disabled=!book.undo;
  paintTime();
  for(const b of $('samples').children)pressed(b,b.dataset.id===book.id);
  for(const b of $('modes').children)pressed(b,b.dataset.mode===mode);
  pressed($('turn'),n.auto);pressed($('fly'),n.flight);
  $('section').hidden=mode!=='cut';
  $('legend').hidden=mode!=='density';
  $('variant-hint').hidden=true;
}
function screenError(e){
  haltTime();cancelPlacement();console.error(e);
  $('busy').hidden=true;
  $('error').querySelector('p').textContent=e.message||String(e);
  $('error').hidden=false;
}
function modeTo(next,silent=false){
  if(!s||busy||!modes.some(o=>o.id===next))return;
  if(holdingPiece||holdingTissue||armedScore||pendingScore)cancelPlacement();
  mode=next;dismissProbe();
  s.setMode(mode,cut);renderer.shadowMap.needsUpdate=true;
  describe();requestDraw();
  if(!silent){
    const note=mode==='cut'&&book.id==='mineral'?'Nền đá có vân địa tầng. Tiết diện tinh thể có màu lam.':modes.find(o=>o.id===next).help;
    toast(note);
  }
  rec.log('view',{mode,cut});
}
function canGrabFragment(){
  return !!s&&book.canPrune&&(!busy||!!timeRun)&&realmClock.rate>=0&&
    drawnScope===phaseScope()&&drawnPhase===evaluatedPhase&&!n.flight&&!panel.open&&
    !document.hidden&&s.fragments.layer.visible&&s.fragments.records.length>0&&
    !s.fragments.active.length&&(mode==='beauty'||mode==='clay');
}
function refreshInteractionHint(){
  const hint=$('hint'),coarse=matchMedia('(pointer: coarse)').matches;
  if(book.id==='dense'){
    const text=holdingTissue?'Giữ mô để quan sát':
      canGrabFragment()?'Giữ và kéo mảnh đã rơi để dời.':
      ['beauty','clay'].includes(mode)?'Chạm mô để giữ · Kéo nền trống để xoay':
      coarse?'Kéo để xoay · Đặt hai ngón cùng lúc rồi chụm để thu phóng':'Kéo để xoay · Cuộn để thu phóng · Chạm để đo';
    if(hint.textContent!==text)hint.textContent=text;
    return;
  }
  const touch=holdingTissue?tissueInputKind==='touch':coarse;
  const text=pendingScore?'Đang kiểm tra phần được nắm':
    holdingPiece?'Kéo mảnh · Thả để đặt':
    armedScore?'Nắm phần muốn tách rồi kéo ra':
    holdingTissue?($('cutScore').hidden?
      touch?'Giữ một ngón · Rạch bằng ngón kia':'Giữ Shift và kéo để rạch':
      touch?($('cutScore').classList.contains('waiting')?
        'Giữ yên để tách và thả · Nhấc để nắm lại':'Nhấc ngón rạch · Nắm phần muốn tách'):
        'Rạch rồi nhả Shift'):
    canGrabFragment()?'Chạm và kéo mảnh đã rơi để dời.':
    touchableStudy()&&['beauty','clay'].includes(mode)?
      coarse?'Giữ một ngón · Rạch bằng ngón kia':'Shift + kéo để rạch · Kéo nền trống để xoay':
    coarse?'Kéo để xoay · Đặt hai ngón cùng lúc rồi chụm để thu phóng':'Kéo để xoay · Cuộn để thu phóng · Chạm để đo';
  if(hint.textContent!==text)hint.textContent=text;
}
function cancelPlacement(){
  clearArmed();clearScoreTicket(pendingScore);
  pendingScore=null;
  adapter?.cancelGrab();
}
function sceneRay(x,y){
  const rect=cv.getBoundingClientRect();
  if(!rect.width||!rect.height)return false;
  point.set((x-rect.left)/rect.width*2-1,1-(y-rect.top)/rect.height*2);
  ray.setFromCamera(point,s.camera);
  return true;
}
function grabFragment(x,y){
  if(!canGrabFragment()||!sceneRay(x,y))return null;
  const scene=s,stage=scene.fragments,hit=stage.pick(ray,scene.model);
  if(!hit)return null;
  clearArmed();haltTime();holdingPiece=true;
  const {record,point:contact}=hit,original=record.motion.position.clone();
  const plane=new Plane(new Vector3(0,1,0),-contact.y),world=new Vector3();
  const center=scene.frameCenter.clone(),range=scene.frameRadius*1.5;
  n.auto=false;n.goal.copy(n.center);n.desired=n.sph.radius;n.frameMoved=true;pressed($('turn'),false);
  ui.classList.add('holding-fragment');
  dismissProbe();$('message').hidden=true;
  function update(a,b){
    if(s!==scene||!sceneRay(a,b)||Math.abs(ray.ray.direction.y)<.002||
       !ray.ray.intersectPlane(plane,world))return false;
    const x=original.x+world.x-contact.x,z=original.z+world.z-contact.z;
    if(Math.hypot(x-center.x,z-center.z)>range)return false;
    return stage.previewPlacement(record,x,z);
  }
  return {
    move(a,b){previewMove=()=>update(a,b);requestDraw(0);},
    finish(commit,a,b){
      previewMove=null;holdingPiece=false;
      ui.classList.remove('holding-fragment');
      if(s!==scene){wakeTime();return;}
      const valid=commit&&update(a,b);
      const p=record.motion.position,meaningful=valid&&
        Math.hypot(p.x-original.x,p.z-original.z)>Math.max(.000001,scene.radius*.00002);
      const placed=meaningful?book.placeFragment(record,p.x,p.z):null;
      if(!placed?.changed){
        stage.restorePreview(record,original);
        if(commit&&!valid)toast('Chọn mặt nền trong vùng quanh mẫu.');
        else if(placed?.reason==='limit')toast('Lịch vị trí đã đầy. Hoàn tác một lần dời để thêm vị trí mới.');
      }else{
        saved=placed.saved;
        scene.refreshPlacementFrame();$('undo').disabled=!book.undo;
        const stamp=agePhase(book.view.growth);
        toast('Đã đặt mảnh.'+(saved?'':' Chỉ giữ trong phiên này.'));
        rec.log('moveFragment',{phase:stamp});
      }
      renderer.shadowMap.needsUpdate=true;
      requestDraw(0);paintTime();wakeTime();
    }
  };
}
const cameraHitPoint=new Vector3();
function renderedHit(hit,clip=false){
  const m=Array.isArray(hit.object.material)?hit.object.material[hit.face?.materialIndex]:hit.object.material;
  if(!m?.visible||(m.transparent&&m.opacity===0))return false;
  if(!clip)return true;
  const z=-cameraHitPoint.copy(hit.point).applyMatrix4(s.camera.matrixWorldInverse).z;
  return z>=s.camera.near&&z<=s.camera.far;
}
function viewMeshHit(root,materialVisibility=false,clip=false){
  if(!root?.visible)return null;
  return ray.intersectObject(root,true).find(q=>{
    for(let at=q.object;at;at=at.parent)if(!at.visible)return false;
    return !materialVisibility||renderedHit(q,clip);
  })??null;
}
function organicHit(x,y,cached,allowAir=false){
  if(!sceneRay(x,y))return null;
  const strict=living(book.id);
  const witnesses=strict?cached?.hits(ray,[x,y],cv.getBoundingClientRect()):null;
  // Nearest invisible material is not an occlusion; ask the complete
  // stock traversal if a filtered root returns one.
  const fast=witnesses?.every(h=>!h||renderedHit(h,strict));
  const tissue=fast?witnesses[0]:viewMeshHit(s.model,strict,strict);
  const loose=fast?witnesses[1]:viewMeshHit(s.fragments.layer,strict,strict);
  if(!tissue)return allowAir&&!loose?false:null;
  return loose&&loose.distance<=tissue.distance?null:tissue;
}
function touchHandle(hit){
  const material=s.inspection.layers.find(o=>o.mesh===hit?.object)?.original;
  return beginTissueTouch(book.id,hit,{originalMaterial:material});
}
// Bích Tuyền is a background ecosystem. Its living tissue responds to
// contact, but newer gestures cannot author cuts to that tissue.
function touchDense(x,y){
  if(!s||!n||(busy&&!timeRun)||document.hidden||n.flight||
     panel.open||drawnScope!==phaseScope()||drawnPhase!==evaluatedPhase||
     !['beauty','clay'].includes(mode))return null;
  const hit=organicHit(x,y),response=touchHandle(hit);
  if(!response)return null;
  const source=s,scope=phaseScope();
  const plane=new Plane().setFromNormalAndCoplanarPoint(s.camera.getWorldDirection(new Vector3()),hit.point);
  const world=new Vector3();
  haltTime();holdingTissue=true;
  n.auto=false;n.goal.copy(n.center);n.desired=n.sph.radius;n.frameMoved=true;pressed($('turn'),false);
  ui.classList.add('holding-tissue');
  dismissProbe();$('message').hidden=true;paintTime();
  return {
    move(a,b){
      previewMove=()=>s===source&&sceneRay(a,b)&&!!ray.ray.intersectPlane(plane,world)&&
        response.move(world.sub(hit.point));
      requestDraw(0);
    },
    finish(){
      previewMove=null;holdingTissue=false;
      ui.classList.remove('holding-tissue');
      if(response.restore())renderer.shadowMap.needsUpdate=true;
      requestDraw(0);paintTime();wakeTime();
    },
    tap(a,b,twice){
      afterTimeStops(()=>phaseScope()===scope?tap(a,b,twice,true):undefined);
    }
  };
}

function drawScore(line,locked=false,counting=false,waiting=false,ticket=null){
  scoreOverlayTicket=ticket;
  const overlay=$('cutScore'),bounds=cv.getBoundingClientRect();
  const points=line?.length>1?line.map(pin=>projectPin(pin,s.camera,bounds)):null;
  const mask=points&&scoreFaceMask(line,s.camera,bounds);
  overlay.hidden=!mask||points.some(p=>p===null);
  overlay.classList.toggle('armed',!overlay.hidden&&locked);
  overlay.classList.toggle('counting',!overlay.hidden&&counting);
  overlay.classList.toggle('waiting',!overlay.hidden&&waiting);
  if(counting)overlay.style.setProperty('--score-window',scoreWindow+'ms');
  if(overlay.hidden)return;
  $('scoreMaterialMask').setAttribute('d',mask);
  overlay.querySelector('polyline').setAttribute('points',points.map(p=>p.join(',')).join(' '));
}
function clearScoreTicket(ticket){
  if(ticket&&scoreOverlayTicket===ticket)drawScore();
}
function clearArmed(mark=armedScore){
  if(!mark||armedScore!==mark)return;
  armedScore=null;clearTimeout(scoreTimer);scoreTimer=undefined;
  drawScore();
}
function holdArmed(mark){
  clearTimeout(scoreTimer);scoreTimer=undefined;
  mark.until=Infinity;drawScore(mark.line,true);
}
function setArmed(mark){
  clearArmed();
  armedScore=mark;haltTime();holdArmed(mark);paintTime();
}
function startScoreWindow(mark){
  mark.until=performance.now()+scoreWindow;drawScore(mark.line,true,true);
  const expire=()=>{
    if(armedScore!==mark)return;
    const left=mark.until-performance.now();
    if(left>0){scoreTimer=setTimeout(expire,Math.ceil(left));return;}
    clearArmed(mark);paintTime();wakeTime();
  };
  scoreTimer=setTimeout(expire,scoreWindow);
}
function onCanvas([x,y]){
  const box=cv.getBoundingClientRect();
  if(!(x>=box.left&&x<box.left+box.width&&y>=box.top&&y<box.top+box.height))return false;
  const top=document.elementFromPoint?.(x,y);
  return !top||top===cv;
}
function isBlankTouch(x,y){
  return !!s&&!document.hidden&&!panel.open&&!n.flight&&drawnScope===phaseScope()&&
    drawnPhase===evaluatedPhase&&onCanvas([x,y])&&sceneRay(x,y)&&pinchIsBlank(ray,s);
}
function contactPin(id,screen,response,owner,previous,cached,allowAir=false){
  if(!onCanvas(screen))return null;
  const hit=organicHit(...screen,cached,allowAir);
  if(hit===false)return {screen,air:true};
  const target=tissueTarget(id,hit,response,s.radius);
  if(!target||owner&&owner!==ownerOf(target))return null;
  const pin=surfacePin(hit,screen,ownerOf(target));
  if(!pin)return null;
  if(previous){
    // Do not bridge discontinuous front/back layers even if a mesh or
    // lineage contains two overlapped faces carrying the same owner tag.
    const pixel=2*s.camera.position.distanceTo(hit.point)*Math.tan(s.camera.fov*Math.PI/360)/
      cv.getBoundingClientRect().height;
    const step=Math.hypot(...screen.map((v,i)=>v-previous.screen[i]));
    if(hit.object!==previous.object)return null;
    if(Math.hypot(...pin.point.map((v,i)=>v-previous.point[i]))>Math.max(1e-6,pixel*5*Math.max(step,1))){
      const rect=cv.getBoundingClientRect();
      if(!scoreEdgeConnected(previous,pin,s.camera,rect)&&
         !proveAdjacentScorePath(previous,pin,s.camera,rect,xy=>contactPin(id,xy,response,owner,null,cached)))
        return null;
    }
  }
  return {...pin,target,hit,restartAfterRidge:target.scoreAxis==='trunk'};
}
function scoreSampler(id,response){
  const radius=20;
  let cached,center,band=radius;
  const inBand=p=>!!center&&Math.max(...p.map((x,i)=>Math.abs(x-center[i])))<=band;
  const setBand=(p,width=radius)=>{
    center=p;band=width;
    cached=prepareScoreRays(s.camera,cv.getBoundingClientRect(),center,[s.model,s.fragments.layer],band);
  };
  function sample(screen,owner,previous){
    if(!onCanvas(screen))return null;
    if(!inBand(screen))setBand(screen);
    return contactPin(id,screen,response,owner,previous,cached,!owner&&!previous);
  }
  sample.cuts=function certify(from,to,depth=0){
    const middle=from.map((x,i)=>(x+to[i])*.5),rect=cv.getBoundingClientRect();
    if(!inBand(from)||!inBand(to))setBand(middle);
    let cuts=cached?.scoreSegmentCuts(from,to,rect);
    if(cuts)return cuts;
    if(depth===0&&band>8){setBand(middle,8);cuts=cached?.scoreSegmentCuts(from,to,rect);}
    if(cuts||depth>=2)return cuts;
    const left=certify(from,middle,depth+1);
    if(!left)return;
    const right=certify(middle,to,depth+1);
    if(right)return [...left.map(t=>t/2),.5,...right.map(t=>.5+t/2)];
  };
  return sample;
}
function carryScorePiece(scene,match){
  const stage=scene.fragments,record=stage.held;
  if(!record||record.key!==match.key)return null;
  const touch=new Vector3().fromArray(match.point),world=new Vector3(),start=record.motion.position.clone();
  const plane=new Plane().setFromNormalAndCoplanarPoint(scene.camera.getWorldDirection(new Vector3()),touch);
  const center=scene.frameCenter.clone(),range=scene.frameRadius*1.5;
  const movable=(book.current.placementV1?.length??0)<maxPlacements;
  if(!movable)toast('Lịch vị trí đã đầy; có thể thả mảnh, nhưng chưa thể lưu chỗ mới.');
  function update(a,b){
    if(!movable||s!==scene||!sceneRay(a,b)||!ray.ray.intersectPlane(plane,world))return false;
    world.sub(touch).add(start);
    return world.distanceTo(center)<=range&&stage.previewCarry(record,world.toArray());
  }
  return {
    move(a,b){previewMove=()=>update(a,b);requestDraw(0);},
    finish(normal,a,b){
      previewMove=null;holdingPiece=false;ui.classList.remove('holding-fragment');
      if(s!==scene){paintTime();wakeTime();return;}
      if(normal)update(a,b);
      const elapsed=Math.max(0,(performance.now()-fragmentStart)*.001);
      const drop=normal?stage.dropCarry(record,elapsed):stage.cancelCarry(record,elapsed);
      if(drop?.moved){
        const stored=book.placeFragment(record,drop.x,drop.z);
        if(stored.changed){
          saved=stored.saved;
          toast(saved?'Đã đặt mảnh.':'Đã đặt mảnh; trình duyệt chưa lưu, chỉ giữ trong phiên này.');
          rec.log('moveFragment',{phase:agePhase(book.view.growth)});
        }
      }
      if(drop&&matchMedia('(prefers-reduced-motion: reduce)').matches)stage.step(elapsed+drop.duration);
      scene.refreshPlacementFrame();$('undo').disabled=!book.undo;
      renderer.shadowMap.needsUpdate=true;requestDraw(0);paintTime();wakeTime();
    }
  };
}
function touchTissue(x,y,kind){
  if(book.id==='dense')return touchDense(x,y);
  return touchLiving(x,y,kind,false);
}
function touchLiving(x,y,kind,blankAnchor){
  if(!s||!n||!living(book.id)||(busy&&!timeRun)||document.hidden||n.flight||
     panel.open||pendingScore||drawnScope!==phaseScope()||drawnPhase!==evaluatedPhase||
     !['beauty','clay'].includes(mode))return null;
  // A background anchor holds the view, not an organ. Only the tip can
  // supply visible tissue for a score or a later grip on its fragment.
  if(blankAnchor&&(!book.canPrune||realmClock.rate<0||s.fragments.active.length))return null;
  const hit=organicHit(x,y,null,blankAnchor),response=blankAnchor?null:touchHandle(hit);
  if(blankAnchor?hit!==false:!response)return null;
  const id=book.id,scope=phaseScope(),displayed=currentTime(),source=s,viewMode=mode,session={};
  const initialGrip=blankAnchor?null:{screen:[x,y],target:tissueTarget(id,hit,response,source.radius),response};
  const plane=blankAnchor?null:new Plane().setFromNormalAndCoplanarPoint(s.camera.getWorldDirection(new Vector3()),hit.point);
  const world=new Vector3(),dwell=new ScoreDwell();
  const near=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<=scoreHoldSlop;
  let latest=[x,y],trace,cutResponse,attempt,ticket,carry,heldMark,dual=false,handedOff=false,live=true;
  const valid=()=>live&&!document.hidden&&phaseScope()===scope&&mode===viewMode&&
    book.canPrune&&realmClock.rate>=0&&!panel.open&&!n.flight&&!s.fragments.active.length;
  const tracking=()=>s===source&&currentTime()===displayed&&valid();
  function preparePull(mark,origin=latest,grip=initialGrip){
    const direct=mark.session===session&&!mark.dual;
    const depthSupport=mark.end.target.part==='Lõi gỗ · vỏ già'||
      mark.end.target.part==='Thân · mạch nước'||mark.end.target.part==='Trục cộng sinh';
    if(!valid()||!grip?.target||mark.scope!==scope||mark.source!==source||
       !direct&&!depthSupport&&ownerOf(grip.target)!==mark.end.owner)return false;
    const outward=scorePull(mark.line,origin,kind);
    if(!outward)return false;
    attempt={mark,outward,direct,grip};return true;
  }
  if(armedScore&&performance.now()<armedScore.until&&preparePull(armedScore)){
    heldMark=armedScore;holdArmed(heldMark);
  }else if(armedScore)clearArmed();
  haltTime();holdingTissue=true;tissueInputKind=kind;
  n.auto=false;n.goal.copy(n.center);n.desired=n.sph.radius;n.frameMoved=true;pressed($('turn'),false);
  ui.classList.add('holding-tissue');dismissProbe();$('message').hidden=true;paintTime();
  const restore=()=>{
    previewMove=null;
    if(response?.restore())renderer.shadowMap.needsUpdate=true;
  };
  function releaseScoreHold(normal){
    const mark=heldMark;heldMark=null;
    if(!mark||armedScore!==mark)return;
    if(normal)startScoreWindow(mark);
    else clearArmed(mark);
  }
  function requestScore({mark,direct,grip,detachOnly=false,anchor}){
    if(ticket||!valid()||!detachOnly&&(armedScore!==mark||performance.now()>=mark.until))return;
    ticket={detachOnly,anchor,tip:mark.end.screen,valid:()=>pendingScore===ticket&&valid(),
      certify:(result,editIndex,at)=>matchScoreGrip(ticket.grip,result,{editIndex,at})};
    pendingScore=ticket;
    if(detachOnly)drawScore(mark.line,true,false,false,ticket);
    else clearArmed(mark);
    restore();paintTime();requestDraw(0);
    afterTimeStops(async()=>{
      if(!ticket.valid()||currentTime()!==displayed||!await lockToWholeShape(ticket)||!ticket.valid())return;
      let cutHit=null,previous=null;
      const sample=scoreSampler(id,mark.response);
      for(const pin of mark.line){
        const exact=sample(pin.screen,pin.owner,previous);
        if(!sameTissueTarget(pin.target,exact?.target)){
          toast('Mô đã đổi vị trí. Rạch lại đúng phần muốn tỉa.');return;
        }
        if(pin===mark.end)cutHit=exact.hit;
        previous=exact;
      }
      if(!cutHit)return;
      const aim=direct?mark.end.screen:grip.screen;
      const exactGrip=organicHit(...aim),target=tissueTarget(id,exactGrip,direct?mark.response:grip.response,s.radius);
      if(!sameTissueTarget(direct?mark.end.target:grip.target,target)){
        toast('Phần đang nắm không còn ở đó.');return;
      }
      ticket.grip=captureScoreGrip(id,exactGrip,ray,s.model);
      if(!ticket.grip)return;
      const ok=await applySurfaceEdit(cutHit,false,ticket);
      if(detachOnly){
        if(ok===true){
          ticket.done=true;holdingTissue=false;ui.classList.remove('holding-tissue');
        }
        return;
      }
      if(ok!==true||!ticket.valid())return;
      carry=carryScorePiece(s,ticket.match);
      if(!carry)return;
      holdingTissue=false;holdingPiece=true;
      ui.classList.remove('holding-tissue');ui.classList.add('holding-fragment');
      carry.move(...latest);
    },ticket).finally(()=>{
      if(pendingScore===ticket)pendingScore=null;
      if(detachOnly)clearScoreTicket(ticket);
      paintTime();wakeTime();
    });
  }
  function cancelDetachOnly(){
    if(!ticket?.detachOnly||ticket.done)return;
    if(pendingScore===ticket)pendingScore=null;
    clearScoreTicket(ticket);paintTime();
  }
  function watchScoreHold(){
    if(!dual||kind!=='touch'||!trace?.canLock||!trace.contact||!tracking()){dwell.cancel();return;}
    const anchor=[...latest];
    dwell.update(trace,trace.contact,({token,point})=>{
      if(trace!==token||!tracking()||!trace.contact||!near(latest,anchor)||!near(trace.contact,point)){
        if(trace===token){drawScore(trace.line);refreshInteractionHint();}
        return;
      }
      const selection=trace.lock();trace=null;
      if(selection)requestScore({mark:{...selection,response:cutResponse},direct:true,detachOnly:true,anchor});
      else drawScore();
    });
  }
  return {
    regripScore(a,b){
      const mark=armedScore;
      if(!mark?.dual||handedOff||mark.session!==session||mark.source!==s||
         performance.now()>=mark.until||!valid())return null;
      const screen=[a,b];
      const pin=contactPin(id,screen,mark.response,mark.end.owner);
      if(!pin||!preparePull(mark,screen,{screen,target:pin.target,response:mark.response}))return 'miss';
      // This is still only an intent to grip. The normal whole-shape
      // recheck and original detached-surface match authorize the cut.
      latest=screen;handedOff=true;return 'ready';
    },
    startScore(a,b,isDual){
      if(!tracking()||ticket||trace||carry||handedOff||!(initialGrip?.target||blankAnchor&&isDual))return false;
      if(isDual){previewMove=null;clearArmed();attempt=null;}
      // The second finger may score a real supporting neck, which does
      // not necessarily share the gripped organ's bud. Its whole trail
      // still belongs to one true first-visible source.
      const candidateResponse=isDual?{reach:0}:response,screen=[a,b];
      let sample=scoreSampler(id,candidateResponse),first=sample(screen);
      if(!first||first.air&&!isDual)return false;
      if(isDual&&response?.move(world.set(0,0,0))){
        // Return from temporary bending before pinning the score. If the
        // same screen point no longer hits the same tissue, do not retarget.
        renderer.shadowMap.needsUpdate=true;requestDraw(0);
        sample=scoreSampler(id,candidateResponse);
        const restored=sample(screen,first.owner);
        if(first.air?!restored?.air:!sameTissueTarget(first.target,restored?.target))return false;
        first=restored;
      }
      clearArmed();attempt=null;dual=isDual;cutResponse=candidateResponse;
      trace=new SurfaceScore(first,(p,previous)=>sample(p,previous?.owner??first.owner,previous),{
        kind,preservePrefix:true,airStart:first.air===true,
        segmentCuts:sample.cuts
      });
      return true;
    },
    scoreMiss(reason){
      toast(reason==='path'?'Nét rạch bị gián đoạn. Thử lại trên đúng phần mô.':
        reason==='grip'?'Nắm đúng phần vừa rạch để kéo ra.':'Giữ ngón đầu. Rạch qua phần cần tách bằng ngón kia.');
    },
    scoreMove(a,b){
      if(ticket?.detachOnly)return !!ticket.done||pendingScore===ticket&&near([a,b],ticket.tip);
      if(!trace||!tracking())return false;
      const ok=trace.move([a,b]);watchScoreHold();drawScore(trace.line,false,false,dwell.pending);
      refreshInteractionHint();return ok;
    },
    endScore(normal,endpoint,pullOrigin){
      dwell.cancel();cancelDetachOnly();
      if(!trace)return;
      const eligible=normal&&tracking()&&trace.canLock;
      // A final small pointer-up sample may invalidate a trace, never
      // create the missing motion that would make it eligible.
      const selection=eligible&&(!endpoint||trace.move(endpoint))?trace.lock():null;
      const onScoredTissue=!!trace.contact;
      if(!selection){trace.cancel();drawScore();}
      trace=null;
      if(!selection){paintTime();return;}
      const mark={...selection,source,scope,session,dual,response:cutResponse};
      if(!dual)latest=pullOrigin??mark.end.screen;
      heldMark=mark;setArmed(mark);
      if(dual||onScoredTissue)preparePull(mark,latest);
    },
    move(a,b){
      const before=latest;latest=[a,b];
      if(carry){carry.move(a,b);return;}
      if(ticket){
        if(ticket.detachOnly&&!near(latest,ticket.anchor))cancelDetachOnly();
        return;
      }
      if(trace){
        if(!near(latest,before)&&dwell.cancel()){drawScore(trace.line);refreshInteractionHint();}
        return;
      }
      if(attempt&&attempt.mark===armedScore&&performance.now()<armedScore.until){
        if(attempt.outward(latest))requestScore(attempt);
        return;
      }
      if(blankAnchor||handedOff||armedScore?.dual&&armedScore.session===session)return;
      previewMove=()=>s===source&&sceneRay(a,b)&&!!ray.ray.intersectPlane(plane,world)&&
        response.move(world.sub(hit.point));
      requestDraw(0);
    },
    scoreTaken:()=>!!ticket,carrying:()=>!!carry,
    releaseScoreHold(normal){releaseScoreHold(normal);paintTime();wakeTime();},
    finish(commit,a,b,reason,moreHeld){
      live=false;dwell.cancel();cancelDetachOnly();
      const normal=reason==='drag'||reason==='tap';
      if(carry){carry.finish(normal,a,b);return;}
      if(ticket&&pendingScore===ticket)pendingScore=null;
      if(trace){trace.cancel();drawScore();}
      if(!moreHeld||!normal)releaseScoreHold(normal);
      if(!normal)clearArmed();
      holdingTissue=false;ui.classList.remove('holding-tissue');restore();
      requestDraw(0);paintTime();wakeTime();
    },
    tap(a,b,twice){
      if(!armedScore)afterTimeStops(()=>phaseScope()===scope?tap(a,b,twice,true):undefined);
    }
  };
}

function editTool(on=false){
  if(living(book.id))on=false;
  if(on&&!book.canPrune){toast(oldEditHint);return;}
  if(on&&holdingPiece)cancelPlacement();
  editing=on;
  pressed($('edit'),on);
  ui.classList.toggle('editing',on);paintTime();
  if(!on){$('message').hidden=true;return;}
  dismissProbe();
  if(mode==='network'||mode==='cut')modeTo('beauty',true);
  const id=book.id,q=book.view;
  const future=q.edits.filter(e=>e.at>agePhase(q.growth)).length;
  const help=id==='dense'?'Chạm đúng phần đá để đục. Giữ mô sống để quan sát.':
    'Chạm điểm trên mẫu để lấy đi vật chất.';
  toast(help+(future?' Thay đổi mới sẽ thay '+future+' tác động đã ghi sau trạng thái này.':''),0);
}
function denseRockToolHit(hit,wasTool){
  if(!wasTool||!s.inspection.layers.some(o=>o.mesh===hit?.object&&o.original?.userData?.lithic))return false;
  const loose=viewMeshHit(s.fragments.layer,true);
  return !loose||loose.distance>hit.distance;
}
async function applySurfaceEdit(hit,wasTool=false,score=null){
    if(realmClock.rate<0||!Number.isInteger(currentTime()))return;
    if(!book.canPrune){editTool();toast(oldEditHint);return;}
    const id=book.id,q=book.view,tool='surface';
    if(id==='dense'&&!denseRockToolHit(hit,wasTool)){
      toast('Chạm vào phần đá lộ ra để đục.',0);return;
    }
    const edit=hitEdit(id,tool,hit,s.radius,q.growth);
    if(!edit){
      toast('Chọn đúng phần trên bề mặt mẫu.',0);return;
    }
    const fork=forkTimeline(q,edit,id);
    if(!fork){
      toast('Chưa ghi được tác động tại trạng thái này. Lịch trước vẫn được giữ.',0);
      return;
    }
    const guard=editGuard(id,tool,r.stats);
    editTool(false);
    const ok=await rebuild(id,fork.options,'edit',true,guard,score&&{score});
    if(ok===null){
      if(wasTool)editTool(true);
      toast(score?.failure??'Chỗ này chưa tạo được biến đổi. Lịch trước vẫn được giữ.',0);
    }else if(ok===true){
      const after=fork.discarded?' Hoàn tác có thể phục hồi '+fork.discarded+' tác động cũ phía sau.':'';
      const detached=s.fragments.records.filter(p=>p.editIndex===fork.options.edits.length-1).length;
      const omitted=r.stats.detachedOmitted??0;
      const fell=detached?(id==='dense'?
        ' Hiện '+detached+' mảnh thực vật ở lần này (tối đa 1 mỗi tác động).':
        ' Đã tách '+detached+' mảnh thực vật.'):'';
      const older=omitted?(id==='plant'?
        ' Một số mảnh cũ không cùng hiện; lịch tỉa được giữ.':
        ' '+omitted+' mảnh khác không dựng trong trạng thái đang xem.'):'';
      toast((saved?'Đã ghi tác động.':'Đã thực hiện tác động; trình duyệt chưa lưu, chỉ giữ trong phiên này.')+
        fell+older+after,after||older||!saved?5300:3200);
    }
    return ok;
}
async function tap(x,y,twice,observeOnly=false){
  if(!s||busy||n.flight||holdingPiece||holdingTissue||!sceneRay(x,y))return;
  const useTool=editing&&!observeOnly;
  const key=++probeKey;
  const hits=ray.intersectObject(s.model,true);
  const hit=mode==='cut'?hits.find(h=>s.inspection.plane.distanceToPoint(h.point)>=0):hits[0];
  let capHit=mode==='cut'?ray.ray.intersectPlane(s.inspection.plane,new Vector3()):null;
  if(capHit&&(!s.box.containsPoint(capHit)||ray.ray.direction.z>=0||hit&&ray.ray.origin.distanceTo(capHit)>hit.distance))capHit=null;
  let probe;
  if(capHit&&!useTool){
    try{probe=await r.sample(...capHit.toArray());}catch{}
    if(key!==probeKey)return;
    if(!probe?.solid)capHit=null;
  }
  if(!hit&&!capHit){dismissProbe();if(useTool)toast('Chọn một điểm trên bề mặt mẫu.',0);return;}
  const p=capHit||hit.point;
  if(useTool){await applySurfaceEdit(hit,true);return;}
  if(twice){
    n.focus(p);pressed($('turn'),false);dismissProbe();requestDraw(1100);return;
  }
  if(!capHit){
    const at=hit.point.clone().addScaledVector(ray.ray.direction,s.radius*.0001);
    try{probe=await r.sample(...at.toArray());}catch{}
    if(key!==probeKey)return;
  }
  const d=hit?.object.geometry?.getAttribute('density');
  let density=probe?.solid?probe.density:null;
  let material=probe?.solid?probe.material:hit?.object?.name;
  if(!capHit&&d&&hit.face){
    const {a,b,c}=hit.face;
    density=(d.getX(a)+d.getX(b)+d.getX(c))/3;
    if(book.id==='dense')material=hit.object.name||material;
  }
  const label=$('probe');
  label.style.left=x+'px';label.style.top=Math.max(42,Math.min(innerHeight-42,y))+'px';
  label.classList.toggle('reverse',x>innerWidth*.5);
  label.querySelector('strong').textContent=material||active().name;
  label.querySelector('span').textContent=Number.isFinite(density)?'Mật độ tương đối '+pick(density*100,1)+'%':'Chưa có dữ liệu mật độ';
  label.hidden=false;clearTimeout(probeTimer);
  probeTimer=setTimeout(dismissProbe,4500);rec.log('probe',{material,density});
}

function requestDraw(duration=100){
  animateUntil=Math.max(animateUntil,performance.now()+duration);
  if(!raf&&!document.hidden&&s)raf=requestAnimationFrame(draw);
}
function draw(ms){
  raf=0;if(!s||document.hidden)return;
  const dt=lastFrame===null?1/60:Math.min(.065,Math.max(.00001,(ms-lastFrame)*.001));
  lastFrame=ms;
  try{
    const start=performance.now();
    if(!adapter.grabbing()){adapter.update(dt);n.step(dt);}
    if(previewMove){
      const update=previewMove;previewMove=null;
      if(update())renderer.shadowMap.needsUpdate=true;
    }
    if(s.fragments.step(Math.max(0,(ms-fragmentStart)*.001))){
      renderer.shadowMap.needsUpdate=true;
      if(!s.fragments.active.length)refreshInteractionHint();
    }
    const before=performance.now();
    renderer.render(s.scene,s.camera);
    rec.tick(ms,before-start,performance.now()-before);
    if(!renderer.getContext().isContextLost()){
      drawnScope=phaseScope();drawnPhase=evaluatedPhase;
      refreshInteractionHint();wakeTime();
    }
  }catch(e){screenError(e);return;}
  if(++counter%18===0){
    if(rec.active)$('perf').querySelector('span').textContent=(rec.fps?rec.fps+' FPS · ':'')+formatTime(rec.clock);
    if(panel.open)readPerformance();
  }
  // No re-rendering still samples while idle. Explicit profiling locks the
  // display loop on; the log records only the contiguous active interval.
  if(rec.active||n.flight||n.auto||s.fragments.active.length||ms<animateUntil||(!adapter.grabbing()&&adapter.active?.()))raf=requestAnimationFrame(draw);
  else {lastFrame=null;rec.pause();}
}

async function rebuild(id,q,kind='choose',preserve=false,guard,ticket){
  if(!find(id))return false;
  const preview=kind==='preview',inspect=kind==='inspect',shaping=preview||inspect;
  const raw=preview?ticket.raw:agePhase(q.growth),tick=Math.floor(raw);
  if(!validPhase(tick))return false;
  const key=++loadingKey,prior=s,wasScope=phaseScope();
  const score=ticket?.score;
  const obsolete=()=>key!==loadingKey||!!score&&!score.valid()||
    preview&&(ticket.epoch!==clockEpoch||ticket.scope!==phaseScope()||document.hidden);
  let candidate;
  busy=true;
  if(!preview){haltTime();if(!score)cancelPlacement();editTool(false);}
  dismissProbe();
  if(!preview){
    $('busy').hidden=inspect;
    if(!inspect)$('busy').querySelector('span').textContent='Đang tạo '+find(id).name+'…';
    ui.classList.add('loading');
  }
  try{
    if(!engine.worker&&preview){
      if(!await frameSlot(ticket)||obsolete())return 'superseded';
    }else if(!engine.worker){
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    }
    const start=performance.now();
    const frame=await loadAdultFrame({book,id,q,kind,obsolete,request:options=>{
      const params={...withoutPlacements(forForm(id,options))};
      if(preview&&!Number.isInteger(raw))params.previewPhase=raw;
      return engine.request(id,fragmentOptions(id,params),guard,{deferProbe:true});
    }});
    const result=frame.result;
    candidate=result;
    q=frame.options;
    if(obsolete())return 'superseded';
    if(result===null){rec.log('editSkipped',{id,tool:q.edits.at(-1)?.tool??'surface'});return null;}
    if(shaping&&(result.stats?.phase!==tick||!Number.isInteger(raw)&&result.stats?.previewPhase!==raw))
      throw Error('Bộ tạo mẫu trả về trạng thái thời gian khác.');
    const received=performance.now();
    // Accept a preview only in the frame that will actually draw it.
    // Changing direction or hiding can still cancel any staged response.
    if(preview&&(!await frameSlot(ticket)||obsolete()))return 'superseded';
    const editIndex=kind==='edit'&&guard?q.edits.length-1:-1;
    const match=score&&editIndex>=0?score.certify(result,editIndex,tick):null;
    if(score&&editIndex>=0&&!match){
      score.failure=score.detachOnly?'Nét rạch chưa tách đúng phần đã đánh dấu.':'Phần đang nắm không thuộc vết rạch.';
      return null;
    }
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const animateEditIndex=reduced?-1:editIndex,hold=match&&!score.detachOnly;
    const next=compose(result,id,innerWidth/innerHeight,{animateEditIndex,
      holdEditIndex:hold?editIndex:-1,holdPieceKey:hold?match.key:undefined,
      placement:piece=>placementAt(q,piece,tick)});
    const loose=match&&score.detachOnly&&next.fragments.records.find(p=>p.key===match.key&&p.editIndex===editIndex);
    if(hold&&next.fragments.held?.key!==match.key||
       match&&score.detachOnly&&(!loose||!reduced&&!next.fragments.active.includes(loose))){
      next.dispose();score.failure='Mảnh còn mắc. Thử rạch phần lộ ra.';return null;
    }
    if(match)score.match=match;
    const preserveCut=editIndex>=0&&keepDetachedFraming(prior?.radius,next.radius,next.fragments,editIndex);
    const pose=preserve&&n&&(n.frameMoved||preserveCut)?n.pose():null;
    if(pose&&shaping&&!pose.flight&&next.frameRadius/prior.frameRadius<.3&&
       pose.position.distanceTo(next.frameCenter)>next.frameRadius*5){
      pose.center.copy(next.target);pose.position.copy(next.camera.position);
    }
    const after=performance.now();
    workerMs=received-start;profileMs=after-received;
    s=next;r=result;n=new Navigation(s);evaluatedPhase=raw;
    if(!preview)fragmentStart=performance.now();
    const committed=book.commit(id,q,shaping?'seek':kind);
    if(committed!==undefined)saved=committed;
    if(!preview){
      drawnScope=null;timeFault=false;
      if(wasScope!==phaseScope()){
        realmClock.setRate(1,raw,performance.now());setRange($('realmSpeed'),DEFAULT_RATE_POSITION);
      }
      realmClock.hold(raw,performance.now());
    }
    describe();reframe();
    if(pose){n.restore(pose);pressed($('turn'),n.auto);}
    s.setMode(mode,cut);
    renderer.shadowMap.needsUpdate=true;
    prior?.dispose();
    candidate?.settle?.(true);
    candidate=null;
    ui.classList.add('has-scene');
    rec.log('generate',{id,method:active().method,...q,raw,form:r.profile,requestMs:round(workerMs),composeMs:round(profileMs),volume:r.stats.volume});
    if(shaping)rec.log('temporalView',{id,raw});
    else rec.log('storage',{success:saved});
    if(preview){
      if(raf)cancelAnimationFrame(raf);
      draw(performance.now());
    }else requestDraw(180);
    return true;
  }catch(e){
    if(!prior)screenError(e);
    else{console.error(e);toast('Chưa tạo được mẫu này. Hình trước vẫn được giữ.');describe();}
    return false;
  }finally{
    candidate?.settle?.(false);
    if(key===loadingKey){busy=false;$('busy').hidden=true;ui.classList.remove('loading');paintTime();wakeTime();}
  }
}
function switchFlight(){
  if(busy||!n)return;
  cancelPlacement();dismissProbe();editTool(false);adapter.clear();
  n.setFlight(!n.flight);
  ui.classList.toggle('flying',n.flight);paintTime();
  $('sticks').hidden=!n.flight;
  $('fly').innerHTML=icon(n.flight?'orbit':'flight')+(n.flight?'Quan sát':'Phi hành');
  pressed($('fly'),n.flight);pressed($('turn'),false);
  rec.log('flight',{on:n.flight});
  if(n.flight)toast('Trái di chuyển, phải đổi hướng. Nhả cần để hãm.',3000);
  requestDraw(180);
}
function home(){
  if(!s)return;
  cancelPlacement();dismissProbe();adapter.clear();
  if(n.flight)switchFlight();
  reframe();requestDraw();
}
function zen(on){
  if(on){haltTime();cancelPlacement();}
  dismissProbe();ui.classList.toggle('zen',on);$('show').hidden=!on;paintTime();wakeTime();
}
function choose(id){
  return afterTimeStops(()=>{
    if(busy||!s)return;
    if(n.flight)switchFlight();
    if(id===book.id)return home();
    rebuild(id,book.viewFor(id));
  });
}
function shortcut(code){
  if(!n||busy&&!timeRun)return;
  if(code==='KeyF')afterTimeStops(switchFlight);
  if(code==='KeyH')zen(!ui.classList.contains('zen'));
  if(code==='Escape'){
    if(ui.classList.contains('zen'))zen(false);
    else if(n.flight)switchFlight();else if(holdingPiece||holdingTissue||armedScore||pendingScore){
      cancelPlacement();paintTime();wakeTime();
    }else editTool(false);
  }
  if(code==='KeyR')home();
  if(code==='KeyN'&&!n.flight)$('shuffle').click();
  if(/^Digit[1-7]$/.test(code))choose(catalogue[Number(code.slice(-1))-1].id);
}
function logSettings(){
  return {resolution:[cv.width,cv.height],viewport:[innerWidth,innerHeight],pixelRatio:renderer.getPixelRatio(),msaa:renderer.getContext().getContextAttributes()?.antialias,shadow:'1536 PCFSoft, cached',lighting:'Studio A, ACES 1.05',quality:'fixed, all triangles',mode,cut,tracker:'off',flight:n.flight,ecosystem:r.ecology?.species||null,water:null,clouds:null,worker:!!engine.worker};
}
function formatTime(ms){return Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');}
function dl(el,rows){
  el.replaceChildren();
  for(const [key,value] of rows){
    if(value==null)continue;
    const a=document.createElement('dt'),b=document.createElement('dd');
    a.textContent=key;b.textContent=value;el.append(a,b);
  }
}
function readPerformance(){
  const f=rec.totals.frame;
  dl($('frameData'),[
    ['Khung vẽ',cv.width+' × '+cv.height+' px'],
    ['Tỉ lệ điểm ảnh',pick(renderer.getPixelRatio(),3)+'×'],
    ['Tam giác vẽ',pick(renderer.info.render.triangles,0)],
    ['Lệnh vẽ',renderer.info.render.calls],
    ['Tạo hình',pick(r.profile.totalMs,1)+' ms'],
    ['Thời gian đo',formatTime(rec.clock)],
    ...(f.n?[['FPS trung bình',pick(1000*f.n/f.total,1)],['P50 / P95 / P99 (ms)',[.5,.95,.99].map(p=>f.quantile(p)).join(' / ')]]:[])
  ]);
}
function openPanel(where='top'){
  if(!s)return;
  haltTime();cancelPlacement();
  const a=active(),v=r.stats,q=book.view;
  adapter.clear();dismissProbe();
  $('sampleName').textContent=a.name;$('description').textContent=a.desc;
  $('study').textContent=a.study;
  $('seedNo').value=book.current.seed;
  const d=dimensions(),extent=timeExtent();
  dl($('details'),[
    ['Phương pháp',a.method],
    ['Kích thước',lengthLabel(d.x)+' × '+lengthLabel(d.y)+' × '+lengthLabel(d.z)],
    [a.id==='dense'?'Thể tích nền ước tính':'Thể tích ước tính',volumeLabel(v.volume)],
    ...(v.nodes!=null?[['Nút tăng trưởng',pick(v.nodes,0)],['Điểm phân nhánh',pick(v.forks,0)],['Cơ quan',pick(v.organs,0)]]:[]),
    ...(v.samples!=null?[['Mẫu trường',pick(v.samples,0)],['Mặt tinh thể',v.facets],['Mầm kết tinh',v.nuclei]]:[]),
    ...(r.ecology?[['Cụm bám nền',r.ecology.count??r.ecology.roots?.length]]:[]),
    ['Đang xem',phaseName(a.id,Math.floor(currentTime()),v,q.treeBehavior==='original')],
    ['Sự thay đổi',extent.settled?stableLabel:extent.nextEvent!==null?'Còn tác động đã ghi phía trước.':'Mẫu còn có thể biến đổi.'],
    ...(a.id==='tree'&&!book.canPrune?[['Lịch cũ',oldEditHint],['Hốc do đục',v.hollows??0],['Lỗ xuyên',v.throughBores??0],['Chồi tái sinh',v.shoots??0]]:
      v.originalWindow?[['Khe tự nhiên','Có, không phải tác động']]:[]),
    ...(s.fragments.records.length?[['Mảnh thực vật đã tách',s.fragments.records.length]]:[]),
    ...((r.detachedOmitted??v.detachedOmitted)>0?[['Mảnh ngoài giới hạn xem',r.detachedOmitted??v.detachedOmitted]]:[]),
    ...((r.detachedUnavailable??r.detachedIssues?.length??0)>0?
      [['Mảnh chưa dựng được',r.detachedUnavailable??r.detachedIssues.length]]:[]),
    ['Tác động đang có hiệu lực',v.editsApplied],
    ['Đã ghi trong lịch',q.edits.length]
  ]);
  $('saveInfo').textContent=saved?'Mã mẫu và tác động được lưu cục bộ. Quan sát thời gian không ghi đè trạng thái đã lưu.':'Trình duyệt chưa lưu được mẫu. Trạng thái chỉ giữ trong phiên này.';
  const rows=[];
  if(Number.isInteger(v.naturalAt)){
    const note={applied:'Đã xảy ra',pending:'Sắp tới',skipped:'Đích không còn', 'not-scheduled':'Chưa xảy ra'};
    rows.push(['Biến đổi tự nhiên',note[v.naturalState]??'Đang theo dõi']);
  }
  for(const e of q.edits)rows.push([e.at===undefined?'Lịch bản trước':e.at>currentTime()?'Phía trước':'Đã xảy ra',e.organ?'Tỉa mô':operationName(a.id,e.tool)]);
  for(const e of q.placementV1??[])rows.push([e.at>currentTime()?'Phía trước':'Đã xảy ra','Dời mảnh']);
  dl($('timelineList'),rows);
  $('timelineNote').textContent=rows.length?'Quan sát không xóa lịch. Hoàn tác phục hồi thao tác đã ghi trước đó.':'Chưa có ghi chép riêng cho mẫu này.';
  $('timelineList').hidden=!rows.length;
  $('buildText').textContent=(rev?'Commit '+rev+' · ':'')+'SHA-256 '+(hash||'bản phát triển');
  readPerformance();
  panel.showModal();
  const body=panel.querySelector('.drawer-body');
  body.scrollTop=0;
  if(where==='perf')body.scrollTop=$('measure').offsetTop-70;
  if(where==='seed'){$('seedNo').focus();$('seedNo').select();}
}
function recording(){
  if(!rec.active){rec.reset();rec.active=true;rec.log('start',{...logSettings(),sample:book.id,options:book.view});panel.close();}
  else {rec.active=false;rec.log('stop');}
  $('record').textContent=rec.active?'Dừng đo':'Đo lại';
  $('perf').querySelector('span').textContent=rec.active?'Đang đo':'Đã đo '+formatTime(rec.clock);
  readPerformance();requestDraw();
}
function exportLog(){
  const data={time:new Date().toISOString(),project:'Volumetric Micro-Matter · Lab A',commit:rev||null,payload:hash,
    platform:navigator.userAgent,screen:[screen.width,screen.height],hardwareConcurrency:navigator.hardwareConcurrency,
    heapBytes:performance.memory?.usedJSHeapSize??null,
    settings:logSettings(),sample:book.id,parameters:book.view,sampleStats:r.stats,
    generation:{...r.profile,requestMs:round(workerMs),composeMs:round(profileMs)},
    timing:rec.report(),notes:'rAF active only; renderSubmitCpuMs is submission, not GPU. No hydrology or atmosphere in Lab A. User agent does not verify a physical device.'};
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const link=document.createElement('a');link.href=URL.createObjectURL(blob);
  link.download='Vi-vat-chat-'+book.id+'-'+(rev||hash).slice(0,8)+'.json';
  panel.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}

function install(){
  mountIcons(document);
  $('hash').textContent=(rev||hash||'local').slice(0,8);
  refreshInteractionHint();
  for(const a of catalogue){
    const b=document.createElement('button');
    b.dataset.id=a.id;b.setAttribute('aria-label',a.name+' · '+a.type);
    b.innerHTML='<img draggable="false" src="./thumbs/'+a.id+'.png" alt=""><span class="tip">'+a.name+'</span>';
    b.addEventListener('click',()=>choose(a.id));
    $('samples').append(b);
  }
  for(const mode of modes){
    const b=document.createElement('button');b.dataset.mode=mode.id;
    b.title=mode.help;b.setAttribute('aria-label',mode.name);
    b.innerHTML=icon(mode.icon)+'<span>'+mode.name+'</span>';
    b.addEventListener('click',()=>afterTimeStops(()=>{editTool(false);modeTo(mode.id);}));
    $('modes').append(b);
  }
  setRange($('slice'),50,$('sliceValue'));
  $('slice').addEventListener('input',e=>{
    if(!s)return;
    cut=Number(e.target.value)*.01;setRange(e.target,Number(e.target.value),$('sliceValue'));
    dismissProbe();s.setMode(mode,cut);renderer.shadowMap.needsUpdate=true;requestDraw();
  });
  installClock();
  $('seedForm').addEventListener('submit',e=>{
    e.preventDefault();
    const seed=Number($('seedNo').value);
    if(!Number.isInteger(seed)||seed<1||seed>999999999)return;
    afterTimeStops(()=>{
      if(busy)return;
      panel.close();
      if(n.flight)switchFlight();
      if(seed!==book.current.seed)rebuild(book.id,initial(book.id,seed),'edit');
    });
  });
  action('edit',()=>afterTimeStops(async()=>{
    if(living(book.id))return;
    if(editing){editTool(false);return;}
    if(book.canPrune&&await lockToWholeShape())editTool(true);
  }));
  action('undo',()=>afterTimeStops(async()=>{
    const q=realmClock.rate<0?null:book.undo;
    if(!busy&&q&&await rebuild(book.id,q,'undo',q.seed===book.current.seed))toast('Đã hoàn tác thay đổi gần nhất.');
  }));
  action('shuffle',()=>afterTimeStops(()=>{
    if(busy)return;
    let seed=1000+crypto.getRandomValues(new Uint32Array(1))[0]%99000;
    if(book.id==='tree'&&seed===book.current.seed)seed=seed===99999?1000:seed+1;
    rebuild(book.id,initial(book.id,seed),'edit');
  }));
  action('home',home);action('return',home);
  action('zoomIn',()=>{cancelPlacement();dismissProbe();n?.zoom(.69);requestDraw(950);wakeTime();});
  action('zoomOut',()=>{cancelPlacement();dismissProbe();n?.zoom(1/.69);requestDraw(950);wakeTime();});
  action('turn',()=>{
    if(!n)return;
    cancelPlacement();dismissProbe();n.auto=!n.auto;n.frameMoved=true;pressed($('turn'),n.auto);requestDraw();
  });
  action('fly',()=>afterTimeStops(switchFlight));
  action('settings',()=>openPanel());action('seed',()=>openPanel('seed'));
  action('perf',()=>openPanel('perf'));action('buildInfo',()=>openPanel());
  action('hide',()=>zen(true));action('show',()=>zen(false));
  action('record',recording);action('export',exportLog);
  panel.addEventListener('close',()=>{paintTime();wakeTime();});
  panel.addEventListener('click',e=>{
    if(e.target!==panel)return;
    const d=panel.getBoundingClientRect();
    if(e.clientX<d.left||e.clientX>d.right||e.clientY<d.top||e.clientY>d.bottom)panel.close();
  });
  window.addEventListener('resize',resize);
  document.addEventListener('visibilitychange',()=>{
    rec.pause();lastFrame=null;
    if(document.hidden){cancelAnimationFrame(raf);raf=0;}
    else requestDraw();
    rec.log('visibility',{hidden:document.hidden});
  });
  cv.addEventListener('webglcontextlost',e=>{
    e.preventDefault();haltTime();cancelPlacement();toast('Ngữ cảnh 3D bị ngắt. Đang chờ khôi phục…',0);
  });
  cv.addEventListener('webglcontextrestored',()=>{
    timeFault=false;$('message').hidden=true;renderer.shadowMap.needsUpdate=true;paintTime();requestDraw();wakeTime();
  });
  adapter=attachInput(cv,{
    navigation:()=>n,onTap:tap,onShortcut:shortcut,onGrab:grabFragment,onTissue:touchTissue,
    canScore:()=>living(book.id),isBlankAt:isBlankTouch,onBlankAnchor:(x,y)=>touchLiving(x,y,'touch',true),
    onInteraction:()=>{
      if(armedScore||pendingScore)cancelPlacement();
      dismissProbe();if(n){n.auto=false;pressed($('turn'),false);}
      requestDraw(950);
    }
  });
}

document.querySelector('[data-reload]').addEventListener('click',()=>location.reload());
async function main(){
  if(!cv.getContext('webgl2',{antialias:true,alpha:true,stencil:true,powerPreference:'high-performance'})){
    throw Error('Trình duyệt chưa cấp WebGL 2. Hãy mở trực tiếp bằng Safari hoặc trình duyệt có hỗ trợ WebGL 2.');
  }
  renderer=createRenderer({canvas:cv,context:cv.getContext('webgl2')});
  renderer.debug.onShaderError=(gl,p,vs,fs)=>{
    console.error(gl.getProgramInfoLog(p),gl.getShaderInfoLog(vs),gl.getShaderInfoLog(fs));
    screenError(Error('Thiết bị chưa tạo được chương trình vật liệu WebGL 2.'));
  };
  install();resize();
  if(!await rebuild(book.id,book.view))return;
  const params=new URLSearchParams(location.search);
  if(params.has('mode'))modeTo(params.get('mode'),true);
  if(params.get('ui')==='0')zen(true);
  if(params.get('flight')==='1')switchFlight();
}
main().catch(screenError);

