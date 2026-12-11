import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(process.argv[2]).href);
const browser = await chromium.launch({ headless: true, executablePath: process.argv[3] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
const page = await context.newPage();
const errors = [], failed = [], requests = [];
page.on('pageerror', e => errors.push(e.message));
page.on('response', r => { if(r.status() >= 400) failed.push(r.url()); });
page.on('request', r => requests.push(r.url()));
// Test-only access to the actual scene; production source remains unchanged.
await page.route('http://bloop.test/**', async route => {
  const path = new URL(route.request().url()).pathname.slice(1) || 'index.html';
  const ext = path.split('.').pop();
  const mime = {html:'text/html',js:'text/javascript',css:'text/css',json:'application/json',png:'image/png',svg:'image/svg+xml',mp3:'audio/mpeg',wav:'audio/wav',ttf:'font/ttf'};
  try {
    let body = await readFile(path);
    if(path === 'src/game.js') body = Buffer.from(body.toString('utf8').replace('type: Phaser.AUTO,', process.argv.includes('--canvas') ? 'type: Phaser.CANVAS,' : 'type: Phaser.AUTO,') + '\nwindow.__qaGame = game; window.__qaRestart = restartGame;\n');
    await route.fulfill({ contentType: mime[ext] || 'application/octet-stream', body });
  } catch { await route.fulfill({status:404,body:'Not found'}); }
});
await context.addInitScript(() => {
  if(localStorage.getItem('qa-seeded')) return;
  localStorage.setItem('qa-seeded','true');
  localStorage.setItem('fugu-merge-language','ru');
  localStorage.setItem('fugu-merge-selected-world','jellyfish');
  localStorage.setItem('fugu-merge-collection-fugu','[1,3]');
  localStorage.setItem('fugu-merge-best-score-fugu','123');
  localStorage.setItem('fugu-merge-sound-enabled','false');
  localStorage.setItem('fugu-merge-ambient-enabled','false');
});
const ready = async world => {
  await page.waitForFunction(id => {
    const s = window.__qaGame?.scene.getScene('FruitScene');
    return s?.world.id === id && s.scene.isActive() && document.querySelector('#world-loading').hidden;
  }, world, { timeout: 30000 });
};
const switchWorld = async id => {
  await page.evaluate(() => window.__qaGame.scene.getScene('FruitScene').openMainMenu());
  await page.locator('#worlds-button').click();
  assert.equal(await page.locator('.world-card').count(), 3);
  await page.locator('.world-card.world-' + id + ' button').click();
  await ready(id);
  const classes = await page.locator('#game-wrap').getAttribute('class');
  for(const other of ['fugu','jellyfish','turtle']) assert.equal(classes.includes('world-' + other), other === id);
};
try {
 await page.goto('http://bloop.test/'); await ready('jellyfish'); await page.locator('#play-button').click();
 await page.waitForFunction(()=>window.__qaGame.scene.getScene('FruitScene').currentFruit?.isHeld);
 const canvas=process.argv.includes('--canvas');
 const rigged=await page.evaluate(()=>!!window.__qaGame.scene.getScene('FruitScene').currentFruit.characterRig);
 assert.equal(rigged,!canvas);
 if(!canvas) {
  await page.evaluate(()=>{
   const s=window.__qaGame.scene.getScene('FruitScene');
   window.__allTurtles=[s.currentFruit,...Array.from({length:8},(_,i)=>s.createFruit(130+(i%3)*120,220+Math.floor(i/3)*180,i+1))];
   if(window.__allTurtles.some(f=>!f.characterRig || f.characterRig.kind!=='jellyfish' || !f.characterGlow)) throw new Error('All 9 levels need their own rig.');
  });
  const before=await page.evaluate(()=>{
   const s=window.__qaGame.scene.getScene('FruitScene');window.__tested=s.currentFruit;
   return {phase:s.currentFruit.idleState.phase,vertex:s.currentFruit.characterRig.mesh.vertices[200].x};
  });
  await page.waitForTimeout(180);
  const moved=await page.evaluate(()=>({phase:window.__tested.idleState.phase,vertex:window.__tested.characterRig.mesh.vertices[200].x}));
  assert.notEqual(before.phase,moved.phase);
  await page.evaluate(()=>window.__qaGame.scene.getScene('FruitScene').setPaused(true));
  const paused=await page.evaluate(()=>({phase:window.__tested.idleState.phase,x:window.__tested.characterRig.mesh.vertices[200].x,dirty:window.__tested.characterRig.mesh.ignoreDirtyCache,all:window.__allTurtles.map(f=>[f.idleState.phase,f.characterRig.mesh.vertices[200].x,f.characterRig.mesh.ignoreDirtyCache,f.characterGlow?.alpha,f.characterGlow?.scaleX])}));
  await page.waitForTimeout(180);
  const still=await page.evaluate(()=>({phase:window.__tested.idleState.phase,x:window.__tested.characterRig.mesh.vertices[200].x,dirty:window.__tested.characterRig.mesh.ignoreDirtyCache,all:window.__allTurtles.map(f=>[f.idleState.phase,f.characterRig.mesh.vertices[200].x,f.characterRig.mesh.ignoreDirtyCache,f.characterGlow?.alpha,f.characterGlow?.scaleX])}));
  assert.deepEqual(still,paused);assert.equal(still.dirty,false);
  await page.locator('#continue-button').click();
  await page.waitForTimeout(80);
  assert.ok(await page.evaluate(()=>window.__tested.idleState.phase!==0 && window.__tested.characterRig.mesh.ignoreDirtyCache));
  await page.touchscreen.tap(180,620);
  assert.ok(await page.evaluate(()=>!window.__tested.isHeld && Number.isFinite(window.__tested.characterRig.releaseAt)));
  const cleanup=await page.evaluate(()=>{
   const s=window.__qaGame.scene.getScene('FruitScene'), f=window.__tested;
   for(const extra of window.__allTurtles.slice(1)) s.removeFruit(extra);
   const other=s.createFruit(270,320,0);s.mergeFruits(f,other);
   return {removed:f.removed,active:f.characterRig.mesh.active,scene:!!f.characterRig.mesh.scene,idle:f.idleTween,float:f.floatTween,vertices:f.characterRig.mesh.vertices.length};
  });
  assert.deepEqual(cleanup,{removed:true,active:false,scene:false,idle:null,float:null,vertices:0});
  await page.evaluate(()=>window.__qaGame.scene.getScene('FruitScene').closeFishUnlock(true));
  const load=await page.evaluate(async()=>{
   const s=window.__qaGame.scene.getScene('FruitScene');
   s.matter.world.pause();s.tweens.pauseAll();s.time.paused=true;
   for(const f of [...s.fruits.values()]) s.removeFruit(f);
   if(s.currentFruit?.isHeld) {s.disposeWorldCharacterEffects(s.currentFruit);s.currentFruit.visual.destroy();}
   s.currentFruit=null;
   const module=await import('./src/jellyfish-rig.js');const specimens=[];
   for(let i=0;i<40;i++) specimens.push(s.createFruit(70+(i%8)*57,200+Math.floor(i/8)*90,i%9));
   const start=performance.now();
   for(let tick=0;tick<120;tick++) for(const f of specimens) module.updateJellyfishRig(f.characterRig,tick/120,100000+tick*34);
   const msPerTick=(performance.now()-start)/120;
   const vertices=specimens[0].characterRig.mesh.vertices.length;
   const glowing=specimens.every(f=>!!f.characterGlow&&f.idleProfile.glowScale>1);
   if(!glowing) throw new Error('All jellyfish keep their glow.');
   const children=s.children.length;
   for(const f of specimens) s.removeFruit(f);
   return {count:40,vertices,msPerTick,objectsRemoved:children-s.children.length,remaining:s.fruits.size};
  });
  assert.equal(load.remaining,0);assert.ok(load.objectsRemoved>=40);
  console.log('WebGL jellyfish',JSON.stringify({pause:true,release:true,cleanup,load}));
 } else {
  const fallback=await page.evaluate(()=>{
   const s=window.__qaGame.scene.getScene('FruitScene');
   return Array.from({length:9},(_,i)=>{const f=s.createFruit(270,250,i);const ok=!f.characterRig&&!!f.idleTween;s.removeFruit(f);return ok;});
  });
  assert.ok(fallback.every(Boolean));
  console.log('Canvas fallback: all 9 original sprites + existing idle animation.');
 }
 const mergeLevels=await page.evaluate(()=>{
  const s=window.__qaGame.scene.getScene('FruitScene');s.matter.world.pause();
  for(const f of [...s.fruits.values()]) s.removeFruit(f);
  const results=[];
  for(let level=0;level<9;level++) {
   const a=s.createFruit(230,320,level),b=s.createFruit(300,320,level);
   s.mergeFruits(a,b);s.closeFishUnlock(true);
   const next=[...s.fruits.values()].find(f=>f.level===level+1);
   results.push({level:level+1,removed:a.removed&&b.removed,rig:next?!!next.characterRig:null,maxGone:level===8?s.fruits.size===0:null,ended:s.gameEnded});
   for(const f of [...s.fruits.values()]) s.removeFruit(f);
  }
  return results;
 });
 assert.ok(mergeLevels.every(x=>x.removed&&!x.ended&&(x.level===9?x.maxGone:x.rig===!canvas)));
 console.log('All level merges',JSON.stringify(mergeLevels));
 // Repeated restarts must retain a working level-one visual and no old Mesh update callbacks.
 await page.evaluate(()=>{const s=window.__qaGame.scene.getScene('FruitScene');s.time.paused=false;s.tweens.resumeAll();});
 for(let i=0;i<4;i++) {
  await page.evaluate(()=>{window.__oldCurrent=window.__qaGame.scene.getScene('FruitScene').currentFruit;window.__qaRestart();});
  await ready('jellyfish');
  await page.waitForFunction(()=>{const s=window.__qaGame.scene.getScene('FruitScene');return s.currentFruit?.isHeld && s.currentFruit!==window.__oldCurrent;});
  assert.equal(await page.evaluate(()=>!!window.__qaGame.scene.getScene('FruitScene').currentFruit.characterRig),!canvas);
 }
 assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
 console.log(JSON.stringify({errors,failed,restarts:4,canvas}));
} finally {await browser.close();}
