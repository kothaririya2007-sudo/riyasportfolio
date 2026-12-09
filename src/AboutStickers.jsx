import { useLayoutEffect, useState } from 'react';
import StickerPeel from './components/StickerPeel.jsx';

// width is a share of the page width; x/y are the gaps from the named edges.
// ratio is the image's height divided by its width.
const STICKERS = [
  { name: 'Camera', src: './optimized/images/1x/aboutme-04.webp', ratio: 288 / 279, width: 0.125, right: 0.04, top: 0.08, rotate: 6 },
  { name: 'Drink', src: './optimized/images/1x/aboutme-05.webp', ratio: 389 / 242, width: 0.0975, left: 0.04, top: 0.57, rotate: -5 },
  { name: 'Heart', src: './optimized/images/1x/aboutme-06.webp', ratio: 176 / 183, width: 0.0875, right: 0.06, bottom: 0.08, rotate: 8 },
  { name: 'AI', src: './optimized/images/1x/aboutme-07.webp', ratio: 212 / 227, width: 0.085, left: 0.04, top: 0.08, rotate: -8 }
];

const hasWebGL2 = (() => {
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    const supported = Boolean(context);
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return supported;
  } catch {
    return false;
  }
})();

const place = (sticker, page) => {
  const width = Math.max(36, page.width * sticker.width);
  const height = width * sticker.ratio;
  const x = sticker.left !== undefined
    ? page.width * sticker.left + width / 2
    : page.width * (1 - sticker.right) - width / 2;
  let y = sticker.top !== undefined
    ? page.height * sticker.top + height / 2
    : page.height * (1 - sticker.bottom) - height / 2;
  // On small screens, keep the top-right sticker clear of the close button.
  if (sticker.right !== undefined && sticker.top !== undefined) y = Math.max(y, 40 + height / 2);
  return { width, height, x, y };
};

export default function AboutStickers({ container }) {
  const [page, setPage] = useState({ width: 0, height: 0 });

  // The pop-up is hidden until opened, so wait until it has a real size.
  useLayoutEffect(() => {
    const measure = () => {
      setPage({ width: container.clientWidth, height: container.clientHeight });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [container]);

  // Keep the original images visible until each replacement has actually drawn.
  // A resize rebuilds the canvases, so restore the images during that handoff.
  useLayoutEffect(() => {
    const previews = container.parentElement.querySelectorAll('.about-sticker-preview');
    const restore = () => previews.forEach(image => { image.style.visibility = ''; });
    restore();
    return restore;
  }, [container, page.width, page.height]);

  if (!page.width || !page.height) return null;

  return STICKERS.map((sticker) => {
    const { width, height, x, y } = place(sticker, page);
    const key = `${sticker.name}-${page.width}x${page.height}`;

    if (!hasWebGL2) return null; // The original images remain visible without WebGL.

    return (
      <StickerPeel
        key={key}
        imageSrc={sticker.src}
        width={width}
        rotate={sticker.rotate}
        peelDirection={sticker.left !== undefined ? -45 : 45}
        curlRadius={Math.max(5, width * 0.12)}
        initialPosition={{ x: x - page.width / 2, y: y - page.height / 2 }}
        onReady={() => {
          const preview = container.parentElement.querySelector(`[data-sticker="${sticker.name}"]`);
          if (preview) preview.style.visibility = 'hidden';
        }}
        role="img"
        aria-label={`${sticker.name} sticker`}
      />
    );
  });
}
