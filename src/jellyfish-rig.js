import { createCharacterMesh, meshGrid, ellipseWeight, smoothWeight, updateEyeClosures } from './character-mesh.js';

const TAU = Math.PI * 2;
const eye = (x, y, options = {}) => Object.freeze({
  x, y, rx: .070, ry: .088, pupilRx: .033, pupilRy: .044,
  blink: .75, gaze: 1, ...options,
});
const profile = (cycleDuration, skirtY, eyes, settings = {}) => Object.freeze({
  cycleDuration, skirtY, bellY: (.10 + skirtY) / 2,
  sampleInterval: 1000 / 30, bellWidth: .032, bellHeight: .045,
  headTilt: .018, tentacleSway: .022, gazeDistance: .008,
  blinkDuration: 150 / cycleDuration, doubleBlinkChance: .15,
  releaseDuration: 520, eyes: Object.freeze(eyes), ...settings,
});

// Every sprite keeps its own expression and dome-to-tentacle attachment height.
export const JELLYFISH_PROFILES = Object.freeze([
  profile(5600, .73, [eye(.445, .515), eye(.647, .492)]),
  profile(5000, .75, [eye(.435, .544, { blink: .62 }), eye(.640, .556, { blink: .62 })], { headTilt: .025, doubleBlinkChance: .26 }),
  profile(4800, .77, [eye(.445, .535), eye(.636, .540)], { tentacleSway: .026, gazeDistance: .010 }),
  profile(4600, .75, [eye(.409, .511, { blink: .08, gaze: 0 }), eye(.640, .510, { blink: .08, gaze: 0 })], { tentacleSway: .024, gazeDistance: 0, doubleBlinkChance: 0 }),
  profile(6000, .73, [eye(.453, .509, { blink: .72 }), eye(.659, .510, { blink: .72 })], { gazeDistance: .007, winkEye: 'left' }),
  profile(7200, .73, [eye(.389, .499, { blink: .65 }), eye(.605, .487, { blink: .65 })], { tentacleSway: .017, headTilt: .012, gazeDistance: .006, doubleBlinkChance: .08 }),
  profile(4700, .67, [eye(.401, .476), eye(.575, .491)], { tentacleSway: .027, headTilt: .021 }),
  profile(6500, .63, [eye(.431, .427), eye(.608, .436)], { tentacleSway: .023, headTilt: .014, doubleBlinkChance: .10 }),
  profile(7600, .65, [eye(.393, .459, { blink: .58 }), eye(.557, .476, { blink: .58 })], { tentacleSway: .018, headTilt: .012, gazeDistance: .006, doubleBlinkChance: .08 }),
]);

const geometry = meshGrid(
  [0, .12, .22, .30, .35, .39, .43, .47, .51, .55, .59, .63, .67, .71, .77, .85, 1],
  [0, .10, .20, .30, .38, .42, .46, .50, .54, .58, .63, .68, .73, .78, .83, .88, .93, 1],
);
const cache = new Map();
function weightsFor(motion) {
  if (cache.has(motion)) return cache.get(motion);
  const weights = new Float32Array(geometry.indices.length * 10);
  const l = motion.eyes[0], r = motion.eyes[1];
  for (let i = 0; i < geometry.indices.length; i++) {
    const vertex = geometry.indices[i], u = geometry.uv[vertex * 2], v = geometry.uv[vertex * 2 + 1], at = i * 10;
    weights[at] = u; weights[at + 1] = v;
    weights[at + 2] = 1 - smoothWeight((v - (motion.skirtY - .08)) / .16);
    weights[at + 3] = smoothWeight((v - motion.skirtY) / (1 - motion.skirtY));
    // Cache the spatial wave phase. The frame loop needs only two global trig pairs.
    const wavePhase = u * 6 - (v - motion.skirtY) * 9;
    weights[at + 4] = Math.sin(wavePhase); weights[at + 5] = Math.cos(wavePhase);
    weights[at + 6] = ellipseWeight(u, v, l.x, l.y, l.rx, l.ry);
    weights[at + 7] = ellipseWeight(u, v, r.x, r.y, r.rx, r.ry);
    weights[at + 8] = ellipseWeight(u, v, l.x, l.y, l.pupilRx, l.pupilRy) * l.gaze;
    weights[at + 9] = ellipseWeight(u, v, r.x, r.y, r.pupilRx, r.pupilRy) * r.gaze;
  }
  cache.set(motion, weights);
  return weights;
}

export function createJellyfishRig(scene, x, y, config, depth) {
  const composed = createCharacterMesh(scene, x, y, config, depth, geometry);
  if (!composed) return null;
  const motion = JELLYFISH_PROFILES[config.level - 1] || JELLYFISH_PROFILES[0];
  const rig = {
    kind: 'jellyfish', update: updateJellyfishRig, profile: motion,
    mesh: composed.body, width: composed.width, height: composed.height,
    originX: config.originX, originY: config.originY, weights: weightsFor(motion),
    phaseOffset: Math.random(), blinkAt: .64 + Math.random() * .1,
    winkAt: .27 + Math.random() * .12, blinkLeft: 0, blinkRight: 0,
    winkReadyAt: (scene.time?.now ?? 0) + 900,
    doubleBlink: Math.random() < motion.doubleBlinkChance,
    lookBias: 0, releaseAt: -Infinity, lastSample: -Infinity, pulse: 0,
  };
  updateJellyfishRig(rig, 0, 0);
  return { ...composed, characterRig: rig };
}

export function updateJellyfishRig(rig, phase, now) {
  const motion = rig.profile;
  if (now - rig.lastSample < motion.sampleInterval && now >= rig.lastSample) return;
  rig.lastSample = now;
  const p = (phase + rig.phaseOffset) % 1, t = p * TAU;
  const elapsed = now - rig.releaseAt;
  const kick = elapsed >= 0 ? Math.max(0, 1 - elapsed / motion.releaseDuration) ** 2 : 0;
  const pulse = Math.min(1, (1 - Math.cos(t * 2)) / 2 + kick * .22);
  rig.pulse = pulse;
  const angle = Math.sin(t) * motion.headTilt, hc = Math.cos(angle) - 1, hs = Math.sin(angle);
  // Tentacles follow the bell stroke with a small delay and different lateral phases.
  const ts = Math.sin(t * 2 - .7), tc = Math.cos(t * 2 - .7);
  const sway = motion.tentacleSway * (1 + kick * .18);
  const gaze = (Math.sin(t - .8) * .75 + rig.lookBias * .25) * motion.gazeDistance;
  const gazeY = Math.sin(t + .7) * .003;
  updateEyeClosures(rig, p, now);
  const l = motion.eyes[0], r = motion.eyes[1], weights = rig.weights, vertices = rig.mesh.vertices;
  for (let i = 0; i < vertices.length; i++) {
    const at = i * 10, u = weights[at], v = weights[at + 1], bell = weights[at + 2], tail = weights[at + 3];
    const wave = ts * weights[at + 5] + tc * weights[at + 4];
    const trail = tc * weights[at + 5] - ts * weights[at + 4];
    let dx = ((u - .5) * (hc + motion.bellWidth * pulse) - (v - motion.bellY) * hs) * bell;
    let dy = ((u - .5) * hs + (v - motion.bellY) * (hc - motion.bellHeight * pulse)) * bell;
    dx += wave * sway * tail;
    dy += (trail * sway * .25 - pulse * .006) * tail;
    const eyeL = weights[at + 6], eyeR = weights[at + 7];
    const pupils = weights[at + 8] * (1 - rig.blinkLeft) + weights[at + 9] * (1 - rig.blinkRight);
    dx += gaze * pupils;
    dy += gazeY * pupils - ((v - l.y) * eyeL * l.blink * rig.blinkLeft + (v - r.y) * eyeR * r.blink * rig.blinkRight);
    vertices[i].x = (u + dx - rig.originX) * rig.width;
    vertices[i].y = (rig.originY - v - dy) * rig.height;
  }
}
