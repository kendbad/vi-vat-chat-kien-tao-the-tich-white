import {Vector2,Vector3,Raycaster,Plane} from './vendor/three.module.js';
import {catalogue,modes,find,living,pick,lengthLabel,volumeLabel} from './catalog.js';
import {Engine} from './engine.js';
import {Archive,initial,forForm} from './archive.js';
import {loadAdultFrame} from './adult-frame.js';
import {beginTissueTouch} from './tissue-touch.js';
import {SweptScore} from './swept-score.js';
import {sectionFor,certifySection} from './organ-section.js';
import {buildWoundEdit,forkWounds,woundMarks} from './wounds.js';
import {encodeWound,resolveWoundFaces} from './wound-surface.js';
import {certifyWoundRelease} from './score-release.js';
import {isTissuePress,tissuePressSection} from './tissue-press.js';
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
import {createRenderer,compose} from './studio.js';
import {fragmentOptions,keepDetachedFraming} from './fragments.js';
import {FragmentPresentationClock} from './fragment-clock.js';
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
let lastFrame=null,animateUntil=0,raf=0,holdingPiece=false,holdingTissue=false,previewMove;
const realmClock=new RealmClock({phase:firstPhase,now:performance.now()});
let timelinePulse=0,timeRun,frameWait,clockEpoch=0,timeLocks=0,timeFault=false;
let evaluatedPhase=firstPhase,drawnPhase=firstPhase,drawnScope=null;
let pendingScore=null,tissueInputKind;
const fragmentClock=new FragmentPresentationClock();
let oldPrograms=null;
function finishProgramHandoff(){
  const release=oldPrograms;oldPrograms=null;release?.();
}
function retireStage(stage){
  if(!stage)return;
  // Free geometry, textures, probes and shadow targets immediately. Keep
  // only material program references from the last drawn stage until
  // compatible programs are acquired by the next real draw.
  if(oldPrograms||document.hidden||renderer.getContext().isContextLost())stage.dispose();
  else oldPrograms=stage.dispose({retainPrograms:true});
}
const journalDates=new WeakMap();
function localWoundDates(id,journal){
  if(!journal?.length)return [];
  if(!journalDates.has(journal))journalDates.set(journal,woundMarks(id,journal).map(at=>({at})));
  return journalDates.get(journal);
}
const updateWounds=(phase=currentTime())=>s?.wounds.sync(book.view.woundV1,phase,mode);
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
  return clockExtent(phase,r?.stats,[...q.edits,...(q.placementV1??[]),...localWoundDates(book.id,q.woundV1)]);
}
function timeEvents(extent){
  const q=book.view,natural=r?.stats;
  const marks=[...q.edits,...(q.placementV1??[]),...localWoundDates(book.id,q.woundV1)];
  if(Number.isInteger(natural?.naturalAt)&&natural.naturalState!=='skipped'&&natural.naturalState!=='not-scheduled')
    marks.push(natural.naturalAt);
  return {min:extent.start,max:extent.end,events:marks};
}
function canRunTime(){
  return !!s&&!document.hidden&&!busy&&!timeLocks&&!timeFault&&!n.flight&&!editing&&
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
    pendingScore?'Đang kiểm tra mô':editing?'Đang đục mẫu':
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
// Invalidate only speculative worker frames when authoring a real event.
// A grip, stroke, carry, falling fragment or worker queue is not a pause.
function invalidatePreview(){
  clockEpoch++;
  if(timelinePulse)cancelAnimationFrame(timelinePulse);
  timelinePulse=0;
  if(frameWait){
    const wait=frameWait;frameWait=null;
    cancelAnimationFrame(wait.request);wait.resolve(false);
  }
}
function haltTime(){
  invalidatePreview();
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
  if(timelinePulse||timeRun||pendingScore||!canRunTime())return;
  if(!hasTimeAhead()){
    if(!realmClock.held)realmClock.hold(currentTime(),performance.now());
    return;
  }
  if(realmClock.held)realmClock.resume(currentTime(),performance.now());
  timelinePulse=requestAnimationFrame(stepTime);
}
function stepTime(now){
  timelinePulse=0;
  if(pendingScore)return; // a write will resample the same running clock
  if(!canRunTime()){if(!realmClock.held)realmClock.hold(currentTime(),now);return;}
  const shown=currentTime(),extent=timeExtent(shown);
  if(!hasTimeAhead(extent)){realmClock.hold(shown,now);paintTime();return;}
  const raw=realmClock.target({now,shown,species:book.id,...timeEvents(extent)});
  if(raw===null){wakeTime();return;}
  const id=book.id,scope=phaseScope(),epoch=clockEpoch,tick=Math.floor(raw);
  timeRun=rebuild(id,{...book.view,growth:tick/100},'preview',true,undefined,{raw,scope,epoch})
    .then(ok=>{if(ok===false&&epoch===clockEpoch){timeFault=true;haltTime();}return ok;})
    .catch(screenError)
    .finally(()=>{timeRun=null;paintTime();wakeTime();});
}
function afterTimeStops(next){
  if(holdingTissue||pendingScore)cancelPlacement();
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
    if(holdingPiece||holdingTissue||pendingScore)cancelPlacement();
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
  if(holdingPiece||holdingTissue||pendingScore)cancelPlacement();
  mode=next;dismissProbe();
  s.setMode(mode,cut);updateWounds();renderer.shadowMap.needsUpdate=true;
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
    const text=holdingPiece?'Kéo lên để nhấc · Buông để rơi':
      holdingTissue?'Giữ mô để quan sát':
      canGrabFragment()?'Kéo mảnh đã rơi lên để nhấc.':
      ['beauty','clay'].includes(mode)?'Chạm mô để uốn · Rê để xoay':
      coarse?'Kéo để xoay · Đặt hai ngón cùng lúc rồi chụm để thu phóng':'Kéo để xoay · Cuộn để thu phóng · Chạm để đo';
    if(hint.textContent!==text)hint.textContent=text;
    return;
  }
  const touch=holdingTissue?tissueInputKind==='touch':coarse;
  const text=pendingScore?'Đang kiểm tra phần được nắm':
    holdingPiece?'Kéo lên để nhấc · Buông để rơi':
    s?.wounds.resolved.some(w=>w.open&&w.hasSurface)?'Nắm phần có vết tỉa rồi kéo nhẹ.':
    holdingTissue?(touch?'Đã nắm cây · Bấm ngọn hoặc lướt ngang phiến':'Giữ Shift và kéo ngay trên mô'):
    canGrabFragment()?'Kéo mảnh đã rơi lên để nhấc.':
    touchableStudy()&&['beauty','clay'].includes(mode)?
      coarse?'Chạm cây để nắm · Rê để xoay':'Chạm mô · Shift + kéo trên cây để tỉa':
    coarse?'Kéo để xoay · Đặt hai ngón cùng lúc rồi chụm để thu phóng':'Kéo để xoay · Cuộn để thu phóng · Chạm để đo';
  if(hint.textContent!==text)hint.textContent=text;
}
function cancelPlacement(){
  pendingScore=null;
  drawScore();requestDraw(0);
  adapter?.cancelGrab();
}
function sceneRay(x,y,source=s){
  const rect=cv.getBoundingClientRect();
  if(!rect.width||!rect.height)return false;
  point.set((x-rect.left)/rect.width*2-1,1-(y-rect.top)/rect.height*2);
  ray.setFromCamera(point,source.camera);
  return true;
}
function grabFragment(x,y){
  if(!canGrabFragment()||!sceneRay(x,y))return null;
  const scene=s,stage=scene.fragments;
  const hit=stage.pick(ray,scene.model);
  if(!hit||!stage.lift(hit.record))return null;
  holdingPiece=true;
  n.holdRenderedOrbit();pressed($('turn'),false);
  ui.classList.add('holding-fragment');
  dismissProbe();$('message').hidden=true;refreshInteractionHint();
  // Pick up at the visible point, not at the mesh pivot. A loose piece and
  // one just severed under a finger now use the same camera-facing plane.
  return carryScorePiece(scene,{key:hit.record.key,point:hit.point.toArray()},[x,y]);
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
function organicHit(x,y,cached,allowAir=false,source=s){
  if(!sceneRay(x,y,source))return null;
  const strict=living(book.id);
  const witnesses=strict?cached?.hits(ray,[x,y],cv.getBoundingClientRect()):null;
  // Nearest invisible material is not an occlusion; ask the complete
  // stock traversal if a filtered root returns one.
  const fast=witnesses?.every(h=>!h||renderedHit(h,strict));
  const tissue=fast?witnesses[0]:viewMeshHit(source.model,strict,strict);
  const loose=fast?witnesses[1]:viewMeshHit(source.fragments.layer,strict,strict);
  if(!tissue)return allowAir&&!loose?false:null;
  return loose&&loose.distance<=tissue.distance?null:tissue;
}
function touchHandle(hit){
  const material=s.inspection.layers.find(o=>o.mesh===hit?.object)?.original;
  return beginTissueTouch(book.id,hit,{originalMaterial:material});
}
function visibleContact(x,y,reach){
  const p=[x,y],hit=organicHit(x,y,null,reach>0);
  if(hit)return {hit,contact:p,bias:[0,0]};
  if(hit!==false||!onCanvas(p))return null;
  // Finger pad, not a padded cut: a touch centre just outside a thin tip
  // may hold only a real first-visible point within the physical footprint.
  // It never looks through a loose fragment or through another first hit.
  const rect=cv.getBoundingClientRect(),rays=living(book.id)?
    prepareScoreRays(s.camera,rect,p,[s.model,s.fragments.layer],reach+1):null;
  const angles=reach>4?12:8;
  for(const scale of [.40,.72,1])for(let k=0;k<angles;k++){
    const angle=k*2*Math.PI/angles,dx=reach*scale*Math.cos(angle),dy=reach*scale*Math.sin(angle),target=[x+dx,y+dy];
    if(!onCanvas(target))continue;
    const hit=organicHit(...target,rays);
    if(hit)return {hit,contact:target,bias:[dx,dy]};
  }
  return null;
}
// Bích Tuyền is a background ecosystem. Its living tissue responds to
// contact, but newer gestures cannot author cuts to that tissue.
function touchDense(x,y,reach){
  if(!s||!n||(busy&&!timeRun)||document.hidden||n.flight||
     panel.open||drawnScope!==phaseScope()||drawnPhase!==evaluatedPhase||
     !['beauty','clay'].includes(mode))return null;
  const pick=visibleContact(x,y,reach);
  if(!pick)return null;
  const {contact,bias}=pick;
  let hit=pick.hit,response=touchHandle(hit);
  if(!response)return null;
  const scope=phaseScope(),target=tissueTarget(book.id,hit,response,s.radius);
  const plane=new Plane().setFromNormalAndCoplanarPoint(s.camera.getWorldDirection(new Vector3()),hit.point);
  const world=new Vector3();
  holdingTissue=true;
  n.auto=false;n.goal.copy(n.center);n.desired=n.sph.radius;n.frameMoved=true;pressed($('turn'),false);
  ui.classList.add('holding-tissue');
  dismissProbe();$('message').hidden=true;paintTime();
  previewMove=()=>!!response?.compliant&&response.move(s.camera.getWorldDirection(world).multiplyScalar(response.reach*.075));
  requestDraw(0);
  return {
    refresh(){
      response?.restore();
      const pick=organicHit(...contact);
      hit=sameTissueTarget(target,tissueTarget(book.id,pick,response,s.radius))?pick:null;
      response=hit&&touchHandle(hit);
    },
    allowOrbit:()=>true,
    move(a,b){
      previewMove=()=>response&&sceneRay(a+bias[0],b+bias[1])&&!!ray.ray.intersectPlane(plane,world)&&
        response.move(world.sub(hit.point));
      requestDraw(0);
    },
    finish(){
      previewMove=null;holdingTissue=false;
      ui.classList.remove('holding-tissue');
      if(response&&response.restore())renderer.shadowMap.needsUpdate=true;
      requestDraw(0);paintTime();wakeTime();
    },
    tap(a,b,twice){
      if(phaseScope()===scope)tap(a,b,twice,true).catch(screenError);
    }
  };
}

function drawScore(line){
  const overlay=$('cutScore'),bounds=cv.getBoundingClientRect();
  const points=line?.length>1?line.map(pin=>projectPin(pin,s.camera,bounds)):null;
  const mask=points&&scoreFaceMask(line,s.camera,bounds);
  overlay.hidden=!mask||points.some(p=>p===null);
  if(overlay.hidden)return;
  $('scoreMaterialMask').setAttribute('d',mask);
  overlay.querySelector('polyline').setAttribute('points',points.map(p=>p.join(',')).join(' '));
}
function onCanvas([x,y]){
  const box=cv.getBoundingClientRect();
  if(!(x>=box.left&&x<box.left+box.width&&y>=box.top&&y<box.top+box.height))return false;
  const top=document.elementFromPoint?.(x,y);
  return !top||top===cv;
}
function contactPin(id,screen,response,owner,previous,cached,allowAir=false,source=s){
  if(!onCanvas(screen))return null;
  const hit=organicHit(...screen,cached,allowAir,source);
  if(hit===false)return {screen,air:true};
  const target=tissueTarget(id,hit,response,source.radius);
  if(!target||owner&&owner!==ownerOf(target))return null;
  const pin=surfacePin(hit,screen,ownerOf(target));
  if(!pin)return null;
  if(previous){
    // Do not bridge discontinuous front/back layers even if a mesh or
    // lineage contains two overlapped faces carrying the same owner tag.
    const pixel=2*source.camera.position.distanceTo(hit.point)*Math.tan(source.camera.fov*Math.PI/360)/
      cv.getBoundingClientRect().height;
    const step=Math.hypot(...screen.map((v,i)=>v-previous.screen[i]));
    if(hit.object!==previous.object)return null;
    if(Math.hypot(...pin.point.map((v,i)=>v-previous.point[i]))>Math.max(1e-6,pixel*5*Math.max(step,1))){
      const rect=cv.getBoundingClientRect();
      if(!scoreEdgeConnected(previous,pin,source.camera,rect)&&
         !proveAdjacentScorePath(previous,pin,source.camera,rect,xy=>contactPin(id,xy,response,owner,null,cached,false,source)))
        return null;
    }
  }
  return {...pin,target,hit,restartAfterRidge:target.scoreAxis==='trunk'};
}
function scoreSampler(id,response){
  const radius=20;
  // Advancing a phase can replace the displayed mesh even when all its
  // vertices are identical. Keep one short-lived material witness *from
  // first contact* across pointer packets. No clock or rendering is paused.
  // The journal and worker later require the same bud/face IDs on the live
  // specimen. Never aim at a neighbouring organ after a preview swap.
  let cached,center,origin,contact,band=radius;
  const source=()=>contact??s;
  const inBand=p=>source()===origin&&!!center&&Math.max(...p.map((x,i)=>Math.abs(x-center[i])))<=band;
  const setBand=(p,width=radius)=>{
    origin=source();center=p;band=width;
    cached=prepareScoreRays(origin.camera,cv.getBoundingClientRect(),center,[origin.model,origin.fragments.layer],band);
  };
  function sample(screen,_,previous){
    const owner=previous?.owner;
    if(!onCanvas(screen))return null;
    if(!inBand(screen))setBand(screen);
    const p=contactPin(id,screen,response,owner,previous,cached,!owner&&!previous,origin);
    if(p&&!p.air&&!contact)contact=origin;
    return p;
  }
  sample.camera=()=>source().camera;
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
function carryScorePiece(scene,match,startScreen,bias=[0,0]){
  let stage=scene.fragments,record=stage.held;
  if(!record||record.key!==match.key)return null;
  const touch=new Vector3().fromArray(match.point),world=new Vector3(),start=record.motion.position.clone();
  const plane=new Plane().setFromNormalAndCoplanarPoint(scene.camera.getWorldDirection(new Vector3()),touch);
  const center=scene.frameCenter.clone(),range=scene.frameRadius*1.5;
  const pickup=record.carry.pickup;
  const movable=(book.current.placementV1?.length??0)<maxPlacements||
    pickup&&placementAt(book.current,record,agePhase(book.view.growth))?.at===agePhase(book.view.growth);
  const origin=startScreen;
  let moved=false;
  if(!movable)toast('Lịch vị trí đã đầy; có thể thả mảnh, nhưng chưa thể lưu chỗ mới.');
  function update(a,b){
    if(origin&&!moved){
      moved=screenGap([a,b],origin)>=2.5;
      if(!moved)return false;
    }
    if((!movable&&!pickup)||s!==scene||!sceneRay(a+bias[0],b+bias[1])||!ray.ray.intersectPlane(plane,world))return false;
    world.sub(touch).add(start);
    // Even when the archive is full, a straight lift/drop needs no edit.
    if(!movable)world.set(start.x,world.y,start.z);
    return world.distanceTo(center)<=range&&stage.previewCarry(record,world.toArray());
  }
  return {
    refresh(){
      if(s.fragments.held?.key===record.key){scene=s;stage=s.fragments;record=stage.held;}
    },
    move(a,b){previewMove=()=>update(a,b);requestDraw(0);},
    finish(normal,a,b){
      previewMove=null;holdingPiece=false;ui.classList.remove('holding-fragment');
      if(s!==scene){paintTime();wakeTime();return;}
      if(normal)update(a,b);
      const drop=normal?stage.dropCarry(record):stage.cancelCarry(record);
      if(drop?.moved){
        const stored=book.placeFragment(record,drop.x,drop.z);
        if(stored.changed){
          invalidatePreview();saved=stored.saved;
          toast(saved?'Đã thả mảnh.':'Đã thả mảnh; trình duyệt chưa lưu, chỉ giữ trong phiên này.');
          rec.log('moveFragment',{phase:agePhase(book.view.growth)});
        }
      }
      if(drop&&matchMedia('(prefers-reduced-motion: reduce)').matches)
        stage.step(fragmentClock.seek(stage.elapsed+drop.duration));
      scene.refreshPlacementFrame();$('undo').disabled=!book.undo;
      renderer.shadowMap.needsUpdate=true;requestDraw(0);paintTime();wakeTime();
    }
  };
}
function touchTissue(x,y,kind,reach){
  if(book.id==='dense')return touchDense(x,y,reach);
  return touchLiving(x,y,kind,reach);
}
const screenGap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function pinHit(pin){
  if(!pin)return null;
  const [a,b,c]=pin.indices;
  return {object:pin.object,face:{a,b,c},faceIndex:pin.faceIndex,point:new Vector3().fromArray(pin.point)};
}
function spanDistance(point,start,end){
  const d=end.clone().sub(start),m=d.lengthSq();
  const t=m?Math.min(1,Math.max(0,point.clone().sub(start).dot(d)/m)):0;
  return point.distanceTo(start.clone().addScaledVector(d,t));
}
function hitsOpenWound(selection,width){
  const end=selection.end,one=new Vector3().fromArray(end.point);
  const parts=selection.line.filter((_,i)=>i===0||i===selection.line.length-1||i%Math.max(1,Math.floor(selection.line.length/5))===0)
    .map(p=>new Vector3().fromArray(p.point));
  let best=null,gap=Infinity;
  for(const w of s.wounds.resolved){
    if(!w.open||!w.hasSurface||w.trace.owner!==end.owner||w.trace.part!==end.target.part)continue;
    const pins=w.line.map(p=>p&&new Vector3().fromArray(p.point));
    const distance=p=>{
      let near=Infinity;
      for(let i=1;i<pins.length;i++)if(pins[i-1]&&pins[i])
        near=Math.min(near,spanDistance(p,pins[i-1],pins[i]));
      return near;
    };
    const tolerance=Math.max(w.trace.width,width)*2.8;
    const sampleGap=parts.map(distance),overlap=sampleGap.filter(d=>d<=tolerance).length;
    if(overlap<Math.max(2,Math.ceil(parts.length*.45)))continue;
    const next=sampleGap.reduce((sum,d)=>sum+Math.min(d,tolerance*2),0)/sampleGap.length+distance(one)*.12;
    if(next<gap){best=w;gap=next;}
  }
  return best;
}
function currentMark(w){
  if(!w?.open||!w.hasSurface||!w.end)return null;
  const rect=cv.getBoundingClientRect();
  // Use only one connected run adjacent to the anchor for the pull direction.
  const line=[];
  for(let i=w.line.length-1;i>=0&&w.line[i];i--){
    const pin=w.line[i],screen=projectPin(pin,s.camera,rect);
    if(!screen)break;
    line.unshift({...pin,screen});
  }
  // An old scar behind the camera is never guessed into a nearby surface.
  return line.length>1?{...w,line,end:line.at(-1)}:null;
}
const structural=new Set(['Lõi gỗ · vỏ già','Thân · mạch nước','Trục cộng sinh']);
function nearestPull(grip,prefer){
  if(!grip?.target)return null;
  const p=grip.screen;
  let best=null,gap=Infinity;
  for(const w of s.wounds.resolved){
    if(prefer!=null&&w.id!==prefer)continue;
    const q=currentMark(w);
    if(!q)continue;
    const same=w.trace.owner===ownerOf(grip.target);
    // Pulling the supporting side of a real neck may use a different
    // bud. A later exact original-fragment witness still has to match.
    if(!same&&!structural.has(w.trace.part))continue;
    const first=q.line[0].screen,last=q.end.screen;
    const d=Math.min(...q.line.map(pin=>screenGap(pin.screen,p)));
    if(!same&&d>Math.min(108,Math.max(20,screenGap(first,last)*2.7+18)))continue;
    const next=d+(same?0:10);
    if(next<gap){best=q;gap=next;}
  }
  return best;
}
function sameWoundSurface(pin,hit){
  if(!pin||hit?.object!==pin.object||!hit.face)return false;
  const face=[hit.face.a,hit.face.b,hit.face.c];
  if(pin.indices.every(i=>face.includes(i)))return true;
  // The edge may resolve to the sibling triangle at the same world point.
  // Never accept a nearby unrelated surface as surviving wound tissue.
  const position=hit.object.geometry.attributes.position,ids=pin.indices;
  const longest=Math.max(...ids.map((n,i)=>new Vector3().fromBufferAttribute(position,n)
    .distanceTo(new Vector3().fromBufferAttribute(position,ids[(i+1)%3]))));
  return ids.filter(i=>face.includes(i)).length>=2&&
    hit.point.distanceTo(new Vector3().fromArray(pin.point))<=Math.max(1e-8,longest*1e-5);
}
function touchLiving(x,y,kind,reach=0){
  if(!s||!n||!living(book.id)||(busy&&!timeRun)||document.hidden||n.flight||
     panel.open||pendingScore||drawnScope!==phaseScope()||drawnPhase!==evaluatedPhase||
     !['beauty','clay'].includes(mode))return null;
  const pick=visibleContact(x,y,reach);
  if(!pick)return null;
  const {contact,bias}=pick;
  let hit=pick.hit,response=touchHandle(hit);
  if(!response)return null;
  const id=book.id,scope=phaseScope(),viewMode=mode;
  const initialGrip={screen:contact,pointer:[x,y],bias,target:tissueTarget(id,hit,response,s.radius),response};
  const plane=new Plane().setFromNormalAndCoplanarPoint(s.camera.getWorldDirection(new Vector3()),hit.point);
  const world=new Vector3();
  let latest=[x,y],trace,attempt,ticket,carry,dual=false,handedOff=false,live=true,tipGrip,press;
  const valid=()=>!!s&&!document.hidden&&phaseScope()===scope&&mode===viewMode&&
    book.canPrune&&realmClock.rate>=0&&!panel.open&&!n.flight&&!s.fragments.active.length;
  const tracking=()=>live&&valid();
  function preparePull(w,grip=initialGrip,origin=latest){
    if(!w||!grip?.target||!tracking())return false;
    const outward=scorePull(w.line,origin,kind);
    if(!outward)return false;
    attempt={mark:w,outward,grip,gripRequired:true};return true;
  }
  preparePull(nearestPull(initialGrip),initialGrip);
  holdingTissue=true;tissueInputKind=kind;
  n.auto=false;n.goal.copy(n.center);n.desired=n.sph.radius;n.frameMoved=true;pressed($('turn'),false);
  ui.classList.add('holding-tissue');dismissProbe();$('message').hidden=true;paintTime();
  previewMove=()=>!!response?.compliant&&response.move(s.camera.getWorldDirection(world).multiplyScalar(response.reach*.075));
  requestDraw(0);
  const restore=()=>{
    previewMove=null;
    if(response?.restore()){renderer.shadowMap.needsUpdate=true;s?.wounds.deform();}
  };
  function refreshGrip(){
    restore();
    // A previous contact may have flexed or moved across a growth date.
    // Never replace it with another tissue under the same screen pixel.
    const fresh=organicHit(...initialGrip.screen);
    hit=sameTissueTarget(initialGrip.target,tissueTarget(id,fresh,initialGrip.response,s.radius))?fresh:null;
    response=hit&&touchHandle(hit);
  }
  function remember(wound,hits=1,failed=false){
    if(!valid())return false;
    const at=Math.floor(currentTime());
    const applied=buildWoundEdit(book.view,id,{at,trace:wound.trace,existing:wound.existing,hits});
    if(!applied)return false;
    invalidatePreview();saved=book.commit(id,applied.options,'edit');
    updateWounds();paintTime();requestDraw(0);wakeTime();
    const open=s.wounds.resolved.find(w=>w.id===applied.key);
    const attach=live&&!handedOff?initialGrip:null;
    if(attach?.target)preparePull(nearestPull(attach,applied.key),attach,[...latest]);
    const word=failed?'Vết rạch sâu hơn nhưng mô vẫn còn bám.':
      open?.hits>1?'Đã rạch sâu thêm tại vết cũ.':'Đã tạo vết nhẹ. Nắm phần muốn tách rồi kéo.';
    toast(word+(applied.discarded?' Hoàn tác khôi phục nhánh diễn hóa cũ.':'')+
      (saved?'':' Chỉ giữ trong phiên này.'));
    rec.log('wound',{phase:at,hits:open?.hits??hits,part:wound.trace.part});
    return true;
  }
  function recheckGrip(grip){
    if(!grip?.target)return null;
    const exact=organicHit(...grip.screen),target=tissueTarget(id,exact,grip.response,s.radius);
    return sameTissueTarget(grip.target,target)?captureScoreGrip(id,exact,ray,s.model):null;
  }
  function captureWoundPins(line){
    const found=[],rect=cv.getBoundingClientRect();
    // Take only a few witnesses from the same clipped score. Selection
    // still comes from exact original triangles in the resulting fragment.
    for(let i=line.length-1;i>=0&&found.length<5;i-=Math.max(1,Math.floor(line.length/12))){
      const p=line[i],screen=p&&projectPin(p,s.camera,rect);
      if(!screen||!onCanvas(screen))continue;
      const exact=organicHit(...screen);
      if(!sameWoundSurface(p,exact))continue;
      const f=captureScoreGrip(id,exact,ray,s.model);
      if(f)found.push(f);
    }
    return found;
  }
  function requestScore({mark,wound,grip,gripRequired=false}){
    if(ticket||!tracking())return;
    const recipe=wound??{trace:mark.trace,existing:mark.id};
    if(!structural.has(recipe.trace.part)&&!recipe.trace.sectionV1){
      if(!gripRequired)remember(recipe,2,true);
      else toast('Vết chưa xuyên hết phiến. Vuốt từ mép này qua mép kia.');
      return;
    }
    ticket={wound:recipe,gripRequired,catching:!!grip,valid:()=>pendingScore===ticket&&valid(),
      certify:(result,editIndex,at)=>{
        const pieces=result.detached?.filter(p=>p.editIndex===editIndex&&p.at===at);
        if(pieces?.length!==1)return null;
        const match=f=>matchScoreGrip(f,result,{at,editIndex,clipped:!!recipe.trace.sectionV1});
        if(recipe.trace.sectionV1){
          const seam=certifySection(result,pieces[0],recipe.trace);
          if(!seam||result.stats.unresolvedSections)return null;
          const held=ticket.grip&&match(ticket.grip);
          return held?{...held,held:live}:gripRequired?null:seam;
        }
        return certifyWoundRelease({match,grip:ticket.grip,wounds:ticket.witnesses,
          gripRequired,canCatch:live});
      }};
    pendingScore=ticket;
    restore();drawScore();paintTime();requestDraw(0);
    // Resolve against one material date. A stale preview cannot overwrite
    // it. Clock origin is preserved, even through worker reconstruction.
    invalidatePreview();
    Promise.resolve(timeRun).then(async()=>{
      if(!ticket.valid()||!await lockToWholeShape(ticket)||!ticket.valid())return;
      const existing=recipe.existing==null?null:s.wounds.resolved.find(w=>w.id===recipe.existing&&w.open);
      const bound=existing??(recipe.existing==null?resolveWoundFaces(s.model,[{trace:recipe.trace}])[0]:null);
      const cutHit=bound?.hasSurface?pinHit(bound.end):null;
      ticket.grip=recheckGrip(grip);
      ticket.witnesses=gripRequired?[]:captureWoundPins(bound?.line??[]);
      if(!cutHit||gripRequired&&!ticket.grip||!gripRequired&&!ticket.witnesses.length){
        if(!gripRequired)remember(recipe,2,true);
        else toast('Phần đã nắm không khớp vết rạch.');
        return;
      }
      const ok=await applySurfaceEdit(cutHit,false,ticket);
      if(ok!==true){
        if(ticket.valid()){
          if(!gripRequired)remember(recipe,2,true);
          else toast(ticket.failure??'Phần đã nắm không thuộc phía có thể tách.');
        }
        return;
      }
      ticket.done=true;
      if(ticket.match?.held){
        carry=carryScorePiece(s,ticket.match,grip?.pointer??grip?.screen,grip?.bias);
        if(carry){
          holdingPiece=true;ui.classList.add('holding-fragment');
          carry.move(...latest);
        }
      }
      holdingTissue=false;ui.classList.remove('holding-tissue');
    }).catch(screenError).finally(()=>{
      if(pendingScore===ticket)pendingScore=null;
      if(!ticket.done||!carry){ticket=null;attempt=null;}
      paintTime();wakeTime();
    });
  }
  function finishStroke(squeezed){
    const sweep={raw:trace.raw,sample:trace.sample,segmentCuts:trace.segmentCuts};
    const result=squeezed?.selection??trace.selection;
    trace.finish();trace=null;press=null;
    drawScore();requestDraw(0);
    if(!result||!tracking())return false;
    const recorded=encodeWound(result,s.radius);
    if(!recorded)return false;
    const site=squeezed?.section??sectionFor(result,sweep.sample.camera(),cv.getBoundingClientRect(),sweep);
    if(site)recorded.sectionV1=site;
    const prior=hitsOpenWound(result,recorded.width);
    // Only the new actual closed cross-section can cut on release.
    // A surface mark can heal or be pulled later, not cleave from speed.
    const same=prior&&(!site||JSON.stringify(site)===JSON.stringify(prior.trace.sectionV1))?prior:null;
    const wound={trace:site?recorded:same?.trace??recorded,existing:same?.id};
    if(site)requestScore({wound,grip:initialGrip});
    else remember(wound);
    return true;
  }
  return {
    refresh(){
      if(carry){carry.refresh();return;}
      if(!live||ticket||handedOff||trace)return;
      refreshGrip();
    },
    regripScore(a,b){
      if(handedOff||ticket||!tracking())return null;
      const screen=[a,b],picked=organicHit(a,b),response={reach:0};
      const target=tissueTarget(id,picked,response,s.radius),grip={screen,target,response};
      const mark=nearestPull(grip);
      if(!mark)return null;
      const outward=scorePull(mark.line,screen,kind);
      if(!outward)return null;
      // Pointer motion decides: dragging along the wound can score again,
      // whereas an outward pull transfers the grip to this finger.
      tipGrip={mark,outward,grip,gripRequired:true};
      return 'trial';
    },
    takeRegrip(a,b){
      if(!tipGrip||!tracking()||ticket||!tipGrip.outward([a,b]))return false;
      // A completed passage across the real old line takes precedence
      // over an attempted movement of the part through the same pixels.
      if(trace?.canLock&&hitsOpenWound(trace.selection,tipGrip.mark.trace.width)?.id===tipGrip.mark.id)return false;
      attempt=tipGrip;tipGrip=null;handedOff=true;latest=[a,b];
      return true;
    },
    startScore(a,b,isDual,anchor,reach=0){
      if(!tracking()||!initialGrip.target||ticket||trace||carry||handedOff)return false;
      restore();attempt=null;dual=isDual;
      n.holdRenderedOrbit();
      if(!dual)tipGrip=null;
      const start=[a,b],raw=scoreSampler(id,{reach:0});
      const first=raw(start);
      // An inset finger should be allowed to approach a small leaf after
      // the other finger really anchored. Only the witnessed skin can be
      // marked, and beginning too far away still never arms it.
      if(!first?.target&&!first?.air)return false;
      const approach=dual?Math.min(34,Math.max(26,reach*2+10)):7;
      let owner=first?.target?first.owner:!dual?ownerOf(initialGrip.target):null,entered=!!first?.target;
      const local=(xy,_,prev)=>{
        if(!entered&&screenGap(xy,start)>approach)return null;
        const pin=raw(xy,undefined,prev);
        if(pin?.target){
          if(owner&&pin.owner!==owner)return null;
          owner=pin.owner;entered=true;
        }
        return pin;
      };
      local.camera=raw.camera;local.cuts=raw.cuts;
      trace=new SweptScore(start,local,{kind,segmentCuts:raw.cuts,maxSpan:138});
      press=isDual&&first?.target&&first.owner===ownerOf(initialGrip.target)?
        {anchor,start,first,raw}:null;
      return true;
    },
    scoreMiss(reason){
      if(reason==='path')toast('Thử tỉa bằng một động tác ngắn trên mô đang thấy.');
    },
    scoreMove(a,b){
      if(ticket)return true;
      if(!trace||!tracking())return false;
      const tip=[a,b];
      if(screenGap(tip,trace.raw[0])>138)return false;
      const ok=trace.move(tip);
      drawScore(trace.selection?.line);requestDraw(0);
      return ok;
    },
    endScore(normal,endpoint,pullOrigin){
      tipGrip=null;
      if(!trace)return;
      if(!normal){trace.cancel();trace=null;press=null;refreshGrip();drawScore();requestDraw(0);paintTime();return;}
      if(endpoint&&screenGap(endpoint,trace.pointer)<=2&&trace.canLock)trace.move(endpoint);
      if(!dual)latest=pullOrigin??endpoint??trace.pointer;
      let squeeze;
      if(press&&isTissuePress(press.anchor,press.start,pullOrigin,trace.pointer)){
        const pin=press.raw(trace.pointer);
        if(pin?.owner===press.first.owner&&pin?.object===press.first.object)
          squeeze=tissuePressSection({pin,sample:press.raw,camera:press.raw.camera(),rect:cv.getBoundingClientRect(),radius:s.radius});
      }
      const done=finishStroke(squeeze);
      if(!ticket)refreshGrip();
      if(!done)paintTime();
    },
    move(a,b){
      latest=[a,b];
      if(carry){carry.move(a,b);return;}
      if(ticket)return;
      if(trace)return;
      if(attempt){
        if(attempt.outward(latest))requestScore(attempt);
        return;
      }
      if(handedOff||!hit)return;
      previewMove=()=>response&&sceneRay(a+bias[0],b+bias[1])&&!!ray.ray.intersectPlane(plane,world)&&
        response.move(world.sub(hit.point));
      requestDraw(0);
    },
    allowOrbit:()=>!trace&&!carry&&!ticket?.catching,
    scoreTaken:()=>!!ticket?.catching,carrying:()=>!!carry,
    releaseScoreHold(){paintTime();wakeTime();},
    finish(commit,a,b,reason){
      live=false;
      const normal=reason==='drag'||reason==='tap';
      if(carry){carry.finish(normal,a,b);return;}
      // Lift removes the catch witness, not a deliberate heavy/repeated
      // release already authorized. An explicit cancellation still aborts.
      if(!normal&&ticket&&pendingScore===ticket)pendingScore=null;
      if(trace){trace.cancel();trace=null;press=null;drawScore();}
      holdingTissue=false;ui.classList.remove('holding-tissue');restore();
      requestDraw(0);paintTime();wakeTime();
    },
    tap(a,b,twice){
      if(!attempt&&phaseScope()===scope)tap(a,b,twice,true).catch(screenError);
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
    const wound=score?.wound;
    if(wound?.trace.sectionV1)edit.sectionV1=wound.trace.sectionV1;
    const wounded=wound?buildWoundEdit(q,id,{at:edit.at,trace:wound.trace,existing:wound.existing,hits:2,sever:true}):null;
    if(wound&&!wounded)return null;
    const base=wounded?.options??forkWounds(q,edit.at);
    const fork=forkTimeline(base,edit,id);
    if(!fork){
      toast('Chưa ghi được tác động tại trạng thái này. Lịch trước vẫn được giữ.',0);
      return;
    }
    const guard=editGuard(id,tool,r.stats);
    editTool(false);
    const ok=await rebuild(id,fork.options,'edit',true,guard,score&&{score});
    if(ok===null){
      if(wasTool)editTool(true);
      if(!score)toast('Chỗ này chưa tạo được biến đổi. Lịch trước vẫn được giữ.',0);
    }else if(ok===true){
      const lost=fork.discarded+(wounded?.discarded??0);
      const after=lost?' Hoàn tác có thể phục hồi '+lost+' tác động cũ phía sau.':'';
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
  if(!s||busy&&!(observeOnly&&timeRun)||n.flight||holdingPiece||holdingTissue||!sceneRay(x,y))return;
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
    if(!adapter.grabbing())adapter.update(dt);
    n.step(dt);
    if(previewMove){
      const update=previewMove;previewMove=null;
      if(update()){renderer.shadowMap.needsUpdate=true;s.wounds.deform();}
    }
    const falling=s.fragments.active.length>0;
    if(s.fragments.step(fragmentClock.frame(ms,falling))){
      renderer.shadowMap.needsUpdate=true;
      if(!s.fragments.active.length){
        fragmentClock.pause();
        s.refreshPlacementFrame();paintTime();
      }
    }
    const before=performance.now();
    try{renderer.render(s.scene,s.camera);}
    finally{finishProgramHandoff();}
    rec.tick(ms,before-start,performance.now()-before);
    if(!renderer.getContext().isContextLost()){
      drawnScope=phaseScope();drawnPhase=evaluatedPhase;
      refreshInteractionHint();wakeTime();
    }
  }catch(e){finishProgramHandoff();screenError(e);return;}
  if(++counter%18===0){
    if(rec.active)$('perf').querySelector('span').textContent=(rec.fps?rec.fps+' FPS · ':'')+formatTime(rec.clock);
    if(panel.open)readPerformance();
  }
  // No re-rendering still samples while idle. Explicit profiling locks the
  // display loop on; the log records only the contiguous active interval.
  // An interaction may already have scheduled the next frame.
  if(!raf){
    if(rec.active||n.flight||n.auto||s.fragments.active.length||ms<animateUntil||
       (!adapter.grabbing()&&adapter.active?.()))raf=requestAnimationFrame(draw);
    else {lastFrame=null;rec.pause();}
  }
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
  if(!preview){if(!score){haltTime();cancelPlacement();}editTool(false);}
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
      const {woundV1:_,...params}=withoutPlacements(forForm(id,options));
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
      score.failure=score.gripRequired?'Phần đang nắm không thuộc phía có thể tách.':'Vết rạch sâu nhưng mô còn bám.';
      return null;
    }
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const animateEditIndex=reduced?-1:editIndex,hold=match?.held===true;
    const aspect=innerWidth/innerHeight,keepsView=preserve&&!!n?.frameMoved;
    const next=compose(result,id,aspect,{animateEditIndex,fitCamera:!keepsView,
      holdEditIndex:hold?editIndex:-1,holdPieceKey:hold?match.key:undefined,
      placement:piece=>placementAt(q,piece,tick)});
    if(preview&&prior&&realmClock.rate>0)next.fragments.adoptPresentation(prior.fragments);
    const loose=match&&!hold&&next.fragments.records.find(p=>p.key===match.key&&p.editIndex===editIndex);
    if(hold&&next.fragments.held?.key!==match.key||
       match&&!hold&&(!loose||!reduced&&!next.fragments.active.includes(loose))){
      next.dispose();score.failure='Mảnh còn mắc. Thử rạch phần lộ ra.';return null;
    }
    if(match)score.match=match;
    const preserveCut=editIndex>=0&&keepDetachedFraming(prior?.radius,next.radius,next.fragments,editIndex);
    const pose=preserve&&n&&(n.frameMoved||preserveCut)?n.pose():null;
    if(pose&&shaping&&!pose.flight&&next.frameRadius/prior.frameRadius<.3&&
       pose.position.distanceTo(next.frameCenter)>next.frameRadius*5){
      // A large real change still uses the authored default framing.
      if(keepsView)next.frame(aspect);
      pose.center.copy(next.target);pose.position.copy(next.camera.position);
    }
    const after=performance.now();
    workerMs=received-start;profileMs=after-received;
    s=next;r=result;n=new Navigation(s);evaluatedPhase=raw;
    if(!preview)fragmentClock.reset();
    const committed=book.commit(id,q,shaping?'seek':kind);
    if(committed!==undefined)saved=committed;
    if(!preview){
      drawnScope=null;timeFault=false;
      if(wasScope!==phaseScope()){
        realmClock.setRate(1,raw,performance.now());setRange($('realmSpeed'),DEFAULT_RATE_POSITION);
      }
      if(!score)realmClock.hold(raw,performance.now());
    }
    describe();
    // When keeping the actual view, neither scan for a default camera
    // is useful. The restored pose, fixed aspect and clipping are exact.
    if(pose){n.restore(pose);s.camera.updateMatrixWorld();pressed($('turn'),n.auto);}
    else reframe();
    s.setMode(mode,cut);updateWounds(raw);
    if(preview)adapter.refresh();
    renderer.shadowMap.needsUpdate=true;
    retireStage(prior);
    candidate?.settle?.(true);
    candidate=null;
    ui.classList.add('has-scene');
    const {woundV1,...logged}=q;
    rec.log('generate',{id,method:active().method,...logged,wounds:woundV1?.length??0,raw,form:r.profile,requestMs:round(workerMs),composeMs:round(profileMs),volume:r.stats.volume});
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
    else if(n.flight)switchFlight();else if(holdingPiece||holdingTissue||pendingScore){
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
    ['Đã ghi trong lịch',q.edits.length],
    ...(q.woundV1?.length?[['Vết rạch còn mở',s.wounds.resolved.filter(w=>w.open&&w.hasSurface).length],
      ['Sẹo trên mô còn nguyên',s.wounds.resolved.filter(w=>w.scar&&w.hasSurface).length]]:[])
  ]);
  $('saveInfo').textContent=saved?'Mã mẫu và tác động được lưu cục bộ. Quan sát thời gian không ghi đè trạng thái đã lưu.':'Trình duyệt chưa lưu được mẫu. Trạng thái chỉ giữ trong phiên này.';
  const rows=[];
  if(Number.isInteger(v.naturalAt)){
    const note={applied:'Đã xảy ra',pending:'Sắp tới',skipped:'Đích không còn', 'not-scheduled':'Chưa xảy ra'};
    rows.push(['Biến đổi tự nhiên',note[v.naturalState]??'Đang theo dõi']);
  }
  for(const e of q.edits)rows.push([e.at===undefined?'Lịch bản trước':e.at>currentTime()?'Phía trước':'Đã xảy ra',e.organ?'Tỉa mô':operationName(a.id,e.tool)]);
  for(const e of q.woundV1??[])rows.push([e.at>currentTime()?'Phía trước':'Đã xảy ra',e.kind==='sever'?'Tách tại vết rạch':e.kind==='strike'?'Rạch trúng vết cũ':'Vết rạch mới']);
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
    rec.pause();lastFrame=null;fragmentClock.pause();
    if(document.hidden){cancelAnimationFrame(raf);raf=0;finishProgramHandoff();}
    else requestDraw();
    rec.log('visibility',{hidden:document.hidden});
  });
  cv.addEventListener('webglcontextlost',e=>{
    e.preventDefault();finishProgramHandoff();haltTime();cancelPlacement();toast('Ngữ cảnh 3D bị ngắt. Đang chờ khôi phục…',0);
  });
  cv.addEventListener('webglcontextrestored',()=>{
    timeFault=false;$('message').hidden=true;renderer.shadowMap.needsUpdate=true;paintTime();requestDraw();wakeTime();
  });
  adapter=attachInput(cv,{
    navigation:()=>n,onTap:tap,onShortcut:shortcut,onGrab:grabFragment,onTissue:touchTissue,
    canScore:()=>living(book.id),onMouseEdge:(x,y,kind)=>touchLiving(x,y,kind,3.2),
    onInteraction:()=>{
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

