// The profile picture in the header. Click: it spins and changes face.
// Hold and drag: it scrunches like paper. Throw it and it bounces off the screen
// edges, opens out where it lands, then springs back home.
import { Suspense, lazy, useEffect, useRef, useState } from 'react';

const PaperCrumple = lazy(() => import('./components/PaperCrumple.jsx'));

const NORMAL = './images/newprofile-21.png';
const DIZZY = './images/newprofile-22.png';

export default function Avatar() {
  const [dizzy, setDizzy] = useState(false);
  const [spin, setSpin] = useState('');
  const [ready, setReady] = useState(false); // building the paper takes a moment, so wait for a quiet one
  const [plain, setPlain] = useState(false); // no WebGL: just swap the pictures
  const [paperFlat, setPaperFlat] = useState(true);
  const paper = useRef(null);
  const busy = useRef(false);
  const mover = useRef(null);
  const drag = useRef(null);
  const dragged = useRef(false);
  const spot = useRef({ x: 0, y: 0, angle: 0 });
  const flight = useRef(0);
  const homing = useRef(0);
  const faces = useRef([]);
  const faceReady = useRef([]);
  const spinTarget = useRef(false);
  const spinVersion = useRef(0);
  const swapTimer = useRef(0);
  const reducedMotion = useRef(window.matchMedia('(prefers-reduced-motion: reduce)'));

  const prepareFace = (index) => {
    if (!faceReady.current[index]) {
      const image = faces.current[index];
      faceReady.current[index] = (image?.decode ? image.decode() : Promise.resolve())
        .then(() => Boolean(image?.complete && image.naturalWidth))
        .catch(() => {
          faceReady.current[index] = null;
          return false;
        });
    }
    return faceReady.current[index];
  };

  useEffect(() => {
    void prepareFace(0);
    void prepareFace(1);
  }, []);

  useEffect(() => {
    const idle = window.requestIdleCallback || ((run) => window.setTimeout(run, 300));
    const pending = idle(() => setReady(true));
    return () => {
      if (window.cancelIdleCallback) window.cancelIdleCallback(pending);
      else window.clearTimeout(pending);
    };
  }, []);

  useEffect(() => () => {
    cancelAnimationFrame(flight.current);
    window.clearTimeout(homing.current);
    window.clearTimeout(swapTimer.current);
    spinVersion.current++;
  }, []);

  // How far it can travel from home before it meets a screen edge.
  const bounds = () => {
    const home = mover.current.parentElement.getBoundingClientRect();
    return {
      minX: -home.left,
      maxX: document.documentElement.clientWidth - home.right,
      minY: -home.top,
      maxY: window.innerHeight - home.bottom,
    };
  };

  const place = () => {
    const { x, y, angle } = spot.current;
    mover.current.style.transform = `translate(${x}px, ${y}px) rotate(${angle}deg)`;
  };

  const goHome = () => {
    // A tap can catch a crumpled face mid-flight before land() runs.
    // Always finish unfolding when returning, so the sharp PNG is restored.
    paper.current?.release();
    const at = spot.current;
    at.angle = ((((at.angle % 360) + 540) % 360) - 180); // unwind the short way
    place();
    mover.current.getBoundingClientRect();
    delete mover.current.dataset.phase; // the CSS spring takes over
    mover.current.style.transform = '';
    spot.current = { x: 0, y: 0, angle: 0 };
  };

  const land = () => {
    paper.current?.release();
    homing.current = window.setTimeout(goHome, 1600);
  };

  const fly = (vx, vy) => {
    let then = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0, now - then) / 1000);
      then = now;
      const at = spot.current;
      const edge = bounds();
      at.x += vx * dt;
      at.y += vy * dt;
      if (at.x < edge.minX || at.x > edge.maxX) {
        at.x = Math.min(edge.maxX, Math.max(edge.minX, at.x));
        vx *= -0.7;
      }
      if (at.y < edge.minY || at.y > edge.maxY) {
        at.y = Math.min(edge.maxY, Math.max(edge.minY, at.y));
        vy *= -0.7;
      }
      const slow = Math.exp(-1.5 * dt);
      vx *= slow;
      vy *= slow;
      at.angle += vx * dt * 0.8;
      place();
      if (Math.hypot(vx, vy) > 60) flight.current = requestAnimationFrame(tick);
      else land();
    };
    flight.current = requestAnimationFrame(tick);
  };

  const down = (event) => {
    if (event.button !== 0) return;
    cancelAnimationFrame(flight.current); // catch it mid-air
    window.clearTimeout(homing.current);
    const now = new DOMMatrix(getComputedStyle(mover.current).transform);
    spot.current = { x: now.m41, y: now.m42, angle: spot.current.angle };
    dragged.current = false;
    drag.current = { x: event.clientX, y: event.clientY, from: { ...spot.current }, moved: false, trail: [] };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const move = (event) => {
    const start = drag.current;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!start.moved) {
      if (Math.hypot(dx, dy) < 6) return;
      start.moved = true;
      mover.current.dataset.phase = 'held';
      if (!reducedMotion.current.matches) paper.current?.crumple();
    }
    const edge = bounds();
    spot.current.x = Math.min(edge.maxX, Math.max(edge.minX, start.from.x + dx));
    spot.current.y = Math.min(edge.maxY, Math.max(edge.minY, start.from.y + dy));
    start.trail.push({ t: event.timeStamp, x: event.clientX, y: event.clientY });
    while (start.trail.length > 2 && event.timeStamp - start.trail[0].t > 100) start.trail.shift();
    place();
  };

  const up = (event) => {
    const start = drag.current;
    drag.current = null;
    if (!start) return;
    if (!start.moved) {
      paper.current?.release();
      // A tap on a picture that is lying away from home still sends it back.
      if (spot.current.x || spot.current.y) homing.current = window.setTimeout(goHome, 1600);
      return;
    }
    dragged.current = true;
    if (reducedMotion.current.matches) {
      goHome();
      return;
    }
    mover.current.dataset.phase = 'loose';
    if (event.type === 'pointercancel') {
      land();
      return;
    }
    const first = start.trail[0];
    const seconds = first ? Math.max(0.016, (event.timeStamp - first.t) / 1000) : 1;
    const vx = first ? ((event.clientX - first.x) / seconds) * 1.2 : 0;
    const vy = first ? ((event.clientY - first.y) / seconds) * 1.2 : 0;
    const speed = Math.hypot(vx, vy);
    const limit = speed > 3200 ? 3200 / speed : 1;
    fly(vx * limit, vy * limit);
  };

  const swapFace = async (next, version) => {
    if (!await prepareFace(next ? 1 : 0) || version !== spinVersion.current || !mover.current) return;
    paper.current?.show(next);
    setDizzy(next);
  };

  const toggle = (event) => {
    // Letting go after a drag is not a click (event.detail is 0 for the keyboard).
    if (busy.current || (dragged.current && event.detail)) return;
    const next = !dizzy;
    const version = ++spinVersion.current;
    if (reducedMotion.current.matches) {
      void swapFace(next, version);
      return;
    }
    busy.current = true;
    spinTarget.current = next;
    const hovered = window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
      event.nativeEvent.pointerType !== 'touch' && event.currentTarget.matches(':hover');
    setSpin(hovered ? 'is-spinning is-spinning-hover' : 'is-spinning');
  };

  const startSpin = (event) => {
    if (event.target !== event.currentTarget || event.animationName !== 'avatar-spin') return;
    const version = spinVersion.current;
    const next = spinTarget.current;
    window.clearTimeout(swapTimer.current);
    swapTimer.current = window.setTimeout(() => { void swapFace(next, version); }, 400);
  };

  const finishSpin = (event) => {
    if (event.target !== event.currentTarget || event.animationName !== 'avatar-spin') return;
    setSpin('');
    busy.current = false;
  };

  const still = (
    <div className="avatar-still" data-dizzy={dizzy}>
      <img ref={image => { faces.current[0] = image; }} className="avatar-face" src={NORMAL} alt="" decoding="async" draggable={false} />
      <img ref={image => { faces.current[1] = image; }} className="avatar-face avatar-face--dizzy" src={DIZZY} alt="" decoding="async" draggable={false} />
    </div>
  );

  return (
    <div ref={mover} className="avatar-drag">
    <div className={`avatar-spin ${spin}`} data-paper-flat={paperFlat || plain ? 'true' : 'false'}>
      <div className={`avatar-rotation ${spin}`} onAnimationStart={startSpin} onAnimationEnd={finishSpin}>
      {still}
      {ready && !plain && (
        <div className="avatar-paper" inert>
          <Suspense fallback={null}>
            <PaperCrumple
              src={NORMAL}
              altSrc={DIZZY}
              controlsRef={paper}
              alt=""
              width={77}
              height={77}
              sceneHeight="100%"
              crumpleAmount={0.72}
              releaseDuration={0.5}
              foldCount={7}
              pixelRatio={4}
              paperColor="#55b8e8"
              shadowOpacity={0.16}
              disabled
              onFlatChange={setPaperFlat}
              onError={() => setPlain(true)}
            />
          </Suspense>
        </div>
      )}
      </div>
      <button
        className="avatar-toggle"
        type="button"
        aria-label={dizzy ? 'Switch to normal profile photo' : 'Switch to dizzy profile photo'}
        aria-pressed={dizzy}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onLostPointerCapture={up}
        onClick={toggle}
      />
    </div>
    </div>
  );
}
