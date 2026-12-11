// A small 2D deformation rig over the original texture. Only visual vertices move;
// the Matter circle, texture, progression icons and Atlas artwork stay independent.
import { createCharacterMesh, meshGrid, ellipseWeight as region, smoothWeight as smooth, characterBlink, updateEyeClosures } from './character-mesh.js';
export const TURTLE_MOTION = Object.freeze({
  cycleDuration: 5600,
  sampleInterval: 1000 / 30,
  headTilt: 0.065,
  headBob: 0.016,
  flipperSweep: 0.20,
  gazeDistance: 0.013,
  blinkDuration: 0.028,
  releaseDuration: 520,
});

const eye = (x, y, options = {}) => Object.freeze({
  x, y, rx: .125, ry: .145, pupilRx: .068, pupilRy: .075,
  blink: .86, gaze: 1, ...options,
});
const rightEye = (x, y, options = {}) => eye(x, y, {
  rx: .105, ry: .135, pupilRx: .059, pupilRy: .074, ...options,
});
const profile = (settings, eyes) => Object.freeze({
  ...TURTLE_MOTION, doubleBlinkChance: .22, flipperLag: .7,
  ...settings,
  blinkDuration: settings.cycleDuration ? 160 / settings.cycleDuration : TURTLE_MOTION.blinkDuration,
  eyes: Object.freeze(eyes),
});

// Normalized eye landmarks measured on each existing level PNG. Closed eyes keep
// their expression; only open pupils glance. All levels share one mesh layout.
export const TURTLE_PROFILES = Object.freeze([
  profile({}, [eye(.300, .478, { pupilX: .303 }), rightEye(.532, .440)]),
  profile({ cycleDuration: 4700, headTilt: .060, headBob: .017, flipperSweep: .19, gazeDistance: .014, doubleBlinkChance: .32 },
    [eye(.292, .491, { blink: .72 }), rightEye(.512, .442)]),
  profile({ cycleDuration: 5000, headTilt: .063, headBob: .017, flipperSweep: .20, gazeDistance: .014 },
    [eye(.300, .475), rightEye(.530, .438)]),
  profile({ cycleDuration: 7000, headTilt: .040, headBob: .014, flipperSweep: .14, gazeDistance: 0, doubleBlinkChance: 0 },
    [eye(.287, .494, { gaze: 0, blink: .12 }), rightEye(.532, .462, { gaze: 0, blink: .12 })]),
  profile({ cycleDuration: 4300, headTilt: .060, headBob: .016, flipperSweep: .19, gazeDistance: .014, flipperLag: .85, winkEye: 'right' },
    [eye(.300, .475, { blink: .82 }), rightEye(.526, .456, { blink: .82 })]),
  profile({ cycleDuration: 7200, headTilt: .043, headBob: .012, flipperSweep: .14, gazeDistance: .007, doubleBlinkChance: .08 },
    [eye(.300, .520, { blink: .64 }), rightEye(.507, .481, { blink: .64 })]),
  profile({ cycleDuration: 4900, headTilt: .055, headBob: .015, flipperSweep: .20, gazeDistance: .012 },
    [eye(.300, .470), rightEye(.520, .432)]),
  profile({ cycleDuration: 6800, headTilt: .045, headBob: .013, flipperSweep: .15, gazeDistance: .009, doubleBlinkChance: .10 },
    [eye(.300, .480, { blink: .78 }), rightEye(.522, .443, { blink: .78 })]),
  profile({ cycleDuration: 7600, headTilt: .038, headBob: .010, flipperSweep: .13, gazeDistance: .008, doubleBlinkChance: .08 },
    [eye(.302, .475, { blink: .78 }), rightEye(.520, .433, { blink: .78 })]),
]);

const TAU = Math.PI * 2;
const clamp = (x) => Math.max(0, Math.min(1, x));

// Extra columns/rows around the eyes; coarser over the still shell/transparent rim.
const XS = [0, .13, .19, .24, .28, .32, .36, .41, .47, .51, .55, .59, .65, .73, .82, .91, 1];
const YS = [0, .16, .26, .33, .38, .42, .46, .50, .54, .58, .63, .68, .74, .80, .87, 1];
const geometry = meshGrid(XS, YS);

// ~56 KiB per encountered level, shared by every instance of that character.
const weightCache = new Map();
function weightsFor(profile) {
  if (weightCache.has(profile)) return weightCache.get(profile);
  const { indices, uv } = geometry;
  const [eyeL, eyeR] = profile.eyes;
  const weights = new Float32Array(indices.length * 10);
  for (let i = 0; i < indices.length; i++) {
    const u = uv[indices[i] * 2], v = uv[indices[i] * 2 + 1], at = i * 10;
    weights[at] = u; weights[at + 1] = v;
    weights[at + 2] = region(u, v, .395, .468, .29, .285);
    weights[at + 3] = region(u, v, .222, .715, .12, .14) * smooth((v - .58) / .16);
    weights[at + 4] = region(u, v, .585, .765, .145, .15) * smooth((v - .63) / .17);
    weights[at + 5] = region(u, v, .812, .710, .105, .13) * smooth((u - .73) / .11);
    weights[at + 6] = region(u, v, eyeL.x, eyeL.y, eyeL.rx, eyeL.ry);
    weights[at + 7] = region(u, v, eyeR.x, eyeR.y, eyeR.rx, eyeR.ry);
    weights[at + 8] = region(u, v, eyeL.pupilX ?? eyeL.x, eyeL.y - .004, eyeL.pupilRx, eyeL.pupilRy) * eyeL.gaze;
    weights[at + 9] = region(u, v, eyeR.pupilX ?? eyeR.x, eyeR.y - .004, eyeR.pupilRx, eyeR.pupilRy) * eyeR.gaze;
  }
  weightCache.set(profile, weights);
  return weights;
}

export const turtleBlink = characterBlink;

export function createTurtleRig(scene, x, y, config, depth) {
  const composed = createCharacterMesh(scene, x, y, config, depth, geometry);
  if (!composed) return null;
  const { body: mesh, width, height } = composed;
  const profile = TURTLE_PROFILES[config.level - 1] || TURTLE_PROFILES[0];
  const rig = {
    kind: 'turtle', update: updateTurtleRig,
    profile, weights: weightsFor(profile),
    mesh, width, height, originX: config.originX, originY: config.originY,
    phaseOffset: Math.random(), blinkAt: .64 + Math.random() * .1,
    winkAt: .27 + Math.random() * .12, blinkLeft: 0, blinkRight: 0,
    winkReadyAt: (scene.time?.now ?? 0) + 900,
    doubleBlink: Math.random() < profile.doubleBlinkChance, lookBias: 0,
    releaseAt: -Infinity, lastSample: -Infinity,
  };
  updateTurtleRig(rig, 0, 0);
  return { ...composed, characterRig: rig };
}

export function updateTurtleRig(rig, phase, now) {
  const motion = rig.profile;
  if (now - rig.lastSample < motion.sampleInterval && now >= rig.lastSample) return;
  rig.lastSample = now;
  const t = ((phase + rig.phaseOffset) % 1) * TAU;
  const elapsed = now - rig.releaseAt;
  const kick = elapsed >= 0 ? (1 - clamp(elapsed / motion.releaseDuration)) ** 2 : 0;
  const headAngle = Math.sin(t) * motion.headTilt;
  const hc = Math.cos(headAngle) - 1, hs = Math.sin(headAngle);
  const bob = Math.sin(t - .6) * motion.headBob - kick * .006;
  const leftAngle = Math.sin(t * 2) * motion.flipperSweep * (1 + kick * .2);
  const rightAngle = -Math.sin(t * 2 - motion.flipperLag) * motion.flipperSweep * (1 + kick * .2);
  const rearAngle = Math.sin(t * 2 - 1.1) * motion.flipperSweep * .55;
  const lc = Math.cos(leftAngle) - 1, ls = Math.sin(leftAngle);
  const rc = Math.cos(rightAngle) - 1, rs = Math.sin(rightAngle);
  const bc = Math.cos(rearAngle) - 1, bs = Math.sin(rearAngle);
  const gaze = (Math.sin(t - .8) * .75 + rig.lookBias * .25) * motion.gazeDistance;
  const gazeY = Math.sin(t + 1.1) * .004;
  const p = (phase + rig.phaseOffset) % 1;
  updateEyeClosures(rig, p, now);
  const weights = rig.weights, vertices = rig.mesh.vertices;
  const eyeLeft = motion.eyes[0], eyeRight = motion.eyes[1];
  for (let i = 0; i < vertices.length; i++) {
    const at = i * 10, u = weights[at], v = weights[at + 1];
    const head = weights[at + 2], left = weights[at + 3], right = weights[at + 4], rear = weights[at + 5];
    const eyeL = weights[at + 6], eyeR = weights[at + 7];
    const pupils = weights[at + 8] * (1 - rig.blinkLeft) + weights[at + 9] * (1 - rig.blinkRight);
    let dx = ((u - .43) * hc - (v - .66) * hs) * head;
    let dy = ((u - .43) * hs + (v - .66) * hc + bob) * head;
    dx += ((u - .285) * lc - (v - .625) * ls) * left;
    dy += ((u - .285) * ls + (v - .625) * lc) * left;
    dx += ((u - .510) * rc - (v - .675) * rs) * right;
    dy += ((u - .510) * rs + (v - .675) * rc) * right;
    dx += ((u - .750) * bc - (v - .650) * bs) * rear;
    dy += ((u - .750) * bs + (v - .650) * bc) * rear;
    dx += gaze * pupils;
    dy += gazeY * pupils - ((v - eyeLeft.y) * eyeL * eyeLeft.blink * rig.blinkLeft + (v - eyeRight.y) * eyeR * eyeRight.blink * rig.blinkRight);
    vertices[i].x = (u + dx - rig.originX) * rig.width;
    vertices[i].y = (rig.originY - v - dy) * rig.height;
  }
}
