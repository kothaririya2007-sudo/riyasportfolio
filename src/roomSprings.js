// Little damped swings for the Projects room. Scrolling sways the whole room
// (--sway); a ball hitting something shakes just that thing (--shake).
const still = window.matchMedia('(prefers-reduced-motion: reduce)');
const springs = new Map();
let frame = 0;
let then = 0;

const tick = (now) => {
  const dt = Math.min(0.05, Math.max(0, now - then) / 1000);
  then = now;
  for (const [el, s] of springs) {
    s.speed += (-s.stiffness * s.angle - s.damping * s.speed) * dt;
    s.angle = Math.max(-s.max, Math.min(s.max, s.angle + s.speed * dt));
    const settled = Math.abs(s.angle) < 0.02 && Math.abs(s.speed) < 0.1;
    el.style.setProperty(s.name, settled ? '0deg' : s.angle.toFixed(3) + 'deg');
    if (s.name === '--sway') el.style.setProperty('--sway-shift', (settled ? 0 : -s.angle * 0.3).toFixed(3) + 'cqw');
    if (settled) springs.delete(el);
  }
  frame = springs.size ? requestAnimationFrame(tick) : 0;
};

function nudge(el, impulse, { name, stiffness, damping, max, maxSpeed }) {
  if (still.matches) return;
  const s = springs.get(el) || { angle: 0, speed: 0, name, stiffness, damping, max };
  s.speed = Math.max(-maxSpeed, Math.min(maxSpeed, s.speed + impulse));
  springs.set(el, s);
  if (!frame) {
    then = performance.now();
    frame = requestAnimationFrame(tick);
  }
}

const SHAKE = {
  lamp: { name: '--shake', stiffness: 30, damping: 2.2, max: 6, maxSpeed: 30 },
  plant: { name: '--shake', stiffness: 90, damping: 4, max: 3.5, maxSpeed: 35 },
  book: { name: '--shake', stiffness: 160, damping: 5, max: 2.5, maxSpeed: 35 },
};

// A ball met something: vx is its sideways speed, side is which half it struck.
export function shake(el, vx, speed, side) {
  const push = Math.abs(vx) > 2 ? Math.sign(vx) : side;
  if (el.classList.contains('room-light')) nudge(el, -push * speed * 1.4, SHAKE.lamp);
  else if (el.classList.contains('room-plant')) nudge(el, push * speed * 1.5, SHAKE.plant);
  else if (el.classList.contains('room-book')) nudge(el, push * speed * 1.7, SHAKE.book);
  else {
    // The shelf: everything standing on it feels it.
    document.querySelectorAll('.room-book').forEach((book) => nudge(book, push * speed * 0.5, SHAKE.book));
    const plant = document.querySelector('.room-plant');
    nudge(plant, push * speed * 0.5, SHAKE.plant);
  }
}

const room = document.querySelector('#projects');
let lastY = window.scrollY;
window.addEventListener(
  'scroll',
  () => {
    nudge(room, (window.scrollY - lastY) * 0.09, { name: '--sway', stiffness: 30, damping: 2.4, max: 4, maxSpeed: 18 });
    lastY = window.scrollY;
  },
  { passive: true }
);
