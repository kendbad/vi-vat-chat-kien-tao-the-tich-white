import test from 'node:test';
import assert from 'node:assert/strict';
import {attachInput} from '../web/input.js';

function fixture({loose=false,secondary=true,enabled=true,tissue=true,blank=()=>true,orbitable=false,validMove=()=>true,regripScore,takeRegrip,watchHold=false,watchTap=false}={}){
  const calls=[],capture=new Set(),pans=[],turns=[];
  globalThis.window=new EventTarget();
  globalThis.document=Object.assign(new EventTarget(),{querySelector:()=>null,querySelectorAll:()=>[]});
  const canvas=Object.assign(new EventTarget(),{clientHeight:852,
    setPointerCapture:id=>capture.add(id),hasPointerCapture:id=>capture.has(id),
    releasePointerCapture:id=>capture.delete(id)});
  let taken=false,carrying=false;
  const nav={zoom:()=>calls.push('pinch'),pan:(...p)=>pans.push(p),rotate:(...d)=>{calls.push('orbit');turns.push(d);},stop(){}};
  const handles={
    allowOrbit:()=>orbitable,
    move:(x,y)=>calls.push(['move',x,y]),
    finish:(ok,x,y,why,held)=>{calls.push(['finish',ok,x,y,why]);if(watchHold)calls.push(['held',held]);},
    startScore:(x,y,dual)=>{calls.push(['score',x,y,dual]);return !dual||secondary;},
    scoreMove:(x,y)=>{calls.push(['trace',x,y]);return validMove(x,y);},
    endScore:normal=>calls.push(['end',normal]),
    releaseScoreHold:watchHold?(normal=>calls.push(['released',normal])):undefined,
    regripScore:(x,y)=>regripScore?.(x,y),
    takeRegrip:(x,y)=>takeRegrip?.(x,y),
    scoreTaken:()=>taken,carrying:()=>carrying
  };
  const adapter=attachInput(canvas,{navigation:()=>nav,canScore:()=>enabled,isBlankAt:blank,onInteraction(){},
    onBlankAnchor:(x,y)=>{calls.push(['anchor',x,y]);return handles;},
    onOrbitAnchor:(x,y)=>{calls.push(['camera-anchor',x,y]);return handles;},
    onTissue:()=>tissue?handles:null,onGrab:()=>loose?{move:handles.move,finish:handles.finish}:null,
    onTap(){if(watchTap)calls.push('tap');},onShortcut(){}});
  function pointer(type,{x=140,y=400,id=1,kind='mouse',shift=false,button=0,at=100}={}){
    const e=new Event(type,{cancelable:true});
    Object.defineProperties(e,{timeStamp:{value:at}});
    Object.assign(e,{pointerId:id,pointerType:kind,clientX:x,clientY:y,shiftKey:shift,button});
    canvas.dispatchEvent(e);return e;
  }
  function key(code,shiftKey=false){
    const e=new Event('keyup');
    Object.assign(e,{code,key:code.startsWith('Shift')?'Shift':'x',shiftKey});
    window.dispatchEvent(e);
  }
  return {pointer,key,calls,pans,turns,adapter,capture,commit(){taken=carrying=true;}};
}

test('only Shift+primary arms mouse scoring, Shift release alone only requests a lock',()=>{
  const a=fixture();
  a.pointer('pointerdown');
  a.pointer('pointermove',{x:149});
  a.pointer('pointerup',{x:149});
  assert.deepEqual(a.calls,[['move',149,400],['finish',true,149,400,'drag']]);
  a.calls.length=0;
  a.pointer('pointerdown',{shift:true});
  a.pointer('pointermove',{x:144,shift:true});
  a.pointer('pointermove',{x:149,shift:true});
  a.key('ShiftLeft');
  a.pointer('pointermove',{x:155});
  a.pointer('pointerup',{x:155});
  assert.deepEqual(a.calls,[['score',140,400,false],['trace',144,400],['trace',149,400],
    ['end',true],['move',155,400],['finish',true,155,400,'drag']]);
});

test('after an accepted mouse cut the same held primary moves without Shift; right does not score',()=>{
  const a=fixture();
  a.pointer('pointerdown',{shift:true});
  a.pointer('pointermove',{x:148,shift:true});
  a.key('ShiftRight');
  a.pointer('pointermove',{x:157});a.commit();a.pointer('pointerup',{x:158});
  assert.deepEqual(a.calls,[['score',140,400,false],['trace',148,400],['end',true],
    ['move',157,400],['finish',true,158,400,'drag']]);
  a.calls.length=0;
  a.pointer('pointerdown',{button:2,shift:true});a.pointer('pointerup',{button:2,shift:true});
  assert.deepEqual(a.calls,[]);
});

test('an established phone anchor remains captured when the valid cutting finger releases',()=>{
  const a=fixture(),kind='touch';
  a.pointer('pointerdown',{kind,at:100});
  a.pointer('pointerdown',{kind,id:2,x:254,y:542,at:295});
  a.pointer('pointermove',{kind,id:2,x:263,y:542,at:312});
  a.pointer('pointerup',{kind,id:2,x:263,y:542,at:750});
  assert.deepEqual([...a.capture],[1]);
  a.pointer('pointermove',{kind,x:162,y:422,at:790});a.commit();
  a.pointer('pointerup',{kind,x:162,y:422,at:850});
  assert.deepEqual(a.calls,[['score',254,542,true],['trace',263,542],
    ['end',true],['move',162,422],['finish',true,162,422,'drag']]);
});

test('the immediate or already-flexed attached grip reserves the second touch for a real score',()=>{
  for(const flexed of [false,true]){
    const a=fixture(),kind='touch';
    a.pointer('pointerdown',{kind,at:100});
    if(flexed)a.pointer('pointermove',{kind,x:150,at:104});
    a.pointer('pointerdown',{kind,id:2,x:255,at:110});
    a.pointer('pointermove',{kind,id:2,x:260,y:405,at:128});
    a.pointer('pointermove',{kind,x:161,at:136});
    a.pointer('pointermove',{kind,id:2,x:266,at:144});
    a.pointer('pointerup',{kind,id:2,x:266,at:150});
    assert.deepEqual([...a.capture],[1]);
    assert.deepEqual(a.calls.filter(c=>Array.isArray(c)&&['score','trace','end'].includes(c[0])),
      [['score',255,400,true],['trace',260,405],['trace',266,400],['end',true]]);
    assert(!a.calls.includes('pinch')&&!a.calls.includes('orbit'));
    assert(!a.calls.some(c=>c[0]==='finish'));
    a.pointer('pointerup',{kind,x:161,at:172});
  }
});

test('wrong initial second hits and a broken score stay with the attached grip, never camera',()=>{
  for(const secondary of [false,true]){
    const a=fixture({secondary,validMove:x=>x<270}),kind='touch';
    a.pointer('pointerdown',{kind,at:100});
    a.pointer('pointerdown',{kind,id:2,x:255,at:260});
    a.pointer('pointermove',{kind,id:2,x:266,at:278});
    a.pointer('pointermove',{kind,id:2,x:280,at:290});
    a.pointer('pointerup',{kind,id:2,x:280,at:320});
    assert.deepEqual([...a.capture],[1]);
    assert(!a.calls.includes('pinch')&&!a.calls.includes('orbit'));
    assert(!a.calls.some(c=>c[0]==='end'&&c[1]===true));
    a.pointer('pointerdown',{kind,id:3,x:255,at:340});
    assert(a.capture.has(3),'one retry with the existing real grip');
    a.pointer('pointercancel',{kind,id:3,x:255,at:360});
    a.pointer('pointerup',{kind,at:380});
  }
});

test('two generic touch starts can pinch even when the old blank classifier would reject them',()=>{
  const a=fixture({tissue:false,blank:()=>false}),kind='touch';
  a.pointer('pointerdown',{kind,x:110,id:1});
  a.pointer('pointerdown',{kind,x:220,id:2});
  assert(!a.calls.includes('pinch'),'contact alone is not zoom');
  a.pointer('pointermove',{kind,x:230,id:2});
  assert(!a.calls.includes('pinch'),'a single moving finger is insufficient');
  a.pointer('pointermove',{kind,x:101,id:1});
  assert.equal(a.calls.filter(x=>x==='pinch').length,1);
  a.pointer('pointermove',{kind,x:99,id:1});
  assert.equal(a.calls.filter(x=>x==='pinch').length,2);
  assert(!a.calls.includes('orbit'));
  a.pointer('pointerup',{kind,x:230,id:2});
  a.pointer('pointerup',{kind,x:101,id:1});
});

test('nearly simultaneous contacts on attached material pinch on genuine opposite radial motion, never score',()=>{
  for(const spread of [true,false]){
    const a=fixture({blank:()=>false}),kind='touch',sign=spread?1:-1;
    a.pointer('pointerdown',{kind,id:1,x:120,at:100});
    a.pointer('pointerdown',{kind,id:2,x:181,at:116});
    assert.deepEqual(a.calls,[]);
    a.pointer('pointermove',{kind,id:2,x:181+sign*5,at:123});
    assert(!a.calls.includes('pinch'));
    a.pointer('pointermove',{kind,id:1,x:120-sign*5,at:126});
    assert(a.calls.includes('pinch'));
    assert(!a.calls.some(c=>c[0]==='score'||c[0]==='trace'));
    assert.deepEqual([...a.capture],[1,2]);
  }
});

test('near co-down with a stationary first grip replays actual lateral scoring including a sparse event',()=>{
  const a=fixture(),kind='touch';
  a.pointer('pointerdown',{kind,id:1,x:120,at:100});
  a.pointer('pointerdown',{kind,id:2,x:181,at:110});
  assert.deepEqual(a.calls,[]);
  a.pointer('pointermove',{kind,id:2,x:181,y:412,at:133});
  assert.deepEqual(a.calls,[['score',181,400,true],['trace',181,412]]);
  assert(!a.calls.includes('pinch'));
});

test('a first grip established before the second never becomes a pinch even with opposite motion',()=>{
  const a=fixture({secondary:false}),kind='touch';
  a.pointer('pointerdown',{kind,id:1,x:120,at:100});
  a.pointer('pointerdown',{kind,id:2,x:181,at:180});
  a.pointer('pointermove',{kind,id:2,x:190,at:190});
  a.pointer('pointermove',{kind,id:1,x:110,at:194});
  assert(a.calls.some(c=>c[0]==='score'));assert(!a.calls.includes('pinch'));
});

test('loose-piece priority is unaffected by Shift or a further finger',()=>{
  const a=fixture({loose:true});a.pointer('pointerdown',{shift:true});
  a.pointer('pointermove',{x:153,shift:true});
  a.pointer('pointerdown',{id:2,kind:'touch'});
  a.pointer('pointerup',{x:153});
  assert.deepEqual(a.calls,[['move',153,400],['finish',true,153,400,'drag']]);
});

test('secondary pointercancel is not a clear second-finger release, and never triggers a score lock',()=>{
  const a=fixture(),kind='touch';
  a.pointer('pointerdown',{kind,at:100});
  a.pointer('pointerdown',{kind,id:2,x:254,y:542,at:295});
  a.pointer('pointermove',{kind,id:2,x:263,y:542,at:312});
  a.pointer('pointercancel',{kind,id:2,x:263,y:542,at:320});
  a.pointer('pointerup',{kind,x:140,y:400,at:350});
  assert.deepEqual(a.calls,[['score',254,542,true],['trace',263,542],['end',false],
    ['finish',true,140,400,'drag']]);
  assert.equal(a.capture.size,0);
});

test('normal all-up can lock a valid score for a new grip; capture loss cannot lock it',()=>{
  const a=fixture();a.pointer('pointerdown',{shift:true});
  a.pointer('pointermove',{x:145,shift:true});a.pointer('pointermove',{x:151,shift:true});
  a.pointer('pointerup',{x:151,shift:true});
  assert.deepEqual(a.calls.at(-2),['end',true]);
  assert.deepEqual(a.calls.at(-1),['finish',true,151,400,'drag']);
  a.calls.length=0;
  a.pointer('pointerdown',{shift:true});
  a.pointer('pointermove',{x:151,shift:true});
  a.pointer('lostpointercapture',{x:151,shift:true});
  assert(!a.calls.some(c=>Array.isArray(c)&&c[0]==='end'&&c[1]===true));
  assert.equal(a.capture.size,0);
});

test('an unobserved jump on normal pointerup must not lock a previously eligible mark',()=>{
  const a=fixture();a.pointer('pointerdown',{shift:true});
  a.pointer('pointermove',{x:145,shift:true});a.pointer('pointermove',{x:151,shift:true});
  a.pointer('pointerup',{x:178,shift:true});
  assert.deepEqual(a.calls.at(-2),['end',false]);
});

test('the first packet exposing a released Shift locks the line but cannot also pull',()=>{
  const a=fixture();a.pointer('pointerdown',{shift:true});
  a.pointer('pointermove',{x:145,shift:true});a.pointer('pointermove',{x:151,shift:true});
  a.pointer('pointermove',{x:174}); // Browser did not deliver Shift keyup yet.
  assert.deepEqual(a.calls.at(-1),['end',true]);
  assert(!a.calls.some(c=>Array.isArray(c)&&c[0]==='move'));
  a.key('ShiftLeft');a.pointer('pointermove',{x:183});
  assert.deepEqual(a.calls.at(-1),['move',183,400]);
  assert.equal(a.calls.filter(c=>c[0]==='end').length,1);
});

test('legacy Bích transport does not take Shift from existing camera controls',()=>{
  const a=fixture({enabled:false});
  a.pointer('pointerdown',{shift:true});a.pointer('pointermove',{x:156,shift:true});
  a.pointer('pointerup',{x:156,shift:true});
  assert.deepEqual(a.calls,[]);
  a.pointer('pointerdown',{kind:'touch',at:100});a.pointer('pointermove',{kind:'touch',x:152,at:115});
  a.pointer('pointerdown',{kind:'touch',id:2,x:259,at:300});a.pointer('pointermove',{kind:'touch',id:2,x:281,at:330});
  a.pointer('pointerup',{kind:'touch',x:152,at:350});
  assert.deepEqual(a.calls,[['move',152,400],['finish',true,152,400,'drag']]);
});

test('a locked mark permits the scoring finger to re-grip while the first stays, then only it can carry',()=>{
  for(const anchorFirst of [true,false]){
    const a=fixture({regripScore:x=>x===263?'ready':null}),kind='touch';
    a.pointer('pointerdown',{id:1,kind});
    a.pointer('pointerdown',{id:2,kind,x:254});
    a.pointer('pointermove',{id:2,kind,x:258});
    a.pointer('pointermove',{id:2,kind,x:263});
    a.pointer('pointerup',{id:2,kind,x:263});
    const prefix=a.calls.length;
    a.pointer('pointerdown',{id:3,kind,x:263});
    assert.deepEqual([...a.capture],[1,3]);
    assert.equal(a.calls.length,prefix,'the re-grip cannot replace the mark or start a cut');
    a.pointer('pointermove',{id:1,kind,x:160});
    assert.equal(a.calls.length,prefix,'the anchor cannot drive the marked part');
    if(anchorFirst)a.pointer('pointerup',{id:1,kind,x:160});
    a.pointer('pointermove',{id:3,kind,x:279});
    a.commit();
    a.pointer('pointerup',{id:3,kind,x:279});
    assert.deepEqual(a.calls.slice(prefix),[['move',279,400],['finish',true,279,400,'drag']]);
    if(!anchorFirst){
      a.pointer('pointerdown',{id:4,kind,x:320});a.pointer('pointerdown',{id:5,kind,x:350});
      a.pointer('pointermove',{id:5,kind,x:370});
      assert(!a.calls.includes('pinch')&&!a.calls.includes('orbit'));
      a.pointer('pointerup',{id:1,kind,x:160});
    }
    assert.equal(a.capture.size,0);
  }
});

test('a wrong second re-grip preserves the locked score, never converting the gesture to camera',()=>{
  let locked=false;
  const a=fixture({regripScore:x=>locked?(x===263?'ready':'miss'):null}),kind='touch';
  a.pointer('pointerdown',{id:1,kind});
  a.pointer('pointerdown',{id:2,kind,x:254});
  a.pointer('pointermove',{id:2,kind,x:263});
  a.pointer('pointerup',{id:2,kind,x:263});
  locked=true;
  const prefix=a.calls.length;
  a.pointer('pointerdown',{id:3,kind,x:301});
  a.pointer('pointermove',{id:3,kind,x:329});
  a.pointer('pointerup',{id:3,kind,x:329});
  assert.deepEqual(a.calls.slice(prefix),[]);
  assert.deepEqual([...a.capture],[1]);
  a.pointer('pointerdown',{id:4,kind,x:263});
  a.pointer('pointermove',{id:4,kind,x:280});
  a.pointer('pointercancel',{id:4,kind,x:280});
  assert.deepEqual(a.calls.slice(prefix),[['move',280,400],['finish',false,280,400,'cancel']]);
  a.pointer('pointerup',{id:1,kind});
  assert.equal(a.capture.size,0);
});

test('a parked anchor cancellation cancels its re-gripped part without a drop',()=>{
  const a=fixture({regripScore:x=>x===263?'ready':null}),kind='touch';
  a.pointer('pointerdown',{id:1,kind});
  a.pointer('pointerdown',{id:2,kind,x:254});
  a.pointer('pointermove',{id:2,kind,x:263});
  a.pointer('pointerup',{id:2,kind,x:263});
  a.pointer('pointerdown',{id:3,kind,x:263});
  a.pointer('pointermove',{id:3,kind,x:279});
  a.pointer('pointercancel',{id:1,kind});
  assert.deepEqual(a.calls.at(-1),['finish',false,279,400,'cancel']);
  assert.equal(a.capture.size,0);
});

test('the scorer must lift normally before any pull: lifting the anchor first cannot lock a line',()=>{
  const a=fixture(),kind='touch';
  a.pointer('pointerdown',{id:1,kind});
  a.pointer('pointerdown',{id:2,kind,x:254});
  a.pointer('pointermove',{id:2,kind,x:259});
  a.pointer('pointermove',{id:2,kind,x:263});
  a.pointer('pointermove',{id:2,kind,x:263,y:421});
  assert(!a.calls.some(c=>c[0]==='move'||c[0]==='end'));
  a.pointer('pointerup',{id:1,kind});
  assert.deepEqual(a.calls.slice(-2),[['end',false],['finish',true,140,400,'drag']]);
  a.pointer('pointerup',{id:2,kind,x:263,y:421});
  assert.equal(a.capture.size,0);
});

test('the valid mark keeps its live hold until the final participating finger really releases',()=>{
  for(const normal of [true,false]){
    const a=fixture({regripScore:x=>x===263?'ready':null,watchHold:true}),kind='touch';
    a.pointer('pointerdown',{id:1,kind});
    a.pointer('pointerdown',{id:2,kind,x:254});
    a.pointer('pointermove',{id:2,kind,x:259});
    a.pointer('pointermove',{id:2,kind,x:263});
    a.pointer('pointerup',{id:2,kind,x:263});
    a.pointer('pointerdown',{id:3,kind,x:263});
    a.pointer('pointerup',{id:3,kind,x:263});
    assert.deepEqual(a.calls.at(-1),['held',true]);
    assert.deepEqual([...a.capture],[1]);
    assert(!a.calls.some(c=>c[0]==='released'));
    a.pointer(normal?'pointerup':'pointercancel',{id:1,kind});
    assert.deepEqual(a.calls.at(-1),['released',normal]);
    assert.equal(a.capture.size,0);
  }
});

test('the first large radial packet of a co-down pair waits for the other finger rather than stealing pinch',()=>{
  const a=fixture(),kind='touch';
  a.pointer('pointerdown',{kind,id:1,x:120,at:100});
  a.pointer('pointerdown',{kind,id:2,x:181,at:112});
  a.pointer('pointermove',{kind,id:2,x:205,at:136});
  assert.deepEqual(a.calls,[]);
  a.pointer('pointermove',{kind,id:1,x:96,at:138});
  assert(a.calls.includes('pinch'));
  assert(!a.calls.some(c=>c[0]==='trace'||c[0]==='score'));
});

test('near-co-down mixed touches use the same opposing-motion evidence when air comes first',()=>{
  const a=fixture({tissue:false,blank:x=>x<150}),kind='touch';
  a.pointer('pointerdown',{kind,id:1,x:120,at:100});
  a.pointer('pointerdown',{kind,id:2,x:181,at:114});
  a.pointer('pointermove',{kind,id:2,x:205,at:141});
  assert(!a.calls.includes('pinch'));
  a.pointer('pointermove',{kind,id:1,x:96,at:142});
  assert.equal(a.calls.filter(c=>c==='pinch').length,1);
  assert(!a.calls.some(c=>c[0]==='score'));
});

test('simultaneous blank contacts need opposing pinch motion, not one moving finger, translation or jitter',()=>{
  for(const spread of [-1,1]){
    const a=fixture({tissue:false}),kind='touch';
    a.pointer('pointerdown',{kind,id:1,x:120,at:100});
    a.pointer('pointerdown',{kind,id:2,x:181,at:148});
    a.pointer('pointermove',{kind,id:2,x:181+spread*12,at:150});
    a.pointer('pointermove',{kind,id:1,x:120+spread*12,at:155});
    a.pointer('pointermove',{kind,id:1,x:120-spread,at:161});
    assert.deepEqual(a.calls,[]);assert.deepEqual(a.pans,[]);
    a.pointer('pointermove',{kind,id:1,x:120-spread*7,at:170});
    assert.deepEqual(a.calls,['pinch']);
    a.pointer('pointerup',{kind,id:2,x:181+spread*12,at:185});
    a.pointer('pointermove',{kind,id:1,x:89,at:195});
    a.pointer('pointerup',{kind,id:1,x:89,at:201});
    assert.equal(a.capture.size,0);assert.deepEqual(a.calls,['pinch','orbit']);
  }
});

test('a held blank reserves a later tip from air or tissue for scoring and never pans or zooms',()=>{
  for(const dt of [49,120,3010])for(const start of [170,255]){
    const a=fixture({tissue:false,blank:x=>x<230}),kind='touch';
    a.pointer('pointerdown',{kind,id:1,x:84,at:100});
    a.pointer('pointerdown',{kind,id:2,x:start,at:100+dt});
    a.pointer('pointermove',{kind,id:2,x:261,at:110+dt});
    a.pointer('pointermove',{kind,id:1,x:68,at:120+dt});
    a.pointer('pointermove',{kind,id:2,x:272,at:130+dt});
    a.pointer('pointerup',{kind,id:2,x:272,at:140+dt});
    assert.deepEqual(a.calls.filter(c=>c[0]!=='move'),[['anchor',84,400],['score',start,400,true],
      ['trace',261,400],['trace',272,400],['end',true]]);
    assert.deepEqual(a.pans,[]);assert.deepEqual([...a.capture],[1]);
    a.pointer('pointerup',{kind,id:1,x:68,at:150+dt});assert(!a.adapter.active());
  }
});

test('a blank anchor supports lift then re-grip, no incidental pull by the anchor, and releases on cancel',()=>{
  const a=fixture({tissue:false,regripScore:x=>x===263?'ready':null}),kind='touch';
  a.pointer('pointerdown',{kind,id:1,x:86,at:100});
  a.pointer('pointerdown',{kind,id:2,x:245,at:215});
  a.pointer('pointermove',{kind,id:2,x:254,at:231});
  a.pointer('pointermove',{kind,id:2,x:263,at:241});
  a.pointer('pointerup',{kind,id:2,x:263,at:246});
  assert.deepEqual(a.calls.at(-1),['end',true]);
  a.pointer('pointerdown',{kind,id:3,x:263,at:4000});
  const prefix=a.calls.length;
  a.pointer('pointermove',{kind,id:1,x:73,at:4012});
  a.pointer('pointermove',{kind,id:3,x:280,at:4020});
  a.pointer('pointercancel',{kind,id:1,x:73,at:4025});
  assert.deepEqual(a.calls.slice(prefix),[['move',280,400],['finish',false,280,400,'cancel']]);
  assert.deepEqual(a.pans,[]);assert.equal(a.capture.size,0);assert(!a.adapter.active());
});

test('late second contact on Bích or non-blank ineligible tissue cannot pan, zoom or score',()=>{
  for(const enabled of [true,false]){
    const a=fixture({tissue:false,enabled,blank:()=>!enabled}),kind='touch';
    a.pointer('pointerdown',{kind,id:1,x:85,at:100});
    a.pointer('pointerdown',{kind,id:2,x:183,at:211});
    a.pointer('pointermove',{kind,id:1,x:73,at:232});
    a.pointer('pointermove',{kind,id:2,x:197,at:240});
    a.pointer('pointerup',{kind,id:2,x:197,at:250});
    a.pointer('pointerup',{kind,id:1,x:73,at:270});
    assert.deepEqual(a.calls,[]);assert.deepEqual(a.pans,[]);assert(!a.adapter.active());
  }
});

test('an orbit hands off to a second touch even inside the pinch timing window and resumes exactly',()=>{
  for(const at of [125,260])for(const originIsAir of [true,false]){
    const a=fixture({tissue:false,blank:()=>originIsAir,orbitable:true,watchTap:true}),kind='touch';
    a.pointer('pointerdown',{kind,id:1,x:65,at:100});
    a.pointer('pointermove',{kind,id:1,x:80,at:110});
    assert.deepEqual(a.calls,['orbit']);
    a.pointer('pointerdown',{kind,id:2,x:165,at});
    a.pointer('pointermove',{kind,id:1,x:65,at:at+15});
    a.pointer('pointermove',{kind,id:2,x:181,at:at+20});
    a.pointer('pointerup',{kind,id:2,x:181,at:at+30});
    assert.deepEqual(a.calls.slice(0,3),['orbit',['camera-anchor',80,400],['score',165,400,true]]);
    assert.deepEqual(a.calls.filter(c=>c[0]==='trace'||c[0]==='end'),[['trace',181,400],['end',true]]);
    assert.deepEqual([...a.capture],[1]);
    assert.deepEqual(a.turns,[[15/852,0]],'no orbit during wound movement');
    assert.deepEqual(a.pans,[]);assert(!a.calls.includes('pinch'));
    a.pointer('pointermove',{kind,id:1,x:67,y:399,at:at+32});
    a.pointer('pointerup',{kind,id:1,x:67,y:399,at:at+38});
    assert.deepEqual(a.turns,[[15/852,0],[2/852,-1/852]]);
    assert(!a.calls.includes('tap'));assert.equal(a.capture.size,0);assert(!a.adapter.active());
  }
});

test('loss of the cutting pointer after an orbit resumes the anchor, without creating a cut or tap',()=>{
  const a=fixture({tissue:false,orbitable:true,watchTap:true}),kind='touch';
  a.pointer('pointerdown',{kind,id:1,x:75,at:100});
  a.pointer('pointermove',{kind,id:1,x:95,at:131});
  a.pointer('pointerdown',{kind,id:2,x:200,at:145});
  a.pointer('pointermove',{kind,id:2,x:224,at:162});
  a.pointer('pointermove',{kind,id:1,x:102,at:174});
  a.pointer('lostpointercapture',{kind,id:2,x:224,at:179});
  assert.deepEqual(a.calls.at(-1),['end',false]);
  a.pointer('pointermove',{kind,id:1,x:104,at:180});
  a.pointer('pointerup',{kind,id:1,x:104,at:181});
  assert.deepEqual(a.turns,[[20/852,0],[2/852,0]]);
  assert(!a.calls.includes('tap'));assert(!a.adapter.active());assert.equal(a.capture.size,0);
});

test('a mode that disallows score is not overridden by an active free camera drag',()=>{
  const a=fixture({tissue:false,enabled:false,orbitable:true}),kind='touch';
  a.pointer('pointerdown',{kind,id:1,x:65,at:100});
  a.pointer('pointermove',{kind,id:1,x:80,at:110});
  a.pointer('pointerdown',{kind,id:2,x:165,at:180});
  a.pointer('pointermove',{kind,id:2,x:181,at:207});
  a.pointer('pointerup',{kind,id:2,x:181,at:209});
  a.pointer('pointermove',{kind,id:1,x:86,at:212});
  a.pointer('pointerup',{kind,id:1,x:86,at:215});
  assert.deepEqual(a.calls,['orbit','orbit']);
  assert.deepEqual(a.turns,[[15/852,0],[6/852,0]]);
});

test('Shift+primary can start a stroke from genuine open air without panning',()=>{
  const a=fixture({tissue:false});
  a.pointer('pointerdown',{shift:true,x:40});
  a.pointer('pointermove',{shift:true,x:72});
  a.pointer('pointerup',{shift:true,x:72});
  assert.deepEqual(a.calls,[['anchor',40,400],['score',40,400,false],['trace',72,400],
    ['end',true],['finish',true,72,400,'drag']]);
  assert.deepEqual(a.pans,[]);
});

test('a second grip candidate can repeat the line or transfer only after an outward pull',()=>{
  for(const outward of [false,true]){
    const a=fixture({regripScore:()=> 'trial',takeRegrip:()=>outward}),kind='touch';
    a.pointer('pointerdown',{id:1,kind,at:100});
    a.pointer('pointerdown',{id:2,kind,x:200,at:320});
    a.pointer('pointermove',{id:2,kind,x:217,at:334});
    assert.deepEqual([...a.capture],[1,2]);
    a.pointer('pointerup',{id:2,kind,x:217,at:347});
    assert.deepEqual(a.calls,outward?
      [['score',200,400,true],['trace',217,400],['end',false],['move',217,400],['finish',true,217,400,'drag']]:
      [['score',200,400,true],['trace',217,400],['end',true]]);
    a.pointer('pointerup',{id:1,kind,at:353});
  }
});

test('a near-simultaneous pinch takes no wound regrip candidate even over scored leaves',()=>{
  let picks=0;
  const a=fixture({regripScore:()=>{picks++;return 'trial';},takeRegrip:()=>true}),kind='touch';
  a.pointer('pointerdown',{id:1,kind,x:100,at:110});
  a.pointer('pointerdown',{id:2,kind,x:180,at:133});
  a.pointer('pointermove',{id:2,kind,x:190,at:155});
  a.pointer('pointermove',{id:1,kind,x:90,at:170});
  assert.equal(picks,0);
  assert(a.calls.includes('pinch'));
  assert(!a.calls.some(v=>v[0]==='score'));
});


test('attached touch still flexes and orbits; only an actual carried piece suppresses orbit',()=>{
  const a=fixture({orbitable:true}),kind='touch';
  a.pointer('pointerdown',{kind});a.pointer('pointermove',{kind,x:166});
  assert.deepEqual(a.calls,[['move',166,400],'orbit']);
  a.commit();a.pointer('pointermove',{kind,x:177});a.pointer('pointerup',{kind,x:177});
  assert.deepEqual(a.calls.slice(-2),[['move',177,400],['finish',true,177,400,'drag']]);
});

test('either remaining finger orbits after a slash, blank anchor, tissue pinch, or empty pinch',()=>{
  const kind='touch';
  for(const tissue of [false,true])for(const zoom of [false,true])for(const survivor of [1,2]){
    const a=fixture({tissue,orbitable:true});
    a.pointer('pointerdown',{kind,id:1,x:110,at:0});
    a.pointer('pointerdown',{kind,id:2,x:200,at:zoom?20:180});
    a.pointer('pointermove',{kind,id:2,x:217,at:200});
    a.pointer('pointermove',{kind,id:1,x:105,at:215});
    assert.equal(a.calls.includes('pinch'),zoom);
    assert(!a.calls.includes('orbit'));
    a.pointer('pointerup',{kind,id:3-survivor,x:survivor===1?217:105,at:221});
    a.pointer('pointermove',{kind,id:survivor,x:survivor===1?107:219,at:223});
    assert.equal(a.calls.at(-1),'orbit',JSON.stringify({tissue,zoom,survivor}));
    a.pointer('pointerup',{kind,id:survivor,x:survivor===1?107:219,at:226});
    assert.equal(a.capture.size,0);assert(!a.adapter.active());
    if(!zoom&&survivor===2)assert(!a.calls.some(v=>v[0]==='end'&&v[1]));
  }
});
