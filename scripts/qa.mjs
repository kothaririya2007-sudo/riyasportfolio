import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { tracks } from '../src/tracks.js';
import { attachBookTouchControls } from '../src/flipbookTouch.js';
import { createBookImageCache } from '../src/bookImageCache.js';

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
      assert.ok(video.indexOf('moov') < video.indexOf('mdat'), 'metadata must precede video data for fast streaming');
      const original = fs.readFileSync(path.join(root, 'public/videos', path.basename(track.video)));
      const originalHeader = original.indexOf('mvhd');
      const originalVersion = original[originalHeader + 4];
      const originalScale = original.readUInt32BE(originalHeader + (originalVersion ? 24 : 16));
      const originalDuration = originalVersion ? Number(original.readBigUInt64BE(originalHeader + 28)) : original.readUInt32BE(originalHeader + 20);
      assert.ok(Math.abs(duration / timescale - originalDuration / originalScale) < 0.05, 'the complete original song must be preserved');
      assert.ok(video.length < original.length, 'the streaming copy must be smaller than the source');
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

function imageCacheFixture(concurrency = 2) {
  const requested = [];
  const cache = createBookImageCache({ concurrency, createImage: () => {
    const image = { complete: false, naturalWidth: 0, decode: () => Promise.resolve() };
    requested.push(image);
    return image;
  } });
  const loaded = (index) => { const image = requested[index]; image.complete = true; image.naturalWidth = 100; image.onload(); };
  return { cache, requested, loaded };
}

test('book preloading shares requests for the two halves and repeat visits', async () => {
  const f = imageCacheFixture();
  const first = f.cache.load('spread.webp');
  assert.equal(f.cache.load('spread.webp', 'high'), first);
  assert.equal(f.requested.length, 1);
  assert.equal(f.requested[0].fetchPriority, 'high');
  f.loaded(0); await first;
  assert.equal(f.cache.isReady('spread.webp'), true);
  await f.cache.load('spread.webp');
  assert.equal(f.requested.length, 1);
});

test('book preloading limits concurrency and prioritizes the next visible page', async () => {
  const f = imageCacheFixture();
  const first = f.cache.load('cover.webp');
  const second = f.cache.load('current.webp');
  const background = f.cache.load('later.webp');
  const next = f.cache.load('next.webp', 'high');
  assert.equal(f.requested.length, 2);
  f.loaded(0); await first;
  assert.equal(f.requested[2].src, 'next.webp');
  f.loaded(1); await second;
  assert.equal(f.requested[3].src, 'later.webp');
  f.loaded(2); f.loaded(3);
  await Promise.all([next, background]);
});

test('a queued page can be promoted without starting a duplicate request', async () => {
  const f = imageCacheFixture(1);
  const first = f.cache.load('cover.webp');
  const later = f.cache.load('later.webp');
  const selected = f.cache.load('selected.webp');
  assert.equal(f.cache.load('selected.webp', 'high'), selected);
  f.loaded(0); await first;
  assert.equal(f.requested[1].src, 'selected.webp');
  f.loaded(1); await selected;
  f.loaded(2); await later;
});

test('book pages become ready only after decoding completes', async () => {
  const f = imageCacheFixture();
  const pending = f.cache.load('page.webp');
  let release;
  f.requested[0].decode = () => new Promise(resolve => { release = resolve; });
  f.loaded(0);
  await Promise.resolve();
  assert.equal(f.cache.isReady('page.webp'), false);
  release(); await pending;
  assert.equal(f.cache.isReady('page.webp'), true);
});

test('failed page requests can be retried without blocking the warm-up queue', async () => {
  const f = imageCacheFixture(1);
  const first = f.cache.load('failed.webp');
  const failure = assert.rejects(first, /Could not load book image/);
  const next = f.cache.load('next.webp');
  f.requested[0].onerror(); await failure;
  assert.equal(f.requested[1].src, 'next.webp');
  f.loaded(1); await next;
  const retry = f.cache.load('failed.webp');
  assert.equal(f.requested.length, 3);
  f.loaded(2); await retry;
  assert.equal(f.cache.isReady('failed.webp'), true);
});

test('unsupported decode helpers do not prevent an already loaded page from displaying', async () => {
  const f = imageCacheFixture();
  const pending = f.cache.load('page.webp');
  f.requested[0].decode = () => Promise.reject(new Error('decode unavailable'));
  f.loaded(0); await pending;
  assert.equal(f.cache.isReady('page.webp'), true);
});

function bookLoadingFixture() {
  const requests = new Map(), ready = new Set(), instances = [], handlers = new Map();
  class Node {
    constructor() {
      this.style = {}; this.hidden = false; this.textContent = ''; this.attributes = new Map();
      const classes = new Set();
      this.classList = { add: x => classes.add(x), remove: x => classes.delete(x), contains: x => classes.has(x), toggle: (x, on) => on ? classes.add(x) : classes.delete(x) };
    }
    appendChild() {}
    addEventListener() {}
    setAttribute(k, v) { this.attributes.set(k, v); }
    removeAttribute(k) { this.attributes.delete(k); }
    getBoundingClientRect() { return { left: 0, width: 320 }; }
  }
  const book = new Node(), hint = new Node(), area = new Node();
  hint.textContent = 'Tap to open';
  area.querySelector = selector => selector === '.book' ? book : hint;
  area.closest = () => area.hidden || area.closing ? area : null;
  const load = src => {
    if (ready.has(src)) return Promise.resolve();
    if (!requests.has(src)) {
      const request = {};
      request.promise = new Promise((resolve, reject) => { request.resolve = resolve; request.reject = reject; });
      requests.set(src, request);
    }
    return requests.get(src).promise;
  };
  class PageFlip {
    constructor() { this.index = 0; this.turns = 0; this.events = new Map(); instances.push(this); }
    loadFromHTML() {}
    getPage() { return { setDensity() {} }; }
    getRender() { return { finishAnimation() {} }; }
    getState() { return 'read'; }
    getCurrentPageIndex() { return this.index; }
    on(name, callback) { this.events.set(name, callback); }
    turnToPage(index) { this.index = index; this.events.get('flip')?.({ data: index }); }
    update() {}
    flipNext() { this.turns++; this.turnToPage(this.index === 0 ? 1 : this.index + 2); }
    flipPrev() { this.turns++; this.turnToPage(Math.max(0, this.index - 2)); }
  }
  const context = { PageFlip, attachBookTouchControls: () => ({ reset() {} }), navigator: { connection: { saveData: true } },
    createBookImageCache: () => ({ load, isReady: src => ready.has(src), warm: sources => Promise.allSettled(sources.map(load)) }),
    window: { matchMedia: () => ({ matches: false }) },
    document: { querySelector: selector => selector === '.flipbook-area' ? area : new Node(), createElement: () => new Node(), addEventListener: (name, callback) => handlers.set(name, callback) }
  };
  const source = fs.readFileSync(path.join(root, 'src/flipbook.js'), 'utf8').replace(/^import .*;\n/gm, '');
  vm.runInNewContext(source, context);
  return {
    book, area, hint, instances,
    open: () => context.window.portfolioBook.open('magazine'),
    next: () => handlers.get('keydown')({ key: 'ArrowRight', preventDefault() {} }),
    loaded: src => { ready.add(src); requests.get(src)?.resolve(); },
    failed: src => { requests.get(src).reject(new Error('offline')); requests.delete(src); },
    cover: './optimized/images/1x/digital edge article final/1.webp',
    spread: './optimized/images/1x/digital edge article final/2.webp',
    flush: async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); }
  };
}

test('a requested book turn waits only for the current and destination artwork', async () => {
  const f = bookLoadingFixture(); f.open(); f.next();
  assert.equal(f.instances[0].turns, 0);
  f.loaded(f.cover); await f.flush();
  assert.equal(f.instances[0].turns, 0);
  f.loaded(f.spread); await f.flush();
  assert.equal(f.instances[0].turns, 1, 'unrelated later pages must not delay this turn');
  assert.equal(f.book.attributes.has('aria-busy'), false);
});

test('closing or reopening during book loading cannot apply a stale turn', async () => {
  for (const state of ['hidden', 'closing']) {
    const closed = bookLoadingFixture(); closed.open(); closed.next(); closed.area[state] = true;
    closed.loaded(closed.cover); closed.loaded(closed.spread); await closed.flush();
    assert.equal(closed.instances[0].turns, 0);
  }
  const reopened = bookLoadingFixture(); reopened.open(); reopened.next(); reopened.open(); reopened.next();
  reopened.loaded(reopened.cover); reopened.loaded(reopened.spread); await reopened.flush();
  assert.equal(reopened.instances[0].turns, 1, 'only the new opening may turn');
  assert.equal(reopened.book.attributes.has('aria-busy'), false);
});

test('a failed book page keeps the current spread and can be retried', async () => {
  const f = bookLoadingFixture(); f.open(); f.next(); f.loaded(f.cover); f.failed(f.spread); await f.flush();
  assert.equal(f.instances[0].turns, 0);
  assert.equal(f.book.attributes.has('data-load-error'), true);
  f.next(); f.loaded(f.spread); await f.flush();
  assert.equal(f.instances[0].turns, 1);
  assert.equal(f.book.attributes.has('data-load-error'), false);
});

function avatarFixture({ deferredFace = false, reducedMotion = false } = {}) {
  const effects = [], cleanups = [], state = [], timers = new Map(), shown = [];
  let nextTimer = 1, decodeFace;
  const pending = deferredFace ? new Promise(resolve => { decodeFace = resolve; }) : Promise.resolve();
  const context = {
    useState(initial) { const index = state.length; state.push(initial); return [initial, value => { state[index] = value; }]; },
    useRef: current => ({ current }),
    useEffect: effect => effects.push(effect),
    cancelAnimationFrame() {},
    window: {
      matchMedia: query => ({ matches: query.includes('prefers-reduced-motion') ? reducedMotion : true }),
      setTimeout(callback, delay) { const id = nextTimer++; timers.set(id, { callback, delay }); return id; },
      clearTimeout: id => timers.delete(id),
    },
  };
  const source = fs.readFileSync(path.join(root, 'src/Avatar.jsx'), 'utf8');
  const component = source.slice(source.indexOf('const NORMAL ='), source.indexOf('  const still ='))
    .replace('export default function Avatar()', 'function Avatar()');
  vm.runInNewContext(component + '\nreturn { toggle, startSpin, finishSpin, faces, mover, paper, busy, spinVersion }; }\nglobalThis.avatar = Avatar();', context);
  const api = context.avatar;
  api.faces.current = [
    { complete: true, naturalWidth: 2376, decode: () => Promise.resolve() },
    { complete: true, naturalWidth: 2376, decode: () => pending },
  ];
  api.mover.current = {};
  api.paper.current = { show: next => shown.push(next) };
  effects.forEach(effect => { const cleanup = effect(); if (typeof cleanup === 'function') cleanups.push(cleanup); });
  const event = () => { const element = {}; return { target: element, currentTarget: element, animationName: 'avatar-spin' }; };
  return {
    state, timers, shown, api,
    click: () => api.toggle({ detail: 1, nativeEvent: { pointerType: 'mouse' }, currentTarget: { matches: () => true } }),
    start: () => api.startSpin(event()),
    finish: () => api.finishSpin(event()),
    midpoint() { for (const [id, timer] of timers) if (timer.delay === 400) { timers.delete(id); timer.callback(); break; } },
    decoded: () => decodeFace?.(),
    unmount: () => cleanups.forEach(cleanup => cleanup()),
    flush: async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); },
  };
}

test('profile rotation stays busy until its actual animation ends', async () => {
  const f = avatarFixture(); f.click(); f.start(); f.midpoint(); await f.flush();
  assert.equal(f.state[0], true);
  assert.equal(f.api.busy.current, true);
  assert.equal([...f.timers.values()].some(timer => timer.delay === 800), false, 'a wall-clock timer must not cut off rotation');
  const version = f.api.spinVersion.current;
  f.click(); assert.equal(f.api.spinVersion.current, version, 'extra taps during a spin are ignored');
  f.api.finishSpin({ target: {}, currentTarget: {}, animationName: 'avatar-spin' });
  assert.equal(f.api.busy.current, true, 'a descendant animation cannot finish the profile spin');
  f.finish(); assert.equal(f.api.busy.current, false); assert.equal(f.state[1], '');
});

test('a profile face waits for decoding and cannot finish an older spin', async () => {
  const f = avatarFixture({ deferredFace: true }); f.click(); f.start(); f.midpoint(); await f.flush();
  assert.equal(f.state[0], false, 'keep the current face while the next one is not decoded');
  f.finish(); f.click(); f.decoded(); await f.flush();
  assert.equal(f.state[0], false, 'the earlier pending swap must not change a newer spin');
  f.start(); f.midpoint(); await f.flush(); assert.equal(f.state[0], true); assert.deepEqual(f.shown, [true]);
});

test('unmounting the profile cancels pending image and spin work', async () => {
  const f = avatarFixture({ deferredFace: true }); f.click(); f.start(); f.midpoint(); f.unmount(); f.decoded(); await f.flush();
  assert.equal(f.state[0], false); assert.deepEqual(f.shown, []); assert.equal(f.timers.size, 0);
});

test('reduced motion changes the decoded profile without rotation', async () => {
  const f = avatarFixture({ reducedMotion: true }); f.click(); await f.flush();
  assert.equal(f.state[0], true); assert.equal(f.state[1], ''); assert.equal(f.api.busy.current, false);
  assert.equal([...f.timers.values()].some(timer => timer.delay === 400), false);
});
