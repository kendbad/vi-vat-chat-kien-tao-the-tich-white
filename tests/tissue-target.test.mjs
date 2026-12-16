import assert from 'node:assert/strict';
import test from 'node:test';
import {tissueTarget,sameTissueTarget} from '../web/tissue-target.js';

const hit=(bud,point=[1,2,3],name='Phiến lá',organ=null)=>({
  object:{name,isMesh:true,userData:organ?{denseOrgans:[[0,6,organ]]}:{},geometry:{
    index:{count:6},getAttribute:k=>k==='bud'?{getX:()=>bud}:null}},
  point:{toArray:()=>point},faceIndex:1,face:{a:3}
});

test('real selected bud plus its surface layer, not a nearby prop, is needed at the exact authored date',()=>{
  const original=tissueTarget('plant',hit(123),{reach:.3});
  assert.ok(original);
  assert.equal(sameTissueTarget(original,tissueTarget('plant',hit(123,[1.008,2,3]),{reach:.3})),true);
  assert.equal(sameTissueTarget(original,tissueTarget('plant',hit(122),{reach:.3})),false);
  assert.equal(sameTissueTarget(original,tissueTarget('plant',hit(123,[1,2,3],'Cánh hoa · nhị'),{reach:.3})),false);
  assert.equal(sameTissueTarget(original,tissueTarget('plant',hit(123,[1.35,2,3]),{reach:.3})),false);
});

test('dense cut rejects a different actual connected organic volume and never retargets limestone',()=>{
  const first=tissueTarget('dense',hit(undefined,[1,2,3],'Quyển diệp · gân cánh','frond:227:1'),{owner:44,reach:.08});
  assert.ok(first);
  const other=tissueTarget('dense',hit(undefined,[1,2,3],'Quyển diệp · gân cánh','frond:227:2'),{owner:44,reach:.08});
  assert.equal(sameTissueTarget(first,other),false);
  const later=tissueTarget('dense',hit(undefined,[1.001,2,3],'Quyển diệp · gân cánh','frond:227:1'),{owner:88,reach:.08});
  assert.equal(sameTissueTarget(first,later),true,'repacked vertex offset can change; actual rooted key cannot');
  assert.equal(first.organ,'frond:227:1');
  assert.equal(tissueTarget('dense',hit(undefined,[1,2,3],'Đá'),null),null);
  assert.equal(tissueTarget('rock',hit(12),{reach:1}),null);
});

test('a rigid trunk is held without a fake flexible pivot and can still retain its exact authored bud',()=>{
  const one=tissueTarget('tree',hit(812,[1,2,3],'Lõi gỗ · vỏ già'),{reach:0},60);
  const two=tissueTarget('tree',hit(812,[1.02,2,3],'Lõi gỗ · vỏ già'),{reach:0},60);
  assert.ok(sameTissueTarget(one,two));
});
