import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createPortfolioServer } from './serve.mjs';
import { tracks } from '../src/tracks.js';

let server, base;
before(async () => {
  server = createPortfolioServer({ basePath:'/riyasportfolio/' });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}/riyasportfolio/`;
});
after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });

test('the built site and every local HTML asset work under the GitHub Pages subpath', async () => {
  const response = await fetch(base);
  assert.equal(response.status, 200);
  const html = await response.text();
  const urls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]).filter(p => !/^(https?:|mailto:|#)/.test(p));
  for (const value of urls) {
    const url = new URL(value, base);
    assert.ok(url.href.startsWith(base), value);
    assert.equal((await fetch(url, { method:'HEAD' })).status, 200, value);
  }
});

test('all five hosted videos support small byte ranges for streaming and seeking', async () => {
  for (const track of tracks) {
    const response = await fetch(new URL(track.video, base), { headers:{ Range:'bytes=0-1023' } });
    assert.equal(response.status, 206, track.title);
    assert.equal(response.headers.get('content-type'), 'video/mp4');
    assert.match(response.headers.get('content-range'), /^bytes 0-1023\/\d+$/);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(bytes.length, 1024);
    assert.equal(bytes.toString('ascii', 4, 8), 'ftyp');
    assert.equal((await fetch(new URL(track.cover, base), { method:'HEAD' })).status, 200);
  }
});

test('suffix ranges work and invalid ranges are rejected', async () => {
  const video = new URL(tracks[0].video, base);
  const suffix = await fetch(video, { headers:{ Range:'bytes=-32' } });
  assert.equal(suffix.status, 206);
  assert.equal((await suffix.arrayBuffer()).byteLength, 32);
  const invalid = await fetch(video, { headers:{ Range:'bytes=999999999999-' } });
  assert.equal(invalid.status, 416);
});

test('the presentation server does not expose source files or return HTML for missing scripts', async () => {
  for (const path of ['package.json', 'src/main.jsx', 'assets/missing.js', '%00', '..%5cpackage.json']) {
    assert.equal((await fetch(base + path)).status, 404, path);
  }
});
