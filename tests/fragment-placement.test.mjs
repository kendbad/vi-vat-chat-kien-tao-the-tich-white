import {test} from 'node:test';
import assert from 'node:assert/strict';
import {preparePlacement} from '../web/fragment-placement.js';

const points=Float32Array.from([3,7,-4, 2.7,8,-3.8, 3.4,7.7,-4.2, 3.2,8.5,-3.7, 3.5,7.4,-3.55]);
const anchor=[3.13,7.75,-3.89],groundY=-.041;
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const near=(a,b)=>assert(Math.abs(a-b)<1e-10,a+' compared with '+b);
const qAround=(axis,rad)=>{
  const length=Math.hypot(...axis);
  return [...axis.map(x=>x/length*Math.sin(rad/2)),Math.cos(rad/2)];
};
function probe(plan,P,x,z,ground){
  const q=plan.quaternion,axis=q.slice(0,3),h=plan.heightAt(x,z);
  let gap=Infinity;
  for(let i=0;i<P.length;i+=3){
    const v=[P[i]-plan.anchor[0],P[i+1]-plan.anchor[1],P[i+2]-plan.anchor[2]];
    const t=cross(axis,v).map(x=>2*x),u=cross(axis,t);
    const r=v.map((x,j)=>x+q[3]*t[j]+u[j]);
    gap=Math.min(gap,r[1]+h-ground(x+r[0],z+r[2]));
  }
  return gap;
}

test('flat placement changes X/Z only for support; exact bottom and orientation stay',()=>{
  const q=[0,0,0,1],p=preparePlacement({points,anchor,quaternion:q,groundY});
  near(p.heightAt(2,5),groundY-(7-anchor[1]));
  near(p.heightAt(-4,2),p.heightAt(2,5));
  near(probe(p,points,-4,2,()=>groundY),0);
  assert.deepEqual(p.quaternion,q);
  assert.deepEqual(p.anchor,anchor);
  assert(Number.isNaN(p.heightAt(Infinity,0)));
});

test('rotation uses an actual extreme vertex, not a corner outside the tissue',()=>{
  // Empty lower AABB corner after rotation: the two occupied tips lie high.
  const joint=[1,0,0,0,1,0,.8,.8,.12],q=qAround([0,0,1],Math.PI/4);
  const p=preparePlacement({points:joint,anchor:[0,0,0],quaternion:q,groundY:0});
  near(p.heightAt(0,0),-Math.SQRT1_2);
  near(probe(p,joint,.3,.4,()=>0),0);
  assert.deepEqual(p.quaternion,q);
});

test('check every actual vertex on sloped retained rock, fallback off host',()=>{
  const q=qAround([.4,-.2,1.6],1.18);
  const rock=(x,z)=>Math.hypot(x,z)<1?.18+.12*x-.18*z:NaN;
  const floor=(x,z)=>Number.isFinite(rock(x,z))?Math.max(groundY,rock(x,z)):groundY;
  const plan=preparePlacement({points,anchor,quaternion:q,groundY,groundAt:rock});
  for(let i=0;i<200;i++){
    const x=-1.2+i*.012,z=Math.sin(i*1.7)*.8;
    near(probe(plan,points,x,z,floor),0);
  }
  const flat=preparePlacement({points,anchor,quaternion:q,groundY});
  near(plan.heightAt(9,9),flat.heightAt(9,9));
  assert(plan.heightAt(.1,.02)>flat.heightAt(.1,.02));
});

test('repeated placements are stable and not tied to mutable mesh arrays',()=>{
  const p=points.slice(),q=qAround([1,2,3],.82),track=Array.from({length:63},(_,i)=>[i/8,-i/3]);
  for(const groundAt of [undefined,(x,z)=>Math.cos(x)*.3+Math.sin(z)*.04]){
    const a=preparePlacement({points:p,anchor,quaternion:q,groundY,groundAt});
    const b=preparePlacement({points:p.slice(),anchor:anchor.slice(),quaternion:q.slice(),groundY,groundAt});
    const list=track.map(([x,z])=>a.heightAt(x,z));
    assert.deepEqual(list,track.map(([x,z])=>b.heightAt(x,z)));
    p.fill(1e8);
    assert.deepEqual(list,track.map(([x,z])=>a.heightAt(x,z)));
    p.set(points);
  }
});

test('flat queries do not visit per-vertex or terrain data after setup',()=>{
  let reads=0,raw=Array.from(points);
  const instrumented=new Proxy(raw,{get(o,k){if(typeof k==='string'&&/^\d+$/.test(k))reads++;return o[k]}});
  const placement=preparePlacement({points:instrumented,quaternion:[0,0,0,1]});
  const baseline=reads;
  for(let i=0;i<60000;i++)assert(Number.isFinite(placement.heightAt(i*.01,-i*.03)));
  assert.equal(reads,baseline);
  assert.deepEqual(placement.anchor,[3.100000023841858,7.75,-3.8749998807907104]);
});

test('accept exact valid arrays and reject invalid geometry before moving',()=>{
  assert.doesNotThrow(()=>preparePlacement({points:[[0,.05,0]],quaternion:[0,0,0,1]}));
  assert.throws(()=>preparePlacement({points:[NaN,0,0],quaternion:[0,0,0,1]}));
  assert.throws(()=>preparePlacement({points,quaternion:[0,0,0,2]}));
  assert.throws(()=>preparePlacement({points,quaternion:[0,0,0,1],groundY:NaN}));
});
