import test from 'node:test';
import assert from 'node:assert/strict';
import {BufferGeometry,DoubleSide,Float32BufferAttribute,Group,Mesh,MeshBasicMaterial,OrthographicCamera,Raycaster,Vector2} from '../web/vendor/three.module.js';
import {prepareScoreRays} from '../web/score-rays.js';
const rect={left:10,top:14,width:393,height:852};
const from=[165,495],to=[167,495],p=t=>[from[0]+(to[0]-from[0])*t,from[1]];
const type=new MeshBasicMaterial({side:DoubleSide});
function camera(){
  const c=new OrthographicCamera(0,rect.width,rect.height,0,.01,30);
  c.position.z=5;c.updateMatrixWorld();return c;
}
function zo(left,right,depthL=0,depthR=depthL) {
  const g=new BufferGeometry(),y=rect.height-(from[1]-rect.top);
  g.setAttribute('position',new Float32BufferAttribute([
    left-rect.left,y-5,depthL,right-rect.left,y-5,depthR,
    right-rect.left,y+5,depthR,left-rect.left,y+5,depthL
  ],3));g.setIndex([0,1,2,0,2,3]);return new Mesh(g,type);
}
function prep(layers){
  const c=camera(),scene=new Group(); for(const o of layers)scene.add(o);scene.updateMatrixWorld();
  const cache=prepareScoreRays(c,rect,from,[scene],16);
  assert.equal(typeof cache?.scoreSegmentCuts,'function','ROI needs segment interior witnesses');
  function hit(q){
    const ray=new Raycaster();
    ray.setFromCamera(new Vector2((q[0]-rect.left)/rect.width*2-1,1-(q[1]-rect.top)/rect.height*2),c);
    return cache.hit(ray,q,rect);
  }
  return {cache,hit,c};
}
test('a foreign ribbon only 0.08 CSS px wide between same-owner endpoints receives a genuine interior first-hit witness',()=>{
  const base=zo(160,172),other=zo(165.54,165.62,.25);
  const {cache,hit}=prep([base,other]);
  assert.equal(hit(from).object,base);
  assert.equal(hit(to).object,base);
  for(let j=1;j<=5;j++)assert.equal(hit(p(j/5)).object,base,'0.4px spacing is insufficient for this ribbon');
  const cuts=cache.scoreSegmentCuts(from,to,rect);
  assert.ok(cuts.some(t=>hit(p(t))?.object===other));
  assert.ok(cuts.every((t,i)=>t>0&&t<1&&(i===0||t>cuts[i-1])));
});
test('two depth planes changing first order without either projection ending still create an interior transition probe',()=>{
  const a=zo(160,172,0),b=zo(160,172,-.5,12/5.74*.5-.5);
  const {cache,hit}=prep([a,b]),cuts=cache.scoreSegmentCuts(from,to,rect);
  const cross=(165.74-165)/2;
  assert.ok(cuts.some(t=>Math.abs(t-cross)<.0001),JSON.stringify(cuts));
  assert.ok(cuts.some(t=>t<cross&&hit(p(t)).object===a));
  assert.ok(cuts.some(t=>t>cross&&hit(p(t)).object===b));
});
test('zero motion produces no fractions; stale, outside and over-budget never claim a complete segment',()=>{
  const body=zo(160,172),{cache,c}=prep([body]);
  assert.deepEqual(cache.scoreSegmentCuts(from,from,rect),[]);
  assert.equal(cache.scoreSegmentCuts(from,[1800,495],rect),undefined);
  assert.equal(cache.scoreSegmentCuts(from,to,{...rect,width:350}),undefined);
  body.position.x=.2;body.updateMatrixWorld();
  assert.equal(cache.scoreSegmentCuts(from,to,rect),undefined);
  assert.equal(prep(Array.from({length:90},(_,i)=>zo(160,172,i*.001))).cache.scoreSegmentCuts(from,to,rect),undefined);
  c.zoom=2;c.updateProjectionMatrix();
  assert.equal(cache.scoreSegmentCuts(from,to,rect),undefined);
});

test('a near-eye-crossing orthographic triangle must fall back instead of declaring a complete projected sample',()=>{
  const {cache}=prep([zo(160,172,4.6,5.9)]);
  assert.equal(cache.scoreSegmentCuts(from,to,rect),undefined);
});

test('actual V25 Vân closed fins intercept the narrower-than-one-pixel interior of a same-fin gesture',async()=>{
  const {generate}=await import('../web/generate.js'),{compose}=await import('../web/studio.js');
  const r={left:0,top:0,width:393,height:852};
  const s=compose(generate('fantasy',{seed:1731,growth:.95,edits:[]}), 'fantasy',r.width/r.height);
  const c=s.camera,layer=s.fragments.layer,model=s.model;
  c.position.set(-10.043109644551055,8.549399032395664,21.987236246925363);
  c.quaternion.set(-.09375129286818328,-.2069545066360899,-.0199274524641803,.9736444032124073);
  c.updateMatrixWorld(true);s.scene.updateMatrixWorld(true);
  const a=[160.755,494.863],b=[162.535,494.863];
  const cache=prepareScoreRays(c,r,a,[model,layer],16),ray=new Raycaster();
  const bud=x=>{
    const y=a[1],point=[x,y];
    ray.setFromCamera(new Vector2(x/r.width*2-1,1-y/r.height*2),c);
    const h=cache.hit(ray,point,r);
    return h?.object.geometry.attributes.bud?.getX(h.face.a);
  };
  assert.equal(bud(a[0]),2398444115);assert.equal(bud(b[0]),2398444115);
  assert.equal(bud(161.645),3314439608,'bounded .45 probe for this particular gap');
  const cut=cache.scoreSegmentCuts(a,b,r);
  assert.ok(cut?.some(t=>bud(a[0]+t*(b[0]-a[0]))===3314439608));
  s.dispose();
});

test('actual V25 Trúc visible crosswise fold exposes all four successive stock triangles',async()=>{
  const {generate}=await import('../web/generate.js'),{compose}=await import('../web/studio.js');
  const r={left:0,top:0,width:393,height:852};
  const s=compose(generate('plant',{seed:6787,growth:.62,edits:[]}), 'plant',r.width/r.height);
  const c=s.camera,model=s.model;
  c.position.set(.07187245922134158,.9315145469653748,.623368490269169);
  c.quaternion.set(-.06856533384338559,.01801489335443936,.0012383137707411961,.9974831954431003);
  c.updateMatrixWorld(true);s.scene.updateMatrixWorld(true);
  const a=[263.255,290.863],b=[263.255,292.643];
  const cache=prepareScoreRays(c,r,a,[model,s.fragments.layer],16),ray=new Raycaster();
  const cuts=cache.scoreSegmentCuts(a,b,r);assert.ok(cuts?.length);
  const seen=[];
  for(const t of [0,...cuts,1]){
    const p=[a[0],a[1]+t*(b[1]-a[1])];
    ray.setFromCamera(new Vector2(p[0]/r.width*2-1,1-p[1]/r.height*2),c);
    const h=cache.hit(ray,p,r);assert.equal(h?.object.geometry.attributes.bud.getX(h.face.a),3166114283);
    if(seen.at(-1)!==h.faceIndex)seen.push(h.faceIndex);
  }
  assert.deepEqual(seen,[1543,1542,1495,1496]);s.dispose();
});
