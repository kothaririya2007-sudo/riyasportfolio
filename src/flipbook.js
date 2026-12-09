// The magazine (Project 01) and kids book (Project 03), with a real page curl.
import { PageFlip } from 'page-flip';
import { attachBookTouchControls } from './flipbookTouch.js';

const area = document.querySelector('.flipbook-area');
const book = area.querySelector('.book');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const magazine = (n) => `./optimized/images/1x/digital edge article final/${n}.webp`;
const kids = (n) => `./optimized/images/1x/kidsbook-pages/page-${n}.webp`;

// Each spread picture is two pages: its left half and its right half.
const BOOKS = {
  magazine: {
    label: 'Digital Edge article flipbook',
    width: 1000,
    height: 1414,
    cover: { src: magazine(1), half: 'right' },
    spreads: [2, 3, 4, 5].map(magazine),
    cardCover: false
  },
  kids: {
    label: 'Kids Teeth Book flipbook',
    width: 1100,
    height: 1565,
    cover: { src: kids(1), half: 'whole' },
    spreads: [2, 3, 4, 5, 6, 7, 8].map(kids),
    cardCover: true // stiff board cover, like a real children's book
  }
};

const built = {};
let current = null;

const setOpen = (open) => {
  book.classList.toggle('is-open', open);
  book.classList.toggle('is-closed', !open);
};

const makePage = ({ src, half }) => {
  const page = document.createElement('div');
  page.className = `book-page book-page--${half}`;
  // The library rewrites the page's own style, so the picture goes on a child.
  const art = document.createElement('div');
  art.className = 'book-page-art';
  art.style.backgroundImage = `url("${src}")`;
  page.appendChild(art);
  return page;
};

const build = (spec) => {
  const volume = document.createElement('div');
  volume.className = 'book-volume';
  const stage = document.createElement('div');
  volume.appendChild(stage);
  book.appendChild(volume);

  const pages = [
    makePage(spec.cover),
    ...spec.spreads.flatMap((src) => [makePage({ src, half: 'left' }), makePage({ src, half: 'right' })])
  ];
  pages.forEach((page) => stage.appendChild(page));

  const flip = new PageFlip(stage, {
    width: spec.width,
    height: spec.height,
    size: 'stretch',
    minWidth: 100,
    maxWidth: spec.width,
    minHeight: 140,
    maxHeight: spec.height,
    showCover: true,
    // The kids book should stay flat until the reader clicks its cover.
    showPageCorners: !spec.cardCover,
    usePortrait: false,
    flippingTime: reducedMotion.matches ? 1 : 1000,
    maxShadowOpacity: 0.45,
    mobileScrollSupport: false,
    swipeDistance: 20
  });
  flip.loadFromHTML(pages);
  if (!spec.cardCover) flip.getPage(0).setDensity('soft');

  const isActive = () => current?.volume === volume && !area.hidden && !area.closest('[hidden]');
  const awaitsCoverClick = () => isActive() && spec.cardCover && !current.openedByUser;
  const touch = attachBookTouchControls({
    element: volume,
    getBounds: () => book.getBoundingClientRect(),
    isActive,
    isClosed: () => flip.getCurrentPageIndex() === 0,
    isReady: () => flip.getState() === 'read',
    turn: (direction) => { if (isActive()) turn(direction); }
  });
  if (spec.cardCover) {
    // PageFlip opens on mouse-up/drag. Hold those gestures until a deliberate
    // cover click, then let its normal page-turning gestures work as before.
    ['mousedown', 'touchstart'].forEach((type) => {
      volume.addEventListener(type, (event) => {
        if (awaitsCoverClick()) event.stopPropagation();
      }, true);
    });
    volume.addEventListener('click', (event) => {
      if (!awaitsCoverClick() || !event.target.closest('.book-page')) return;
      event.stopPropagation();
      if (flip.getState() !== 'read') return;
      current.openedByUser = true;
      setOpen(true);
      flip.flipNext('bottom');
    }, true);
  }

  // Closed, the book is only its cover, so CSS slides it to the middle.
  flip.on('changeState', ({ data }) => {
    if (!isActive() || awaitsCoverClick()) return;
    if (data === 'flipping' || data === 'user_fold') setOpen(true);
    if (data === 'read') setOpen(flip.getCurrentPageIndex() > 0);
  });
  flip.on('flip', ({ data }) => {
    if (!isActive() || awaitsCoverClick()) return;
    setOpen(data > 0);
    if (data === 0) current.openedByUser = false;
  });

  return { volume, flip, touch, openedByUser: false };
};

const open = (name) => {
  const spec = BOOKS[name];
  current = null;
  book.classList.add('is-setting-up');
  Object.values(built).forEach(({ volume, flip, touch }) => {
    // A close/reopen during a turn must not finish an old animation later
    // and unexpectedly advance the newly reset cover.
    flip.getRender().finishAnimation();
    touch.reset();
    volume.hidden = true;
  });
  setOpen(false);
  book.setAttribute('aria-label', `${spec.label}. Tap the cover to open. Tap right or swipe left for the next page; tap left or swipe right for the previous page. You can also use the arrow keys.`);
  area.querySelector('.flipbook-hint').textContent = window.matchMedia('(pointer: coarse), (max-width: 1024px)').matches
    ? 'Tap to open · tap sides or swipe to turn'
    : 'Click to open · drag a corner to turn';

  if (!built[name]) built[name] = build(spec);
  current = built[name];
  current.openedByUser = false;
  current.volume.hidden = false;
  current.flip.turnToPage(0);
  current.flip.update();
  setOpen(false);
  // Apply the closed position without animating it during modal setup.
  book.getBoundingClientRect();
  book.classList.remove('is-setting-up');
};

const turn = (direction) => {
  const { flip } = current;
  if (flip.getState() !== 'read') return;
  if (direction > 0) current.openedByUser = true;
  if (direction > 0) flip.flipNext('bottom');
  else flip.flipPrev('bottom');
};

document.addEventListener('keydown', (event) => {
  if (!current || area.hidden || area.closest('[hidden]')) return;
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault();
    turn(event.key === 'ArrowRight' ? 1 : -1);
  }
});

window.portfolioBook = { open };
