import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtures } from '../fixtures/articles.js';
export const root = fileURLToPath(new URL('../', import.meta.url));
export function serve(port = 4173) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
  const server = http.createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const fixture = fixtures[pathname.match(/^\/fixtures\/(\w+)\.html$/)?.[1]];
      if (fixture) {
        res.setHeader('Content-Type','text/html');
        res.end(`<!doctype html><html lang="en"><head><title>${fixture.title}</title><meta name="author" content="Steady Reader fixtures"><link rel="icon" href="data:,"></head><body>${pathname.includes('failure') ? '' : `<article><h1>${fixture.title}</h1>${fixture.content}</article>`}</body></html>`);
        return;
      }
      const file = path.resolve(root, `.${pathname === '/' ? '/reader.html' : pathname}`);
      if (file !== path.resolve(root) && !file.startsWith(path.resolve(root) + path.sep)) throw new Error('Invalid path');
      res.setHeader('Content-Type', types[path.extname(file)] || 'text/plain');
      res.end(await readFile(file));
    } catch { res.writeHead(404); res.end('Not found'); }
  });
  return new Promise(resolve => server.listen(port, '127.0.0.1', () => resolve(server)));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await serve();
  console.log('Prototype: http://127.0.0.1:4173/reader.html?demo=long');
}
