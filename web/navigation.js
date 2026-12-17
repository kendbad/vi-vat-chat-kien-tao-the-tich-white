// World-space navigation only. The same intents may later come from another adapter.
import {Vector3 as V, Quaternion, Euler, Spherical, MathUtils as M} from './vendor/three.module.js';
const limit=(v,b)=>M.clamp(v,-b,b);
const clampPolar=n=>M.clamp(n,.002,Math.PI-.002);
const interp=(a,b,s,dt)=>M.lerp(a,b,1-Math.exp(-s*dt));
const gain=x=>Math.sign(x)*Math.pow(Math.abs(x),1.85);
export class Navigation {
  constructor(studio){
    this.studio=studio;this.cam=studio.camera;this.r=studio.frameRadius??studio.radius;
    this.flight=false;this.auto=false;
    this.sph=new Spherical();this.center=new V();this.goal=new V();
    this.h=new V();this.v=new V();this.vel=new V();this.want=new V();
    this.euler=new Euler(0,0,0,'YXZ');
    this.input={ahead:0,side:0,up:0,pitch:0,yaw:0};
    this.takeFrame();
  }
  takeFrame(){
    this.center.copy(this.studio.target);this.goal.copy(this.center);
    this.sph.setFromVector3(this.cam.position.clone().sub(this.center));
    this.desired=this.sph.radius;
    this.r=this.studio.frameRadius??this.studio.radius;
    this.vel.set(0,0,0);this.auto=false;this.frameMoved=false;
  }
  restore(pose){
    this.cam.position.copy(pose.position);this.studio.target.copy(pose.center);
    this.takeFrame();
    this.cam.quaternion.copy(pose.quaternion);
    this.frameMoved=true;this.auto=pose.auto;
    if(pose.flight)this.setFlight(true);
  }
  pose(){
    return {position:this.cam.position.clone(),quaternion:this.cam.quaternion.clone(),center:this.center.clone(),flight:this.flight,auto:this.auto};
  }
  stop(){for(const k in this.input)this.input[k]=0;this.vel.set(0,0,0);}
  setFlight(on){
    if(this.flight===on)return;
    this.flight=on;this.auto=false;this.stop();
    this.frameMoved=true;
    if(on)this.euler.setFromQuaternion(this.cam.quaternion,'YXZ');
    else {
      const d=M.clamp(this.cam.position.distanceTo(this.studio.center),this.r*.14,this.r*4);
      this.cam.getWorldDirection(this.goal).multiplyScalar(d).add(this.cam.position);
      this.center.copy(this.goal);this.sph.setFromVector3(this.cam.position.clone().sub(this.center));
      this.desired=this.sph.radius;
    }
  }
  holdRenderedOrbit(){
    if(this.flight)return;
    // A move may be queued in the orbit but not rendered yet. Score
    // against the last visible camera, not a pose the player never saw.
    this.sph.setFromVector3(this.h.subVectors(this.cam.position,this.center));
    this.goal.copy(this.center);this.desired=this.sph.radius;
    this.auto=false;this.frameMoved=true;
  }
  rotate(dx,dy){
    this.frameMoved=true;
    if(this.flight){
      this.euler.y-=dx*3.3;
      this.euler.x=limit(this.euler.x-dy*3.3,Math.PI*.4995);
    }else {
      this.sph.theta-=dx*4;this.sph.phi=clampPolar(this.sph.phi-dy*4);
    }
  }
  pan(dx,dy){
    if(this.flight)return;
    this.frameMoved=true;
    const scale=2*this.sph.radius*Math.tan(M.degToRad(this.cam.fov*.5));
    this.h.setFromMatrixColumn(this.cam.matrix,0);
    this.v.setFromMatrixColumn(this.cam.matrix,1);
    this.goal.addScaledVector(this.h,-dx*scale).addScaledVector(this.v,dy*scale);
  }
  zoom(f){
    this.frameMoved=true;
    if(!this.flight)this.desired=M.clamp(this.desired*f,this.r*.003,this.r*18);
  }
  focus(point){
    if(this.flight)return;
    this.frameMoved=true;this.auto=false;
    this.goal.copy(point);
    this.desired=M.clamp(this.desired*.37,this.r*.025,this.r*.52);
  }
  step(dt){
    const c=this.cam, r=this.r;
    if(this.flight){
      const {ahead,side,up,pitch,yaw}=this.input;
      this.euler.y-=yaw*dt*1.65;
      this.euler.x=limit(this.euler.x+pitch*dt*1.35,Math.PI*.4995);
      c.quaternion.setFromEuler(this.euler);
      this.want.set(gain(side),gain(up),-gain(ahead)).applyQuaternion(c.quaternion).clampLength(0,1);
      this.want.multiplyScalar(1.22*r);
      if(this.want.lengthSq()<1e-12&&this.vel.lengthSq()<(r*.00005)**2)this.vel.set(0,0,0);
      else this.vel.lerp(this.want,1-Math.exp(-(this.want.lengthSq()<this.vel.lengthSq()?6.9:2.48)*dt));
      c.position.addScaledVector(this.vel,dt);
      c.getWorldDirection(this.center).multiplyScalar(r*.3).add(c.position);
      this.goal.copy(this.center);
    }else {
      if(this.auto)this.sph.theta+=dt*.13;
      this.center.lerp(this.goal,1-Math.exp(-11*dt));
      this.sph.radius=interp(this.sph.radius,this.desired,13,dt);
      c.position.setFromSpherical(this.sph).add(this.center);c.lookAt(this.center);
    }
    const d=c.position.distanceTo(this.studio.frameCenter??this.studio.center);
    // Near and far move coherently with specimen scale; no distance-based geometry swaps.
    const near=Math.max(.00027*r,(d-r)*.018);
    const far=Math.max(r*6,d+2.5*r);
    if(Math.abs(c.near-near)>near*.002||Math.abs(c.far-far)>far*.002){
      c.near=near;c.far=far;c.updateProjectionMatrix();
    }
    c.updateMatrixWorld();
  }
}

