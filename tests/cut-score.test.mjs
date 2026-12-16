
import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout} from 'node:timers/promises';
import {SurfaceScore} from '../web/cut-score.js';

const owner={test:'one visible tissue'};
const sample=(screen)=>({screen:screen.slice(),owner,world:[screen[0]*.01,screen[1]*.01,0],triangle:15});
const yes=screen=>sample(screen);
function scorer({kind='mouse',start=[0,0],witness=yes}={}){
  return new SurfaceScore(sample(start),witness,{kind});
}
function draw(g){assert.equal(g.move([3,0]),true);assert.equal(g.move([7,0]),true);}
test('SurfaceScore is pure transport with no hold or timer-based commit API',()=>{
  const g=scorer();
  for(const stale of ['take','remaining','progress','committed'])assert(!(stale in g),stale+' should not exist');
  assert.equal(typeof g.lock,'function');
});
test('press and repeated identical coordinates never draw or qualify',()=>{
  const g=scorer();
  assert.deepEqual(g.line,[]);
  assert(g.move([0,0]));assert(g.move([0,0]));
  assert.deepEqual(g.line,[]);assert.equal(g.canLock,false);
  assert.equal(g.lock(),null);assert(g.cancelled);
});
test('the first meaningful true movement draws immediately, not merely on press',()=>{
  const g=scorer();
  assert(g.move([.3,0]));assert.deepEqual(g.line,[]);
  assert(g.move([1.25,0]));
  assert.deepEqual(g.line[0].screen,[0,0]);
  assert.deepEqual(g.line.at(-1).screen,[1.25,0]);
  assert.deepEqual(g.latest.world,[.0125,0,0]);
  assert.equal(g.canLock,false);
});
test('a long jump creates many witnesses but is only one actual meaningful movement',()=>{
  let count=0;
  const g=scorer({witness:p=>{count++;return sample(p);}});
  assert(g.move([12,0]));assert(count>=6);
  assert(g.move([12,0]));assert(g.move([12.1,0]));assert(!g.canLock);
  assert(g.move([13.2,0]));assert(g.canLock);
});
test('net threshold is different for mouse and touch, not total path length',()=>{
  const mouse=scorer(),touch=scorer({kind:'touch'});
  for(const g of [mouse,touch]){assert(g.move([2.2,0]));assert(g.move([5,0]));}
  assert(mouse.canLock);assert(!touch.canLock);
  assert(touch.move([6,0]));assert(touch.canLock);
  const loop=scorer();
  loop.move([4,0]);loop.move([0,3]);loop.move([1,0]);assert(!loop.canLock);
});
test('elapsed time alone leaves an eligible trace unlocked',async()=>{
  let witnesses=0;
  const g=scorer({witness:p=>{witnesses++;return sample(p);}});
  draw(g);const n=witnesses;
  await setTimeout(410); // This also exceeds the superseded 380ms rule.
  assert(!g.locked);assert(g.canLock);
  assert.equal(witnesses,n);
});
test('an explicit valid lock makes exactly one surface-path result, not another probe or cut',()=>{
  let witnesses=0;
  const g=scorer({witness:p=>{witnesses++;return sample(p);}});
  draw(g);const n=witnesses;
  const result=g.lock();
  assert.deepEqual(result.end,{screen:[7,0],owner,world:[.07,0,0],triangle:15});
  assert.strictEqual(result.end,result.line.at(-1));
  assert.equal(witnesses,n,'locking an existing trace invokes no new witness');
  assert(g.locked);assert(!g.cancelled);assert(!g.canLock);
  assert.equal(g.lock(),null);assert.equal(g.move([10,0]),false);
});
test('explicit completion before enough movement permanently ends the trace with no result',()=>{
  const g=scorer();assert(g.move([7,0]));
  assert.equal(g.lock(),null);assert(g.cancelled);assert.deepEqual(g.line,[]);
  assert.equal(g.move([9,0]),false);assert.equal(g.lock(),null);
});
test('the exact latest observed endpoint is included, including a valid small jitter',()=>{
  const seen=[],g=scorer({witness:p=>{seen.push(p);return sample(p);}});
  draw(g);g.move([7.4,.8]);g.move([6.6,1.0]);
  assert(seen.some(p=>p[0]===6.6&&p[1]===1));
  const result=g.lock();
  assert.deepEqual(result.end.screen,[6.6,1]);assert.deepEqual(result.end.world,[.066,.01,0]);
});
test('the current endpoint must still satisfy minimum net displacement at lock',()=>{
  const g=scorer({kind:'touch'});
  draw(g);assert(g.canLock);
  g.move([5.7,0]);assert(!g.canLock);
  g.move([6.1,0]);assert(g.canLock);
  assert.deepEqual(g.lock().end.screen,[6.1,0]);
});
test('a visibility gap near the far end of a jump is sampled and cancels forever',()=>{
  const seen=[];
  const g=scorer({witness:p=>{seen.push(p);return p[0]>=23&&p[0]<=25.5?null:sample(p);}});
  assert(g.move([3,0]));assert.equal(g.move([28,0]),false);
  assert(seen.at(-1)[0]>=23&&seen.at(-1)[0]<=25.5);
  const traversal=[[0,0],...seen];
  for(let i=1;i<traversal.length;i++)assert(Math.hypot(...traversal[i].map((x,j)=>x-traversal[i-1][j]))<=2.000001);
  assert(g.cancelled);assert.deepEqual(g.line,[]);
  assert.equal(g.move([5,0]),false);assert.equal(g.lock(),null);
});
test('a different opaque owner is rejected at intermediate real rays',()=>{
  const g=scorer({witness:(p,prev)=>{
    assert(p[0]>=prev.screen[0]);
    return p[0]>=10&&p[0]<=12?{...sample(p),owner:{foreign:true}}:sample(p);
  }});
  assert(g.move([4,0]));assert.equal(g.move([18,0]),false);assert.equal(g.lock(),null);
});
test('a stale ray or thrown callback fails instead of bridging two samples',()=>{
  const stale=scorer({witness:(p,prev)=>({...sample(p),screen:prev.screen})});
  assert.equal(stale.move([2,0]),false);assert(stale.cancelled);
  const thrown=scorer({witness:()=>{throw Error('geometry no longer attached')}});
  assert.equal(thrown.move([2,0]),false);assert(thrown.cancelled);
});
test('leaving visible ownership just before an otherwise valid lock is still rejected',()=>{
  const g=scorer({witness:p=>p[1]>.4?null:sample(p)});
  draw(g);assert(g.canLock);assert.equal(g.move([7,.8]),false);assert.equal(g.lock(),null);
});
test('a cancellation permanently suppresses lock even if the trace was eligible',()=>{
  const g=scorer();draw(g);assert(g.canLock);g.cancel();
  assert(!g.canLock);assert(!g.locked);assert(g.cancelled);assert.equal(g.lock(),null);
});
test('nonfinite input fails closed and resets the line',()=>{
  const g=scorer();draw(g);
  assert.equal(g.move([NaN,0]),false);assert(g.cancelled);
  assert.deepEqual(g.line,[]);assert.equal(g.lock(),null);
});
test('path and total witness work are bounded including giant steps',()=>{
  let work=0;
  const g=scorer({witness:p=>{work++;return sample(p);}});
  assert.equal(g.move([1e6,0]),false);assert(g.cancelled);assert.equal(work,0);
  const repeated=scorer({witness:p=>{work++;return sample(p);}});
  for(let i=0;i<1000&&!repeated.cancelled;i++)repeated.move([i%2?0:2,0]);
  assert(repeated.cancelled);assert(work<500);assert.equal(repeated.lock(),null);
});
test('a true 13 CSS-pixel touch ownership footprint still accepts a score',()=>{
  const g=scorer({kind:'touch',start:[-4,0],witness:p=>Math.abs(p[0])<=6.5?sample(p):null});
  assert(g.move([-1.4,0]));assert(g.move([2.3,0]));assert(g.canLock);
  assert.deepEqual(g.lock().end.screen,[2.3,0]);
});
test('a synchronous cancel while witnessing never resurrects the trace',()=>{
  let g;
  g=scorer({witness:p=>{g.cancel();return sample(p);}});
  assert.equal(g.move([2,0]),false);assert(g.cancelled);assert.deepEqual(g.line,[]);
});

test('phone score keeps a previously valid, visible original prefix across overshoot without enabling hold',()=>{
  const own=p=>({screen:p,owner:'original'});
  const witness=p=>p[0]<6.8?own(p):{screen:p,owner:'foreground'};
  const trace=new SurfaceScore(own([0,0]),witness,{kind:'touch',preservePrefix:true});
  assert(trace.move([2.8,0]));
  assert(trace.move([6.2,0]));
  assert(trace.canLock);
  assert(trace.move([11,0]),'keep the gesture captured rather than abort the valid prefix');
  assert(trace.clipped);
  assert.equal(trace.contact,null,'no stationary detach while the pointer is outside');
  const preview=trace.line;
  assert(preview.every(p=>p.owner==='original'&&p.screen[0]<6.8));
  assert(trace.move([12,6]));
  assert.deepEqual(trace.line,preview);
  const marked=trace.latest.screen;
  assert(trace.move(marked),'the actual original point can become available again');
  assert.deepEqual(trace.contact,marked);
  assert.deepEqual(trace.line,preview,'a return from the wrong tissue never draws a connecting chord');
  const selection=trace.lock();
  assert.deepEqual(selection.line,preview);
});

test('an overshoot packet may add only its real continuous prefix, including the second motion',()=>{
  const witness=p=>p[0]<7?{screen:p,owner:42}:null;
  const trace=new SurfaceScore(witness([0,0]),witness,{kind:'touch',preservePrefix:true});
  assert(trace.move([3,0]));
  assert(trace.move([11,0]));
  assert(trace.canLock,'6+ actual verified pixels, despite the raw pointer endpoint being out');
  const score=trace.lock();
  assert(score.end.screen[0]>=6&&score.end.screen[0]<7);
  assert(score.line.every(p=>p.screen[0]<7));
});

test('an early incomplete departure renews only on the original tissue, with no bridge from old points',()=>{
  const witness=p=>p[1]===0&&p[0]<4||p[1]===10?{screen:p,owner:'original'}:{screen:p,owner:'other'};
  const trace=new SurfaceScore(witness([0,0]),witness,{kind:'touch',preservePrefix:true});
  assert(trace.move([2,0]));
  assert(trace.move([9,0]));
  assert(!trace.canLock);
  assert.deepEqual(trace.line,[]);
  assert(trace.move([17,0]));
  assert.deepEqual(trace.line,[]);
  assert(trace.move([1,10]));
  assert.deepEqual(trace.line,[],'a new same-owner start is a contact, never a line');
  assert(trace.move([4,10]));assert(trace.move([8,10]));
  const score=trace.lock();
  assert(score.line.length>2&&score.line.every(p=>p.screen[1]===10));
});

test('a subpixel foreign occluder invalidates only the tail even when the two packet endpoints see original',()=>{
  // The 0.63px interval and 1.78px packet reproduce the measured live Vân miss.
  const witness=p=>({screen:p,owner:p[0]>=6.71175&&p[0]<=7.345875?'closer fin':'original'});
  const trace=new SurfaceScore(witness([0,0]),witness,{kind:'touch',preservePrefix:true});
  for(const x of [1.55,3.1,4.65,6.2,7.98])assert(trace.move([x,0]));
  assert(trace.canLock);
  assert.equal(trace.contact,null);
  const score=trace.lock();
  assert(score.end.screen[0]<6.71175);
  assert(score.line.every(p=>p.owner==='original'));
});

test('a confirmed blank second-finger start counts only the real surface in a single blank-to-blank packet',()=>{
  const witness=p=>p[0]<4||p[0]>13?{screen:p,air:true}:{screen:p,owner:'branch'};
  const trace=new SurfaceScore(witness([0,0]),witness,{kind:'touch',preservePrefix:true,airStart:true});
  assert.deepEqual(trace.line,[]);
  assert(trace.move([21,0]));
  assert(trace.canLock&&trace.clipped);
  assert.equal(trace.contact,null,'transparent air cannot hold-to-detach');
  const marked=trace.lock();
  assert(marked.line.every(p=>p.owner==='branch'&&p.screen[0]>=4&&p.screen[0]<=13));
  assert(marked.end.screen[0]-marked.line[0].screen[0]>=6);
});

test('blank seeking never draws in air or switches to a different exposed owner after an incomplete first contact',()=>{
  const witness=p=>p[0]<3?{screen:p,air:true}:p[0]<4?{screen:p,owner:'first'}:{screen:p,owner:'second'};
  const trace=new SurfaceScore(witness([0,0]),witness,{kind:'touch',preservePrefix:true,airStart:true});
  assert(trace.move([2,0]));assert.deepEqual(trace.line,[]);
  assert(trace.move([11,0]));assert.deepEqual(trace.line,[]);
  assert(!trace.canLock);
  assert(trace.move([15,0]));assert(!trace.canLock);
  assert.equal(trace.lock(),null);
});

test('a thin foreign interval found by projected triangle boundaries clips even if fixed probes would straddle it',()=>{
  const witness=p=>({screen:p,owner:p[0]>6.071&&p[0]<6.112?'other':'target'});
  const cuts=(a,b)=>a[0]<6.09&&b[0]>6.09?[(6.09-a[0])/(b[0]-a[0])]:[.5];
  const trace=new SurfaceScore(witness([0,0]),witness,{kind:'touch',preservePrefix:true,segmentCuts:cuts});
  for(const x of [2,4,6,8])assert(trace.move([x,0]));
  assert(trace.clipped);
  assert.equal(trace.contact,null);
  assert.equal(trace.lock().end.screen[0],6);
});
