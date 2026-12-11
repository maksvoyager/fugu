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
 await page.goto('http://bloop.test/privacy.html');
 console.log(JSON.stringify(await page.evaluate(async()=>{
  const out=[];
  for(const path of ['assets/fish/level5-open.png','assets/turtle/level5-open.png','assets/jellyfish/level5-open.png']){
   const im=new Image();im.src='/'+path;await im.decode();
   const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const ctx=c.getContext('2d');ctx.drawImage(im,0,0);
   const {data}=ctx.getImageData(0,0,c.width,c.height),w=c.width,h=c.height,mask=new Uint8Array(w*h),comps=[];
   for(let y=Math.floor(h*.26);y<h*.64;y++)for(let x=Math.floor(w*.20);x<w*.86;x++){
    const k=y*w+x,i=k*4;if(data[i+3]>200&&data[i]<65&&data[i+1]<85&&data[i+2]<100)mask[k]=1;
   }
   for(let k=0;k<mask.length;k++)if(mask[k]){
    mask[k]=0;const q=[k];let at=0,x0=w,x1=0,y0=h,y1=0;
    while(at<q.length){const p=q[at++],x=p%w,y=Math.floor(p/w);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
     for(const n of [p-1,p+1,p-w,p+w])if(n>=0&&n<mask.length&&mask[n]){mask[n]=0;q.push(n);}
    }
    if(q.length>200)comps.push({area:q.length,x:(x0+x1)/2/w,y:(y0+y1)/2/h,width:(x1-x0)/w,height:(y1-y0)/h});
   }
   out.push({path,w,h,regions:comps.sort((a,b)=>b.area-a.area).slice(0,5)});
  }
  return out;
 })));
}finally{await browser.close();}
