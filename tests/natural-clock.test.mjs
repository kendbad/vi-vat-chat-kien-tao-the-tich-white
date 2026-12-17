import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RealmClock,specimenCadence} from '../web/realm-clock.js';

test('1× age advances less than one phase through an ordinary pruning gesture; slider values are still exact signed multiples',()=>{
  const clock=new RealmClock({phase:30,now:0});
  for(const species of ['plant','tree','fantasy','dense']){
    const age=clock.phaseAt(4000,{species});
    assert.ok(age>30&&age<31);
    const now=1000/specimenCadence(species);
    assert.equal(clock.target({now,shown:30,species}),31);
    for(const rate of [200,-200,0]){
      clock.setRate(rate,30,0);
      assert.ok(Math.abs(clock.phaseAt(now/100,{species})-30-rate/100)<1e-9);
    }
    clock.setRate(1,30,0);
  }
  assert.ok(specimenCadence('plant')>specimenCadence('tree'));
});
