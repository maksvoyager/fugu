// Neutral, transparent light masks shared by every world. Canvas draws them once;
// the scene then animates three small TileSprites, with no filters or shaders.
export const WATER_SURFACE = Object.freeze({
  width: 1024,
  height: 256,
  edgeRatio: .70,
  depth: 1,
  keys: Object.freeze(['water-edge-neutral-v1', 'water-sheen-neutral-v1', 'water-glints-neutral-v1']),
});

const TAU = Math.PI * 2;
const curveY = (x, width, height) => height * (WATER_SURFACE.edgeRatio
  + .020 * Math.sin(x / width * TAU + .3)
  + .008 * Math.sin(x / width * TAU * 3 - .9));

function traceEdge(ctx, width, height, offset = 0) {
  ctx.beginPath();
  for (let x = 0; x <= width; x += 8) {
    const y = curveY(x, width, height) + offset;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
}

function drawEdge(ctx, width, height) {
  // A soft crease, rather than a solid-color upper band. All pixels are neutral.
  const haze = ctx.createLinearGradient(0, 0, 0, height);
  haze.addColorStop(0, 'rgba(255,255,255,.015)');
  haze.addColorStop(.46, 'rgba(255,255,255,.035)');
  haze.addColorStop(.68, 'rgba(255,255,255,.11)');
  haze.addColorStop(.77, 'rgba(255,255,255,.018)');
  haze.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, width, height);
  for (const [lineWidth, alpha, offset] of [[15,.014,2], [8,.022,0], [3,.060,0], [1.2,.15,-.3]]) {
    traceEdge(ctx, width, height, offset);
    ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
  traceEdge(ctx, width, height, 5);
  ctx.strokeStyle = 'rgba(0,0,0,.035)';
  ctx.lineWidth = 3;
  ctx.stroke();
}

function drawSheen(ctx, width, height) {
  // Broad, overlapping lenses: an impression of reflections viewed from below.
  const patches = [
    [.04,.54,.16,.054,.24], [.22,.61,.12,.028,.21], [.39,.48,.21,.052,.18],
    [.62,.59,.19,.040,.24], [.83,.48,.15,.046,.19], [.96,.63,.13,.025,.22],
    [.13,.29,.26,.070,.045], [.69,.28,.30,.080,.045],
  ];
  for (const [x,y,rx,ry,alpha] of patches) for (const wrap of [-1,0,1]) {
    ctx.save();
    ctx.translate((x + wrap) * width, y * height);
    ctx.scale(rx * width, ry * height);
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, `rgba(255,255,255,${alpha})`);
    gradient.addColorStop(.45, `rgba(255,255,255,${alpha * .55})`);
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
}

function drawGlints(ctx, width, height) {
  // Short, irregular curved highlights with feathered ends; never parallel rows.
  const patches = [[.02,.64,.18,4], [.27,.52,.13,-6], [.44,.61,.22,5], [.72,.56,.14,-4], [.90,.65,.12,3]];
  ctx.lineCap = 'round';
  for (const [x,y,length,bend] of patches) for (const wrap of [-1,0,1]) {
    const start = (x + wrap) * width, end = start + length * width, cy = y * height;
    const gradient = ctx.createLinearGradient(start, cy, end, cy);
    gradient.addColorStop(0, 'rgba(255,255,255,0)');
    gradient.addColorStop(.35, 'rgba(255,255,255,.34)');
    gradient.addColorStop(.62, 'rgba(255,255,255,.50)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    for (const thickness of [8, 2.6]) {
      ctx.globalAlpha = thickness === 8 ? .20 : 1;
      ctx.beginPath();ctx.moveTo(start, cy);
      ctx.bezierCurveTo(start + length * width * .30, cy + bend, start + length * width * .72, cy - bend * .45, end, cy + 1);
      ctx.strokeStyle = gradient;ctx.lineWidth = thickness;ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

function ensureTextures(scene) {
  const painters = [drawEdge, drawSheen, drawGlints];
  WATER_SURFACE.keys.forEach((key, index) => {
    if (scene.textures.exists(key)) return;
    const texture = scene.textures.createCanvas(key, WATER_SURFACE.width, WATER_SURFACE.height);
    painters[index](texture.getContext(), WATER_SURFACE.width, WATER_SURFACE.height);
    texture.refresh();
    texture.setFilter(0); // LINEAR; power-of-two masks also suit older WebGL devices.
  });
}

export function createWaterSurface(scene, { width, surfaceY, style = {}, reducedMotion = false, depth = WATER_SURFACE.depth }) {
  ensureTextures(scene);
  const tint = style.tint ?? 0xe7f7ff;
  const brightness = [style.edge ?? .65, style.sheen ?? .65, style.glints ?? .65];
  const layers = WATER_SURFACE.keys.map((key, index) => scene.add.tileSprite(0, 0, width, 1, key)
    .setDepth(depth + index * .01).setTint(tint).setAlpha(brightness[index]));
  const tweens = [];
  let disposed = false;
  const resize = (nextWidth, nextY) => {
    if (disposed) return;
    const height = nextY / WATER_SURFACE.edgeRatio;
    layers.forEach(layer => layer.setPosition(nextWidth / 2, height / 2)
      .setSize(nextWidth, height).setTileScale(nextWidth / WATER_SURFACE.width, height / WATER_SURFACE.height));
  };
  resize(width, surfaceY);
  if (!reducedMotion) {
    tweens.push(scene.tweens.add({ targets: layers[0], tilePositionX: 160, tilePositionY: 1.8, duration: 15000, ease: 'Sine.easeInOut', yoyo: true, repeat: -1 }));
    layers[1].setAlpha(brightness[1] * .60);
    tweens.push(scene.tweens.add({ targets: layers[1], tilePositionX: -92, alpha: brightness[1], duration: 18000, ease: 'Sine.easeInOut', yoyo: true, repeat: -1 }));
    layers[2].setAlpha(brightness[2] * .62);
    tweens.push(scene.tweens.add({ targets: layers[2], tilePositionX: 112, alpha: brightness[2] * .92, duration: 11000, ease: 'Sine.easeInOut', yoyo: true, repeat: -1 }));
  }
  return {
    layers, resize,
    setPaused(paused) {
      if (disposed) return;
      tweens.forEach(tween => paused ? tween.pause() : tween.resume());
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      tweens.forEach(tween => { tween.stop(); tween.remove(); });
      layers.forEach(layer => layer.destroy());
    },
  };
}
