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
    if(path === 'src/game.js') body = Buffer.from(body.toString('utf8') + '\nwindow.__qaGame = game;\n');
    await route.fulfill({ contentType: mime[ext] || 'application/octet-stream', body });
  } catch { await route.fulfill({status:404,body:'Not found'}); }
});
await context.addInitScript(() => {
  if(localStorage.getItem('qa-seeded')) return;
  localStorage.setItem('qa-seeded','true');
  localStorage.setItem('fugu-merge-language','ru');
  localStorage.setItem('fugu-merge-selected-world','turtle');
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
 await page.goto('http://bloop.test/'); await ready('turtle'); await page.locator('#play-button').click();
 await page.evaluate(async()=>{
  const s=window.__qaGame.scene.getScene('FruitScene');
  for(const f of [...s.fruits.values()]) s.removeFruit(f);
  if(s.currentFruit?.isHeld) {s.disposeWorldCharacterEffects(s.currentFruit);s.currentFruit.visual.destroy();}
  s.currentFruit=null;s.canDrop=false;
  const f=s.createFruit(270,460,0);window.__sprout=f;
  s.matter.world.pause();s.tweens.pauseAll();s.time.paused=true;
  f.visual.setScale(360/f.characterRig.width);f.idleVisual.setPosition(0,0).setRotation(0);
  f.characterRig.phaseOffset=0;f.characterRig.blinkAt=.70;f.characterRig.doubleBlink=false;
  window.__rigModule=await import('./src/turtle-rig.js');
 });
 for(const [name,phase] of [['neutral',0],['head-left',.25],['head-right',.75],['blink',.714]]){
  const pose=await page.evaluate(({phase})=>{
   const f=window.__sprout, r=f.characterRig;r.lastSample=-Infinity;
   window.__rigModule.updateTurtleRig(r,phase,10000);
   return {type:r.mesh.type,vertices:r.mesh.vertices.length,radius:f.physics.body.circleRadius,x:f.physics.x,y:f.physics.y};
  },{phase});
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  await page.screenshot({path:`output/qa/sprout-${name}.png`,animations:'disabled'});
  console.log(name,JSON.stringify(pose));
 }
 console.log('errors',JSON.stringify(errors),'failed',JSON.stringify(failed));
} finally {await browser.close();}
