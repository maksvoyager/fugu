import { createFuguRig } from './fugu-rig.js';
import { createJellyfishRig } from './jellyfish-rig.js';
import { createTurtleRig } from './turtle-rig.js';

// One small transparent renderer for all three portraits. No physics or audio;
// it reuses the gameplay rigs and sleeps whenever this menu is covered/hidden.
export function createMenuWorldPreviews({ host, worlds }) {
  const Phaser = window.Phaser;
  const creators = { fugu: createFuguRig, jellyfish: createJellyfishRig, turtle: createTurtleRig };
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let renderer = null, previewScene = null, visible = false, background = false;
  let clock = 0, destroyed = false;
  const portraits = [];
  const isActive = () => visible && !background && !document.hidden;

  function layout() {
    if (!previewScene) return;
    const area = host.getBoundingClientRect();
    const width = Math.max(1, Math.round(area.width));
    const height = Math.max(1, Math.round(area.height));
    if (renderer.scale.width !== width || renderer.scale.height !== height) renderer.scale.resize(width, height);
    for (const portrait of portraits) {
      const rect = portrait.anchor.getBoundingClientRect();
      portrait.x = rect.left - area.left + rect.width * .5;
      portrait.y = rect.top - area.top + rect.height * (portrait.worldId === 'jellyfish' ? .4 : .5);
      const size = Math.min(rect.width, rect.height) * 1.08;
      portrait.visual.setPosition(portrait.x, portrait.y).setScale(size / portrait.width);
    }
  }

  function sync() {
    if (!renderer?.isBooted || !previewScene) return;
    layout();
    if (isActive()) {
      if (!renderer.loop.running) {
        renderer.loop.resetDelta();
        renderer.loop.wake();
      }
      if (reducedMotion.matches) {
        // Render the static pose once, then release RAF entirely.
        renderer.loop.tick();
        renderer.loop.sleep();
      }
    } else renderer.loop.sleep();
  }

  function ensureRenderer() {
    if (renderer || destroyed) return;
    // Phaser installs window focus handlers per Game. Keep ownership with the
    // gameplay instance; this renderer has its own visibility/background gate.
    const gameBlur = window.onblur, gameFocus = window.onfocus;
    renderer = new Phaser.Game({
      type: Phaser.AUTO, parent: host, transparent: true,
      width: Math.max(1, host.clientWidth), height: Math.max(1, host.clientHeight),
      resolution: Math.min(window.devicePixelRatio || 1, 1.5),
      banner: false, autoFocus: false, audio: { noAudio: true },
      input: { mouse: false, touch: false, keyboard: false, gamepad: false },
      fps: { target: 30, forceSetTimeOut: true },
      scene: {
        preload() {
          for (const world of worlds) {
            const config = world.characters[world.previewCharacterLevel - 1];
            this.load.image(config.textureKey, config.texturePath);
          }
        },
        create() {
          window.onblur = gameBlur;
          window.onfocus = gameFocus;
          previewScene = this;
          for (const world of worlds) {
            const config = world.characters[world.previewCharacterLevel - 1];
            // game-wrap also has data-world. Match the card explicitly so an
            // ancestor outside this section cannot capture the first portrait.
            const anchor = host.parentElement.querySelector(`.home-world-card[data-world="${world.id}"] > .home-world-portrait`);
            if (!anchor || !this.textures.exists(config.textureKey)) continue;
            const composed = creators[world.id](this, 0, 0, config, 1);
            const visual = composed?.visual || this.add.image(0, 0, config.textureKey);
            portraits.push({ anchor, visual, worldId: world.id, rig: composed?.characterRig,
              width: composed?.width || visual.width, x: 0, y: 0 });
            anchor.classList.add('has-live-preview');
          }
          layout();
          // create runs before the first frame; sleep after its render if covered.
          this.game.events.once(Phaser.Core.Events.POST_RENDER, sync);
        },
        update(_time, delta) {
          if (!isActive() || reducedMotion.matches) return;
          clock += Math.min(delta, 80);
          for (const portrait of portraits) {
            const rig = portrait.rig;
            const phase = clock / (rig?.profile.cycleDuration || 4200);
            if (rig) rig.update(rig, phase % 1, clock);
            portrait.visual.y = portrait.y + Math.sin(phase * Math.PI * 2) * 3;
            portrait.visual.rotation = Math.sin(phase * Math.PI * 2 - .6) * .035;
          }
        },
      },
    });
  }
  const observer = new ResizeObserver(() => {
    layout();
    if (reducedMotion.matches && isActive()) sync();
  });
  observer.observe(host.parentElement);
  document.addEventListener('visibilitychange', sync);
  reducedMotion.addEventListener('change', sync);
  return {
    mount(parent) {
      if (host.parentElement !== parent) {
        observer.disconnect();
        parent.append(host);
        if (renderer) renderer.scale.parent = parent;
        observer.observe(parent);
      }
      layout();
    },
    show() { visible = true; ensureRenderer(); sync(); },
    hide() { visible = false; sync(); },
    setBackground(value) { background = value; sync(); },
    destroy() {
      destroyed = true;
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      reducedMotion.removeEventListener('change', sync);
      for (const portrait of portraits) portrait.anchor.classList.remove('has-live-preview');
      renderer?.destroy(true);
    },
  };
}
