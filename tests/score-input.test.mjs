import test from 'node:test';
import assert from 'node:assert/strict';
import {attachInput} from '../web/input.js';

function fixture({enabled=true,tissue=()=>true,loose=false,validMove=()=>true,findPull,canPull}={}){
  const seen=[],captured=new Set();
  globalThis.window=new EventTarget();
  globalThis.document=Object.assign(new EventTarget(),{querySelector:()=>null,querySelectorAll:()=>[]});
  const canvas=Object.assign(new EventTarget(),{clientHeight:700,
    setPointerCapture:id=>captured.add(id),hasPointerCapture:id=>captured.has(id),releasePointerCapture:id=>captured.delete(id)});
  const nav={zoom:()=>seen.push('zoom'),pan(){},rotate:(...d)=>seen.push(['orbit',...d]),stop(){}};
  const hold={
    allowOrbit:()=>true,move:(x,y)=>seen.push(['move',x,y]),finish:(ok,x,y,reason)=>seen.push(['finish',ok,x,y,reason]),
    startScore:(x,y,dual,anchor)=>{seen.push(['start',x,y,dual,anchor]);return true;},
    scoreMove:(x,y)=>{seen.push(['sample',x,y]);return validMove(x,y);},
    endScore:(...a)=>seen.push(['end',...a]),tap:()=>seen.push('tissueTap'),
    regripScore:findPull,takeRegrip:canPull
  };
  attachInput(canvas,{navigation:()=>nav,canScore:()=>enabled,onInteraction(){},onShortcut(){},
    onTissue:(x,y,kind,reach)=>tissue(x,y,kind,reach)?hold:null,onGrab:()=>loose?{move:hold.move,finish:hold.finish}:null,
    onTap:()=>seen.push('probe')});
  const p=(type,{x=100,y=300,id=1,kind='touch',shift=false,button=0,at=100,width=1,height=1}={})=>{
    const e=new Event(type,{cancelable:true});Object.defineProperty(e,'timeStamp',{value:at});
    Object.assign(e,{pointerId:id,pointerType:kind,clientX:x,clientY:y,shiftKey:shift,button,width,height});canvas.dispatchEvent(e);
  };
  const shift=()=>{
    const e=new Event('keyup');Object.assign(e,{code:'ShiftLeft',key:'Shift',shiftKey:false});window.dispatchEvent(e);
  };
  const commands=()=>seen.filter(q=>Array.isArray(q)&&['start','sample','end'].includes(q[0]));
  return {p,shift,seen,captured,commands};
}

test('established real contact scores only with B and ends at its actual lift',()=>{
  const a=fixture();
  a.p('pointerdown');
  a.p('pointerdown',{id:2,x:125,at:220});
  a.p('pointermove',{id:2,x:141,at:260});
  assert.deepEqual(a.commands(),[['start',125,300,true,[100,300]],['sample',141,300]]);
  a.p('pointerup',{id:2,x:141,at:280});
  assert.deepEqual(a.commands().at(-1),['end',true,[141,300],[100,300]]);
  assert.deepEqual([...a.captured],[1]);
  a.p('pointermove',{x:106,y:296,at:320});
  assert.deepEqual(a.seen.at(-1),['orbit',6/700,-4/700]);
});
test('short opposing press retains the two actual coordinates through release',()=>{
  const a=fixture();
  a.p('pointerdown');
  a.p('pointerdown',{id:2,x:112,at:250});
  a.p('pointermove',{id:2,x:108,at:280});
  a.p('pointerup',{id:2,x:108,at:300});
  assert.deepEqual(a.commands(),[['start',112,300,true,[100,300]],['sample',108,300],
    ['end',true,[108,300],[100,300]]]);
  assert(!a.seen.includes('zoom'));
});
test('near-co-down contacts on real tissue may pinch only on actual opposing motion',()=>{
  const a=fixture();
  a.p('pointerdown');
  a.p('pointerdown',{id:2,x:165,at:110});
  a.p('pointermove',{id:2,x:185,at:125});
  assert(!a.seen.includes('zoom'));
  a.p('pointermove',{x:80,at:147});
  assert(a.seen.includes('zoom'));assert.deepEqual(a.commands(),[]);
  a.p('pointerup',{id:2,x:185,at:165});
  a.p('pointermove',{x:85,at:180});
  assert.deepEqual(a.seen.at(-1),['orbit',5/700,0]);
});
test('a near-co-down one-sided drag never becomes tỉa, even on lift',()=>{
  const a=fixture();
  a.p('pointerdown');
  a.p('pointerdown',{id:2,x:114,at:115});
  a.p('pointermove',{id:2,x:135,y:326,at:181});
  a.p('pointerup',{id:2,x:135,y:326,at:205});
  assert.deepEqual(a.commands(),[]);assert(!a.seen.includes('zoom'));
  a.p('pointermove',{x:106,at:236});
  assert.deepEqual(a.seen.at(-1),['orbit',6/700,0]);
});
test('late contact in air or during an orbit never becomes a material grip',()=>{
  for(const tissue of [()=>false,()=>true]){
    const a=fixture({tissue});
    a.p('pointerdown');
    a.p('pointermove',{x:108,at:190});
    a.p('pointerdown',{id:2,x:150,at:250});
    a.p('pointermove',{id:2,x:180,at:280});
    a.p('pointerup',{id:2,x:180,at:310});
    a.p('pointermove',{x:114,at:340});
    assert.deepEqual(a.commands(),[]);assert(!a.seen.includes('zoom'));
    assert.deepEqual(a.seen.at(-1),['orbit',6/700,0]);
  }
});
test('a lone blank or disabled biological anchor cannot author an action',()=>{
  for(const options of [{tissue:(x)=>x>120},{enabled:false}]){
    const a=fixture(options);
    a.p('pointerdown');
    a.p('pointerdown',{id:2,x:130,at:230});
    a.p('pointermove',{id:2,x:162,at:255});
    a.p('pointerup',{id:2,x:162,at:270});
    assert.deepEqual(a.commands(),[]);
  }
});
test('Bích Tuyền-style contact still flexes and orbits, but the second finger never scores',()=>{
  const a=fixture({enabled:false});
  a.p('pointerdown');
  a.p('pointermove',{x:110,at:206});
  a.p('pointerdown',{id:2,x:139,at:275});
  a.p('pointermove',{id:2,x:161,at:305});
  a.p('pointerup',{id:2,x:161,at:325});
  assert(a.seen.some(c=>c[0]==='move'));
  assert(a.seen.some(c=>c[0]==='orbit'));
  assert.deepEqual(a.commands(),[]);
});
test('anchor lift or pointer cancellation aborts an uncommitted cut, without a tap through',()=>{
  for(const id of [1,2]){
    const a=fixture();
    a.p('pointerdown');a.p('pointerdown',{id:2,x:124,at:220});
    a.p('pointermove',{id:2,x:151,at:270});
    a.p(id===1?'pointerup':'pointercancel',{id,x:id===1?100:151,at:290});
    assert.equal(a.commands().at(-1)[1],false);
    assert(!a.seen.includes('tissueTap')&&!a.seen.includes('probe'));
  }
});
test('release far from last observed material or a rejected path cannot commit',()=>{
  for(const validMove of [()=>true,()=>false]){
    const a=fixture({validMove});
    a.p('pointerdown');a.p('pointerdown',{id:2,x:124,at:220});
    a.p('pointermove',{id:2,x:137,at:255});
    a.p('pointerup',{id:2,x:163,at:275});
    assert.deepEqual(a.commands().filter(q=>q[0]==='end').map(q=>q[1]),[false]);
  }
});
test('Shift+left mouse on tissue ends at Shift release, no initial hit means no edit',()=>{
  for(const onTissue of [true,false]){
    const a=fixture({tissue:()=>onTissue}),kind='mouse';
    a.p('pointerdown',{kind,shift:true});
    a.p('pointermove',{kind,shift:true,x:112,at:140});
    a.shift();
    assert.deepEqual(a.commands(),onTissue?
      [['start',100,300,false,undefined],['sample',112,300],['end',true,undefined,undefined]]:[]);
  }
});
test('normal mouse/touch drag does not author tỉa; a held loose part does not orbit',()=>{
  for(const loose of [true,false]){
    const a=fixture({loose});
    a.p('pointerdown',{kind:'mouse'});
    a.p('pointermove',{kind:'mouse',x:111,at:150});
    a.p('pointerup',{kind:'mouse',x:111,at:170});
    assert.deepEqual(a.commands(),[]);
    assert(a.seen.some(q=>q[0]==='move'));
    assert.equal(a.seen.some(q=>q[0]==='orbit'),!loose);
  }
});
test('a deliberate outward pull can switch the active grip without committing a new stroke',()=>{
  const a=fixture({findPull:()=> 'trial',canPull:()=>true});
  a.p('pointerdown');a.p('pointerdown',{id:2,x:131,at:220});
  a.p('pointermove',{id:2,x:143,at:250});
  assert.deepEqual(a.commands().at(-1),['end',false,undefined,undefined]);
  assert.deepEqual([...a.captured],[1,2]);
  a.p('pointerup',{id:2,x:143,at:265});
  a.p('pointermove',{x:105,at:285});
  assert.deepEqual(a.seen.at(-1),['orbit',5/700,0]);
});

test('a physical finger footprint is bounded; mouse receives no tissue generosity',()=>{
  const seen=[],a=fixture({tissue:(_x,_y,kind,reach)=>{seen.push([kind,reach]);return false;}});
  a.p('pointerdown',{id:1,kind:'touch',width:20,height:19});
  a.p('pointerup',{id:1,kind:'touch'});
  a.p('pointerdown',{id:1,kind:'touch',width:50,height:60,at:500});
  a.p('pointerup',{id:1,kind:'touch',at:550});
  a.p('pointerdown',{id:1,kind:'mouse',width:50,height:60,at:900});
  assert.deepEqual(seen,[['touch',20*.46],['touch',13],['mouse',0]]);
});
test('a slight thumb roll and a 64 ms stagger are distinct from moving the camera',()=>{
  const a=fixture();
  a.p('pointerdown',{at:100,width:20,height:20});
  a.p('pointermove',{x:104,y:302,at:133,width:20,height:20});
  assert(!a.seen.some(c=>c[0]==='orbit'));
  a.p('pointerdown',{id:2,x:128,y:316,at:164,width:20,height:20});
  a.p('pointermove',{id:2,x:131,y:340,at:195});
  a.p('pointerup',{id:2,x:132,y:340,at:235});
  assert.deepEqual(a.commands(),[['start',128,316,true,[104,302]],['sample',131,340],
    ['end',true,[132,340],[104,302]]]);
});
test('a small native release roll keeps the last witnessed motion, not a synthetic final sample',()=>{
  const a=fixture();
  a.p('pointerdown',{at:100});
  a.p('pointerdown',{id:2,x:125,y:310,at:230,width:20,height:20});
  a.p('pointermove',{id:2,x:125,y:342,at:280});
  a.p('pointerup',{id:2,x:128,y:346,at:300});
  assert.deepEqual(a.commands(),[['start',125,310,true,[100,300]],['sample',125,342],
    ['end',true,[128,346],[100,300]]]);
});
