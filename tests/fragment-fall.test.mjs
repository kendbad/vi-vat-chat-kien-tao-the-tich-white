import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planFragmentFall,fragmentPose,settleFragment} from '../web/fragment-fall.js';

// Numerical fixtures only. The site must pass the actual removed tissue.
const Twig=Float32Array.from([
  .23,1.1,-.17, .51,1.86,-.13, .39,2.22,.29, .17,2.37,.20,
  .12,2.56,.37, .11,2.61,.21, .25,2.48,.58, .19,2.19,.41,
  .24,1.04,-.20, .21,1.72,-.06, .31,1.57,-.23, .44,1.84,.04
]);
const input={points:Twig,anchor:[.211,1.803,.17],groundY:-.19,key:'1731:42:7'};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function moved(p,A,{position,quaternion:q}){
  const v=p.map((x,j)=>x-A[j]),u=q.slice(0,3);
  const t=cross(u,v).map(x=>2*x),s=cross(u,t);
  return v.map((x,i)=>x+q[3]*t[i]+s[i]+position[i]);
}
function minClearance(plan,points,pose,ground){
  let lower=Infinity;
  for(let i=0;i<points.length;i+=3){
    const [x,y,z]=moved([...points.slice(i,i+3)],plan.anchor,pose);
    lower=Math.min(lower,y-ground(x,z));
  }
  return lower;
}
const near=(a,b,e=1e-9)=>assert(Math.abs(a-b)<=e,a+' versus '+b);

test('exact authored release pose; poses do not mutate the vertex buffer',()=>{
  const before=Twig.slice(),p=planFragmentFall(input);
  const first=fragmentPose(p,0);
  assert.deepEqual(first,{position:input.anchor,quaternion:[0,0,0,1],settled:false});
  for(let i=0;i<Twig.length;i+=3){
    const source=[...Twig.slice(i,i+3)];
    const xyz=moved(source,p.anchor,first);
    for(let j=0;j<3;j++)near(source[j],xyz[j]);
  }
  assert.deepEqual(Twig,before);
  assert.equal(p.conform,null,'flat replay must not retain or touch mesh vertices');
});

test('gravity applies early, then finite contact and no leftover motion',()=>{
  const p=planFragmentFall(input),N=p.frames.length-1;
  assert(p.duration>0&&p.duration<5);
  const sample=i=>fragmentPose(p,p.duration*i/N);
  for(const i of [1,3,5]) {
    const t=p.duration*i/N;
    near(sample(i).position[1],p.anchor[1]-.5*9.81*t*t);
  }
  assert(p.frames.at(-1).position[1]<p.anchor[1]-.3);
  assert(fragmentPose(p,p.duration).settled);
  assert.deepEqual(fragmentPose(p,p.duration),fragmentPose(p,p.duration+100));
  assert.deepEqual(settleFragment(input),fragmentPose(p,Infinity));
});

test('actual irregular vertices cannot sink through the viewer plane between keys',()=>{
  for(const key of ['root','leaf','flower','cut-3','cut-4']){
    const p=planFragmentFall({...input,key}),ground=()=>input.groundY;
    for(let i=0;i<=1200;i++){
      const q=fragmentPose(p,p.duration*i/1200);
      near(Math.hypot(...q.quaternion),1,1e-10);
      assert(minClearance(p,Twig,q,ground)>=-1e-9);
    }
    near(minClearance(p,Twig,fragmentPose(p,p.duration),ground),0);
  }
});

test('optional host support, with off-host fallback, holds the actual bottom',()=>{
  const groundAt=(x,z)=>Math.abs(x+.1*z)<.37?.39+.12*x-.07*z:NaN;
  const groundY=-.08,options={...input,key:'Bích Tuyền:55:3',groundY,groundAt};
  const p=planFragmentFall(options);
  const floor=(x,z)=>Number.isFinite(groundAt(x,z))?groundAt(x,z):groundY;
  for(let i=0;i<=240;i++){
    const q=fragmentPose(p,p.duration*i/240);
    assert(minClearance(p,Twig,q,floor)>=-1e-9);
  }
  near(minClearance(p,Twig,settleFragment(options),floor),0);
});

test('identical edits and samples replay exactly, including cloned flat plan',()=>{
  const a=planFragmentFall(input),b=planFragmentFall({...input,points:Twig.slice()});
  assert.deepEqual(a,b);
  for(const t of [0,.173,.283,.777,3,80]){
    assert.deepEqual(fragmentPose(a,t),fragmentPose(structuredClone(b),t));
  }
  assert.notDeepEqual(settleFragment(input),settleFragment({...input,key:'1731:42:8'}));
  const p=fragmentPose(a,.41);p.position[0]=999;p.quaternion[0]=999;
  assert.deepEqual(fragmentPose(a,.41),fragmentPose(b,.41),'pose consumers cannot mutate history');
});

test('tiny and collinear tissue remains finite and rests using its actual extrema',()=>{
  for(const points of [
    [[0,.002,0]],
    [0,.01,0, .02,.05,-.001, .033,.087,-.00165],
    [10,2,30, 10.000001,2.000001,30, 10,2,30.000001]
  ]){
    const p=planFragmentFall({points,key:'small-frond'}),q=fragmentPose(p,Infinity);
    assert([...q.position,...q.quaternion,p.duration].every(Number.isFinite));
    near(Math.hypot(...q.quaternion),1);
    near(minClearance(p,points.flat(),q,()=>0),0);
  }
  assert.throws(()=>planFragmentFall({points:[NaN,2,2]}));
});
