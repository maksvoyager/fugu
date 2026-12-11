import assert from 'node:assert/strict';
import { createWaterSurface, WATER_SURFACE } from '../src/water-surface.js';
import { WORLDS } from '../src/worlds.js';

const textures=new Map(),layers=[],handles=[];
let draws=0;
const gradient={addColorStop(){}};
const ctx=new Proxy({}, {get(target,key){
  if(key==='createLinearGradient'||key==='createRadialGradient')return()=>gradient;
  if(key in target)return target[key];
  return()=>{draws++;};
}});
const scene={
  textures:{exists:key=>textures.has(key),createCanvas(key,width,height){
    const texture={width,height,getContext:()=>ctx,refresh(){},setFilter(){}};
    textures.set(key,texture);return texture;
  }},
  add:{tileSprite(x,y,width,height,key){
    const layer={key,x,y,width,height,destroyed:false,
      setDepth(value){this.depth=value;return this;},setTint(value){this.tint=value;return this;},
      setAlpha(value){this.alpha=value;return this;},setPosition(x,y){this.x=x;this.y=y;return this;},
      setSize(width,height){this.width=width;this.height=height;return this;},
      setTileScale(x,y){this.tileScaleX=x;this.tileScaleY=y;return this;},
      destroy(){assert.equal(this.destroyed,false);this.destroyed=true;},
    };layers.push(layer);return layer;
  }},
  tweens:{add(config){
    const handle={target:config.targets,paused:false,stopped:false,removed:false,
      pause(){this.paused=true;},resume(){this.paused=false;},stop(){this.stopped=true;},remove(){this.removed=true;},
    };handles.push(handle);return handle;
  }},
};

const first=createWaterSurface(scene,{width:540,surfaceY:104,style:WORLDS.fugu.surface});
assert.equal(textures.size,3);assert.equal(first.layers.length,3);assert.equal(handles.length,3);
const initialDraws=draws;
first.setPaused(true);assert.ok(handles.every(t=>t.paused));
first.setPaused(false);assert.ok(handles.every(t=>!t.paused));
first.resize(430,104);
assert.ok(first.layers.every(l=>l.width===430&&Math.abs(l.height*WATER_SURFACE.edgeRatio-104)<1e-8));
first.destroy();first.destroy();
assert.ok(handles.every(t=>t.stopped&&t.removed));assert.ok(layers.every(l=>l.destroyed));
for(const world of Object.values(WORLDS)){
  assert.ok(world.surface.edge>0&&world.surface.edge<1);
  const water=createWaterSurface(scene,{width:540,surfaceY:104,style:world.surface,reducedMotion:true});
  assert.equal(handles.length,3,'Reduced motion creates no animation handles.');
  assert.equal(textures.size,3,'All worlds reuse the same masks.');
  assert.equal(draws,initialDraws,'Masks are painted once, never during resizing/animation/world switches.');
  assert.ok(water.layers.every(l=>l.tint===world.surface.tint));
  water.destroy();
}
assert.ok(WORLDS.jellyfish.surface.edge<WORLDS.fugu.surface.edge,'Night reflections are quieter.');
console.log('[Water] 3 shared masks/3 layers/3 tweens, world tint, fixed surface height, pause/resume, reduced motion and idempotent cleanup.');
