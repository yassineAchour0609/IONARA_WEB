const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');

if (!fs.existsSync(path.join(root, 'backend/.env'))) {
  console.error('Run npm run setup first.');
  process.exit(1);
}

const production = process.argv.includes('--production');

// Check the Next.js storefront can start before launching anything.
const next = path.join(root, 'frontend/node_modules/next/dist/bin/next');
if (!fs.existsSync(next)) {
  console.error('Frontend dependencies are missing. Run npm run setup first.');
  process.exit(1);
}
if (production && !fs.existsSync(path.join(root, 'frontend/.next/BUILD_ID'))) {
  console.error('No production build found. Run npm run build first.');
  process.exit(1);
}

// Spawn Backend API (Port 5000)
const backend = spawn(process.execPath, ['server.js'], {
  cwd: path.join(root, 'backend'),
  stdio: 'inherit',
  windowsHide: true
});

// Spawn the Next.js storefront (Port 3000). It proxies /api to the backend.
const storefront = spawn(process.execPath, [next, production ? 'start' : 'dev', ...(production ? [] : ['--webpack']), '--hostname', '127.0.0.1'], { cwd: path.join(root, 'frontend'), stdio: 'inherit', windowsHide: true });

const children = [backend, storefront];

let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (!child.killed) child.kill();
  }
  process.exitCode = code;
}

for (const child of children) {
  child.on('error', err => {
    console.error(err.message);
    stop(1);
  });
  child.on('exit', code => stop(code || 0));
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
