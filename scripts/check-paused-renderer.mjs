import assert from 'node:assert/strict';
import { createPausedRenderer } from '../src/paused-renderer.js';

// Настоящий controller + управляемые часы: без ожидания и без изменения физики.
const pending = new Map();
let nextTimer = 0;
let paused = true;
const calls = [];
const loop = {
  started: true,
  running: true,
  sleep() { calls.push('sleep'); this.running = false; },
  resetDelta() { calls.push('resetDelta'); },
  wake() { calls.push('wake'); this.running = true; },
};
const renderer = createPausedRenderer({
  game: { loop }, canIdle: () => paused, settleDelay: 2000,
  timers: {
    setTimeout(callback, delay) {
      assert.equal(delay, 2000);
      pending.set(++nextTimer, callback);
      return nextTimer;
    },
    clearTimeout(id) { pending.delete(id); },
  },
});
function settle() {
  const callbacks = [...pending.values()];
  pending.clear();
  callbacks.forEach(callback => callback());
}

renderer.requestRender();
renderer.requestRender();
assert.equal(pending.size, 1, 'Only one idle timer may exist.');
settle();
assert.equal(loop.running, false, 'No continuous rendering on settled pause.');
renderer.requestRender();
assert.deepEqual(calls.slice(-2), ['resetDelta', 'wake'], 'No long timestep after wake.');
paused = false;
renderer.requestRender();
assert.equal(pending.size, 0);
settle();
assert.equal(loop.running, true, 'Gameplay is not throttled or put to sleep.');
paused = true;
renderer.requestRender();
renderer.setBackground(true);
assert.equal(pending.size, 0);
loop.running = false; // Existing native lifecycle owns background sleep.
renderer.requestRender();
assert.equal(loop.running, false, 'UI must not wake the app in background.');
loop.running = true; // Existing foreground lifecycle wakes Phaser.
renderer.setBackground(false);
assert.equal(pending.size, 1);
renderer.cancelPending();
assert.equal(pending.size, 0, 'Scene restart clears pending idle work.');
renderer.requestRender();
renderer.dispose();
assert.equal(pending.size, 0, 'App destroy clears the timer.');
console.log('[Pause] Idle rendering, delta reset, UI wake, background guard and timer cleanup validated.');
