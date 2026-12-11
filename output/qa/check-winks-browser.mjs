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
    if(path === 'src/game.js') body = Buffer.from(body.toString('utf8').replace('type: Phaser.AUTO,', process.argv.includes('--canvas') ? 'type: Phaser.CANVAS,' : 'type: Phaser.AUTO,') + '\nwindow.__qaGame = game;\n');
    await route.fulfill({ contentType: mime[ext] || 'application/octet-stream', body });
  } catch { await route.fulfill({status:404,body:'Not found'}); }
});
await context.addInitScript(() => {
  if(localStorage.getItem('qa-seeded')) return;
  localStorage.setItem('qa-seeded','true');
  localStorage.setItem('fugu-merge-language','ru');
  localStorage.setItem('fugu-merge-selected-world','fugu');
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
 await page.goto('http://bloop.test/');await ready('fugu');
 const canvas=process.argv.includes('--canvas'),report=[];
 for(const [world,side] of [['fugu','left'],['turtle','right'],['jellyfish','left']]){
  if(world!=='fugu')await switchWorld(world);
  await page.locator('#play-button').click();
  const initial=await page.evaluate(()=>{
   const s=window.__qaGame.scene.getScene('FruitScene');const f=s.createFruit(270,300,4);window.__winkSample=f;
   return {path:s.world.characters[4].texturePath,rig:!!f.characterRig,closure:f.eyesClosed?.visible??false,timers:f.animationTimers.size,
    left:f.characterRig?.blinkLeft??0,right:f.characterRig?.blinkRight??0};
  });
  assert.ok(initial.path.endsWith('level5-open.png'));assert.equal(initial.rig,!canvas);
  assert.equal(initial.closure,false);assert.equal(initial.left,0);assert.equal(initial.right,0);
  if(canvas){
   assert.equal(initial.timers,1);
   const visible=await page.evaluate(()=>{
    const s=window.__qaGame.scene.getScene('FruitScene'),f=window.__winkSample;
    s.stopBlinkAnimation(f);s.runBlink(f);s.setPaused(true);
    return {visible:f.eyesClosed.visible,key:f.eyesClosed.texture.key,paused:[...f.animationTimers].every(t=>t.paused)};
   });
   assert.equal(visible.visible,true);assert.ok(visible.key.endsWith('-wink'));assert.equal(visible.paused,true);
   await page.waitForTimeout(180);
   assert.equal(await page.evaluate(()=>window.__winkSample.eyesClosed.visible),true);
   await page.locator('#continue-button').click();
   await page.waitForFunction(()=>window.__winkSample.eyesClosed.visible===false);
  }else{
   const poses=await page.evaluate(()=>{
    const f=window.__winkSample,r=f.characterRig;
    f.idleTween.pause();f.floatTween.pause();r.phaseOffset=0;r.winkAt=.3;r.winkReadyAt=0;
    const sample=(phase,now)=>{r.lastSample=-Infinity;r.update(r,phase,now);return [r.blinkLeft,r.blinkRight];};
    return {open:sample(0,100000),wink:sample(.3+100/r.profile.cycleDuration,100100),again:sample(.3+200/r.profile.cycleDuration+.01,100200)};
   });
   assert.deepEqual(poses.open,[0,0]);assert.deepEqual(poses.again,[0,0]);
   assert.ok(poses.wink[side==='left'?0:1]>.999);assert.equal(poses.wink[side==='left'?1:0],0);
  }
  const cleanup=await page.evaluate(()=>{
   const s=window.__qaGame.scene.getScene('FruitScene'),f=window.__winkSample;s.removeFruit(f);
   return {removed:f.removed,timers:f.animationTimers.size};
  });
  assert.deepEqual(cleanup,{removed:true,timers:0});report.push({world,side,canvas});
 }
 assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);console.log(JSON.stringify({report,errors,failed}));
}finally{await browser.close();}
