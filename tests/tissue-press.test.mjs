import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.module.js';
import {isTissuePress,tissuePressSection} from '../web/tissue-press.js';
import {surfacePin} from '../web/score-surface.js';

test('a local press is short, inward and uses a stable first finger, not speed or dwell',()=>{
  assert(isTissuePress([100,300],[112,300],[100,300],[108,300]));
  for(const [a,b,c,d] of [
    [[100,300],[112,300],[104,300],[108,300]], // no anchor
    [[100,300],[112,300],[100,300],[112,300]], // holding still
    [[100,300],[112,300],[100,300],[116,300]], // moving away
    [[100,300],[112,300],[100,300],[112,304]], // lateral stroke
    [[100,300],[124,300],[100,300],[111,300]], // swipe, not press
    [[100,300],[143,300],[100,300],[139,300]]]) // unrelated distant point
    assert(!isTissuePress(a,b,c,d));
});

function prism({width=.024,name='Phiến lá',shaded=false}={}){
  const h=.2,w=width/2,d=.002;
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([
    -w,-h,d,w,-h,d,w,h,d,-w,h,d,-w,-h,-d,w,-h,-d,w,h,-d,-w,h,-d
  ],3));
  g.setAttribute('fibre',new T.Float32BufferAttribute([0,0,0,1,0,0,1,1,0,0,1,0,0,0,0,1,0,0,1,1,0,0,1,0],3));
  g.setAttribute('bud',new T.Uint32BufferAttribute(Array(8).fill(47),1));
  g.setAttribute('tissueOrdinal',new T.Uint32BufferAttribute([0,1,2,3,4,5,6,7],1));
  g.setIndex([0,1,2,0,2,3,5,4,7,5,7,6,1,5,6,1,6,2,4,0,3,4,3,7,3,2,6,3,6,7,4,5,1,4,1,0]);
  g.computeVertexNormals();
  const object=new T.Mesh(g,new T.MeshBasicMaterial({side:T.FrontSide}));object.name=name;object.updateMatrixWorld(true);
  const camera=new T.PerspectiveCamera(36,1,.001,10),rect={left:0,top:0,width:240,height:240};
  camera.position.set(0,0,1);camera.lookAt(0,0,0);camera.updateMatrixWorld();
  const ray=new T.Raycaster();
  function sample(p){
    ray.setFromCamera(new T.Vector2(p[0]/120-1,1-p[1]/120),camera);
    const hit=ray.intersectObject(object)[0];
    if(shaded&&p[0]<118)return null; // a nearer unowned surface, not open air
    if(!hit)return {air:true};
    return {...surfacePin(hit,p,'47'),hit,faceIndex:hit.faceIndex};
  }
  return {sample,camera,rect,radius:1};
}

test('press needs a complete narrow visible closed cross-section at an actual distal point',()=>{
  const p=prism(),nearTip=p.sample([120,87]);
  const close=tissuePressSection({...p,pin:nearTip});
  assert(close?.section?.layer==='leaf'&&close.section.edges.length>=3);
  assert(close.selection.line.every(q=>q.owner==='47'));
  for(const x of [
    {...p,pin:p.sample([120,141])}, // stump / proximal tissue
    {...p,pin:p.sample([131,87])}, // no touch
    {...prism({width:.06}),pin:null},
    {...prism({shaded:true}),pin:undefined},
    {...prism({name:'Thân · mạch nước'}),pin:null}
  ]){
    assert.equal(tissuePressSection({...x,pin:x.pin??x.sample([120,87])}),null);
  }
});
