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
  await page.goto('http://bloop.test/');
  await ready('fugu');
  assert.equal(requests.some(url => /assets\/turtle\//.test(url)), false, 'Turtles must not delay Fugu startup.');
  await switchWorld('turtle');
  await mkdir('output/qa', {recursive:true});
  await page.locator('#worlds-button').click();
  await page.screenshot({animations:'disabled',path:'output/qa/emerald-worlds-390.png'});
  await page.locator('#worlds-close-button').click();
  await page.locator('#play-button').click();
  const state = await page.evaluate(() => {
    const s = window.__qaGame.scene.getScene('FruitScene');
    const levels = s.world.characters.map((config, level) => {
      const fruit = s.createFruit(270, 350, level);
      const value = { level:level+1, texture:s.textures.exists(config.textureKey), radius:fruit.physics.body.circleRadius, idle:!!fruit.idleTween };
      s.removeFruit(fruit); return value;
    });
    const a=s.createFruit(240,300,0), b=s.createFruit(300,300,0);
    s.mergeFruits(a,b);
    const afterMerge={score:s.score, unlocked:s.collectionUnlockedLevels.has(1), removed:a.removed&&b.removed};
    const c=s.createFruit(230,300,8), d=s.createFruit(310,300,8);
    const count=s.fruits.size;
    s.mergeFruits(c,d);
    const maxMerge={score:s.score, removed:count-s.fruits.size, ended:s.gameEnded};
    s.closeFishUnlock(true);
    s.setPaused(true);
    return {levels,afterMerge,maxMerge};
  });
  assert.ok(state.levels.every(x=>x.texture&&x.radius>0&&x.idle));
  assert.deepEqual(state.afterMerge,{score:25,unlocked:true,removed:true});
  assert.deepEqual(state.maxMerge,{score:6425,removed:2,ended:false});
  await page.evaluate(() => {const s=window.__qaGame.scene.getScene('FruitScene');s.closeFishUnlock(true);s.setPaused(false);s.openMainMenu();});
  await page.locator('#atlas-button').click();
  assert.equal(await page.locator('.atlas-world-tab').count(),3);
  await page.locator('.atlas-world-tab[data-world="turtle"]').click();
  assert.equal(await page.locator('#atlas-grid > *').count(),9);
  await page.screenshot({animations:'disabled',path:'output/qa/emerald-atlas-390.png'});
  for(const width of [320,430]) {
    await page.setViewportSize({width,height:width===320?640:932});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  }
  await page.evaluate(()=>{const s=window.__qaGame.scene.getScene('FruitScene');s.closeAtlas();s.openMainMenu();});
  await page.setViewportSize({width:430,height:932});
  await page.locator('#play-button').click();
  await page.evaluate(()=>{
    const s=window.__qaGame.scene.getScene('FruitScene');
    for(const f of [...s.fruits.values()]) s.removeFruit(f);
    s.currentFruit=null;
    [[130,180,0],[270,180,1],[410,180,2],[165,300,3],[355,300,4],[145,460,5],[350,495,6],[210,690,7]].forEach(([x,y,l])=>s.createFruit(x,y,l));
    s.time.paused=true;s.matter.world.pause();s.tweens.pauseAll();
  });
  await page.screenshot({animations:'disabled',path:'output/qa/emerald-gameplay-430.png'});
  await page.evaluate(()=>{const s=window.__qaGame.scene.getScene('FruitScene');s.time.paused=false;s.tweens.resumeAll();});
  for(const id of ['jellyfish','fugu','turtle','fugu','turtle']) await switchWorld(id);
  const saved=await page.evaluate(()=>({fugu:localStorage.getItem('fugu-merge-collection-fugu'),best:localStorage.getItem('fugu-merge-best-score-fugu'),turtle:localStorage.getItem('fugu-merge-collection-turtle')}));
  assert.equal(saved.fugu,'[1,3]');assert.equal(saved.best,'123');assert.ok(JSON.parse(saved.turtle).includes(2));
  await page.reload();await ready('turtle');
  assert.equal(await page.evaluate(()=>window.__qaGame.scene.getScene('FruitScene').collectionUnlockedLevels.has(1)),true);
  assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
  const report={state,saved,errors,failed,checkedWidths:[320,390,430],worldSwitches:6};
  await writeFile('output/qa/emerald-report.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
} finally { await browser.close(); }
