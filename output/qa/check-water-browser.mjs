import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(pathToFileURL(process.argv[2]).href);
const browser = await chromium.launch({ headless: true, executablePath: process.argv[3] });
const context = await browser.newContext({ reducedMotion:process.argv.includes('--reduced')?'reduce':'no-preference', viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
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
    if(path === 'src/game.js') body = Buffer.from(body.toString('utf8').replace('type: Phaser.AUTO,', process.argv.includes('--canvas') ? 'type: Phaser.CANVAS,' : 'type: Phaser.AUTO,') + '\nwindow.__qaGame = game; window.__qaRestart=restartGame;\n');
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
const read=()=>page.evaluate(()=>{
 const s=window.__qaGame.scene.getScene('FruitScene');
 return s.waterSurface.layers.map(l=>({key:l.texture.key,x:l.tilePositionX,y:l.tilePositionY,alpha:l.alpha,width:l.width,height:l.height}));
});
try {
 await page.goto('http://bloop.test/');await ready('fugu');
 const reduced=process.argv.includes('--reduced'),report=[];
 for(const world of ['fugu','turtle','jellyfish']){
  if(world!=='fugu')await switchWorld(world);
  await page.locator('#play-button').click();
  const initial=await read();assert.equal(initial.length,3);
  await page.waitForTimeout(220);
  const moving=await read();
  if(reduced)assert.deepEqual(initial,moving);else assert.notDeepEqual(initial,moving);
  await page.evaluate(()=>window.__qaGame.scene.getScene('FruitScene').setPaused(true));
  const paused=await read();await page.waitForTimeout(180);assert.deepEqual(await read(),paused);
  await page.locator('#continue-button').click();
  const pixels=await page.evaluate(()=>{
   const s=window.__qaGame.scene.getScene('FruitScene'),keys=s.textures.getTextureKeys().filter(k=>k.startsWith('water-')&&k.endsWith('-neutral-v1'));
   const masks=keys.map(key=>{
    const c=s.textures.get(key).getSourceImage(),data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let opaque=0,colored=0,visible=0,maxAlpha=0;
    for(let i=0;i<data.length;i+=4){if(data[i+3]===255)opaque++;if(data[i+3]>0){visible++;if(data[i]!==data[i+1]||data[i]!==data[i+2])colored++;}maxAlpha=Math.max(maxAlpha,data[i+3]);}
    return {key,opaque,colored,visible,maxAlpha,width:c.width,height:c.height};
   });
   return {masks,surfaceBodies:s.boundBodies.filter(b=>b.label==='surface').map(b=>b.position.y)};
  });
  assert.equal(pixels.masks.length,3);assert.ok(pixels.masks.every(m=>m.opaque===0&&m.colored===0&&m.visible>0));
  assert.equal(pixels.surfaceBodies.length,1);
  await page.screenshot({path:`output/qa/surface-${world}-${reduced?'reduced':process.argv.includes('--canvas')?'canvas':'390'}.png`,animations:'disabled'});
  report.push({world,...pixels});
 }
 assert.equal(requests.some(url=>url.includes('water_surface.png')),false,'Old opaque wave images are no longer loaded.');
 for(const width of [320,430,700]){
  await page.setViewportSize({width,height:width===320?640:932});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const layers=await read();assert.ok(layers.every(l=>Math.abs(l.height*.70-104)<.01));
 }
 for(let i=0;i<5;i++){
  await page.evaluate(()=>{window.__previousSurface=window.__qaGame.scene.getScene('FruitScene').waterSurface;window.__qaRestart();});
  await page.waitForFunction(()=>{const s=window.__qaGame.scene.getScene('FruitScene');return s.waterSurface&&s.waterSurface!==window.__previousSurface;});
  assert.ok(await page.evaluate(()=>window.__previousSurface.layers.every(l=>!l.scene)));
  assert.equal(await page.evaluate(()=>window.__qaGame.textures.getTextureKeys().filter(k=>k.startsWith('water-')&&k.endsWith('-neutral-v1')).length),3);
 }
 assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
 console.log(JSON.stringify({report,reduced,canvas:process.argv.includes('--canvas'),restarts:5,errors,failed}));
}finally{await browser.close();}
