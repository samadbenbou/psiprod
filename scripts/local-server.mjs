// Local stand-in for Vercel: serves frontend/dist, applies the rewrites and headers from vercel.json
// and runs the functions in api/ with Vercel-style req.query / req.body. Used by scripts/dev.mjs.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.ico': 'image/x-icon', '.mp4': 'video/mp4',
  '.webm': 'video/webm', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
  '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};

/** Vercel source pattern (path-to-regexp subset: literals, :name*, :name, regex groups) -> RegExp */
function compile(source) {
  let re = '';
  let i = 0;
  while (i < source.length) {
    const rest = source.slice(i);
    let m;
    if ((m = rest.match(/^\/:([a-zA-Z_]\w*)\*/))) {
      re += `(?:/(?<${m[1]}>.*))?`;
      i += m[0].length;
    } else if ((m = rest.match(/^:([a-zA-Z_]\w*)/))) {
      re += `(?<${m[1]}>[^/]+)`;
      i += m[0].length;
    } else if (rest[0] === '(') {
      const end = rest.indexOf(')');
      re += rest.slice(0, end + 1);
      i += end + 1;
    } else {
      re += rest[0].replace(/[.+?^${}|[\]\\]/g, '\\$&');
      i += 1;
    }
  }
  return new RegExp(`^${re}/?$`);
}

const rewrites = (config.rewrites || []).map((r) => ({ ...r, re: compile(r.source) }));
const headerRules = (config.headers || []).map((h) => ({ ...h, re: compile(h.source) }));
const handlers = new Map();

async function loadHandler(fnPath) {
  if (!handlers.has(fnPath)) {
    const file = path.join(root, `${fnPath}.js`);
    handlers.set(fnPath, (await import(pathToFileURL(file).href)).default);
  }
  return handlers.get(fnPath);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendFile(res, file) {
  res.setHeader('Content-Type', MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
  res.setHeader('Content-Length', fs.statSync(file).size);
  fs.createReadStream(file).pipe(res);
}

function staticFile(dir, pathname) {
  if (!dir) return null;
  const file = path.join(dir, pathname);
  if (!file.startsWith(dir + path.sep)) return null;
  try {
    return fs.statSync(file).isFile() ? file : null;
  } catch {
    return null;
  }
}

/**
 * @param {{ port: number, staticDir?: string | null, uploadsDir?: string, quiet?: boolean }} opts
 */
export function startLocalServer({ port, staticDir = path.join(root, 'frontend/dist'), uploadsDir = path.join(root, '.local-uploads'), quiet = false }) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      pathname = url.pathname;
    }
    req.headers['x-forwarded-proto'] ||= 'http';
    req.headers['x-forwarded-for'] ||= req.socket.remoteAddress || '127.0.0.1';
    for (const rule of headerRules) if (rule.re.test(url.pathname)) for (const h of rule.headers) res.setHeader(h.key, h.value);

    try {
      // Local uploads (on Vercel they live in Vercel Blob and have absolute URLs).
      if (pathname.startsWith('/uploads/')) {
        const file = staticFile(uploadsDir, pathname.slice('/uploads'.length));
        if (file) return sendFile(res, file);
      }
      const file = staticFile(staticDir, pathname);
      if (file && req.method === 'GET') return sendFile(res, file);

      for (const rule of rewrites) {
        const m = url.pathname.match(rule.re);
        if (!m) continue;
        const params = m.groups || {};
        const dest = new URL(
          rule.destination.replace(/\$(\d+)/g, (_, n) => encodeURIComponent(m[Number(n)] ?? '').replace(/%2F/gi, '/')).replace(/:([a-zA-Z_]\w*)\*?/g, (_, k) => params[k] ?? ''),
          'http://x',
        );
        const query = Object.fromEntries(url.searchParams);
        for (const [k, v] of dest.searchParams) query[k] = v;
        req.query = query;
        if (/application\/json/i.test(req.headers['content-type'] || '')) {
          const raw = (await readBody(req)).toString('utf8');
          try {
            req.body = raw ? JSON.parse(raw) : {};
          } catch {
            req.body = {};
          }
        }
        const handler = await loadHandler(dest.pathname.replace(/^\//, ''));
        return await handler(req, res);
      }
      res.statusCode = 404;
      res.end('Not found');
    } catch (e) {
      console.error(e);
      if (!res.headersSent) res.statusCode = 500;
      res.end('Server error');
    }
  });
  server.listen(port, () => {
    if (!quiet) console.log(`Local server: http://localhost:${port}`);
  });
  return server;
}
