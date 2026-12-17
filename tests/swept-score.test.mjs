import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SweptScore} from '../web/swept-score.js';

const xy=(x,y=10)=>[x,y];
const pin=(screen,owner='wood')=>({screen,owner});
test('a live stroke may start/end in air, but only its first witnessed contiguous visible piece is armed',()=>{
  const ray=p=>p[0]>=15&&p[0]<=23?pin(p):p[0]>30&&p[0]<39?pin(p,'leaf'):null;
  const s=new SweptScore(xy(5),ray,{kind:'touch'});
  assert.equal(s.canLock,false);
  assert.equal(s.move(xy(42)),true);
  assert.equal(s.canLock,true);
  assert.equal(s.raw.at(-1)[0],42);
  assert.ok(s.selection.line.length>1);
  assert.ok(s.selection.line.every(p=>p.owner==='wood'&&p.screen[0]>=15&&p.screen[0]<=23));
  assert.equal(s.finish().end.owner,'wood');
  assert.equal(s.finish(),null);
});
test('ignores a thin incidental edge before a trunk, and never joins separated exposures or a blind miss',()=>{
  const ray=p=>p[0]>=7&&p[0]<=9.5?pin(p,'bud'):p[0]>=11&&p[0]<=18?pin(p,'trunk'):
    p[0]>=31&&p[0]<=45?pin(p,'trunk'):null;
  const cuts=(a,b)=>[7,9.5,11,18,31,45].filter(x=>x>a[0]&&x<b[0]).map(x=>(x-a[0])/(b[0]-a[0]));
  const s=new SweptScore(xy(0),ray,{kind:'touch',segmentCuts:cuts});
  s.move(xy(50));
  assert.ok(s.finish().line.every(p=>p.owner==='trunk'&&p.screen[0]<=18));
  const miss=new SweptScore(xy(0),()=>null);
  miss.move(xy(90));assert.equal(miss.finish(),null);
  const tap=new SweptScore(xy(15),ray);assert.equal(tap.finish(),null);
});
test('an unknown proof interval cannot bridge depth and does not disallow a later witnessed on-screen run',()=>{
  const ray=p=>p[0]>=3&&p[0]<=5||p[0]>=12&&p[0]<=22?pin(p):null;
  const cuts=(a,b)=>a[0]<10&&b[0]>6?undefined:[];
  const s=new SweptScore(xy(0),ray,{kind:'touch',segmentCuts:cuts});
  s.move(xy(34));assert.ok(s.finish().line.every(p=>p.screen[0]>=12));
});

test('one fast coalesced packet across the visible viewport is a real stroke, not a broken pointer',()=>{
  const s=new SweptScore(xy(2),p=>p[0]>=435&&p[0]<450?pin(p):null,{kind:'touch',maxSpan:730});
  assert.ok(s.move(xy(704)));
  assert.equal(s.finish().end.owner,'wood');
});
