import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Worker} from 'node:worker_threads';
import {PhaseSeekQueue} from '../web/scrub.js';
import {Engine} from '../web/engine.js';
import {Archive} from '../web/archive.js';
import {rawPhase,timelineExtent,uiPhase} from '../web/phases.js';
import {catalogue} from '../web/catalog.js';

test('Drag flood coalesces to latest ready target; obsolete frames never install',()=>{
  const q=new PhaseSeekQueue();
  const s=q.request('cliff',28,true),a=q.take('cliff',95);
  assert.equal(a.phase,28);
  const b=q.request('cliff',91,false);
  const c=q.request('cliff',42,false);
  assert.equal(q.ready(b),false);
  assert.equal(q.permits(a),false);
  assert.equal(q.take('cliff',95),null,'do not queue a second Worker build');
  q.finish(a);
  assert.equal(q.take('cliff',95),null,'do not build again while thumb is still moving');
  assert.equal(q.ready(c),true);
  const final=q.take('cliff',95);
  assert.equal(final.phase,42,'direct navigation does not traverse intermediary points');
  assert.ok(q.permits(final));
  q.finish(final);
  assert.equal(q.take('cliff',42),null);
  assert.equal(q.ready(s),false,'old debounce callback cannot restore obsolete request');
});
test('Moving back to the visible phase cancels obsolete preview without a repaint',()=>{
  const q=new PhaseSeekQueue();
  q.request('tree',99,true);const back=q.take('tree',100);
  q.request('tree',100,true);
  assert.equal(q.permits(back),false);
  q.finish(back);
  assert.equal(q.take('tree',100),null);
  assert.equal(q.target,null);
});
test('A matching in-flight preview is accepted once; cancellation is sticky',()=>{
  const q=new PhaseSeekQueue();
  q.request('tree',80,true);const a=q.take('tree',98);
  q.request('tree',50,true);q.request('tree',80,true);
  assert.ok(q.permits(a),'no duplicate generation for the same last target');
  q.finish(a);assert.equal(q.take('tree',80),null);
  q.request('tree',99,true);const b=q.take('tree',80);
  q.cancel();assert.equal(q.permits(b),false);
  q.request('cliff',33,true);
  assert.equal(q.take('cliff',80),null);
  q.finish(b);assert.equal(q.take('cliff',80).phase,33);
});
test('Legacy direct seek APIs still reach all seven saved histories with one request',()=>{
  for(const [i,{id}] of catalogue.entries()){
    const p=new PhaseSeekQueue(),end=78+19*i;
    const bounds=timelineExtent(15,{evolutionEnd:end},[]);
    p.request(id,rawPhase(uiPhase(bounds.end)));
    assert.equal(p.take(id,bounds.start).phase,end);
  }
});
test('Signed speed has one accessible native slider and leaves the keyboard to the browser',()=>{
  const html=readFileSync('web/index.html','utf8'),app=readFileSync('web/app.js','utf8');
  const input=readFileSync('web/input.js','utf8');
  assert.equal(html.match(/id="realmSpeed"/g)?.length,1);
  assert.match(html,/id="realmSpeed"[^>]*type="range"[^>]*step="1"[^>]*aria-label="Tốc độ thời gian Diễn hóa"/);
  assert.doesNotMatch(html,/id="phase(?:Back|Next|Slider|Play|Marks)"|>Tua lùi<|>Tua tới</);
  assert.match(html,/id="realmRate"/);
  assert.doesNotMatch(app,/realmSpeed.{0,8}\.addEventListener\('keydown'/);
  assert.ok(input.includes("e.target.closest('input,textarea,select,[contenteditable]')"),
    'camera keyboard handling must not intercept native range arrows');
});
test('Real Worker: discard stale 99 without retiring visible 100; replay phase-100 branch cut byte-exact',async()=>{
  const previous=globalThis.Worker;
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
  const e=new Engine(),id='tree',edits=[{
    x:35.57889730267774,y:53.60080574486399,z:-2.407997894573338,
    r:4.490587480364755,bud:2645797969,at:100
  }];
  const o={seed:1731,growth:1,edits};
  const store={data:null,n:0,getItem(){return this.data;},setItem(_k,s){this.data=s;this.n++;}};
  const a=new Archive(store,'?mau=tree');
  assert.equal(a.commit(id,o,'edit'),true);
  const saved=store.data,undo=JSON.stringify(a.undo);
  const shape=r=>{
    const digest=createHash('sha256');
    r.object.traverse(m=>{if(m.isMesh){
      digest.update(Buffer.from(m.geometry.attributes.position.array.buffer));
      digest.update(Buffer.from(m.geometry.index.array.buffer));
    }});
    return digest.digest('hex');
  };
  try{
    const initial=await e.request(id,o);
    assert.equal(initial.stats.editsApplied,1);assert.ok(e.worker);
    const occupied=await initial.sample(0,0,0);
    assert.ok(occupied);
    const pre={...o,growth:.99};
    const obsolete=await e.request(id,pre,undefined,{deferProbe:true});
    assert.equal(obsolete.stats.editsApplied,0);
    assert.equal(await obsolete.sample(0,0,0),null);
    assert.deepEqual(await initial.sample(0,0,0),occupied);
    obsolete.settle(false);
    assert.deepEqual(await initial.sample(0,0,0),occupied,'dropped frame did not retire visible probe');

    const early=await e.request(id,pre,undefined,{deferProbe:true});
    early.settle(true);a.commit(id,pre,'seek');
    assert.equal(await initial.sample(0,0,0),null);
    assert.ok(await early.sample(0,0,0));
    const noCut=await e.request(id,{...pre,edits:[]},undefined,{deferProbe:true});
    assert.equal(shape(noCut),shape(early),'old branch is intact before event');
    noCut.settle(false);
    const replay=await e.request(id,o,undefined,{deferProbe:true});
    replay.settle(true);a.commit(id,o,'seek');
    assert.equal(replay.stats.editsApplied,1);
    assert.equal(shape(replay),shape(initial));
    assert.equal(store.data,saved);
    assert.equal(store.n,1);
    assert.equal(JSON.stringify(a.undo),undo);
    assert.equal(e.waiting.size,0);
  }finally{
    e.close();
    if(previous===undefined)delete globalThis.Worker;else globalThis.Worker=previous;
  }
});
