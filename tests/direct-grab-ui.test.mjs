import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('A genuine loose grab clears any armed score, with no dedicated mode or extra timeline control',()=>{
  const html=readFileSync('web/index.html','utf8'),app=readFileSync('web/app.js','utf8');
  assert.doesNotMatch(html,/id="moveFragment"|id="phase(?:Slider|Play|Marks)"/);
  assert.match(html,/id="realmSpeed"/);
  assert.match(app,/onGrab:grabFragment/);
  assert.match(app,/stage\.pick\(ray,scene\.model\)/);
  assert.match(app,/if\(!hit\)return null;\s*clearArmed\(\);\s*haltTime\(\);\s*holdingPiece=true;/);
  assert.match(app,/book\.placeFragment\(record,p\.x,p\.z\)/);
  assert.match(app,/stage\.restorePreview\(record,original\)/);
  assert.doesNotMatch(app,/movingPiece|moveTool\(|Number\.isInteger\(currentTime\(\)\)\|\|!sceneRay/);
});
