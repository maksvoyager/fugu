import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { WORLDS } from '../src/worlds.js';

// Тестируем реальный renderAtlas без Phaser/браузера и без записей в localStorage.
const source = await readFile(new URL('../src/game.js', import.meta.url), 'utf8');
const start = source.indexOf('  renderAtlas() {');
const end = source.indexOf('  openAtlas() {', start);
assert.ok(start > 0 && end > start);
let created = 0;
let listeners = 0;
let locale = 'ru';
class Node {
  constructor(tag = 'div') {
    this.tag = tag; this.children = []; this.dataset = {}; this.attributes = {};
    this.writes = 0; this.replacements = 0;
    const classes = new Set();
    this.classList = { toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); }, add(name) { classes.add(name); } };
    this.style = { setProperty() {} };
  }
  append(...nodes) { this.children.push(...nodes); }
  appendChild(node) { this.append(node); }
  replaceChildren(...nodes) { this.replacements++; this.children = nodes; }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener() { listeners++; }
  set src(value) { this.imagePath = value; this.writes++; }
}
const document = { createElement(tag) { created++; return new Node(tag); } };
const character = (level) => ({ level, texturePath: `./assets/level${level}.png`, name: `name${level}`, description: 'description' });
const worlds = Object.fromEntries(Object.keys(WORLDS).map((id) => [id,
  { id, backgrounds: WORLDS[id].backgrounds, characters: Array.from({ length: 9 }, (_, index) => character(index + 1)), lockedTexturePath: './assets/locked.png' }]));
const collection = Object.fromEntries(Object.keys(worlds).map((id) => [id, new Set([0])]));
document.baseURI = 'http://localhost/';
const ui = { atlasGrid: new Node(), atlasWorldTabs: new Node(), atlasCount: new Node(),
  atlasModal: new Node(), atlasMeter: new Node(), atlasWorld: new Node() };
ui.atlasModal.hidden = true;
for (const step of ['-1', '', '1']) {
  const child = new Node();
  child.dataset.step = step;
  ui.atlasWorldTabs.append(child);
}
const cache = new Map();
const factory = new Function('ui', 'document', 'WORLDS', 'readCollectionLevels', 'worldName',
  'characterName', 'characterDescription', 't', 'ATLAS_CONFIG', 'getLocale', 'atlasViewCache', 'atlasTabCache',
  `return { ${source.slice(start, end)} };`);
const scene = factory(ui, document, worlds, (world) => collection[world.id], (world) => world.id,
  (data) => data.name, (data) => data.description, (key) => `${locale}:${key}`, { lockedDescription: '' },
  () => locale, cache, new Map());
scene.world = worlds.fugu;
scene.atlasWorldId = 'fugu';
scene.configureAtlasImage = (image, path, fallback, alt) => { image.src = path; image.alt = alt; };
scene.renderAtlas();
const firstCards = [...ui.atlasGrid.children];
const initialCreated = created;
for (let count = 0; count < 20; count++) scene.renderAtlas();
assert.equal(created, initialCreated);
assert.equal(ui.atlasGrid.replacements, 1);
assert.deepEqual(ui.atlasGrid.children, firstCards);
assert.equal(listeners, 0, 'No listeners may be added by repeated renderAtlas calls.');
collection.fugu.add(1);
scene.renderAtlas();
assert.deepEqual(cache.get('fugu').rows.map((row) => row.image.writes), Array(9).fill(1));
locale = 'de'; scene.renderAtlas();
assert.equal(created, initialCreated);
assert.deepEqual(cache.get('fugu').rows.map((row) => row.image.writes), Array(9).fill(1));
for (let count = 0; count < 20; count++) {
  for (const id of Object.keys(worlds)) {
    scene.atlasWorldId = id; scene.renderAtlas();
  }
  scene.atlasWorldId = 'fugu'; scene.renderAtlas();
}
assert.equal(cache.size, Object.keys(worlds).length);
assert.equal(cache.get('jellyfish').rows.length, 9);
assert.deepEqual(ui.atlasGrid.children, firstCards);
scene.atlasWorldId = 'turtle'; scene.renderAtlas();
assert.equal(ui.atlasGrid.children.length, 9);
assert.equal(ui.atlasWorldTabs.children[0].dataset.world, 'jellyfish');
assert.equal(ui.atlasWorldTabs.children[2].dataset.world, 'fugu');
assert.equal(ui.atlasCount.textContent, '1 / 9');
assert.equal(cache.get('turtle').rows[2].image.imagePath, './assets/level3.png');
assert.equal(cache.get('turtle').rows[2].card.disabled, true);
collection.turtle.add(2); scene.renderAtlas();
assert.equal(ui.atlasMeter.value, 2);
assert.equal(cache.get('turtle').rows[2].card.disabled, false);
assert.equal(collection.fugu.has(2), false, 'Unlocks remain separate between worlds.');
assert.deepEqual(cache.get('turtle').rows.map((row) => row.image.writes), Array(9).fill(1));
assert.equal(listeners, 0);
console.log('[Atlas] 20 repeat renders/world switches: stable DOM, no listener creation, individual silhouettes without image reload, no src reset on locale change.');
