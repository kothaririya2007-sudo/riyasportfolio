import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { tracks } from '../src/tracks.js';
import { attachBookTouchControls } from '../src/flipbookTouch.js';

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

function bookTouchFixture(options = {}) {
  const listeners = new Map();
  const turns = [];
  const state = { active: true, ready: true, closed: true, width: 320, time: 0, ...options };
  const controls = attachBookTouchControls({
    element: {
      addEventListener: (name, handler, config) => {
        assert.equal(config.capture, true);
        assert.equal(config.passive, false);
        listeners.set(name, handler);
      },
      removeEventListener: name => listeners.delete(name)
    },
    getBounds: () => ({ left: 40, width: state.width }),
    isActive: () => state.active,
    isClosed: () => state.closed,
    isReady: () => state.ready,
    turn: direction => { turns.push(direction); state.closed = false; },
    now: () => state.time
  });
  const fire = (type, x = 260, y = 100, extra = {}) => {
    const touch = { identifier: 1, clientX: x, clientY: y };
    const event = {
      changedTouches: [touch], touches: type === 'touchend' || type === 'touchcancel' ? [] : [touch],
      target: { closest: () => ({}) }, cancelable: true, detail: 1,
      prevented: false, stopped: false,
      preventDefault() { this.prevented = true; },
      stopImmediatePropagation() { this.stopped = true; },
      ...extra
    };
    listeners.get(type)?.(event);
    return event;
  };
  return { state, turns, controls, listeners, fire };
}

test('a quick touch opens either flipbook cover exactly once', () => {
  for (const width of [272, 660]) {
    const f = bookTouchFixture({ width });
    f.fire('touchstart');
    f.state.time = 60;
    assert.equal(f.fire('touchend').prevented, true);
    assert.deepEqual(f.turns, [1]);
  }
});

test('touching the right page advances and the left page goes back', () => {
  for (const width of [272, 660]) {
    const f = bookTouchFixture({ width, closed: false });
    const right = 40 + width * 0.8;
    const left = 40 + width * 0.2;
    f.fire('touchstart', right); f.fire('touchend', right);
    f.fire('touchstart', left); f.fire('touchend', left);
    assert.deepEqual(f.turns, [1, -1]);
  }
});

test('both fast and slow swipes turn pages in either direction', () => {
  for (const duration of [80, 1800]) {
    const f = bookTouchFixture({ closed: false });
    f.fire('touchstart', 260); f.fire('touchmove', 215, 105);
    f.state.time += duration; f.fire('touchend', 210, 105);
    f.fire('touchstart', 100); f.fire('touchmove', 145, 103);
    f.state.time += duration; f.fire('touchend', 150, 103);
    assert.deepEqual(f.turns, [1, -1]);
  }
});

test('a short phone swipe works without reaching a page corner', () => {
  const f = bookTouchFixture({ closed: false, width: 272 });
  f.fire('touchstart', 200, 150);
  assert.equal(f.fire('touchmove', 180, 153).prevented, true);
  f.fire('touchend', 180, 153);
  assert.deepEqual(f.turns, [1]);
});

test('normal finger jitter still counts as one tap', () => {
  const f = bookTouchFixture({ closed: false });
  f.fire('touchstart', 260, 100); f.fire('touchmove', 266, 106); f.fire('touchend', 263, 104);
  assert.deepEqual(f.turns, [1]);
});

test('vertical scrolling is not prevented and cannot become a page turn', () => {
  const f = bookTouchFixture({ closed: false });
  f.fire('touchstart', 260, 100);
  assert.equal(f.fire('touchmove', 258, 135).prevented, false);
  assert.equal(f.fire('touchend', 256, 170).prevented, false);
  f.fire('touchstart', 260, 100);
  f.fire('touchmove', 258, 135);
  f.fire('touchend', 190, 102);
  assert.deepEqual(f.turns, []);
});

test('dragging out and back does not become an accidental tap', () => {
  const f = bookTouchFixture({ closed: false });
  f.fire('touchstart', 260); f.fire('touchmove', 220); f.fire('touchend', 260);
  assert.deepEqual(f.turns, []);
});

test('pinching, cancelled touches and resetting a book do not turn pages', () => {
  const f = bookTouchFixture();
  f.fire('touchstart');
  const pinch = f.fire('touchstart', 240, 100, { touches: [{ identifier: 1 }, { identifier: 2 }] });
  assert.equal(pinch.prevented, false);
  f.fire('touchend');
  f.fire('touchstart'); f.fire('touchcancel'); f.fire('touchend');
  f.fire('touchstart'); f.controls.reset(); f.fire('touchend');
  assert.deepEqual(f.turns, []);
});

test('a synthesized mouse click after a touch cannot turn another page', () => {
  const f = bookTouchFixture();
  f.fire('touchstart'); f.fire('touchend');
  for (const type of ['mousedown', 'mousemove', 'mouseup', 'click']) {
    const event = f.fire(type);
    assert.equal(event.stopped, true);
    assert.equal(event.prevented, true);
  }
  assert.deepEqual(f.turns, [1]);
  assert.equal(f.fire('click', 260, 100, { detail: 0 }).stopped, false, 'keyboard clicks remain available');
  f.state.time = 801;
  assert.equal(f.fire('mousedown').stopped, false, 'desktop mouse input remains available');
});

test('inactive books and in-progress turns ignore new touch navigation', () => {
  const f = bookTouchFixture({ active: false });
  assert.equal(f.fire('touchstart').stopped, false);
  f.fire('touchend');
  f.state.active = true; f.state.ready = false;
  f.fire('touchstart'); f.fire('touchend');
  assert.deepEqual(f.turns, []);
  f.controls.destroy();
  assert.equal(f.listeners.size, 0);
});
