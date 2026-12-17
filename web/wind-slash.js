// World-space wind front. The renderer never decides what was damaged:
// only the separately ray-tested, first visible connected run can do so.
import {BufferGeometry,Float32BufferAttribute,Mesh,MeshBasicMaterial,DoubleSide,Vector3} from './vendor/three.module.js';

const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const gap=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);

// Pointer timestamps, not CPU or render time. Capture the velocity of the
// actual passage across tissue. A fast flick in empty air *after* a wound,
// pointer jitter, or sitting at the endpoint never increases its severity.
export class SweepForce {
  constructor(start,stamp,rect){
    this.scale=clamp(Math.min(rect.width,rect.height),320,800);
    this.samples=[{point:start,stamp}];
    this.power=0;this.seen=null;
  }
  advance(point,stamp,selection){
    const q=this.samples,last=q.at(-1);
    if(!Number.isFinite(stamp)||!Number.isFinite(last.stamp)||stamp<last.stamp||
       gap(point,last.point)<.1)return this.power;
    q.push({point,stamp});
    while(q.length>2&&stamp-q[1].stamp>90)q.shift();
    const first=q[0],distance=gap(point,first.point);
    const dt=Math.max(14,stamp-first.stamp);
    const speed=distance*1000/(dt*this.scale);
    const energy=clamp((speed-.45)/1.25,0,1)*clamp(distance/(.049*this.scale),0,1);
    if(selection&&selection.end!==this.seen){
      this.seen=selection.end;
      this.power=Math.max(this.power,energy);
    }
    return energy;
  }
  get heavy(){return this.power>=.85;}
}

const vertex=(i,j)=>i*3+j;
export class WindSlash {
  constructor(){
    const paint=new MeshBasicMaterial({vertexColors:true,transparent:true,side:DoubleSide,
      depthTest:true,depthWrite:false,toneMapped:false,forceSinglePass:true});
    this.mesh=new Mesh(new BufferGeometry(),paint);
    this.mesh.name='Trảm gió';this.mesh.frustumCulled=false;
    this.mesh.userData.visualOnly=true;
    this.mesh.renderOrder=4;
    this.clear();
  }
  get active(){return this.mesh.visible&&this.released===null;}
  clear(){
    this.mesh.removeFromParent();this.mesh.visible=false;this.released=null;
    this.mesh.position.setScalar(0);
  }
  release(now){
    if(this.mesh.visible)this.released=now;
  }
  step(stage,now,reduced=false){
    const mesh=this.mesh;
    if(!mesh.visible)return false;
    if(mesh.parent!==stage.scene)stage.scene.add(mesh);
    if(this.released===null)return false;
    const t=clamp((now-this.released)/(reduced?85:295),0,1);
    if(t>=1){this.clear();return false;}
    mesh.material.opacity=(1-t)**1.75;
    if(!reduced)mesh.position.copy(this.launch).multiplyScalar(this.depth*t*.065);
    return true;
  }
  draw(stage,rect,path,selection,force){
    if(!path||path.length<2)return this.clear();
    const {camera}=stage,mesh=this.mesh;
    const hits=selection?.line;
    const target=hits?new Vector3().fromArray(hits[Math.floor(hits.length/2)].point):stage.target;
    const z=target.clone().project(camera).z;
    if(!Number.isFinite(z)||Math.abs(z)>=1)return this.clear();
    const depth=-target.clone().applyMatrix4(camera.matrixWorldInverse).z;
    const pixel=2*depth*Math.tan(camera.fov*Math.PI/360)/rect.height;
    // Sparse touch packets still need a visible central crest.
    if(path.length===2)path=[path[0],path[0].map((v,i)=>(v+path[1][i])/2),path[1]];
    const positions=[],colors=[],indices=[],arc=[0];
    for(let i=1;i<path.length;i++)arc.push(arc[i-1]+gap(path[i],path[i-1]));
    const length=arc.at(-1);
    if(!(length>0))return this.clear();
    const width=clamp(length*.068,2.5,9)*(1+.62*force);
    for(let i=0;i<path.length;i++){
      const a=path[Math.max(0,i-1)],b=path[Math.min(i+1,path.length-1)];
      const [x,y]=path[i],d=Math.max(.01,gap(a,b));
      const t=arc[i]/length,arch=Math.sin(Math.PI*t)**.6;
      const tip=.11+.89*arch;
      // Offset the two lips independently in depth. This tapered crescent
      // travels *into* the scene upon release, and can be occluded by wood.
      for(let j=0;j<3;j++){
        const offset=[-width,.02,width*.34][j]*tip;
        const X=x-(b[1]-a[1])*offset/d,Y=y+(b[0]-a[0])*offset/d;
        const v=new Vector3((X-rect.left)*2/rect.width-1,1-(Y-rect.top)*2/rect.height,z).unproject(camera);
        const pull=(j===1?width*1.35:width*.25)*tip+2;
        v.lerp(camera.position,Math.min(.12,pixel*pull/depth));
        positions.push(v.x,v.y,v.z);
        if(j===1)colors.push(1,.96,.71,.97*tip);
        else colors.push(.14,.76,.79,0);
        if(i&&j<2){
          const k=vertex(i,j);
          indices.push(k-3,k,k+1,k-3,k+1,k-2);
        }
      }
    }
    const g=new BufferGeometry();
    g.setAttribute('position',new Float32BufferAttribute(positions,3));
    g.setAttribute('color',new Float32BufferAttribute(colors,4));
    g.setIndex(indices);
    mesh.geometry.dispose();mesh.geometry=g;
    mesh.position.setScalar(0);mesh.material.opacity=1;this.released=null;
    mesh.visible=true;this.depth=depth;
    this.launch=camera.getWorldDirection(new Vector3());
    if(mesh.parent!==stage.scene)stage.scene.add(mesh);
  }
}
