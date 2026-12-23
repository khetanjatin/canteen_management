import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const eslintBin = path.join(rootDir, 'node_modules', 'eslint', 'bin', 'eslint.js');

const WORKSPACES = ['apps/mobile', 'apps/web', 'apps/worker', 'packages/shared'];

const files = process.argv.slice(2);
if (files.length === 0) {
  process.exit(0);
}

const grouped = new Map();

for (const file of files) {
  const abs = path.resolve(rootDir, file);
  const relToRoot = path.relative(rootDir, abs).split(path.sep).join('/');
  const ws = WORKSPACES.find((w) => relToRoot === w || relToRoot.startsWith(`${w}/`)) ?? '.';
  const bucket = grouped.get(ws) ?? [];
  const wsDir = ws === '.' ? rootDir : path.join(rootDir, ws);
  bucket.push(path.relative(wsDir, abs));
  grouped.set(ws, bucket);
}

for (const [ws, relFiles] of grouped.entries()) {
  const cwd = ws === '.' ? rootDir : path.join(rootDir, ws);
  try {
    execFileSync(process.execPath, [eslintBin, '--fix', '--no-warn-ignored', ...relFiles], {
      cwd,
      stdio: 'inherit',
    });
  } catch (err) {
    process.exit(typeof err?.status === 'number' ? err.status : 1);
  }
}
