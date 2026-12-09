import http from 'node:http';
import path from 'node:path';
import { stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const types = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.png':'image/png', '.webp':'image/webp', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.svg':'image/svg+xml', '.mp4':'video/mp4', '.pdf':'application/pdf', '.zip':'application/zip', '.woff2':'font/woff2' };

// Only built files and public artwork are exposed. The public fallback also lets
// the Windows ZIP keep one copy of its images/videos instead of duplicating them.
export function createPortfolioServer({ root = projectRoot, basePath = '/' } = {}) {
  const prefix = '/' + basePath.replace(/^\/+|\/+$/g, '');
  const mount = prefix === '/' ? '/' : prefix + '/';
  return http.createServer(async (request, response) => {
    try {
      if (!['GET','HEAD'].includes(request.method)) { response.writeHead(405, { Allow:'GET, HEAD' }).end(); return; }
      const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      if (mount !== '/' && pathname === prefix) { response.writeHead(308, { Location:mount }).end(); return; }
      if (!pathname.startsWith(mount) || pathname.includes('\0') || pathname.includes('\\')) { response.writeHead(404).end(); return; }
      const relative = pathname.slice(mount.length) || 'index.html';
      let file, info;
      for (const folder of ['dist', 'public']) {
        const directory = path.resolve(root, folder);
        const candidate = path.resolve(directory, relative);
        if (!candidate.startsWith(directory + path.sep)) continue;
        const found = await stat(candidate).catch(() => null);
        if (found?.isFile()) { file = candidate; info = found; break; }
      }
      if (!file) { response.writeHead(404).end('Not found'); return; }
      const headers = { 'Content-Type':types[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges':'bytes', 'X-Content-Type-Options':'nosniff', 'Cache-Control':'no-cache' };
      let start = 0, end = info.size - 1, status = 200;
      if (request.headers.range) {
        const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range);
        if (range && (range[1] || range[2])) {
          start = range[1] ? Number(range[1]) : Math.max(0, info.size - Number(range[2]));
          end = range[1] && range[2] ? Math.min(Number(range[2]), end) : end;
        } else start = info.size;
        if (start >= info.size || start > end) { response.writeHead(416, { ...headers, 'Content-Range':`bytes */${info.size}` }).end(); return; }
        status = 206;
        headers['Content-Range'] = `bytes ${start}-${end}/${info.size}`;
      }
      headers['Content-Length'] = Math.max(0, end - start + 1);
      response.writeHead(status, headers);
      if (request.method === 'HEAD' || !info.size) response.end();
      else createReadStream(file, { start, end }).on('error', () => response.destroy()).pipe(response);
    } catch {
      if (!response.headersSent) response.writeHead(400);
      response.end('Invalid request');
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let running;
  for (let port = 8000; port < 8020; port++) {
    const server = createPortfolioServer();
    try {
      await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
      running = server;
      const url = `http://127.0.0.1:${port}/`;
      console.log(`Portfolio: ${url}\nKeep this window open while viewing. Press Ctrl+C to stop.`);
      if (process.argv.includes('--open')) {
        if (process.platform === 'win32') execFile('rundll32.exe', ['url.dll,FileProtocolHandler', url], () => {});
        else execFile(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], () => {});
      }
      break;
    } catch (error) {
      if (error.code !== 'EADDRINUSE') throw error;
    }
  }
  if (!running) throw new Error('Ports 8000–8019 are busy. Close an older portfolio window and try again.');
  process.on('SIGINT', () => running.close(() => process.exit(0)));
}
