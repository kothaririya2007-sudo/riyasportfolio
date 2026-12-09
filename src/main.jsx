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

// Fetch the small panel code while approaching its trigger, without loading videos.
for (const [selector, load] of [['.music-trigger', loadMusic], ['.phone-trigger', loadStickers]]) {
  const trigger = document.querySelector(selector);
  const warm = () => { load().catch(() => {}); };
  trigger.addEventListener('pointerenter', warm, { once: true });
  trigger.addEventListener('focusin', warm, { once: true });
}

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
