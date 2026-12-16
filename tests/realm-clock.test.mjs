import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rateFromPosition,positionFromRate,RATE_POSITION_MAX,DEFAULT_RATE_POSITION,PHASE_BEFORE_MARK,BASE_PHASES_PER_SECOND,
  RealmClock,nextRealmPhase} from '../web/realm-clock.js';

test('signed native slider uses symmetric monotone practical ticks, exact end and default',()=>{
  assert.equal(rateFromPosition(0),0);
  assert.equal(rateFromPosition(DEFAULT_RATE_POSITION),1);
  assert.equal(rateFromPosition(RATE_POSITION_MAX),200);
  assert.equal(rateFromPosition(-RATE_POSITION_MAX),-200);
  assert.equal(rateFromPosition(1),.25);
  assert.equal(rateFromPosition(-1),-.25);
  assert.equal(rateFromPosition(-1.5),-rateFromPosition(1.5));
  assert.equal(BASE_PHASES_PER_SECOND,2);
  for(let i=-RATE_POSITION_MAX;i<=RATE_POSITION_MAX;i++){
    const rate=rateFromPosition(i);
    assert.equal(positionFromRate(rate),i);
    if(i!==0)assert.equal(rate,-rateFromPosition(-i));
    if(i!==-RATE_POSITION_MAX)assert(rate>rateFromPosition(i-1));
  }
});

test('speed and direction reanchor to the accepted phase, not to an unrendered clock target',()=>{
  const c=new RealmClock({phase:64,rate:1,now:50});
  assert.equal(c.phaseAt(337.5),64.575);
  const actual=64.375;
  c.setRate(-30,actual,337.5);
  assert.equal(c.phaseAt(337.5),actual);
  assert.equal(c.phaseAt(462.5),56.875);
  c.setRate(0,64.125,500);
  assert.equal(c.phaseAt(3000),64.125);
  assert.equal(c.target({shown:64.125,now:3000}),null);
  c.setRate(1,64.125,3000);
  assert.equal(c.target({shown:64.125,now:3227.5}),64.58);
});

test('freeze/resume does not catch up hidden time; running boundaries remain physical',()=>{
  const c=new RealmClock({phase:92.5,rate:2,now:0});
  assert.equal(c.phaseAt(200),93.3);
  c.hold(93.125,200);
  assert.equal(c.phaseAt(9000),93.125);
  assert.equal(c.target({now:9000,shown:93.125}),null);
  c.resume(93.125,9000);
  assert.equal(c.phaseAt(9062.5),93.375);
  assert.equal(c.target({shown:93.125,now:9062.5,max:93.25}),93.25,'physical terminal outranks small-step threshold');
  assert.equal(c.target({shown:93.25,now:20000,max:93.25}),null);
  assert(c.phaseAt(110000)>200,'clock never imposes a hardcoded upper age');
  c.setRate(-200,15.1,120000);
  assert.equal(c.target({shown:15.1,min:15,now:120004}),15);
  assert.equal(c.target({shown:15,min:15,now:123000}),null);
});

function receipt(clock,shown,request){
  const loop=[];
  for(let i=0;i<100;i++){
    const t=clock.target({shown,...request});
    if(t===null)return loop;
    assert.notEqual(t,shown,'would repeat an already presented phase');
    // Dropped Worker replies don't consume a causal step.
    assert.equal(clock.target({shown,...request}),t);
    loop.push(t);shown=t;
  }
  assert.fail('phase delivery did not terminate');
}
test('very high rates never skip a cut, natural fracture or remembered position',()=>{
  const events=[{at:105},{phase:76},61,{at:55},76,2,Infinity,66.2];
  const c=new RealmClock({phase:49,rate:200,now:0});
  assert.deepEqual(receipt(c,49,{now:1000,events,max:130}),[55,61,76,105,130]);
  c.setRate(-200,130,2000);
  assert.deepEqual(receipt(c,130,{now:3000,events,min:49,max:130}),[
    105,105-PHASE_BEFORE_MARK,76,76-PHASE_BEFORE_MARK,
    61,61-PHASE_BEFORE_MARK,55,55-PHASE_BEFORE_MARK,49
  ]);
});

test('partial reverse stays at the event until wall time really crosses',()=>{
  const events=[81],shown=81;
  assert.equal(nextRealmPhase({shown,goal:81,events}),null);
  assert.equal(nextRealmPhase({shown:81.2,goal:81,events}),81);
  const a=nextRealmPhase({shown,goal:80.9999,events});
  assert.equal(a,80.9999,'never overshoot an actual wall-clock goal');
  assert.equal(nextRealmPhase({shown:a,goal:80.9998,events}),null);
  assert.equal(nextRealmPhase({shown:a,goal:80.5,events}),80.5);
  const huge=Number.MAX_SAFE_INTEGER-10;
  assert(nextRealmPhase({shown:huge,goal:huge-20,events:[huge]})<huge);
});

test('movement away from events uses physical noninteger clock values, not key mốc',()=>{
  const c=new RealmClock({phase:42.9,rate:.25,now:0});
  assert.equal(c.target({now:100,shown:42.9}),null);
  assert.equal(c.target({now:150,shown:42.9}),42.975);
  assert.equal(c.target({now:235,shown:42.975,events:[43]}),43);
  assert.equal(c.target({now:407.5,shown:43,events:[43]}),43.10375);
});
