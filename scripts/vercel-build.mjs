// Vercel build: React app -> frontend/dist (served statically), app shell -> app.html, media manifest.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Always resolved relative to this file — cwd does not matter.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
console.log(`[vercel-build] root: ${root}`);

const run = (cmd, cwd = root) => execSync(cmd, { cwd, stdio: 'inherit' });

const frontendDir = path.join(root, 'frontend');
if (!fs.existsSync(path.join(frontendDir, 'node_modules'))) {
  console.log('[vercel-build] installing frontend dependencies…');
  run('npm ci', frontendDir);
}
run('npm run build', frontendDir);

// "/" must reach the render function (language redirect + SEO tags), not a static index.html.
const dist = path.join(root, 'frontend/dist');
const indexHtml = path.join(dist, 'index.html');
const appHtml = path.join(dist, 'app.html');
if (!fs.existsSync(indexHtml)) throw new Error(`Expected ${indexHtml} after Vite build — build may have failed.`);
fs.renameSync(indexHtml, appHtml);

run(`node "${path.join(root, 'scripts/media-manifest.mjs')}"`);
console.log('[vercel-build] done: frontend/dist ready');
