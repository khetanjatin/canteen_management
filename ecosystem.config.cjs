const fs = require('node:fs');
const path = require('node:path');

const rootDir = __dirname;
const webDir = path.join(rootDir, 'apps', 'web');
const workerDir = path.join(rootDir, 'apps', 'worker');
const logsDir = path.join(rootDir, 'logs');

fs.mkdirSync(logsDir, { recursive: true });

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return {};
  }

  const parsed = {};
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    parsed[key] = value;
  }
  return parsed;
}

function loadAppEnv(appDir) {
  return {
    ...parseEnvFile(path.join(rootDir, '.env')),
    ...parseEnvFile(path.join(rootDir, '.env.production')),
    ...parseEnvFile(path.join(rootDir, '.env.local')),
    ...parseEnvFile(path.join(appDir, '.env')),
    ...parseEnvFile(path.join(appDir, '.env.production')),
    ...parseEnvFile(path.join(appDir, '.env.local')),
    ...parseEnvFile(path.join(appDir, '.env.production.local')),
  };
}

function loadProdEnv(appDir) {
  return {
    ...parseEnvFile(path.join(rootDir, '.env.production')),
    ...parseEnvFile(path.join(rootDir, '.env.production.local')),
    ...parseEnvFile(path.join(appDir, '.env.production')),
    ...parseEnvFile(path.join(appDir, '.env.production.local')),
  };
}

const webEnv = loadAppEnv(webDir);
const workerEnv = loadAppEnv(workerDir);
const prodWebEnv = loadProdEnv(webDir);
const prodWorkerEnv = loadProdEnv(workerDir);

const nextBin = require.resolve('next/dist/bin/next', { paths: [webDir] });
const webHost = prodWebEnv.HOST || webEnv.HOST || '0.0.0.0';
const webPort = String(prodWebEnv.PORT || 3001);
const workerPort = String(prodWorkerEnv.PORT || 4002);
const workerUrl = prodWebEnv.WORKER_URL || `http://127.0.0.1:${workerPort}`;

module.exports = {
  apps: [
    {
      name: 'gla-canteen-web',
      cwd: webDir,
      script: nextBin,
      args: ['start', '-H', webHost, '-p', webPort],
      interpreter: 'node',
      exec_mode: 'fork',
      instances: 1,
      windowsHide: true,
      autorestart: true,
      watch: false,
      min_uptime: '10s',
      max_restarts: 15,
      restart_delay: 3000,
      max_memory_restart: '1024M',
      kill_timeout: 10000,
      merge_logs: true,
      time: true,
      out_file: path.join(logsDir, 'web-out.log'),
      error_file: path.join(logsDir, 'web-error.log'),
      env: {
        ...webEnv,
        NODE_ENV: 'production',
        TZ: webEnv.TZ || 'Asia/Kolkata',
        PORT: webPort,
        WORKER_URL: workerUrl,
      },
      env_production: {
        ...webEnv,
        ...prodWebEnv,
        NODE_ENV: 'production',
        TZ: prodWebEnv.TZ || webEnv.TZ || 'Asia/Kolkata',
        PORT: webPort,
        WORKER_URL: workerUrl,
      },
    },
    {
      name: 'gla-canteen-worker',
      cwd: workerDir,
      script: path.join(workerDir, 'dist', 'index.js'),
      interpreter: 'node',
      exec_mode: 'fork',
      instances: 1,
      windowsHide: true,
      autorestart: true,
      watch: false,
      min_uptime: '10s',
      max_restarts: 15,
      restart_delay: 3000,
      max_memory_restart: '512M',
      kill_timeout: 15000,
      merge_logs: true,
      time: true,
      out_file: path.join(logsDir, 'worker-out.log'),
      error_file: path.join(logsDir, 'worker-error.log'),
      env: {
        ...workerEnv,
        NODE_ENV: 'production',
        TZ: workerEnv.TZ || 'Asia/Kolkata',
        PORT: workerPort,
      },
      env_production: {
        ...workerEnv,
        ...prodWorkerEnv,
        NODE_ENV: 'production',
        TZ: prodWorkerEnv.TZ || workerEnv.TZ || 'Asia/Kolkata',
        PORT: workerPort,
      },
    },
  ],
};
