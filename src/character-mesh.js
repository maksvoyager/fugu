// Shared, texture-preserving 2D mesh setup. Motion modules only update vertices;
// the scene owns the same idle/float tweens, pause handling and destruction path.
// Carry fractional frame time forward so 33 ms frames don't miss a 30 Hz update.
export function shouldSampleRig(rig, now) {
  const interval = rig.sampleInterval ?? rig.profile.sampleInterval;
  const elapsed = now - rig.lastSample;
  if (elapsed >= -1 && elapsed < interval - 1) return false;
  rig.lastSample = elapsed >= 0 && elapsed < interval * 2 ? rig.lastSample + interval : now;
  return true;
}

export function meshGrid(xs, ys) {
  const xy = [], uv = [], indices = [];
  for (const v of ys) for (const u of xs) { xy.push(u, v); uv.push(u, v); }
  for (let y = 0; y < ys.length - 1; y++) for (let x = 0; x < xs.length - 1; x++) {
    const a = y * xs.length + x, b = a + 1, c = a + xs.length, d = c + 1;
    indices.push(a, c, b, b, c, d);
  }
  return { xy, uv, indices };
}

export function createCharacterMesh(scene, x, y, config, depth, geometry) {
  if (!scene.game.renderer.gl) return null;
  const frame = scene.textures.getFrame(config.textureKey);
  const width = frame.realWidth, height = frame.realHeight;
  const xy = geometry.xy.map((value, i) => i % 2
    ? (config.originY - value) * height
    : (value - config.originX) * width);
  const mesh = scene.add.mesh(0, 0, config.textureKey)
    .setSize(width, height).setOrtho(width, height);
  mesh.hideCCW = false;
  mesh.ignoreDirtyCache = true;
  mesh.addVertices(xy, geometry.uv, geometry.indices);
  const idleVisual = scene.add.container(0, 0, [mesh]);
  const visual = scene.add.container(x, y, [idleVisual]).setDepth(depth);
  const baseVisualScale = (config.radius * 2) / config.bodyRatio / width;
  visual.setScale(baseVisualScale);
  return { visual, idleVisual, body: mesh, baseVisualScale, width, height };
}

export const smoothWeight = (x) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

export function ellipseWeight(u, v, x, y, rx, ry) {
  const dx = (u - x) / rx, dy = (v - y) / ry;
  return smoothWeight((1 - Math.sqrt(dx * dx + dy * dy)) / .45);
}

export function characterBlink(phase, start, duration = .028) {
  const t = (phase - start) / duration;
  return t > 0 && t < 1 ? Math.sin(t * Math.PI) ** 2 : 0;
}

// Reuse two scalar fields on the rig: no temporary arrays in the animation loop.
// Winking characters keep the other eye open throughout their expression.
export function updateEyeClosures(rig, phase, now = Infinity) {
  const motion = rig.profile;
  const celebration = rig.celebrateAt == null ? 0 : characterBlink(now, rig.celebrateAt, 240);
  if (now >= rig.celebrateAt + 240) rig.celebrateAt = undefined;
  if (motion.winkEye) {
    const closure = Math.max(celebration, now < (rig.winkReadyAt ?? 0) ? 0
      : characterBlink(phase, rig.winkAt, motion.winkDuration ?? 200 / motion.cycleDuration));
    rig.blinkLeft = motion.winkEye === 'left' ? closure : 0;
    rig.blinkRight = motion.winkEye === 'right' ? closure : 0;
    return;
  }
  const closure = Math.max(
    celebration,
    characterBlink(phase, rig.blinkAt, motion.blinkDuration),
    rig.doubleBlink ? characterBlink(phase, rig.blinkAt + .055, motion.blinkDuration) : 0,
  );
  rig.blinkLeft = closure;
  rig.blinkRight = closure;
}
