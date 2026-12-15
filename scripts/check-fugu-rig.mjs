import assert from 'node:assert/strict';
import { createFuguRig, updateFuguRig, FUGU_PROFILES } from '../src/fugu-rig.js';
import { WORLDS } from '../src/worlds.js';
import { shouldSampleRig } from '../src/character-mesh.js';

// Rounded frame timestamps alternate between 16 and 17 ms on a 60 Hz screen.
for (const rate of [30, 60]) {
  const rig = { lastSample: -Infinity, profile: { sampleInterval: 1000 / 30 } };
  if (rate === 60) rig.sampleInterval = 1000 / rate;
  for (let frame = 0; frame < 600; frame++) {
    const now = Math.round(frame * 1000 / 60);
    assert.equal(shouldSampleRig(rig, now), frame % (60 / rate) === 0);
    assert.equal(shouldSampleRig(rig, now), false);
  }
  assert.equal(shouldSampleRig(rig, 60000), true);
  assert.equal(shouldSampleRig(rig, 60001), false);
}

const scene = {
  game: {renderer:{gl:{}}},
  textures: {getFrame: () => ({realWidth:512,realHeight:512})},
  add: {
    mesh() {
      return {
        vertices: [], texture: {setFilter(mode) { assert.equal(mode,0); }},
        setSize() { return this; }, setOrtho() { return this; },
        addVertices(xy,uv,indices) {
          this.vertices=indices.map(index=>({x:xy[index*2],y:xy[index*2+1],u:uv[index*2],v:uv[index*2+1]}));
        },
      };
    },
    container() { return {setDepth() {return this;},setScale() {return this;}}; },
  },
};

assert.equal(createFuguRig({game:{renderer:{gl:null}}},0,0,WORLDS.fugu.characters[0],2),null);
assert.equal(FUGU_PROFILES.length,9);
assert.equal(WORLDS.fugu.characters[0].fallbackAnimation,'blink-level-1');
for(const config of WORLDS.fugu.characters) {
 assert.equal(config.animation,'fugu-swim');
 const {characterRig:r}=createFuguRig(scene,0,0,config,2);
 const {characterRig:other}=createFuguRig(scene,0,0,config,2);
 assert.strictEqual(r.weights,other.weights);
 r.phaseOffset=0;r.blinkAt=.70;r.winkAt=.30;r.doubleBlink=true;
 const vv=r.mesh.vertices;
 const pose=(phase,bias=0)=>{r.lastSample=-Infinity;r.lookBias=bias;updateFuguRig(r,phase,10000);return vv.map(v=>[v.x,v.y]);};
 const near=(u,v)=>vv.reduce((best,p,i)=>Math.hypot(p.u-u,p.v-v)<Math.hypot(vv[best].u-u,vv[best].v-v)?i:best,0);
 const fin=near(.16,.60),body=near(.50,.65);
 const a=pose(.10),b=pose(.30);
 assert.notDeepEqual(a[fin],b[fin],'Fins swim independently.');
 assert.notDeepEqual(a[body],b[body],'Body breathing remains visible.');
 const phases=[...Array.from({length:201},(_,i)=>i/200),.70+r.profile.blinkDuration/2,.755+r.profile.blinkDuration/2,.30+100/r.profile.cycleDuration];
 for(const kick of [false,true]) for(const bias of [-1,1]) for(const phase of phases) {
  r.releaseAt=kick?10000:-Infinity;pose(phase,bias);
  for(let i=0;i<vv.length;i+=3) {
   const a=vv[i],b=vv[i+1],c=vv[i+2];const area=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
   assert.ok(Number.isFinite(area)&&area>0,`Fugu ${config.level} folded at ${phase}, kick ${kick}, gaze ${bias}.`);
  }
 }
 r.releaseAt=-Infinity;
 const left=pose(.10,-1),right=pose(.10,1);
 if(config.level===8) assert.deepEqual(left,right,'Sleeping Fugu stays asleep.');
 else assert.notDeepEqual(left,right,'Open eyes look around.');
 const previous=pose(.20);updateFuguRig(r,.80,10001);
 assert.deepEqual(vv.map(v=>[v.x,v.y]),previous);
 assert.strictEqual(vv,r.mesh.vertices);
}
console.log('[Fugu] All 9 profiles: fins/body/eyes, idle/release/blink/wink/gaze sweeps without folded triangles, shared weights, sleeping expression, 30 Hz and Canvas fallback.');
