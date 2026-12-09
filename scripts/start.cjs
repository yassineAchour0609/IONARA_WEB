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
  // IPC lets the launcher ask the API to stop gracefully (closing the embedded database) on every platform.
  stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
  windowsHide: true
});

// Spawn the Next.js storefront (Port 3000). It proxies /api to the backend.
const storefront = spawn(process.execPath, [next, production ? 'start' : 'dev', ...(production ? [] : ['--webpack']), '--hostname', '127.0.0.1'], { cwd: path.join(root, 'frontend'), stdio: 'inherit', windowsHide: true });

const children = [backend, storefront];

let stopping = false;
// Stops everything without cutting the database: the API is asked to shut down and given time to close
// its database; a child is only force-killed if it has not exited after 10 seconds.
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  if (backend.exitCode === null && backend.connected) backend.send('shutdown');
  if (storefront.exitCode === null) storefront.kill();
  const force = setTimeout(() => {
    for (const child of children) if (child.exitCode === null) child.kill('SIGKILL');
  }, 10000);
  force.unref();
}

for (const child of children) {
  child.on('error', err => {
    console.error(err.message);
    stop(1);
  });
  child.on('exit', code => stop(code || 0));
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(signal, () => stop(0));
