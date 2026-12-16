import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ScoreDwell} from '../web/score-dwell.js';

function fixture(){
  let now=0,next=0;
  const tasks=new Map(),fired=[],timer=new ScoreDwell({
    now:()=>now,schedule:(fn,delay)=>{const id=++next;tasks.set(id,{fn,due:now+delay});return id;},
    clear:id=>tasks.delete(id)
  });
  return {timer,fired,tasks,arm:(token,point)=>timer.update(token,point,job=>fired.push(job)),
    advance(to){
      now=to;
      for(const [id,task] of [...tasks])if(task.due<=now){tasks.delete(id);task.fn();}
    }};
}

test('a verified stationary endpoint fires once after a full monotonic hold; tiny jitter stays anchored',()=>{
  const a=fixture(),trace={};
  assert(a.arm(trace,[10,20]));
  a.advance(217);assert(a.arm(trace,[10.5,20.2]));
  a.advance(419);assert.deepEqual(a.fired,[]);
  a.advance(420);assert.equal(a.fired.length,1);
  assert.deepEqual(a.fired[0].point,[10,20]);
  assert.equal(a.fired[0].token,trace);
  assert.equal(a.timer.pending,false);
  a.advance(980);assert.equal(a.fired.length,1);
});

test('cumulative jitter over 2px restarts; cancel suppresses even a callback already queued',()=>{
  const a=fixture(),trace={};
  a.arm(trace,[20,30]);const old=[...a.tasks.values()][0].fn;
  a.advance(250);a.arm(trace,[21.6,30]);
  a.advance(350);a.arm(trace,[22.1,30]);
  old();a.advance(769);assert.equal(a.fired.length,0);
  const latest=[...a.tasks.values()][0].fn;
  a.timer.cancel();a.advance(1000);latest();
  assert.equal(a.fired.length,0);
  assert.equal(a.timer.pending,false);
});

test('a changed score identity and an invalid input cannot spend time on an older trace',()=>{
  const a=fixture();a.arm({},[20,30]);a.advance(350);const next={};
  a.arm(next,[20,30]);a.advance(420);assert.equal(a.fired.length,0);
  assert(!a.arm(next,[20,NaN]));a.advance(1000);assert.equal(a.fired.length,0);
  a.arm(next,[20,30]);a.advance(1420);assert.equal(a.fired[0].token,next);
});

test('the app clears a pending detach mark immediately when the whole interaction is canceled',()=>{
  const source=readFileSync(new URL('../web/app.js',import.meta.url),'utf8');
  const between=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b));
  const cancelPlacement=between('function cancelPlacement(', 'function sceneRay(');
  const cancelDetachOnly=between('  function cancelDetachOnly(', '  function watchScoreHold(');
  const clearScoreTicket=source.includes('function clearScoreTicket(')?
    between('function clearScoreTicket(', 'function clearArmed('):'function clearScoreTicket(){}';
  const run=Function(`
    let ticket={detachOnly:true,done:false},pendingScore=ticket,scoreOverlayTicket=ticket,visible=true;
    const clearArmed=()=>{},drawScore=()=>{visible=false;scoreOverlayTicket=null;},paintTime=()=>{};
    ${clearScoreTicket}
    ${cancelPlacement}
    ${cancelDetachOnly}
    const adapter={cancelGrab:cancelDetachOnly};
    cancelPlacement();
    if(pendingScore)throw Error('stale authoring permission');
    const cleared=!visible;
    visible=true;scoreOverlayTicket={anotherGesture:true};
    clearScoreTicket(ticket);
    return [cleared,visible];
  `);
  assert.deepEqual(run(),[true,true],'cancel removes only the current ticket’s visual mark');
});
