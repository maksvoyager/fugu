import assert from 'node:assert/strict';
import { createTurtleRig, updateTurtleRig, turtleBlink, TURTLE_MOTION, TURTLE_PROFILES } from '../src/turtle-rig.js';
import { WORLDS } from '../src/worlds.js';

const config = WORLDS.turtle.characters[0];
assert.ok(WORLDS.turtle.characters.every(character => character.animation === 'turtle-swim'));
assert.equal(TURTLE_PROFILES.length, WORLDS.turtle.characters.length);
assert.equal(createTurtleRig({game:{renderer:{gl:null}}}, 0, 0, config, 2), null);
const scene = {
  game: {renderer:{gl:{}}},
  textures: {getFrame: () => ({realWidth:1254,realHeight:1254})},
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
const {characterRig:rig}=createTurtleRig(scene,0,0,config,2);
rig.phaseOffset=0;rig.blinkAt=.70;rig.doubleBlink=false;
const vertices=rig.mesh.vertices;
const pose=(phase,bias=0)=>{
  rig.lastSample=-Infinity;rig.lookBias=bias;
  updateTurtleRig(rig,phase,10000);
  return vertices.map(v=>[v.x,v.y]);
};
const nearest=(u,v)=>vertices.reduce((best,p,i)=>Math.hypot(p.u-u,p.v-v)<Math.hypot(vertices[best].u-u,vertices[best].v-v)?i:best,0);
const head=nearest(.36,.38),eye=nearest(.30,.46),mouth=nearest(.41,.59),shell=nearest(.82,.33),flipper=nearest(.24,.80);
const left=pose(.125),right=pose(.375);
assert.notDeepEqual(left[head],right[head],'The head moves independently.');
assert.notDeepEqual(left[flipper],right[flipper],'The flippers paddle.');
assert.deepEqual(left[shell],right[shell],'The distant shell remains stable.');
const lookLeft=pose(0,-1),lookRight=pose(0,1);
assert.ok(lookRight[eye][0]>lookLeft[eye][0],'Pupils follow gaze without moving the whole head.');
assert.deepEqual(lookLeft[mouth],lookRight[mouth]);
assert.deepEqual(lookLeft[shell],lookRight[shell]);
assert.equal(turtleBlink(.69,.70),0);
assert.equal(turtleBlink(.70+TURTLE_MOTION.blinkDuration,.70),0);
assert.ok(turtleBlink(.70+TURTLE_MOTION.blinkDuration/2,.70)>.999);
const open=pose(.714);
rig.blinkAt=.90;const unblink=pose(.714);
assert.notDeepEqual(open[eye],unblink[eye]);
// Every phase, including full blinks: no folded triangles or non-finite vertices.
rig.blinkAt=.70;
let flips=0;
const folded=[];
for (const released of [false,true]) {
  rig.releaseAt=released?10000:-Infinity;
  for(let step=0;step<=200;step++) {
    const points=pose(step/200);
    for(let i=0;i<points.length;i+=3) {
      const [a,b,c]=points.slice(i,i+3);
      assert.ok([...a,...b,...c].every(Number.isFinite));
      const area=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
      if(area<=0) {flips++;folded.push({phase:step/200,uv:vertices.slice(i,i+3).map(v=>[v.u,v.v])});}
    }
  }
}
assert.equal(flips,0,`Deformation must never fold texture triangles: ${JSON.stringify(folded)}`);
const previous=pose(.25);updateTurtleRig(rig,.80,10001);
assert.deepEqual(vertices.map(v=>[v.x,v.y]),previous,'Geometry is sampled at 30 Hz.');
assert.strictEqual(vertices,rig.mesh.vertices,'Animation reuses the vertex array.');
assert.equal(config.radius,25);
for (const character of WORLDS.turtle.characters) {
  const {characterRig:r}=createTurtleRig(scene,0,0,character,2);
  r.phaseOffset=0;r.blinkAt=.70;r.winkAt=.30;r.doubleBlink=true;
  const {characterRig:another}=createTurtleRig(scene,0,0,character,2);
  assert.strictEqual(r.weights,another.weights,'Instances reuse the same level weights.');
  assert.equal(r.profile,TURTLE_PROFILES[character.level-1]);
  const phases=[...Array.from({length:201},(_,i)=>i/200),.70+r.profile.blinkDuration/2,.755+r.profile.blinkDuration/2,.30+100/r.profile.cycleDuration];
  for (const kick of [false,true]) for (const bias of [-1,1]) for (const phase of phases) {
    r.releaseAt=kick?10000:-Infinity;r.lookBias=bias;r.lastSample=-Infinity;
    updateTurtleRig(r,phase,10000);
    const vv=r.mesh.vertices;
    for(let i=0;i<vv.length;i+=3) {
      const a=vv[i],b=vv[i+1],c=vv[i+2];
      const area=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
      assert.ok(Number.isFinite(area) && area>0,`Level ${character.level} folded at phase ${phase}, kick ${kick}, gaze ${bias}.`);
    }
  }
  if(character.level===4) {
    r.lastSample=-Infinity;r.lookBias=-1;updateTurtleRig(r,.20,20000);
    const closed=r.mesh.vertices.map(v=>[v.x,v.y]);
    r.lastSample=-Infinity;r.lookBias=1;updateTurtleRig(r,.20,20000);
    assert.deepEqual(r.mesh.vertices.map(v=>[v.x,v.y]),closed,'Closed smiling eyes do not acquire a moving pupil.');
  }
}
console.log(`[Turtles] All 9 profiles: shared weights, independent head/eyes/flippers, closed-eye expression, full blink/release/gaze sweeps without folded triangles, 30 Hz sampling and Canvas fallback.`);
