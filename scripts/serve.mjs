import { createServer } from 'node:http';
import { stat, readFile } from 'node:fs/promises';
import path from 'node:path';
const base = (process.env.EXPO_BASE_URL || '').replace(/\/$/, '');
const port = Number(process.env.PORT || 4173),
  host = process.env.HOST || '0.0.0.0',
  root = path.resolve('dist');
const mime = {
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.json': 'application/json',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain',
};
createServer(async (req, res) => {
  try {
    if (!['GET', 'HEAD'].includes(req.method)) throw Error();
    const pathname = decodeURIComponent(new URL(req.url, 'http://server').pathname);
    if (base && (pathname === '/' || pathname === base)) {
      res.writeHead(302, { Location: `${base}/` });
      res.end();
      return;
    }
    if (!pathname.startsWith(base + '/')) throw Error();
    const page = pathname.slice(base.length + 1).replace(/\/$/, '') || 'index.html';
    const target = path.resolve(root, page);
    if (!target.startsWith(root + path.sep)) throw Error();
    const f = (await stat(target).catch(() => null))?.isFile() ? target : target + '.html';
    const body = await readFile(f);
    res.writeHead(200, {
      'Content-Type': mime[path.extname(f)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
}).listen(port, '0.0.0.0', () => console.log(`Option Bot preview :${port}${base}/`));
