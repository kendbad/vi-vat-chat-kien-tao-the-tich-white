import test from 'node:test';
import assert from 'node:assert/strict';
import {attachInput} from '../web/input.js';

function fixture({loose=false,tissue=true}={}){
  const calls=[],ids=new Set();
  globalThis.window=new EventTarget();
  globalThis.document=Object.assign(new EventTarget(),{querySelector:()=>null,querySelectorAll:()=>[]});
  const canvas=Object.assign(new EventTarget(),{
    clientHeight:700,setPointerCapture:id=>ids.add(id),
    hasPointerCapture:id=>ids.has(id),releasePointerCapture:id=>ids.delete(id)
  });
  const handles=kind=>({
    move:(x,y)=>calls.push([kind,'move',x,y]),
    finish:(apply,x,y,why)=>calls.push([kind,'finish',apply,x,y,why]),
    tap:(x,y,twice)=>calls.push([kind,'probe',x,y,twice])
  });
  const view={stop(){},rotate(){calls.push(['empty','rotate']);},pan(){calls.push(['empty','pan']);},zoom(){calls.push(['empty','zoom']);}};
  const controller=attachInput(canvas,{navigation:()=>view,onTap:()=>calls.push(['empty','tap']),
    onShortcut:()=>{},onInteraction:()=>{},
    onGrab:()=>{calls.push(['loose','pick']);return loose?handles('loose'):null;},
    onTissue:(x,y,type)=>{calls.push(['tissue','pick',x,y,type]);return tissue?handles('tissue'):null;}
  });
  function emit(name,x=40,y=60,pointerId=1,pointerType='touch'){
    const event=new Event(name,{cancelable:true});
    Object.assign(event,{button:0,pointerId,pointerType,clientX:x,clientY:y,shiftKey:false});
    canvas.dispatchEvent(event);
    return event.defaultPrevented;
  }
  return {emit,controller,calls};
}

test('real input transport tests loose visibility before attached contact, no edit on a tap',()=>{
  const f=fixture({loose:true});
  assert.equal(f.emit('pointerdown'),true);f.emit('pointerup');
  assert.deepEqual(f.calls,[['loose','pick'],['loose','finish',false,40,60,'tap']]);
});

test('attached touch captures physical moves without orbit and separates cancel from release',()=>{
  const f=fixture();
  assert.equal(f.emit('pointerdown'),true);
  f.emit('pointermove',54,75);f.emit('pointerup',66,75);
  assert.deepEqual(f.calls,[['loose','pick'],['tissue','pick',40,60,'touch'],
    ['tissue','move',54,75],['tissue','finish',true,66,75,'drag']]);
  f.calls.length=0;
  f.emit('pointerdown',40,60,9,'mouse');f.emit('pointermove',66,60,9,'mouse');
  f.emit('pointercancel',71,62,9,'mouse');f.emit('pointerup',71,62,9,'mouse');
  assert.deepEqual(f.calls,[['loose','pick'],['tissue','pick',40,60,'mouse'],
    ['tissue','move',66,60],['tissue','finish',false,71,62,'cancel']]);
});

test('stationary attached contact preserves probe and clean double-touch zoom intent',()=>{
  const f=fixture();
  f.emit('pointerdown');f.emit('pointerup');
  f.emit('pointerdown');f.emit('pointerup');
  assert.deepEqual(f.calls.filter(x=>x[1]==='probe'),[
    ['tissue','probe',40,60,false],['tissue','probe',40,60,true]
  ]);
  assert(f.calls.every(call=>call[1]!=='rotate'));
});

test('attached loss of capture clears preview transport and an empty drag falls through to ordinary orbit',()=>{
  const attached=fixture();
  attached.emit('pointerdown');attached.emit('pointermove',80,90);
  attached.emit('lostpointercapture',81,92);
  assert.deepEqual(attached.calls.at(-1),['tissue','finish',false,81,92,'cancel']);
  const empty=fixture({tissue:false});
  assert.equal(empty.emit('pointerdown'),false);
  empty.emit('pointermove',80,90);empty.emit('pointerup',82,92);
  assert.deepEqual(empty.calls,[['loose','pick'],['tissue','pick',40,60,'touch'],['empty','rotate']]);
});

test('a stationary first contact yields to a deliberate two-finger zoom, never to a cut',()=>{
  const f=fixture();
  f.emit('pointerdown',40,60,1,'touch');
  f.emit('pointerdown',70,60,2,'touch');
  f.emit('pointermove',90,65,2,'touch');
  f.emit('pointerup',90,65,2,'touch');
  f.emit('pointerup',40,60,1,'touch');
  assert.ok(f.calls.some(x=>x[0]==='tissue'&&x[1]==='finish'&&x[2]===false&&x[5]==='cancel'));
  assert.ok(f.calls.some(x=>x[0]==='empty'&&x[1]==='zoom'));
  assert.ok(!f.calls.some(x=>x[0]==='tissue'&&x[1]==='finish'&&x[2]===true));
});
