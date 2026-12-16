import A from 'node:assert/strict';
import test from 'node:test';
import * as T from '../web/vendor/three.module.js';
import {surfacePin} from '../web/score-surface.js';
import {generate} from '../web/generate.js';
import {compose} from '../web/studio.js';
import {scoreFaceMask as path} from '../web/score-face-mask.js';
const rect={left:41,top:37,width:200,height:200},camera=()=>new T.PerspectiveCamera(90,1,1,10);
function pins(vertices,rows){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(vertices.flat(),3));g.setIndex(rows.flat());
  const object=new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide}));object.updateMatrixWorld(true);
  return rows.map(indices=>({object,indices}));
}
const poly=d=>{
  A.equal(typeof d,'string','SVG mask path exists');
  return [...d.matchAll(/M([^Z]+)Z/g)].map(m=>m[1].split('L').map(v=>v.split(/\s+/).map(Number)));
};
const area=q=>q.reduce((r,a,i)=>{const b=q[(i+1)%q.length];return r+a[0]*b[1]-a[1]*b[0]},0);

test('deduplicates only exact faces on the same mesh and gives all SVG polygons one winding',()=>{
  const p=pins([[-.6,-.6,-2],[.6,-.6,-2],[.2,.5,-2],[-.4,.5,-2]],[[0,1,2],[0,3,2]]);
  const duplicate={...p[0],indices:[2,1,0]};
  const q=poly(path([p[0],p[1],duplicate,p[1]],camera(),rect));
  A.equal(q.length,2);A.ok(q.every(z=>z.length===3&&area(z)>0));
  const other=pins([[-.6,-.6,-3],[.6,-.6,-3],[.2,.5,-3]],[[0,1,2]])[0];
  A.equal(poly(path([p[0],other],camera(),rect)).length,2);
});

test('clips a partial near-plane/source face to its real visible frustum polygon',()=>{
  const [pin,hidden]=pins([
    [-.1,.1,-.5],[-.4,-.3,-2],[.4,-.3,-2],
    [-.1,.1,-.5],[-.4,-.3,-.5],[.4,-.3,-.5]],[[0,1,2],[3,4,5]]);
  const q=poly(path([pin,hidden],camera(),rect));
  A.equal(q.length,1);A.equal(q[0].length,4);
  A.ok(q[0].every(([x,y])=>x>=rect.left&&x<=rect.left+rect.width&&y>=rect.top&&y<=rect.top+rect.height));
  A.equal(path([hidden],camera(),rect),'');
});

test('never gives a mask to air, nonfinite/missing vertices, a line, or wholly clipped faces',()=>{
  const [bad,line,off]=pins([[NaN,0,-2],[-.5,.2,-2],[-.1,.2,-2],
    [0,0,-2],[.1,.1,-2],[.2,.2,-2],[3,0,-2],[4,.2,-2],[3,.5,-2]],[[0,1,2],[3,4,5],[6,7,8]]);
  A.equal(path([null,{},bad,line,off,{...line,indices:[3,4,10000]}],camera(),rect),'');
  A.equal(path([],camera(),rect),'');
  A.equal(path([line],camera(),{...rect,width:0}),'');
});

test('real first-visible Trúc Liên pins clip to the original sampled petals, not a screen dot',()=>{
  const R={left:14,top:17,width:393,height:852},g=generate('plant',{seed:6787,growth:.62,edits:[]});
  const S=compose(g,'plant',R.width/R.height),c=S.camera,ray=new T.Raycaster();
  c.position.set(.07187245922134,.93151454696537,.62336849026917);
  c.lookAt(.04682894483225,.83571428571429,-.06973405072406);c.updateMatrixWorld(true);
  const xy0=[[263.255,290.863],[263.255,291.605],[263.255,291.753],[263.255,292.643]];
  try{
    const marks=xy0.map(([x,y])=>{
      ray.setFromCamera(new T.Vector2(x/R.width*2-1,1-y/R.height*2),c);
      const h=ray.intersectObject(S.model,true)[0];
      A.equal(h.object.geometry.attributes.bud.getX(h.face.a),3166114283);
      return {...surfacePin(h,[R.left+x,R.top+y],3166114283),face:h.faceIndex};
    });
    A.deepEqual(marks.map(p=>p.face),[1543,1542,1495,1496]);
    const q=poly(path([...marks,marks[0]],c,R));A.equal(q.length,marks.length);
    const contains=(t,pt)=>t.every((p,i)=>{
      const n=t[(i+1)%t.length];
      return (n[0]-p[0])*(pt[1]-p[1])-(n[1]-p[1])*(pt[0]-p[0])>=-1e-8;
    });
    A.ok(marks.every((p,i)=>contains(q[i],p.screen)));
    A.ok(!q.some(t=>contains(t,[R.left+200,R.top+45])),'air cannot render an endpoint');
  }finally{S.dispose()}
});
