// Keep network requests bounded and let visible/next pages jump the warm-up queue.
// Release the temporary Image objects after decoding; the browser owns its cache.
export function createBookImageCache({ createImage = () => new Image(), concurrency = 2 } = {}) {
  const entries = new Map();
  const queue = [];
  let active = 0;
  const pump = () => {
    queue.sort((a, b) => Number(b.priority === 'high') - Number(a.priority === 'high'));
    while (active < concurrency && queue.length) {
      const entry = queue.shift();
      active++;
      entry.state = 'loading';
      const image = createImage();
      entry.image = image;
      image.decoding = 'async';
      image.fetchPriority = entry.priority;
      let finished = false, decoding = false;
      const finish = (error) => {
        if (finished) return;
        finished = true;
        image.onload = image.onerror = null;
        entry.image = null;
        active--;
        if (error) { entries.delete(entry.src); entry.reject(error); }
        else { entry.state = 'ready'; entry.resolve(); }
        pump();
      };
      image.onload = () => {
        if (decoding) return;
        decoding = true;
        Promise.resolve().then(() => image.decode?.()).catch(() => {}).then(() => finish());
      };
      image.onerror = () => finish(new Error(`Could not load book image: ${entry.src}`));
      image.src = entry.src;
      if (image.complete && image.naturalWidth > 0) image.onload();
    }
  };
  const load = (src, priority = 'low') => {
    const existing = entries.get(src);
    if (existing) {
      if (priority === 'high') {
        existing.priority = priority;
        if (existing.image) existing.image.fetchPriority = priority;
      }
      return existing.promise;
    }
    const entry = { src, priority, state: 'queued', image: null };
    entry.promise = new Promise((resolve, reject) => { entry.resolve = resolve; entry.reject = reject; });
    entries.set(src, entry);
    queue.push(entry);
    pump();
    return entry.promise;
  };
  return {
    load,
    isReady: src => entries.get(src)?.state === 'ready',
    warm: (sources, priority = 'low') => Promise.allSettled([...new Set(sources)].map(src => load(src, priority)))
  };
}
