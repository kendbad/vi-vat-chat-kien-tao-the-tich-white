import test from 'node:test';
import assert from 'node:assert/strict';
import {FragmentPresentationClock,MAX_VISIBLE_FALL_STEP_MS} from '../web/fragment-clock.js';
import {planFragmentFall,fragmentPose} from '../web/fragment-fall.js';

const eps=(v,expected)=>assert(Math.abs(v-expected)<1e-9,`${v} != ${expected}`);
test('first visible frame is the birth pose after any Worker/render delay; no clock debt',()=>{
  const clock=new FragmentPresentationClock(),anchor=[0,2,0];
  const plan=planFragmentFall({anchor,points:[-.08,2,0,.08,2,0,0,2.01,.12,0,2,-.06],key:'cloth'});
  clock.frame(900,false);
  assert.deepEqual(fragmentPose(plan,clock.frame(2100,true)).position,anchor);
  const next=clock.frame(2400,true);
  eps(next,.001*MAX_VISIBLE_FALL_STEP_MS);
  assert(2-fragmentPose(plan,next).position[1]<.016);
  eps(clock.frame(2416,true),next+.016);
  const resting=fragmentPose(plan,Infinity);
  while(!fragmentPose(plan,clock.elapsed).settled)clock.frame(clock.last+16,true);
  assert.deepEqual(fragmentPose(plan,clock.elapsed),resting);
});

test('painting twice or committing a preview out of timestamp order cannot advance or rewind a fall',()=>{
  const c=new FragmentPresentationClock();
  eps(c.frame(740,true),0);eps(c.frame(758,true),.018);
  eps(c.frame(758,true),.018);eps(c.frame(755,true),.018);
  eps(c.frame(774,true),.034);
  c.pause();eps(c.frame(8000,true),.034);eps(c.frame(8012,true),.046);
});

test('release from an idle or accessibility-settled stage keeps its independent start time',()=>{
  const c=new FragmentPresentationClock();
  eps(c.frame(10,true),0);eps(c.frame(35,true),.025);eps(c.frame(500,false),.025);
  eps(c.frame(600,true),.025);eps(c.frame(627,true),.052);
  eps(c.seek(.7),.7);eps(c.frame(1900,false),.7);
  eps(c.frame(2400,true),.7);eps(c.frame(2410,true),.71);
  c.reset();eps(c.frame(4000,true),0);
});
