// The ball pit that sits on top of the "Let's Connect" strip.
// The balls rain down when you get there. Drag or throw them anywhere on the
// Projects screen, or click one to make it hop. They can rest on the shelf, and
// shake the lamp, books and plant when they hit them.
import { useEffect, useState } from 'react';
import Ballpit from './components/Ballpit.jsx';
import { shake } from './roomSprings.js';

// The site's pinks and blues, plus the yellow from the magazine spine.
const COLORS = ['#f296b6', '#d95788', '#55b8e8', '#a9dcf3', '#ffd6e4', '#f6c445'];
const UNIT = 36; // pixels per physics unit

// Ball size grows with the screen width, so one count fills the gap on any screen.
const ballRadius = () => Math.min(22, Math.max(9, 0.44 * Math.sqrt(window.innerWidth)));

// What the balls can bump into and rest on. Lines are the tops they can sit on.
const scenery = () => {
  const items = [];
  const add = (selector, shape) =>
    document.querySelectorAll(selector).forEach((el) => items.push({ el, ...shape(el.getBoundingClientRect()) }));
  const top = (r) => ({ hit: r, lines: [[r.left, r.top, r.right, r.top]] });

  const floor = document.querySelector('.room-book').getBoundingClientRect().bottom; // where books stand
  add('.room-shelf', (r) => {
    const x1 = r.left + r.width * 0.02;
    const x2 = r.right - r.width * 0.02;
    return { hit: { left: x1, right: x2, top: floor, bottom: floor + 8 }, lines: [[x1, floor, x2, floor]] };
  });
  add('.room-book', top);
  add('.room-plant', (r) => {
    const rim = r.top + r.height * 0.62;
    return { hit: r, lines: [[r.left + r.width * 0.35, rim, r.left + r.width * 0.84, rim]] };
  });

  // The lamp shade is a triangle: two slopes meeting at the cord.
  const shade = document.querySelector('.lamp-head polygon').getBoundingClientRect();
  const peak = shade.left + shade.width / 2;
  items.push({
    el: document.querySelector('.room-light'),
    hit: { left: shade.left, right: shade.right, top: shade.top, bottom: shade.bottom + shade.height * 0.25 },
    lines: [
      [shade.left, shade.bottom, peak, shade.top],
      [peak, shade.top, shade.right, shade.bottom],
    ],
  });
  return items;
};

export default function ConnectBalls() {
  const [dropped, setDropped] = useState(false);
  const [radius, setRadius] = useState(ballRadius);

  useEffect(() => {
    const onResize = () => setRadius(ballRadius());
    window.addEventListener('resize', onResize);
    // Wait until the gap itself is on screen, so the fall is seen.
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setDropped(true);
        watcher.disconnect();
      },
      { threshold: 0.4 }
    );
    watcher.observe(document.getElementById('ball-pit-root'));
    return () => {
      window.removeEventListener('resize', onResize);
      watcher.disconnect();
    };
  }, []);

  if (!dropped) return null;
  return (
    <div className="ball-stage">
      <Ballpit
        count={150}
        colors={COLORS}
        material="flat"
        minSize={(radius * 0.73) / UNIT}
        maxSize={(radius * 1.27) / UNIT}
        pxPerUnit={UNIT}
        passThrough
        ignore=".about-overlay, .music-overlay, .project-overlay, header"
        gravity={0.55}
        wallBounce={0.8}
        depth={0}
        followCursor={false}
        scenery={scenery}
        onHit={shake}
        clickEffect="none"
      />
    </div>
  );
}
