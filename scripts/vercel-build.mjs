// Vercel build: React app -> frontend/dist (served statically), app shell -> app.html, media manifest.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (cmd, cwd = root) => execSync(cmd, { cwd, stdio: 'inherit' });

if (!fs.existsSync(path.join(root, 'frontend/node_modules'))) run('npm ci', path.join(root, 'frontend'));
run('npm run build', path.join(root, 'frontend'));

// "/" must reach the render function (language redirect + SEO tags), not a static index.html.
const dist = path.join(root, 'frontend/dist');
fs.renameSync(path.join(dist, 'index.html'), path.join(dist, 'app.html'));

run('node scripts/media-manifest.mjs');
console.log('Vercel build ready: frontend/dist');
