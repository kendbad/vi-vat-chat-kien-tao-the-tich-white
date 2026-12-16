import {Vector2,Vector3,Raycaster,Plane} from './vendor/three.module.js';
import {catalogue,modes,find,living,pick,lengthLabel,volumeLabel} from './catalog.js';
import {Engine} from './engine.js';
import {Archive,initial,forForm} from './archive.js';
import {loadAdultFrame} from './adult-frame.js';
import {beginTissueTouch} from './tissue-touch.js';
import {createCutGuide,CutTrace} from './cut-guide.js';
import {tissueTarget,sameTissueTarget} from './tissue-target.js';
import {denseOrganAtHit} from './dense-target.js';
import {hitEdit,editGuard,forkTimeline,agePhase,validPhase,firstPhase} from './edits.js';
import {phaseName,operationName,clockExtent} from './phases.js';
import {RealmClock,rateFromPosition,DEFAULT_RATE_POSITION} from './realm-clock.js';
import {Navigation} from './navigation.js';
import {attachInput} from './input.js';
import {createRenderer,compose} from './studio.js';
import {fragmentOptions,keepDetachedFraming} from './fragments.js';
import {placementAt,withoutPlacements} from './placements.js';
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
const oldEditHint='Lịch cũ chỉ xem hoặc hoàn tác. Chọn Biến thể mới để tỉa.';
const pressed=(element,on)=>element.setAttribute('aria-pressed',String(!!on));
const active=()=>find(book.id);
const touchableStudy=()=>living(book.id)||book.id==='dense';
const action=(id,fn)=>$(id).addEventListener('click',fn);
const dimensions=()=>s.box.getSize(new Vector3());
const resize=()=>{
  if(!renderer)return;
  adapter?.cancelGrab();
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
  return !!s&&!document.hidden&&!busy&&!timeLocks&&!timeFault&&!s.fragments.active.length&&!n.flight&&!editing&&!holdingPiece&&!holdingTissue&&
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
  $('realmStatus').textContent=timeFault?'Chưa đổi được hình':editing||holdingPiece||holdingTissue?'Giữ hình để thao tác':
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
function afterTimeStops(next){
  if(holdingTissue)cancelPlacement();
  const draining=timeRun;
  timeLocks++;haltTime();
  return Promise.resolve(draining).then(next).catch(screenError).finally(()=>{
    timeLocks--;paintTime();wakeTime();
  });
}
async function lockToWholeShape(){
  if(!s||busy||realmClock.rate<0)return false;
  const displayed=currentTime();
  return Number.isInteger(displayed)||
    await rebuild(book.id,{...book.view,growth:Math.floor(displayed)/100},'inspect',true)===true;
}
function installClock(){
  const slider=$('realmSpeed');
  const change=()=>{
    const rate=Math.round(100*rateFromPosition(Number(slider.value)))/100;
    if(rate===realmClock.rate)return;
    haltTime();timeFault=false;
    if(holdingPiece||holdingTissue)cancelPlacement();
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
  haltTime();console.error(e);
  $('busy').hidden=true;
  $('error').querySelector('p').textContent=e.message||String(e);
  $('error').hidden=false;
}
function modeTo(next,silent=false){
  if(!s||busy||!modes.some(o=>o.id===next))return;
  if(holdingPiece||holdingTissue)cancelPlacement();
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
  const hint=$('hint');
  const text=holdingTissue?($('cutGuide').hidden?
    'Giữ mô để quan sát':'Giữ đúng mô · Vuốt qua hai đầu vạch để tỉa'):
    canGrabFragment()?'Giữ và kéo mảnh đã rơi để dời.':
    touchableStudy()&&['beauty','clay'].includes(mode)?'Chạm mô để giữ · Kéo nền trống để xoay':
    matchMedia('(pointer: coarse)').matches?
    'Kéo để xoay · Chụm để thu phóng · Chạm để đo':'Kéo để xoay · Cuộn để thu phóng · Chạm để đo';
  if(hint.textContent!==text)hint.textContent=text;
}
function cancelPlacement(){adapter?.cancelGrab();}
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
  haltTime();holdingPiece=true;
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
function viewMeshHit(root){
  if(!root?.visible)return null;
  return ray.intersectObject(root,true).find(q=>{
    for(let at=q.object;at;at=at.parent)if(!at.visible)return false;
    return true;
  })??null;
}
function organicHit(x,y){
  if(!sceneRay(x,y))return null;
  const tissue=viewMeshHit(s.model);
  if(!tissue)return null;
  const loose=viewMeshHit(s.fragments.layer);
  return loose&&loose.distance<=tissue.distance?null:tissue;
}
function touchHandle(hit){
  const material=s.inspection.layers.find(o=>o.mesh===hit?.object)?.original;
  return beginTissueTouch(book.id,hit,{originalMaterial:material});
}
function citedGuide(x,y,hit,response,kind){
  const bounds=cv.getBoundingClientRect(),camera=s.camera,P=hit.object.geometry.attributes.position;
  const uv=[],world=new Vector3();
  for(const i of [hit.face.a,hit.face.b,hit.face.c]){
    world.fromBufferAttribute(P,i).applyMatrix4(hit.object.matrixWorld).project(camera);
    if(Number.isFinite(world.x)&&Number.isFinite(world.y))
      uv.push([world.x*bounds.width*.5,-world.y*bounds.height*.5]);
  }
  let longest=0,dir=[.97,-.245];
  for(let i=0;i<uv.length;i++)for(let j=0;j<i;j++){
    const dx=uv[i][0]-uv[j][0],dy=uv[i][1]-uv[j][1],d=dx*dx+dy*dy;
    if(d>longest){longest=d;dir=[-dy,dx];}
  }
  const distance=Math.max(.00001,camera.position.distanceTo(hit.point));
  const pixels=response.reach*bounds.height/(2*distance*Math.tan(camera.fov*Math.PI/360));
  const half=Math.max(19,Math.min(45,pixels*.28||26)),band=kind==='touch'?9:6;
  for(const direction of [dir,[1,0],[0,1]]){
    const q=createCutGuide({center:[x,y],direction,half,band});
    if(q&&[q.a,q.b].every(([px,py])=>px>bounds.left+9&&px<bounds.left+bounds.width-9&&
       py>bounds.top+9&&py<bounds.top+bounds.height-9))
      return q;
  }
  return null;
}
function drawGuide(guide,trace){
  const overlay=$('cutGuide');
  overlay.hidden=!guide;
  if(!guide)return;
  const {a,b}=guide;
  const line=overlay.querySelector('line');
  line.setAttribute('x1',a[0]);line.setAttribute('y1',a[1]);
  line.setAttribute('x2',b[0]);line.setAttribute('y2',b[1]);
  for(const [i,c] of [...overlay.querySelectorAll('circle')].entries()){
    c.setAttribute('cx',i?b[0]:a[0]);c.setAttribute('cy',i?b[1]:a[1]);
  }
  overlay.classList.toggle('ready',trace?.ready===true);
  overlay.classList.toggle('tracing',!!trace?.side);
}
function touchTissue(x,y,kind){
  if(!s||!n||!touchableStudy()||(busy&&!timeRun)||document.hidden||n.flight||
     panel.open||drawnScope!==phaseScope()||drawnPhase!==evaluatedPhase||
     !['beauty','clay'].includes(mode))return null;
  const hit=organicHit(x,y),response=touchHandle(hit);
  if(!response)return null;
  const source=s,scope=phaseScope(),id=book.id,displayed=currentTime();
  const original=tissueTarget(id,hit,response,source.radius);
  const guide=original&&book.canPrune&&realmClock.rate>=0&&!s.fragments.active.length?
    citedGuide(x,y,hit,response,kind):null;
  const trace=guide?new CutTrace(guide):null;
  const plane=new Plane().setFromNormalAndCoplanarPoint(s.camera.getWorldDirection(new Vector3()),hit.point);
  const world=new Vector3();
  haltTime();holdingTissue=true;
  n.auto=false;n.goal.copy(n.center);n.desired=n.sph.radius;n.frameMoved=true;pressed($('turn'),false);
  ui.classList.add('holding-tissue');
  dismissProbe();$('message').hidden=true;
  drawGuide(guide,trace);paintTime();
  return {
    move(a,b){
      trace?.feed([a,b]);if(guide)drawGuide(guide,trace);
      previewMove=()=>s===source&&sceneRay(a,b)&&!!ray.ray.intersectPlane(plane,world)&&
        response.move(world.sub(hit.point));
      requestDraw(0);
    },
    finish(commit,a,b){
      previewMove=null;holdingTissue=false;
      ui.classList.remove('holding-tissue');drawGuide(null);
      if(response.restore())renderer.shadowMap.needsUpdate=true;
      requestDraw(0);
      const selected=commit&&trace?.finish([a,b])&&s===source&&book.canPrune&&realmClock.rate>=0;
      trace?.cancel();
      if(selected){
        afterTimeStops(async()=>{
          if(phaseScope()!==scope||currentTime()!==displayed||document.hidden||
             !book.canPrune||realmClock.rate<0||s.fragments.active.length)return;
          if(!await lockToWholeShape())return;
          const exact=organicHit(x,y),verified=touchHandle(exact);
          const canonical=tissueTarget(id,exact,verified,s.radius);
          verified?.restore();
          if(!sameTissueTarget(original,canonical)){
            toast('Mô đã đổi vị trí. Chạm lại đúng phần cần tỉa.');
            return;
          }
          await applySurfaceEdit(exact,false,canonical.organ);
        });
      }else{paintTime();wakeTime();}
    },
    tap(a,b,twice){
      afterTimeStops(()=>phaseScope()===scope?tap(a,b,twice,true):undefined);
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
  const help=id==='dense'?'Chạm phần đá để đục; giữ mô sống để tỉa theo vạch.':
    'Chạm điểm trên mẫu để lấy đi vật chất.';
  toast(help+(future?' Thay đổi mới sẽ thay '+future+' tác động đã ghi sau trạng thái này.':''),0);
}
async function applySurfaceEdit(hit,wasTool=false,organ=null){
    if(realmClock.rate<0||!Number.isInteger(currentTime()))return;
    if(!book.canPrune){editTool();toast(oldEditHint);return;}
    const id=book.id,q=book.view,tool='surface';
    const edit=hitEdit(id,tool,hit,s.radius,q.growth);
    if(!edit||organ&&(id!=='dense'||denseOrganAtHit(hit)!==organ)){
      toast('Chọn đúng mô trên bề mặt mẫu.',0);return;
    }
    if(organ)edit.organ=organ;
    const fork=forkTimeline(q,edit,id);
    if(!fork){
      toast('Chưa ghi được tác động tại trạng thái này. Lịch trước vẫn được giữ.',0);
      return;
    }
    const guard=editGuard(id,tool,r.stats);
    editTool(false);
    const ok=await rebuild(id,fork.options,'edit',true,guard);
    if(ok===null){
      if(wasTool)editTool(true);
      toast('Chỗ này chưa tạo được biến đổi. Lịch trước vẫn được giữ.',0);
    }else if(ok){
      const after=fork.discarded?' Hoàn tác có thể phục hồi '+fork.discarded+' tác động cũ phía sau.':'';
      const detached=s.fragments.records.filter(p=>p.editIndex===fork.options.edits.length-1).length;
      const omitted=r.stats.detachedOmitted??0;
      const fell=detached?(id==='dense'&&!organ?
        ' Hiện '+detached+' mảnh thực vật ở lần này (tối đa 1 mỗi tác động).':
        ' Đã tách '+detached+' mảnh thực vật.'):'';
      const older=omitted?(id==='plant'?
        ' Một số mảnh cũ không cùng hiện; lịch tỉa được giữ.':
        ' '+omitted+' mảnh khác không dựng trong trạng thái đang xem.'):'';
      toast((saved?'Đã ghi tác động.':'Đã thực hiện tác động; trình duyệt chưa lưu, chỉ giữ trong phiên này.')+
        fell+older+after,after||older||!saved?5300:3200);
    }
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
  const obsolete=()=>key!==loadingKey||preview&&(ticket.epoch!==clockEpoch||ticket.scope!==phaseScope()||document.hidden);
  let candidate;
  busy=true;
  if(!preview){haltTime();cancelPlacement();editTool(false);}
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
    const animateEditIndex=matchMedia('(prefers-reduced-motion: reduce)').matches?-1:editIndex;
    const next=compose(result,id,innerWidth/innerHeight,{animateEditIndex,
      placement:piece=>placementAt(q,piece,tick)});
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
  dismissProbe();adapter.clear();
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
    else if(n.flight)switchFlight();else if(holdingPiece||holdingTissue)cancelPlacement();else editTool(false);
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
  action('zoomIn',()=>{dismissProbe();n?.zoom(.69);requestDraw(950);});
  action('zoomOut',()=>{dismissProbe();n?.zoom(1/.69);requestDraw(950);});
  action('turn',()=>{
    if(!n)return;
    dismissProbe();n.auto=!n.auto;n.frameMoved=true;pressed($('turn'),n.auto);requestDraw();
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

