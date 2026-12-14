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
  let pauseWorld = null;
  let atlas = null;
  function clearAtlas() {
    if (!atlas) return;
    for (const p of atlas.items) {
      p.anchor.classList.remove('has-live-preview');
      p.visual.destroy();
      if (p.temporary) previewScene.textures.remove(p.key);
    }
    atlas = null;
  }

  async function loadAtlas(request) {
    if (!previewScene) return;
    const { world, rows } = request;
    await Promise.all(rows.map(async ({ image, card, imageWrap }, rowIndex) => {
      if (card?.disabled) return;
      const index = request.singleLevel ?? rowIndex;
      try { await image.decode(); } catch { return; }
      if (atlas !== request || !image.naturalWidth) return;
      const config = world.characters[index];
      const key = config.textureKey;
      const temporary = !previewScene.textures.exists(key);
      if (temporary) previewScene.textures.addImage(key, image);
      const composed = creators[world.id](previewScene, 0, 0, config, 1);
      const visual = composed?.visual || previewScene.add.image(0, 0, key);
      visual.setVisible(false);
      request.items.push({ index, visual, key, temporary, anchor: imageWrap, worldId: world.id,
        width: composed?.width || visual.width, rig: composed?.characterRig, offset: index * 537 });
    }));
    if (atlas !== request) return;
    for (const p of request.items) p.anchor.classList.add('has-live-preview');
    sync();
  }
  const gold = worlds.find(world => world.id === 'fugu').characters[1];
  const isActive = () => visible && !background && !document.hidden;

  function layout() {
    if (!previewScene) return;
    const area = host.getBoundingClientRect();
    const width = Math.max(1, Math.round(area.width));
    const height = Math.max(1, Math.round(area.height));
    host.parentElement.classList.toggle('has-mascot', Boolean(pauseWorld && portraits.some(p =>
      p.worldId === pauseWorld && (pauseWorld !== 'fugu' || p.gold))));
    if (renderer.scale.width !== width || renderer.scale.height !== height) renderer.scale.resize(width, height);
    const detail = atlas?.detail != null;
    if (detail) host.parentElement.classList.toggle('has-live-preview', atlas.items.some(p => p.index === atlas.detail));
    for (const portrait of portraits) portrait.visual.setVisible(false);
    for (const portrait of atlas?.items ?? portraits) {
      const selected = detail ? portrait.index === atlas.detail : atlas || (pauseWorld
        ? portrait.worldId === pauseWorld && (pauseWorld !== 'fugu' || portrait.gold)
        : !portrait.gold);
      portrait.visual.setVisible(Boolean(selected));
      if (!selected) continue;
      const rect = pauseWorld || detail ? area : portrait.anchor.getBoundingClientRect();
      portrait.x = rect.left - area.left + rect.width * .5;
      portrait.y = rect.top - area.top + rect.height * (portrait.worldId === 'jellyfish' ? .4 : .5);
      const atlasScale = portrait.worldId === 'turtle' ? 1.24 : portrait.worldId === 'jellyfish' ? (detail ? 1.12 : 1.05) : 1;
      const size = Math.min(rect.width, rect.height) * (detail ? atlasScale * .93 : atlas ? atlasScale : pauseWorld ? 0.94 : 1.08);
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
          this.load.image(gold.textureKey, gold.texturePath);
          for (const world of worlds) {
            const config = world.characters[world.previewCharacterLevel - 1];
            this.load.image(config.textureKey, config.texturePath);
          }
        },
        create() {
          window.onblur = gameBlur;
          window.onfocus = gameFocus;
          previewScene = this;
          if (atlas) void loadAtlas(atlas);
          for (const world of worlds) {
            const config = world.characters[world.previewCharacterLevel - 1];
            // game-wrap also has data-world. Match the card explicitly so an
            // ancestor outside this section cannot capture the first portrait.
            const anchor = document.querySelector(`.home-world-card[data-world="${world.id}"] > .home-world-portrait`);
            if (!anchor || !this.textures.exists(config.textureKey)) continue;
            const composed = creators[world.id](this, 0, 0, config, 1);
            const visual = composed?.visual || this.add.image(0, 0, config.textureKey);
            portraits.push({ anchor, visual, worldId: world.id, rig: composed?.characterRig,
              width: composed?.width || visual.width, x: 0, y: 0 });
            anchor.classList.add('has-live-preview');
          }
          if (this.textures.exists(gold.textureKey)) {
            const composed = creators.fugu(this, 0, 0, gold, 1);
            const visual = composed?.visual || this.add.image(0, 0, gold.textureKey);
            portraits.push({ gold: true, visual, worldId: 'fugu', rig: composed?.characterRig,
              width: composed?.width || visual.width, x: 0, y: 0 });
          }
          layout();
          // create runs before the first frame; sleep after its render if covered.
          this.game.events.once(Phaser.Core.Events.POST_RENDER, sync);
        },
        update(_time, delta) {
          if (!isActive() || reducedMotion.matches) return;
          clock += Math.min(delta, 80);
          for (const portrait of atlas?.items ?? portraits) {
            if (!portrait.visual.visible) continue;
            const rig = portrait.rig;
            const phase = (clock + (portrait.offset ?? 0)) / (rig?.profile.cycleDuration || 4200);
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
    showAtlas(parent, world, rows, singleLevel = null) {
      this.mount(parent);
      atlas = { world, rows, items: [], singleLevel, detail: singleLevel };
      this.show();
      void loadAtlas(atlas);
    },
    focusAtlas(parent, index) {
      if (!atlas) return;
      for (const p of atlas.items) if (p.rig) p.rig.lookBias = 0;
      atlas.detail = index;
      this.mount(parent, null, true);
      sync();
    },
    reactToPointer(bias, tap = false) {
      if (atlas?.detail == null || reducedMotion.matches) return;
      const rig = atlas.items.find(p => p.index === atlas.detail)?.rig;
      if (!rig) return;
      rig.lookBias = bias;
      if (tap) {
        rig.releaseAt = clock;
        rig.celebrateAt = clock + 80;
      }
    },
    mount(parent, world = null, keepAtlas = false) {
      if (!keepAtlas) clearAtlas();
      pauseWorld = world?.id;
      if (world) {
        const mascot = world.id === 'fugu' ? gold : world.characters[world.previewCharacterLevel - 1];
        parent.querySelector('img').src = mascot.texturePath;
      }
      if (host.parentElement !== parent) {
        host.parentElement.classList.remove('has-mascot', 'has-live-preview');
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
      clearAtlas();
      destroyed = true;
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      reducedMotion.removeEventListener('change', sync);
      for (const portrait of portraits) portrait.anchor?.classList.remove('has-live-preview');
      renderer?.destroy(true);
    },
  };
}
