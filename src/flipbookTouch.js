// Touch input is handled separately from PageFlip's mouse/corner dragging.
// Its delayed touch-start misses short taps and only accepts very fast swipes.
export function attachBookTouchControls({ element, getBounds, isActive, isClosed, isReady, turn, now = () => performance.now() }) {
  let gesture = null;
  let ignoreMouseUntil = 0;
  const listeners = [];
  const listen = (type, handler) => {
    const options = { capture: true, passive: false };
    element.addEventListener(type, handler, options);
    listeners.push([type, handler, options]);
  };
  const stopLibraryTouch = (event) => {
    if (!isActive()) return false;
    event.stopImmediatePropagation();
    return true;
  };
  const position = (event, identifier) => Array.from(event.changedTouches).find(touch => touch.identifier === identifier);
  const track = (touch) => {
    const dx = Math.abs(touch.clientX - gesture.x);
    const dy = Math.abs(touch.clientY - gesture.y);
    gesture.maxX = Math.max(gesture.maxX, dx);
    gesture.maxY = Math.max(gesture.maxY, dy);
    if (!gesture.intent && Math.max(dx, dy) > 12) {
      if (dx > dy * 1.1) gesture.intent = 'flip';
      else if (dy > dx * 1.1) gesture.intent = 'scroll';
    }
  };

  listen('touchstart', (event) => {
    if (!stopLibraryTouch(event)) return;
    gesture = null;
    ignoreMouseUntil = now() + 800;
    if (event.touches.length !== 1 || !isReady() || !event.target.closest('.book-page')) return;
    const touch = event.changedTouches[0];
    gesture = { identifier: touch.identifier, x: touch.clientX, y: touch.clientY, maxX: 0, maxY: 0, intent: null, bounds: getBounds(), closed: isClosed() };
  });
  listen('touchmove', (event) => {
    if (!stopLibraryTouch(event) || !gesture) return;
    const touch = position(event, gesture.identifier);
    if (!touch) return;
    track(touch);
    // Horizontal movement turns pages; vertical movement still scrolls the modal.
    if (gesture.intent === 'flip' && event.cancelable) event.preventDefault();
  });
  listen('touchend', (event) => {
    if (!stopLibraryTouch(event) || !gesture) return;
    const touch = position(event, gesture.identifier);
    if (!touch) return;
    track(touch);
    const session = gesture;
    gesture = null;
    ignoreMouseUntil = now() + 800;
    if (event.touches.length || !isReady() || session.intent === 'scroll') return;
    const dx = touch.clientX - session.x;
    const dy = touch.clientY - session.y;
    const threshold = Math.min(28, Math.max(16, session.bounds.width * 0.04));
    let direction = 0;
    if (Math.abs(dx) >= threshold && Math.abs(dx) > Math.abs(dy) * 1.1) direction = dx < 0 ? 1 : -1;
    else if (session.maxX <= 12 && session.maxY <= 12) {
      direction = session.closed || touch.clientX >= session.bounds.left + session.bounds.width / 2 ? 1 : -1;
    }
    if (!direction) return;
    if (event.cancelable) event.preventDefault();
    turn(direction);
  });
  listen('touchcancel', (event) => {
    if (!stopLibraryTouch(event)) return;
    gesture = null;
    ignoreMouseUntil = now() + 800;
  });
  // Some mobile browsers synthesize mouse events after a touch. They must not
  // reach either PageFlip or the cover-click handler and turn a second page.
  for (const type of ['mousedown', 'mousemove', 'mouseup', 'click']) {
    listen(type, (event) => {
      if (!isActive() || now() >= ignoreMouseUntil || (type === 'click' && event.detail === 0)) return;
      event.stopImmediatePropagation();
      if (event.cancelable) event.preventDefault();
    });
  }

  return {
    reset() { gesture = null; },
    destroy() { gesture = null; listeners.forEach(([type, handler, options]) => element.removeEventListener(type, handler, options)); }
  };
}
