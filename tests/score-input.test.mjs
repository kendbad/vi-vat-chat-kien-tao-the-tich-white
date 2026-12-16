import test from 'node:test';
import assert from 'node:assert/strict';
import {attachInput} from '../web/input.js';

function fixture({loose=false,secondary=true,enabled=true}={}){
  const calls=[],capture=new Set();
  globalThis.window=new EventTarget();
  globalThis.document=Object.assign(new EventTarget(),{querySelector:()=>null,querySelectorAll:()=>[]});
  const canvas=Object.assign(new EventTarget(),{clientHeight:852,
    setPointerCapture:id=>capture.add(id),hasPointerCapture:id=>capture.has(id),
    releasePointerCapture:id=>capture.delete(id)});
  let taken=false,carrying=false;
  const nav={zoom:()=>calls.push('pinch'),pan:()=>{},rotate:()=>calls.push('orbit'),stop(){}};
  const handles={
    move:(x,y)=>calls.push(['move',x,y]),
    finish:(ok,x,y,why)=>calls.push(['finish',ok,x,y,why]),
    startScore:(x,y,dual)=>{calls.push(['score',x,y,dual]);return !dual||secondary;},
    scoreMove:(x,y)=>{calls.push(['trace',x,y]);return true;},
    endScore:normal=>calls.push(['end',normal]),
    scoreTaken:()=>taken,carrying:()=>carrying
  };
  const adapter=attachInput(canvas,{navigation:()=>nav,canScore:()=>enabled,onInteraction(){},
    onTissue:()=>handles,onGrab:()=>loose?{move:handles.move,finish:handles.finish}:null,
    onTap(){},onShortcut(){}});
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
  return {pointer,key,calls,adapter,capture,commit(){taken=carrying=true;}};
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

test('quick ordinary touch pinch does not arm, and movement of the anchored finger cancels an unconfirmed score',()=>{
  const a=fixture(),kind='touch';
  a.pointer('pointerdown',{kind,at:100});
  a.pointer('pointerdown',{kind,id:2,x:255,at:135});
  a.pointer('pointermove',{kind,id:2,x:270,at:150});
  assert(!a.calls.some(c=>Array.isArray(c)&&c[0]==='score'));
  assert(a.calls.includes('pinch'));
  a.adapter.clear();a.calls.length=0;
  a.pointer('pointerdown',{kind,at:100});
  a.pointer('pointerdown',{kind,id:2,x:255,at:290});
  a.pointer('pointermove',{kind,x:150,at:306});
  a.pointer('pointermove',{kind,id:2,x:270,at:325});
  assert.deepEqual(a.calls[0],['score',255,400,true]);
  assert(a.calls.some(c=>Array.isArray(c)&&c[0]==='finish'&&c[1]===false));
  assert(a.calls.includes('pinch'));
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
