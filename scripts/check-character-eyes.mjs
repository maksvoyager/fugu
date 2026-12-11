import assert from 'node:assert/strict';
import { updateEyeClosures } from '../src/character-mesh.js';
import { FUGU_PROFILES } from '../src/fugu-rig.js';
import { TURTLE_PROFILES } from '../src/turtle-rig.js';
import { JELLYFISH_PROFILES } from '../src/jellyfish-rig.js';
import { WORLDS } from '../src/worlds.js';

for (const [world,profiles,side] of [['fugu',FUGU_PROFILES,'left'],['turtle',TURTLE_PROFILES,'right'],['jellyfish',JELLYFISH_PROFILES,'left']]) {
  const config=WORLDS[world].characters[4],profile=profiles[4];
  assert.ok(config.texturePath.endsWith('level5-open.png'));
  assert.ok(config.winkTexturePath.endsWith('level5.png'));
  assert.ok(config.winkTextureKey);
  assert.equal(profile.winkEye,side);
  assert.ok(profile.eyes.every(eye=>eye.gaze>0),'Both eyes are open and can look around.');
  const rig={profile,winkAt:.30,blinkAt:.70,doubleBlink:true};
  rig.winkReadyAt=900;
  updateEyeClosures(rig,.30+100/profile.cycleDuration,500);
  assert.equal(rig.blinkLeft,0);assert.equal(rig.blinkRight,0,'A new character first appears with both eyes open.');
  for(const phase of [0,.10,.29,.50,.70+profile.blinkDuration/2]) {
    updateEyeClosures(rig,phase);
    assert.equal(rig.blinkLeft,0);assert.equal(rig.blinkRight,0);
  }
  updateEyeClosures(rig,.30+100/profile.cycleDuration);
  assert.ok((side==='left'?rig.blinkLeft:rig.blinkRight)>.999);
  assert.equal(side==='left'?rig.blinkRight:rig.blinkLeft,0,'The other eye stays open.');
  updateEyeClosures(rig,.30+200/profile.cycleDuration+.01);
  assert.equal(rig.blinkLeft,0);assert.equal(rig.blinkRight,0);
}
assert.ok(TURTLE_PROFILES[3].eyes.every(eye=>eye.gaze===0));
assert.ok(JELLYFISH_PROFILES[3].eyes.every(eye=>eye.gaze===0));
assert.ok(FUGU_PROFILES[7].eyes.every(eye=>eye.gaze===0));
console.log('[Eyes] All 3 former winks: open default art, open gaze, one eye closes briefly and reopens; closed-eye smiles/sleep preserved.');
