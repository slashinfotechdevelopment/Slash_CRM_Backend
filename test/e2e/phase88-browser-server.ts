import { createServer, request } from 'node:http';
import { readFile, realpath } from 'node:fs/promises';
import { basename, dirname, extname, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

const mime: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.png': 'image/png', '.json': 'application/json',
};

export async function serveBrowserBuild(directory: string, api: string) {
  const root = await realpath(directory);
  const workspace = await realpath(process.env.SLASH_E2E_RUN_ROOT || '.');
  if (dirname(root) !== workspace || !/^slash-phase88-build-[a-z0-9]+$/i.test(basename(root)))
    throw new Error('Expected a production build staged by the isolated runner.');
  const upstream = new URL(api);
  if (upstream.protocol !== 'http:' || upstream.hostname !== '127.0.0.1' || !upstream.port || upstream.port === '5000')
    throw new Error('Expected an isolated loopback API.');
  const payloads = new Map<string, Buffer>();
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (url.pathname.startsWith('/api/')) {
        const forwarded = request(upstream, {
          path: url.pathname + url.search, method: req.method, headers: { ...req.headers, host: upstream.host },
        }, response => {
          res.writeHead(response.statusCode ?? 502, response.headers);
          response.pipe(res);
        });
        forwarded.on('error', () => { res.statusCode = 502; res.end(); });
        req.pipe(forwarded);
        return;
      }
      const relative = decodeURIComponent(url.pathname).slice(1);
      const file = resolve(root, extname(relative) ? relative : 'index.html');
      if (!file.startsWith(root + sep)) { res.statusCode = 404; res.end(); return; }
      const compressed = /gzip/.test(req.headers['accept-encoding'] ?? '') && /\.(js|css|html)$/.test(file);
      const key = file + (compressed ? ':gzip' : ':identity');
      let payload = payloads.get(key);
      if (!payload) {
        const body = await readFile(file);
        payload = compressed ? gzipSync(body) : body;
        payloads.set(key, payload);
      }
      res.writeHead(200, {
        'Content-Type': mime[extname(file)] ?? 'application/octet-stream',
        'Content-Length': payload.length,
        'Cache-Control': relative.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-store',
        ...(compressed ? { 'Content-Encoding': 'gzip' } : {}),
      });
      res.end(payload);
    } catch { res.statusCode = 404; res.end(); }
  });
  await new Promise<void>((done, reject) => server.once('error', reject).listen(0, '127.0.0.1', done));
  const info = server.address();
  if (!info || typeof info === 'string') throw new Error('Missing browser server address.');
  return {
    origin: 'http://127.0.0.1:' + info.port,
    close: () => new Promise<void>((done, reject) => server.close(error => error ? reject(error) : done())),
  };
}
