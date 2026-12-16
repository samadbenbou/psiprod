// Run the website locally.
//   npm run dev     -> API on :3001 + Vite dev server with hot reload on http://localhost:5173
//   npm start       -> production build served like on Vercel on http://localhost:3000
// Settings come from .env.local (see .env.example): DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD...
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startLocalServer } from './local-server.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const preview = process.argv.includes('--preview');

for (const name of ['.env.local', '.env']) {
  const file = path.join(root, name);
  if (fs.existsSync(file)) process.loadEnvFile(file);
}
// Uploaded files are kept in .local-uploads/ unless a Vercel Blob token is provided.
if (!process.env.BLOB_READ_WRITE_TOKEN) process.env.PSI_LOCAL_UPLOADS = '1';

const { databaseUrl } = await import('../api/_lib/db.js');
if (!databaseUrl()) {
  console.log(
    '\n  No DATABASE_URL found in .env.local.\n' +
      '  The public website runs with its built-in content; the admin panel needs a database.\n' +
      '  Copy .env.example to .env.local and set DATABASE_URL (your Neon database or a local Postgres).\n',
  );
} else if (!process.env.ADMIN_EMAIL) {
  console.log('\n  Tip: set ADMIN_EMAIL and ADMIN_PASSWORD in .env.local to create the first admin account.\n');
}

if (!fs.existsSync(path.join(root, 'frontend/node_modules'))) {
  execSync('npm install', { cwd: path.join(root, 'frontend'), stdio: 'inherit' });
}

if (preview) {
  execSync('node scripts/vercel-build.mjs', { cwd: root, stdio: 'inherit' });
  const port = Number(process.env.PORT || 3000);
  startLocalServer({ port, quiet: true });
  console.log(`\n  PSIPROD (production build): http://localhost:${port}   admin: http://localhost:${port}/admin\n`);
} else {
  const apiPort = Number(process.env.API_PORT || 3001);
  startLocalServer({ port: apiPort, staticDir: null, quiet: true });
  // Run Vite's own script with this Node binary (no npx/shell in between), so stopping this
  // process also stops Vite, on every platform.
  const viteBin = path.join(root, 'frontend', 'node_modules', 'vite', 'bin', 'vite.js');
  const vite = spawn(process.execPath, [viteBin, '--port', String(process.env.PORT || 5173), '--strictPort'], {
    cwd: path.join(root, 'frontend'),
    stdio: 'inherit',
    env: { ...process.env, PSI_API: `http://localhost:${apiPort}` },
  });
  vite.on('exit', (code) => process.exit(code ?? 0));
  for (const signal of /** @type {const} */ (['SIGINT', 'SIGTERM'])) {
    process.on(signal, () => {
      vite.kill(signal);
      setTimeout(() => process.exit(0), 2000).unref();
    });
  }
  console.log(`\n  PSIPROD dev server: http://localhost:${process.env.PORT || 5173}   admin: /admin   (API on :${apiPort})\n`);
}
