import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { tracks } from '../src/tracks.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const inline = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m => m[1]).filter(Boolean);

test('all inline application JavaScript parses', () => {
  for (const script of inline) new vm.Script(script);
});

test('all local HTML images and static links exist', () => {
  for (const [, value] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (/^(?:https?:|mailto:|#)/.test(value)) continue;
    const relative = decodeURIComponent(value.replace(/^\.\//, '').replace(/^\//, ''));
    assert.ok(fs.existsSync(path.join(root, relative)) || fs.existsSync(path.join(root, 'public', relative)), value);
  }
});

test('the production HTML references only existing local build assets', () => {
  const output = fs.readFileSync(path.join(root, 'dist/index.html'), 'utf8');
  for (const [, value] of output.matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (/^(?:https?:|mailto:|#)/.test(value)) continue;
    const relative = decodeURIComponent(value.replace(/^\.\//, '').replace(/^\//, ''));
    assert.ok(fs.existsSync(path.join(root, 'dist', relative)), value);
  }
});

test('Home targets the page top, including the mobile header', () => {
  assert.match(html, /<body\s+id="home">/);
  assert.doesNotMatch(html, /<main\s+id="home">/);
});

function lampLayoutFixture() {
  const frames = [];
  const observers = [];
  let points = '';
  const scene = { left: 0, top: -180 };
  const shelf = { left: 24, right: 351, top: 340, height: 37 };
  const layout = { left: '30px', top: '0px', height: '293.565789px' };
  const roomScene = { getBoundingClientRect: () => scene };
  const roomShelf = { getBoundingClientRect: () => shelf, addEventListener() {} };
  const context = vm.createContext({
    lamp: { viewBox: { baseVal: { height: 2479 } } },
    lampCone: { setAttribute: (name, value) => { assert.equal(name, 'points'); points = value; } },
    roomScene, roomShelf,
    getComputedStyle: () => layout,
    requestAnimationFrame: callback => { frames.push(callback); return frames.length; },
    ResizeObserver: class {
      constructor(callback) { observers.push(callback); }
      observe() {}
    }
  });
  const begin = html.indexOf('    function lampConePoints(');
  const end = html.indexOf("    lampSwitch.addEventListener('click'", begin);
  assert.ok(begin > 0 && end > begin);
  vm.runInContext(html.slice(begin, end), context);
  return { frames, observers, scene, shelf, layout, points: () => points, flush: () => frames.splice(0).forEach(frame => frame()) };
}

test('lamp beam reaches the shelf surface after resizing and scrolling', () => {
  const f = lampLayoutFixture();
  for (const [height, left, right, top, scrollTop] of [
    [293.565789, 24, 351, 340, -180],
    [250.5, 24, 296, 270, -100],
    [800, 320, 1100, 650, 0]
  ]) {
    f.layout.height = `${height}px`;
    Object.assign(f.shelf, { left, right, top });
    f.scene.top = scrollTop;
    f.observers[0]();
    f.flush();
    const points = f.points().split(' ').map(point => point.split(',').map(Number));
    const scale = height / 2479;
    assert.deepEqual(points.slice(0, 2), [[268, 945], [626, 945]], 'the shade must stay unchanged');
    assert.ok(Math.abs(points[2][0] * scale + 30 - right) < 0.001);
    assert.ok(Math.abs(points[3][0] * scale + 30 - left) < 0.001);
    assert.ok(Math.abs(points[2][1] * scale + scrollTop - (top + f.shelf.height * 0.25)) < 0.001);
  }
});

test('lamp layout batches resize events and tolerates a temporarily hidden scene', () => {
  const f = lampLayoutFixture();
  for (let i = 0; i < 10; i++) f.observers[0]();
  assert.equal(f.frames.length, 1);
  f.layout.height = '0px';
  f.flush();
  assert.equal(f.points(), '', 'a hidden scene must not produce infinite coordinates');
  f.layout.height = '800px';
  f.observers[0]();
  f.flush();
  assert.ok(f.points().startsWith('268,945 626,945 '));
});

function backdropFixture() {
  const callbacks = new Map();
  const overlay = { addEventListener: (name, callback, capture) => callbacks.set(name, { callback, capture }) };
  const begin = html.indexOf('    function closeOnBackdrop(');
  const end = html.indexOf('    closeOnBackdrop(musicOverlay', begin);
  let closed = 0;
  const context = vm.createContext({});
  vm.runInContext(html.slice(begin, end), context);
  context.closeOnBackdrop(overlay, () => closed++);
  return { overlay, fire: (name, target) => callbacks.get(name).callback({ target }), closed: () => closed, callbacks };
}

test('backdrop closing requires both press and release outside the dialog', () => {
  const f = backdropFixture();
  f.fire('pointerdown', {});
  f.fire('click', f.overlay);
  assert.equal(f.closed(), 0, 'a drag from inside must not close the dialog');
  f.fire('pointerdown', f.overlay);
  f.fire('click', f.overlay);
  assert.equal(f.closed(), 1);
  assert.equal(f.callbacks.get('pointerdown').capture, true);
});

test('cancelled backdrop presses and stale clicks cannot close a dialog', () => {
  const f = backdropFixture();
  f.fire('pointerdown', f.overlay);
  f.fire('pointercancel', f.overlay);
  f.fire('click', f.overlay);
  assert.equal(f.closed(), 0);
  f.fire('pointerdown', f.overlay);
  f.fire('click', f.overlay);
  f.fire('click', f.overlay);
  assert.equal(f.closed(), 1);
});

for (const track of tracks) {
  test(`${track.title}: full MP4 duration and cover are available in source and served output`, () => {
    for (const prefix of ['public', 'dist']) {
      const video = fs.readFileSync(path.join(root, prefix, track.video.replace(/^\.\//, '').replace(/^\//, '')));
      assert.equal(video.toString('ascii', 4, 8), 'ftyp');
      const mvhd = video.indexOf('mvhd');
      assert.ok(mvhd > 0);
      const version = video[mvhd + 4];
      const timescale = video.readUInt32BE(mvhd + (version ? 24 : 16));
      const duration = version ? Number(video.readBigUInt64BE(mvhd + 28)) : video.readUInt32BE(mvhd + 20);
      assert.ok(duration / timescale > 60, 'duration must be seekable without scanning fragments');
      assert.ok(fs.existsSync(path.join(root, prefix, track.cover.replace(/^\.\//, '').replace(/^\//, ''))));
    }
  });
}

class Element {
  constructor() {
    const names = new Set();
    this.classList = { add: (...xs) => xs.forEach(x => names.add(x)), remove: (...xs) => xs.forEach(x => names.delete(x)), contains: x => names.has(x), toggle: (x, force) => force ? names.add(x) : names.delete(x) };
    this.style = { setProperty() {}, removeProperty() {} };
    this.offsetWidth = 1000;
    this.offsetHeight = 650;
    this.hidden = false;
    this.dataset = { project: '0' };
  }
  getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 200 }; }
  focus() { this.focused = true; }
  replaceChildren() {}
}

function modalFixture() {
  const frames = [];
  const timers = new Map();
  let nextTimer = 0;
  const context = {
    projectVersion: 0, projectCloseTimer: null, activeProjectCard: null,
    reducedMotion: { matches: false }, locked: false,
    projectPreviews: [{ number: '03', title: 'Kids Teeth Book', description: 'Description' }],
    requestAnimationFrame: fn => frames.push(fn),
    getComputedStyle: () => ({ borderRadius: '0px' }),
    paintProjectArrow() {}, restoreProjectEyeCursor() {},
    lockPageForModal() { context.locked = true; },
    unlockPageForModal() { context.locked = false; },
    document: { createElement: () => new Element(), createTextNode: text => text },
  };
  for (const name of ['projectOverlay', 'projectModal', 'projectModalNumber', 'projectModalTitle', 'projectModalDescription', 'projectModalCopy', 'projectModalVisual', 'projectVisualPlaceholder', 'projectTwoEyebrow', 'projectTwoLogo', 'projectTwoArt', 'projectTwoBoxes', 'flipbookArea', 'flipbookBook', 'projectCloseButton']) context[name] = new Element();
  context.projectOverlay.hidden = true;
  context.window = {
    innerWidth: 1280, innerHeight: 800,
    clearTimeout: id => timers.delete(id),
    setTimeout: fn => { const id = ++nextTimer; timers.set(id, fn); return id; },
    portfolioBook: { open() {} },
  };
  const begin = html.indexOf('    function openProjectPreview(card)');
  const end = html.indexOf("    const projectGrid =", begin);
  assert.ok(begin > 0 && end > begin);
  vm.createContext(context);
  vm.runInContext(html.slice(begin, end), context);
  return {
    context, card: new Element(),
    frames() { while (frames.length) frames.splice(0).forEach(fn => fn()); },
    timers() { const pending = [...timers.values()]; timers.clear(); pending.forEach(fn => fn()); },
  };
}

test('closing before entrance animation cannot reopen the project', () => {
  const f = modalFixture(), c = f.context;
  c.openProjectPreview(f.card);
  c.closeProjectPreview();
  f.frames();
  assert.equal(c.projectOverlay.classList.contains('is-open'), false);
  f.timers();
  assert.equal(c.projectOverlay.hidden, true);
  assert.equal(c.locked, false);
  assert.equal(f.card.focused, true);
});

test('rapid close/reopen cancels stale timers and closing classes', () => {
  const f = modalFixture(), c = f.context;
  c.openProjectPreview(f.card);
  f.frames();
  c.closeProjectPreview();
  c.openProjectPreview(f.card);
  f.frames();
  f.timers();
  assert.equal(c.projectOverlay.hidden, false);
  assert.equal(c.projectOverlay.classList.contains('is-closing'), false);
  assert.equal(c.projectOverlay.classList.contains('is-open'), true);
  assert.equal(c.locked, true);
  c.closeProjectPreview();
  f.timers();
  assert.equal(c.projectOverlay.hidden, true);
  assert.equal(c.locked, false);
});

test('repeated close requests do not duplicate cleanup', () => {
  const f = modalFixture(), c = f.context;
  c.openProjectPreview(f.card);
  f.frames();
  c.closeProjectPreview();
  const version = c.projectVersion;
  c.closeProjectPreview();
  assert.equal(c.projectVersion, version);
  f.timers();
  assert.equal(c.activeProjectCard, null);
});
