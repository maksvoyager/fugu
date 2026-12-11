import assert from 'node:assert/strict';
import { createJellyfishRig, updateJellyfishRig, JELLYFISH_PROFILES } from '../src/jellyfish-rig.js';
import { WORLDS } from '../src/worlds.js';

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
assert.equal(createJellyfishRig({game:{renderer:{gl:null}}},0,0,WORLDS.jellyfish.characters[0],2),null);
assert.equal(JELLYFISH_PROFILES.length,9);
for (const config of WORLDS.jellyfish.characters) {
  assert.equal(config.animation,'jellyfish-swim');
  const {characterRig:r}=createJellyfishRig(scene,0,0,config,2);
  const {characterRig:another}=createJellyfishRig(scene,0,0,config,2);
  assert.strictEqual(r.weights,another.weights,'Weights are shared between instances.');
  assert.equal(r.kind,'jellyfish');assert.equal(r.update,updateJellyfishRig);
  r.phaseOffset=0;r.blinkAt=.70;r.winkAt=.30;r.doubleBlink=true;
  const vertices=r.mesh.vertices;
  const pose=(phase,bias=0)=>{
    r.lastSample=-Infinity;r.lookBias=bias;updateJellyfishRig(r,phase,10000);
    return vertices.map(v=>[v.x,v.y]);
  };
  const nearest=(u,v)=>vertices.reduce((best,p,i)=>Math.hypot(p.u-u,p.v-v)<Math.hypot(vertices[best].u-u,vertices[best].v-v)?i:best,0);
  const tail=nearest(.39,.93),bell=nearest(.51,.20);
  const first=pose(.10),second=pose(.30);
  assert.notDeepEqual(first[tail],second[tail],'Tentacles wave independently.');
  assert.notDeepEqual(first[bell],second[bell],'The dome contracts and tilts.');
  assert.ok(r.pulse>=0&&r.pulse<=1);
  const phases=[...Array.from({length:201},(_,i)=>i/200),.70+r.profile.blinkDuration/2,.755+r.profile.blinkDuration/2,.30+100/r.profile.cycleDuration];
  for (const kick of [false,true]) for (const bias of [-1,1]) for (const phase of phases) {
    r.releaseAt=kick?10000:-Infinity;pose(phase,bias);
    assert.ok(r.pulse>=0&&r.pulse<=1);
    for(let i=0;i<vertices.length;i+=3) {
      const a=vertices[i],b=vertices[i+1],c=vertices[i+2];
      const area=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
      assert.ok(Number.isFinite(area)&&area>0,`Jellyfish ${config.level} folded at ${phase}, kick ${kick}, gaze ${bias}.`);
    }
  }
  r.releaseAt=-Infinity;
  const left=pose(.1,-1),right=pose(.1,1);
  if(config.level===4) assert.deepEqual(left,right,'Closed smiling eyes keep their expression.');
  else assert.notDeepEqual(left,right,'Open pupils respond to gaze.');
  const previous=pose(.2);updateJellyfishRig(r,.8,10001);
  assert.deepEqual(vertices.map(v=>[v.x,v.y]),previous,'Geometry is sampled at 30 Hz.');
  assert.strictEqual(vertices,r.mesh.vertices);
}
console.log('[Jellyfish] All 9 profiles: dome/tentacle/eye motion, blink/release/gaze sweeps without folded triangles, shared weights, bounded glow pulse, 30 Hz and Canvas fallback.');
