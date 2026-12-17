import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/vendor/three.module.js';
import {surfacePin} from '../web/score-surface.js';
import {encodeWound,resolveWoundFaces,woundVertexData,woundView} from '../web/wound-surface.js';

const bud=207,part='Phiến lá',owner='plant|leaf';
function geometry({lift=0,reordered=false,woundGone=false,owner:changedOwner=bud}={}){
  const model=new T.Group(),g=new T.BufferGeometry(),m=new T.Mesh(g,new T.MeshBasicMaterial());
  const P=[[0,0,lift],[1,0,lift],[1,1,lift],[0,1,lift]];
  const order=reordered?[3,1,0,2]:[0,1,2,3];
  g.setAttribute('position',new T.Float32BufferAttribute(order.flatMap(i=>P[i]),3));
  g.setAttribute('bud',new T.Uint32BufferAttribute(P.map(()=>changedOwner),1));
  g.setAttribute('tissueOrdinal',new T.Uint16BufferAttribute(order,1));
  const indices=woundGone?[0,2,3]:[0,1,2,0,2,3];
  g.setIndex(indices.map(i=>order.indexOf(i)));
  model.add(m);m.name=part;model.updateMatrixWorld(true);
  return {model,g,m};
}
function traceAt(m){
  function pin(x,y,indices){
    const [a,b,c]=indices,p=new T.Vector3(x,y,0);
    return {...surfacePin({object:m,point:p,face:{a,b,c}},[x*100,y*100],owner),target:{part,bud}};
  }
  const line=[pin(.46,.44,[0,1,2]),pin(.49,.46,[0,1,2]),pin(.48,.59,[0,2,3]),pin(.52,.65,[0,2,3])];
  return encodeWound({line,end:line.at(-1)},1);
}
test('persistent wound follows surviving weighted material faces, not original screen or compacted vertex index',()=>{
  const wound=traceAt(geometry().m);assert.ok(wound);
  const evolved=geometry({lift:.73,reordered:true});
  const [mark]=resolveWoundFaces(evolved.model,[{trace:wound,open:false,scar:true,progress:1,hits:1}]);
  assert.equal(mark.hasSurface,true);
  assert(mark.line.every(p=>Math.abs(p.point[2]-.73)<1e-6));
  const ribbon=woundVertexData('plant',[mark]);
  assert(ribbon.positions.length>18);
  assert(ribbon.positions.every((n,i)=>i%3!==2||Math.abs(n-.73)<1e-6),'all pigment lies on real clipped surface');
  assert.equal(ribbon.positions.length,ribbon.colors.length);
});
test('missing or replaced tissue cannot borrow an old wound from a convenient nearby surface',()=>{
  const wound=traceAt(geometry().m);
  const [partial]=resolveWoundFaces(geometry({woundGone:true}).model,[{trace:wound}]);
  assert.equal(partial.line[0],null);
  assert.equal(partial.hasSurface,true);
  const [other]=resolveWoundFaces(geometry({owner:bud+1}).model,[{trace:wound}]);
  assert.equal(other.hasSurface,false);
  const scene=new T.Scene(),{model}=geometry(),layer=woundView(scene,model,'plant');
  layer.sync([{kind:'scar',id:1,at:25,hits:1,trace:wound}],38,'beauty');
  assert(layer.resolved[0].scar&&layer.resolved[0].hasSurface);
  assert.equal(scene.children[0].visible,true);
  layer.sync([],20,'beauty');
  assert.equal(scene.children[0].visible,false);
  layer.sync([{kind:'scar',id:1,at:25,hits:1,trace:wound}],38,'cut');
  assert.equal(scene.children[0].visible,false);
});
