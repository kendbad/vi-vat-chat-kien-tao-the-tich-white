import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('A genuine loose grab preserves durable wounds, with no dedicated mode or extra timeline control',()=>{
  const html=readFileSync('web/index.html','utf8'),app=readFileSync('web/app.js','utf8');
  assert.doesNotMatch(html,/id="moveFragment"|id="phase(?:Slider|Play|Marks)"/);
  assert.match(html,/id="realmSpeed"/);
  assert.match(app,/onGrab:grabFragment/);
  assert.match(app,/stage\.pick\(ray,scene\.model\)/);
  assert.match(app,/if\(!hit\|\|!stage\.lift\(hit\.record\)\)return null;\s*holdingPiece=true;/);
  const live=app.slice(app.indexOf('function grabFragment('),app.indexOf('function editTool('));
  assert.doesNotMatch(live,/haltTime\(|realmClock\.hold\(|afterTimeStops\(/);
  assert.doesNotMatch(app.slice(app.indexOf('function canRunTime()'),app.indexOf('function hasTimeAhead(')),/holdingPiece|holdingTissue|fragments\.active|pendingScore/);
  assert.match(live,/invalidatePreview\(\);\s*Promise.resolve\(timeRun\)/);
  const pickup=live.slice(0,live.indexOf('const cameraHitPoint'));
  assert.match(pickup,/return carryScorePiece\(scene,/);
  assert.doesNotMatch(pickup,/previewPlacement|new Vector3\(0,1,0\)/);
  assert.match(app,/book\.placeFragment\(record,drop\.x,drop\.z\)/);
  assert.match(app,/stage\.cancelCarry\(record/);
  assert.doesNotMatch(app,/movingPiece|moveTool\(|Number\.isInteger\(currentTime\(\)\)\|\|!sceneRay/);
});
