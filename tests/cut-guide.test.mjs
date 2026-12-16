import assert from 'node:assert/strict';
import test from 'node:test';
import {createCutGuide,CutTrace} from '../web/cut-guide.js';

const cfg={center:[110,200],direction:[1,0],half:24,band:7};
const guide=createCutGuide(cfg);
const pts=(trace,items)=>items.forEach(([u,v=0])=>trace.feed(guide.screen(u,v)));

test('tap, living-tissue tug and one off-guide drag never qualify as a cut',()=>{
  for(const stroke of [[],[[.9]],[[.9,.4],[.5,1.8],[-.95,0]],[[.9],[-.95]]]){
    const trace=new CutTrace(guide);pts(trace,stroke);
    assert.equal(trace.finish(),false);
  }
});
test('a new, monotone guide swipe genuinely crosses center in either direction',()=>{
  for(const side of [-1,1]){
    const trace=new CutTrace(guide);
    pts(trace,[[.94*side,.2],[.51*side,.32],[.04*side,.29],[-.4*side,.42],[-.91*side,.03]]);
    assert.equal(trace.ready,true);
    assert.equal(trace.finish(),true);
    assert.equal(trace.finish(),false,'finishing twice cannot cut twice');
  }
});
test('leaving the stripe or meaningful backtracking aborts a candidate before release',()=>{
  for(const stroke of [[[.91],[.32],[0],[-.9],[-.92,1.3]],
                       [[.93],[.42],[.06],[.45],[-.93]]]){
    const trace=new CutTrace(guide);pts(trace,stroke);assert.equal(trace.finish(),false);
  }
});
test('cancelled transport cannot turn a completed guide trace into a cut',()=>{
  const trace=new CutTrace(guide);
  pts(trace,[[.93],[.5],[0],[-.45],[-.94]]);
  assert.equal(trace.ready,true);trace.cancel();assert.equal(trace.finish(),false);
  pts(trace,[[.93],[0],[-.94]]);assert.equal(trace.finish(),false);
});
test('projected diagonal guide uses CSS distance and handles corrupt measurements conservatively',()=>{
  const diagonal=createCutGuide({center:[31,42],direction:[3,4],half:23,band:8});
  const trace=new CutTrace(diagonal);
  for(const [u,v] of [[.9,.75],[.47,-.83],[.1,.6],[-.42,-.59],[-.91,.25]])
    trace.feed(diagonal.screen(u,v));
  assert.equal(trace.finish(),true);
  assert.equal(createCutGuide({center:[1,2],direction:[0,0],half:15,band:4}),null);
  const invalid=new CutTrace(guide);
  pts(invalid,[[.92],[0]]);invalid.feed([Infinity,NaN]);
  pts(invalid,[[-.91]]);assert.equal(invalid.finish(),false);
});

