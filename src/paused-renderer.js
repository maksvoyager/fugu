// На Android неподвижный кадр паузы не нужно перерисовывать 60 раз в секунду.
// HTML-кнопки и прокрутка работают независимо от Phaser loop.
export function createPausedRenderer({ game, canIdle, settleDelay, timers = window }) {
  let idleTimer = null;
  let sleeping = false;
  let inBackground = false;

  function cancelPending() {
    if (idleTimer !== null) timers.clearTimeout(idleTimer);
    idleTimer = null;
  }

  function requestRender() {
    cancelPending();
    if (inBackground) return;
    if (sleeping) {
      if (!game.loop.running) {
        // wake() делает немедленный tick: сначала исключаем накопившийся delta.
        game.loop.resetDelta();
        game.loop.wake();
      }
      sleeping = false;
    }
    if (!canIdle() || !game.loop.started || !game.loop.running) return;
    // Даём существующим звуковым fade/tween закончиться, не меняя AudioManager.
    idleTimer = timers.setTimeout(() => {
      idleTimer = null;
      if (inBackground || !canIdle() || !game.loop.running) return;
      game.loop.sleep();
      sleeping = true;
    }, settleDelay);
  }

  return {
    requestRender,
    cancelPending,
    setBackground(value) {
      inBackground = value;
      cancelPending();
      if (!value) requestRender();
    },
    dispose: cancelPending,
  };
}
