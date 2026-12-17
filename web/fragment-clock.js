// Presentation time, not the living-world clock or a stored edit phase.
export const MAX_VISIBLE_FALL_STEP_MS=1000/24;
export class FragmentPresentationClock {
  constructor(){this.reset();}
  reset(){this.elapsed=0;this.pause();}
  pause(){this.last=null;}
  seek(t){
    if(Number.isFinite(t))this.elapsed=Math.max(this.elapsed,t);
    this.pause();return this.elapsed;
  }
  frame(ms,active){
    if(!active){this.pause();return this.elapsed;}
    if(!Number.isFinite(ms))return this.elapsed;
    if(this.last===null){
      // The exact launch pose must be presented first, even when a
      // Worker, shader compilation or another tab delayed this draw.
      this.last=ms;return this.elapsed;
    }
    if(ms>this.last){
      const dt=Math.min(MAX_VISIBLE_FALL_STEP_MS,ms-this.last);
      this.last=ms;
      // Playback uses the same deterministic rigid-pose curve. Do not
      // jump across its contact just to repay unpresented wall time.
      this.elapsed+=dt*.001;
    }
    return this.elapsed;
  }
}
