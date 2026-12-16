import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import {Raycaster} from '../web/vendor/three.module.js';
import {generate} from '../web/generate.js';
import {pack,unpack} from '../web/wire.js';
import {compose} from '../web/studio.js';
import {prepareScoreRays} from '../web/score-rays.js';
import {surfacePin} from '../web/score-surface.js';
import {SurfaceScore} from '../web/cut-score.js';
import {hitEdit} from '../web/edits.js';
import {captureScoreGrip,matchScoreGrip} from '../web/score-grip.js';
import {scoreOwner,sameTissueTarget,tissueTarget} from '../web/tissue-target.js';

// The real packed, welded tree. One 44 CSS px slice of this trunk crosses
// more than ten meristem IDs, even though the finger only moves sideways.
const rect={left:0,top:0,width:390,height:704};
const {payload,transfers}=pack(generate('tree',{seed:1731,growth:1,edits:[],treeBehavior:'original'}));
const studio=compose(unpack(structuredClone(payload,{transfer:transfers})),'tree',rect.width/rect.height);
const {camera,model,radius}=studio;
studio.frame(rect.width/rect.height,{w:.8,h:421/704,shiftY:-73/704});
after(()=>studio.dispose());
const rays=prepareScoreRays(camera,rect,[187,392],[model],36),ray=new Raycaster();
function sample([x,y]){
  ray.setFromCamera({x:x/rect.width*2-1,y:1-y/rect.height*2},camera);
  const h=rays.hit(ray,[x,y],rect);
  if(!h)return {air:true,screen:[x,y]};
  const target=tissueTarget('tree',h,{reach:0},radius);
  const owner=scoreOwner(target);
  return {...surfacePin(h,[x,y],owner),target,hit:h};
}
test('a primary trunk is a single scoring surface; edit and replay still require each exact ring',()=>{
  const a=sample([166,399]),b=sample([183,399]),leaf=sample([188,375]);
  assert.notEqual(a.target.bud,b.target.bud);
  assert.equal(a.owner,b.owner,'a swipe stays on this trunk despite changing ring');
  assert.equal(sameTissueTarget(a.target,{...a.target,bud:b.target.bud}),false);
  assert.notEqual(leaf.owner,a.owner);
  assert.equal(leaf.target.scoreAxis,undefined,'a leaf on this individual is still separate');
  const join=sample([189,399]);
  assert.equal(join.hit.object,a.hit.object,'collars share the indexed bark mesh');
  assert.notEqual(join.owner,a.owner,'but must not share scoring ownership');
  assert.equal(join.target.scoreAxis,undefined);
  assert.equal(sameTissueTarget(a.target,{...a.target,scoreAxis:undefined}),false);
});
test('touch from air and mouse on trunk both score; neither trace extends into air or a welded collar',()=>{
  for(const kind of ['touch','mouse']){
    const x=kind==='touch'?159:166,y=399;
    const score=new SurfaceScore(sample([x,y]),sample,{kind,airStart:kind==='touch',preservePrefix:true,
      segmentCuts:(a,b)=>rays.scoreSegmentCuts(a,b,rect)});
    for(let n=x+4;n<=218;n+=4)assert.ok(score.move([n,y]));
    const mark=score.lock();
    assert.ok(mark,kind+' must lock a verified trace');
    assert.ok(mark.end.screen[0]>x+10);
    assert.ok(mark.end.screen[0]<189,'no continuation onto the next tissue');
    assert.ok(mark.line.every(p=>p.target.part==='Lõi gỗ · vỏ già'&&p.screen[0]>163));
    assert.ok(new Set(mark.line.map(p=>p.target.bud)).size>=3);
  }
});

test('a short grazing ridge cannot consume the rest of a fast trunk swipe or bridge the step',()=>{
  const sampleRidge=([x,y],previous)=>{
    // Same trunk on both sides, but the depth check rejected the join.
    if(x<2)return {screen:[x,y],air:true};
    if(previous&&previous.screen[0]<5&&x>=5)return null;
    return {screen:[x,y],owner:'shaft',restartAfterRidge:true};
  };
  const start=sampleRidge([0,0]);
  const score=new SurfaceScore(start,sampleRidge,{kind:'touch',airStart:true,preservePrefix:true,segmentCuts:()=>[.5]});
  assert.ok(score.move([16,0]));
  const mark=score.lock();
  assert.ok(mark);
  assert.ok(mark.line.every(pin=>pin.screen[0]>=5),'discard the incomplete first island; never join the two');
  assert.equal(mark.end.screen[0],16);
});

test('a physical grip must prove extraction above the exact scored ring; grabbing the stump cannot commit',()=>{
  const cut=sample([180,399]);
  const edit=hitEdit('tree','surface',cut.hit,radius,1);
  assert.equal(edit.bud,cut.target.bud);
  const gripAt=p=>{
    const pin=sample(p);
    assert.equal(pin.owner,cut.owner);
    return captureScoreGrip('tree',pin.hit,ray,model);
  };
  const upper=gripAt([186,393]),lower=gripAt([183,406]);
  assert.ok(upper&&lower);
  const result=generate('tree',{seed:1731,growth:1,edits:[edit],treeBehavior:'original',extractDetached:true});
  const action={at:edit.at,editIndex:0};
  assert.equal(result.detached.length,1);
  assert.equal(matchScoreGrip(upper,result,action)?.key,result.detached[0].key);
  assert.equal(matchScoreGrip(lower,result,action),null);
});
