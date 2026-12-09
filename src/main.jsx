import { createRoot } from 'react-dom/client';
import { lazy, Suspense, useEffect, useState } from 'react';
import './flipbook.js';
import Avatar from './Avatar.jsx';
import ConnectBalls from './ConnectBalls.jsx';

const loadMusic = () => import('./MusicPlayer.jsx');
const loadStickers = () => import('./AboutStickers.jsx');
const MusicPlayer = lazy(loadMusic);
const AboutStickers = lazy(loadStickers);

// Mount hidden panels only on first opening, then retain their state and cache.
function DeferredPanel({ overlay, children }) {
  const [opened, setOpened] = useState(() => !overlay.hidden);
  useEffect(() => {
    if (opened) return;
    const observer = new MutationObserver(() => {
      if (!overlay.hidden) { setOpened(true); observer.disconnect(); }
    });
    observer.observe(overlay, { attributes: true, attributeFilter: ['hidden'] });
    if (!overlay.hidden) setOpened(true);
    return () => observer.disconnect();
  }, [overlay, opened]);
  return opened ? <Suspense fallback={null}>{children}</Suspense> : null;
}

// Prepare the introduction before the phone opens, including on touch screens.
const prepareAbout = () => {
  loadStickers().catch(() => {});
  document.querySelectorAll('.about-modal-image, .about-sticker-preview').forEach(image => {
    image.decode?.().catch(() => {});
  });
};

// Fetch the small panel code while approaching its trigger, without loading videos.
for (const [selector, load] of [['.music-trigger', loadMusic], ['.phone-trigger', prepareAbout]]) {
  const trigger = document.querySelector(selector);
  const warm = () => { Promise.resolve(load()).catch(() => {}); };
  trigger.addEventListener('pointerenter', warm, { once: true });
  trigger.addEventListener('focusin', warm, { once: true });
  trigger.addEventListener('pointerdown', warm, { once: true, passive: true });
}

const phoneObserver = new IntersectionObserver(([entry], observer) => {
  if (!entry.isIntersecting) return;
  prepareAbout();
  observer.disconnect();
}, { rootMargin: '200px' });
phoneObserver.observe(document.querySelector('.phone-trigger'));

// React only runs these pieces; the rest of the site is plain HTML in index.html.
createRoot(document.getElementById('music-root')).render(
  <DeferredPanel overlay={document.getElementById('music-overlay')}><MusicPlayer /></DeferredPanel>
);

const stickers = document.getElementById('about-stickers-root');
createRoot(stickers).render(
  <DeferredPanel overlay={document.getElementById('about-overlay')}><AboutStickers container={stickers} /></DeferredPanel>
);

createRoot(document.getElementById('avatar-root')).render(<Avatar />);
createRoot(document.getElementById('ball-pit-root')).render(<ConnectBalls />);
