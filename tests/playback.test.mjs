import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Worker} from 'node:worker_threads';
import {Engine} from '../web/engine.js';
import {Archive,forForm} from '../web/archive.js';
import {phaseText,timelineExtent} from '../web/phases.js';
import {PhaseSeekQueue} from '../web/scrub.js';

import {PhasePlayback} from '../web/playback.js';

class Time {
  jobs=new Map();
  next=0;
  scheduled=[];
  schedule=(fn,ms)=>{
    this.scheduled.push(ms);
    const id=++this.next;
    this.jobs.set(id,fn);
    return id;
  }
  cancel=id=>this.jobs.delete(id);
  tick(){
    const first=this.jobs.entries().next().value;
    if(!first)return false;
    const [id,fn]=first;
    this.jobs.delete(id);fn();
    return true;
  }
}
function rig(patch={}){
  const clock=new Time(),state={scope:'plant:6787',phase:61,end:65,ready:true,...patch};
  const requests=[],changes=[];
  const player=new PhasePlayback({
    read:()=>state,
    request:phase=>{requests.push(phase);return state.accepted??true;},
    onChange:()=>changes.push(null),
    schedule:clock.schedule,cancel:clock.cancel
  });
  const frame=(phase=state.phase,scope=state.scope)=>{
    state.phase=phase;
    return player.presented(scope,phase);
  };
  return {clock,state,requests,changes,player,frame};
}

test('auto playback makes one adjacent request and waits through slow generation for the actual render',()=>{
  const {player,clock,requests,frame}=rig();
  assert.equal(player.play(),true);
  assert.equal(clock.tick(),true);
  assert.deepEqual(requests,[62]);
  assert.equal(player.pending,62);
  assert.equal(clock.tick(),false,'the next work is not scheduled during an expensive step');
  assert.equal(player.presented('plant:6787',61),false,'a stale draw cannot advance the timeline');
  assert.equal(player.presented('plant:999',62),false,'same frame number from a different seed is not a receipt');
  assert.equal(clock.tick(),false);
  assert.equal(frame(62),true);
  assert.equal(clock.tick(),true);
  assert.deepEqual(requests,[62,63]);
  assert.equal(player.presented('plant:6787',62),false,'duplicate frame cannot accept another step');
  assert.equal(clock.tick(),false);
});

test('1×, 2× and 4× shorten dwell, not the step or the worker budget',()=>{
  const {player,clock,requests,frame}=rig();
  assert.equal(player.play(),true);
  assert.equal(clock.scheduled.at(-1),500);
  assert.equal(player.setSpeed(2),true);
  assert.equal(clock.scheduled.at(-1),250);
  assert.equal(clock.jobs.size,1);
  clock.tick();
  assert.equal(player.setSpeed(4),true);
  assert.equal(player.setSpeed(12),false);
  assert.equal(clock.jobs.size,0);
  frame(62);assert.equal(clock.scheduled.at(-1),125);clock.tick();
  frame(63);clock.tick();
  assert.deepEqual(requests,[62,63,64]);
});

test('stops at the actual terminal and follows a later horizon exposed by a rendered event',()=>{
  const {player,clock,state,requests,frame}=rig({end:62});
  player.play();clock.tick();
  state.end=64;frame(62);
  assert.equal(player.playing,true);
  clock.tick();frame(63);clock.tick();frame(64);
  assert.deepEqual(requests,[62,63,64]);
  assert.equal(clock.tick(),false);
  assert.equal(player.playing,false);
  assert.equal(player.play(),false,'terminal does not auto rewind or invent another phase');
});

test('pause cancels pending work and stale timers cannot resume; replacement seed does not receive requests',()=>{
  const {player,clock,state,requests,frame}=rig();
  player.play();clock.tick();
  assert.equal(player.pause(),true,'the UI must cancel this unpresented seek ticket');
  assert.equal(player.pending,null);
  assert.equal(player.playing,false);
  assert.equal(frame(62),false);
  assert.equal(clock.tick(),false);
  player.play();const stale=[...clock.jobs.values()][0];player.pause();player.play();stale();
  assert.deepEqual(requests,[62],'cancelled callback did not act in a new play session');
  state.scope='plant:99';clock.tick();
  assert.equal(player.playing,false);
  assert.deepEqual(requests,[62]);
});

test('manual queue or unavailable shape prevents new automatic work and failed seek does not spin',()=>{
  const {player,clock,state,requests}=rig({ready:false});
  assert.equal(player.play(),false);
  assert.equal(clock.tick(),false);
  state.ready=true;player.play();state.ready=false;clock.tick();
  assert.equal(player.playing,false);
  assert.deepEqual(requests,[]);
  state.ready=true;state.accepted=false;player.play();clock.tick();
  assert.equal(player.pending,null);
  assert.equal(player.playing,false);
  assert.equal(clock.tick(),false);
  assert.deepEqual(requests,[62]);
});

test('a cancelled in-flight auto target immediately leaves the timeline readout; a new direct seek can replace it',()=>{
  const queue=new PhaseSeekQueue();
  queue.request('plant',62);
  const old=queue.take('plant',61);
  assert.equal(queue.target,62);
  queue.cancel();
  assert.equal(queue.target,null);
  assert.equal(queue.permits(old),false);
  queue.request('plant',90);
  assert.equal(queue.target,90);
  queue.finish(old);
  assert.equal(queue.take('plant',61).phase,90);
});

test('real Worker playback preserves stamped pruning and no writes or undo changes through three adjacent states',async()=>{
  const savedWorker=globalThis.Worker;
  globalThis.Worker=class{
    constructor(url,{type}){
      assert.equal(type,'module');
      assert.equal(url.href,new URL('../web/worker.js',import.meta.url).href);
      this.process=new Worker(new URL('./fixtures/form-thread.mjs',import.meta.url));
      this.process.on('message',data=>this.onmessage({data}));
      this.process.on('error',error=>this.onerror({preventDefault(){assert.fail(error.stack);}}));
    }
    postMessage(...args){this.process.postMessage(...args);}
    terminate(){this.process.terminate();}
  };
  const id='plant',scope='plant:6787';
  const fixture=JSON.parse(readFileSync(new URL('./fixtures/truc-lien-6787.json',import.meta.url)))
    .find(f=>f.role==='terminal'&&f.edit.at===62).edit;
  const storage={data:null,writes:0,getItem(){return this.data;},setItem(_key,data){this.data=data;this.writes++;}};
  const book=new Archive(storage,'?mau=plant');
  book.commit(id,{seed:6787,growth:.62,edits:[fixture]},'edit');
  const saved=storage.data,undo=JSON.stringify(book.undo),clock=new Time(),queue=new PhaseSeekQueue();
  book.commit(id,{...book.view,growth:.60},'seek');
  const engine=new Engine();
  let current;
  const frames=[];
  let phaseJob;
  const playback=new PhasePlayback({
    read:()=>({scope,phase:Math.round(book.view.growth*100),
      end:timelineExtent(Math.round(book.view.growth*100),current?.stats,book.view.edits).reachableEnd,
      ready:!phaseJob}),
    request:phase=>{
      queue.request(id,phase);
      phaseJob=queue.take(id,Math.round(book.view.growth*100));return !!phaseJob;
    },
    schedule:clock.schedule,cancel:clock.cancel
  });
  try{
    current=await engine.request(id,forForm(id,book.view));
    assert.ok(engine.worker);
    assert.equal(playback.setSpeed(4),true);
    assert.equal(playback.play(),true);
    for(let i=0;i<3;i++){
      assert.equal(clock.tick(),true);
      const job=phaseJob,options={...book.view,growth:job.phase/100};
      const result=await engine.request(id,forForm(id,options),undefined,{deferProbe:true});
      assert.ok(queue.permits(job));
      assert.equal(result.stats.phase,job.phase);
      book.commit(id,options,'seek');queue.finish(job);phaseJob=null;
      result.settle(true);current=result;
      assert.equal(clock.tick(),false,'Worker complete + archive cursor does not acknowledge canvas');
      frames.push([phaseText(result.stats.phase),result.stats.editsApplied]);
      playback.presented(scope,result.stats.phase);
    }
    playback.pause();
    assert.deepEqual(frames,[['Mốc 47',0],['Mốc 48',1],['Mốc 49',1]]);
    assert.equal(storage.data,saved);assert.equal(storage.writes,1);assert.equal(JSON.stringify(book.undo),undo);
    assert.deepEqual(new Archive(storage,'?mau=plant').current.edits,[fixture]);
    assert.equal(engine.waiting.size,0);assert.equal(clock.jobs.size,0);
  }finally{
    engine.close();
    if(savedWorker===undefined)delete globalThis.Worker;else globalThis.Worker=savedWorker;
  }
});
