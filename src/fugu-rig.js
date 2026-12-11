import { createCharacterMesh, meshGrid, ellipseWeight, smoothWeight, updateEyeClosures } from './character-mesh.js';

const TAU = Math.PI * 2;
const eye = (x, y, options = {}) => Object.freeze({
  x, y, rx: .115, ry: .130, pupilRx: .054, pupilRy: .065,
  blink: .72, gaze: 1, ...options,
});
const rightEye = (x, y, options = {}) => eye(x, y, {
  rx: .090, ry: .120, pupilRx: .045, pupilRy: .060, ...options,
});
const profile = (cycleDuration, eyes, settings = {}) => Object.freeze({
  cycleDuration, eyes: Object.freeze(eyes), sampleInterval: 1000 / 30,
  finSweep: .12, finBeats: 4, breath: .018, headTilt: .018, gazeDistance: .010,
  blinkDuration: 150 / cycleDuration, doubleBlinkChance: .18,
  releaseDuration: 520, leftX: .28, leftY: .55, rightX: .85, rightY: .52,
  tail: false, ...settings,
});

export const FUGU_PROFILES = Object.freeze([
  profile(5200, [eye(.530, .428), rightEye(.810, .390)], { leftY: .60, tail: true }),
  profile(4700, [eye(.520, .438), rightEye(.800, .390)], { finBeats: 5, headTilt: .022, doubleBlinkChance: .28 }),
  profile(6200, [eye(.460, .443, { blink: .55 }), rightEye(.775, .390, { blink: .55 })], { finSweep: .10, gazeDistance: .008 }),
  profile(5800, [eye(.480, .465, { blink: .52 }), rightEye(.790, .430, { blink: .52 })], { gazeDistance: .007, headTilt: .014 }),
  profile(4600, [eye(.434, .384), rightEye(.730, .374)], { winkEye: 'left', finSweep: .13, gazeDistance: .012 }),
  profile(5000, [eye(.545, .399), rightEye(.805, .378)], { finSweep: .13, gazeDistance: .012 }),
  profile(4800, [eye(.510, .420), rightEye(.795, .380)], { finSweep: .13, headTilt: .016 }),
  profile(7600, [eye(.450, .454, { blink: .08, gaze: 0 }), rightEye(.760, .395, { blink: .08, gaze: 0 })], { finSweep: .07, finBeats: 2, breath: .024, gazeDistance: 0, headTilt: .010, doubleBlinkChance: 0 }),
  profile(6000, [eye(.450, .474, { blink: .60 }), rightEye(.720, .472, { blink: .60 })], { finSweep: .10, gazeDistance: .006, headTilt: .014 }),
]);

const geometry = meshGrid(
  [0, .08, .16, .23, .30, .37, .43, .48, .53, .58, .63, .69, .74, .79, .84, .90, 1],
  [0, .12, .23, .30, .35, .39, .43, .47, .51, .55, .60, .66, .74, .84, 1],
);
const cache = new Map();
function weightsFor(motion) {
  if (cache.has(motion)) return cache.get(motion);
  const weights = new Float32Array(geometry.indices.length * 10);
  const l = motion.eyes[0], r = motion.eyes[1];
  for (let i = 0; i < geometry.indices.length; i++) {
    const vertex = geometry.indices[i], u = geometry.uv[vertex * 2], v = geometry.uv[vertex * 2 + 1], at = i * 10;
    weights[at] = u; weights[at + 1] = v;
    weights[at + 2] = ellipseWeight(u, v, .54, .49, .49, .50);
    weights[at + 3] = ellipseWeight(u, v, .16, motion.leftY + .02, .19, .23) * smoothWeight((.32 - u) / .16);
    weights[at + 4] = ellipseWeight(u, v, .92, motion.rightY, .17, .22) * smoothWeight((u - .79) / .15);
    weights[at + 5] = motion.tail ? ellipseWeight(u, v, .11, .40, .13, .17) * smoothWeight((.26 - u) / .14) : 0;
    weights[at + 6] = ellipseWeight(u, v, l.x, l.y, l.rx, l.ry);
    weights[at + 7] = ellipseWeight(u, v, r.x, r.y, r.rx, r.ry);
    weights[at + 8] = ellipseWeight(u, v, l.x, l.y, l.pupilRx, l.pupilRy) * l.gaze;
    weights[at + 9] = ellipseWeight(u, v, r.x, r.y, r.pupilRx, r.pupilRy) * r.gaze;
  }
  cache.set(motion, weights);
  return weights;
}

export function createFuguRig(scene, x, y, config, depth) {
  const composed = createCharacterMesh(scene, x, y, config, depth, geometry);
  if (!composed) return null;
  const motion = FUGU_PROFILES[config.level - 1] || FUGU_PROFILES[0];
  const rig = {
    kind: 'fugu', update: updateFuguRig, profile: motion,
    mesh: composed.body, width: composed.width, height: composed.height,
    originX: config.originX, originY: config.originY, weights: weightsFor(motion),
    phaseOffset: Math.random(), blinkAt: .64 + Math.random() * .1,
    winkAt: .27 + Math.random() * .12, blinkLeft: 0, blinkRight: 0,
    winkReadyAt: (scene.time?.now ?? 0) + 900,
    doubleBlink: Math.random() < motion.doubleBlinkChance,
    lookBias: 0, releaseAt: -Infinity, lastSample: -Infinity,
  };
  updateFuguRig(rig, 0, 0);
  return { ...composed, characterRig: rig };
}

export function updateFuguRig(rig, phase, now) {
  const motion = rig.profile;
  if (now - rig.lastSample < motion.sampleInterval && now >= rig.lastSample) return;
  rig.lastSample = now;
  const p = (phase + rig.phaseOffset) % 1, t = p * TAU;
  const elapsed = now - rig.releaseAt;
  const kick = elapsed >= 0 ? Math.max(0, 1 - elapsed / motion.releaseDuration) ** 2 : 0;
  const breath = (1 - Math.cos(t * 2)) * .5 * motion.breath;
  const angle = Math.sin(t) * motion.headTilt, hc = Math.cos(angle) - 1, hs = Math.sin(angle);
  const finAngle = Math.sin(t * motion.finBeats) * motion.finSweep * (1 + kick * .2);
  const otherAngle = -Math.sin(t * motion.finBeats - .8) * motion.finSweep * (1 + kick * .2);
  const lc = Math.cos(finAngle) - 1, ls = Math.sin(finAngle);
  const rc = Math.cos(otherAngle) - 1, rs = Math.sin(otherAngle);
  const tailWave = Math.sin(t * 3 - .5) * .014;
  const gaze = (Math.sin(t - .8) * .75 + rig.lookBias * .25) * motion.gazeDistance;
  const gazeY = Math.sin(t + .7) * .003;
  updateEyeClosures(rig, p, now);
  const l = motion.eyes[0], r = motion.eyes[1], weights = rig.weights, vertices = rig.mesh.vertices;
  for (let i = 0; i < vertices.length; i++) {
    const at = i * 10, u = weights[at], v = weights[at + 1], core = weights[at + 2];
    let dx = ((u - rig.originX) * (hc + breath) - (v - rig.originY) * hs) * core;
    let dy = ((u - rig.originX) * hs + (v - rig.originY) * (hc + breath * .65)) * core;
    const left = weights[at + 3], right = weights[at + 4];
    dx += ((u - motion.leftX) * lc - (v - motion.leftY) * ls) * left;
    dy += ((u - motion.leftX) * ls + (v - motion.leftY) * lc) * left;
    dx += ((u - motion.rightX) * rc - (v - motion.rightY) * rs) * right;
    dy += ((u - motion.rightX) * rs + (v - motion.rightY) * rc) * right;
    dy += tailWave * weights[at + 5];
    const eyeL = weights[at + 6], eyeR = weights[at + 7];
    const pupils = weights[at + 8] * (1 - rig.blinkLeft) + weights[at + 9] * (1 - rig.blinkRight);
    dx += gaze * pupils;
    dy += gazeY * pupils - ((v - l.y) * eyeL * l.blink * rig.blinkLeft + (v - r.y) * eyeR * r.blink * rig.blinkRight);
    vertices[i].x = (u + dx - rig.originX) * rig.width;
    vertices[i].y = (rig.originY - v - dy) * rig.height;
  }
}
