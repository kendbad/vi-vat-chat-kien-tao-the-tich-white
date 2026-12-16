import test from 'node:test';
import assert from 'node:assert/strict';
import {attachInput} from '../web/input.js';

function setup(accept=true){
  const oldWindow=globalThis.window,oldDocument=globalThis.document;
  globalThis.window=new EventTarget();
  globalThis.document=Object.assign(new EventTarget(),{
    querySelector:()=>null,querySelectorAll:()=>[],hidden:false
  });
  const capture=new Set(),canvas=Object.assign(new EventTarget(),{
    clientHeight:500,
    setPointerCapture:id=>capture.add(id),hasPointerCapture:id=>capture.has(id),
    releasePointerCapture:id=>capture.delete(id)
  });
  const calls=[];
  const orbit={
    rotate:()=>calls.push('orbit'),pan:()=>calls.push('pan'),zoom:()=>calls.push('zoom'),stop:()=>{}
  };
  const adapter=attachInput(canvas,{
    navigation:()=>orbit,onTap:()=>calls.push('tap'),onInteraction:()=>{},onShortcut:code=>calls.push(code),
    onGrab:(x,y)=>accept&&x>=25?{
      move:(a,b)=>calls.push(['move',a,b]),
      finish:(commit,a,b)=>calls.push(['finish',commit,a,b])
    }:null
  });
  function pointer(kind,x,y,id=1,type='mouse',button=0){
    const e=new Event(kind,{cancelable:true});
    Object.assign(e,{clientX:x,clientY:y,pointerId:id,pointerType:type,button,shiftKey:false});
    canvas.dispatchEvent(e);return e;
  }
  function restore(){
    globalThis.window=oldWindow;globalThis.document=oldDocument;
  }
  return {calls,adapter,pointer,restore};
}

for(const type of ['mouse','touch'])
  test(type+' grab owns only a genuine primary-pointer drag, suppresses orbit and commits on release',()=>{
    const h=setup();
    try{
      const {calls,adapter,pointer}=h;
      pointer('pointerdown',38,120,1,type);
      assert(adapter.active());
      pointer('pointermove',39,121,1,type);assert.equal(calls.length,0,'tiny jitter is not a drag');
      pointer('pointermove',61,142,1,type);
      pointer('pointerdown',100,160,2,type);
      pointer('pointermove',101,170,2,type);
      pointer('pointerup',101,170,2,type);assert.deepEqual(calls,[['move',61,142]]);
      pointer('pointerup',62,143,1,type);assert.deepEqual(calls,[['move',61,142],['finish',true,62,143]]);
      pointer('lostpointercapture',62,143,1,type);assert.equal(calls.length,2);
      assert(!adapter.active());
    }finally{h.restore();}
  });

test('miss or secondary button remains ordinary orbit/pan; a mere touch does not move the piece',()=>{
  const h=setup();
  try{
    const {calls,pointer}=h;
    pointer('pointerdown',12,100);
    pointer('pointermove',50,124);
    pointer('pointerup',50,124);
    pointer('pointerdown',45,100,2,'mouse',2);
    pointer('pointermove',66,124,2,'mouse',2);
    pointer('pointerup',66,124,2,'mouse',2);
    pointer('pointerdown',50,100,3,'touch');
    pointer('pointerup',50,100,3,'touch');
    assert.deepEqual(calls,['orbit','pan',['finish',false,50,100]]);
  }finally{h.restore();}
});

for(const reason of ['pointercancel','lostpointercapture','manual clear','hidden','blur','Escape'])
  test(reason+' restores preview and never commits or restarts the cancelled grab',()=>{
    const h=setup();
    try{
      const {calls,adapter,pointer}=h;
      pointer('pointerdown',50,100,1,'touch');
      pointer('pointermove',66,124,1,'touch');
      if(reason==='manual clear')adapter.cancelGrab();
      else if(reason==='hidden'){
        document.hidden=true;document.dispatchEvent(new Event('visibilitychange'));
      }else if(reason==='blur')window.dispatchEvent(new Event('blur'));
      else if(reason==='Escape'){
        const e=new Event('keydown',{cancelable:true});
        Object.defineProperties(e,{code:{value:'Escape'},target:{value:{closest:()=>null}}});
        window.dispatchEvent(e);
      }else pointer(reason,70,125,1,'touch');
      pointer('pointerup',70,125,1,'touch');
      assert.deepEqual(calls[0],['move',66,124]);
      assert.equal(calls[1][0],'finish');assert.equal(calls[1][1],false);
      assert.equal(calls.length,reason==='Escape'?3:2);
      assert(!adapter.active());
    }finally{h.restore();}
  });
