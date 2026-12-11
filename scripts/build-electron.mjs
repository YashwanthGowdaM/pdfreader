import { spawnSync } from 'node:child_process';
import path from 'node:path';

const viteCli = path.resolve(process.cwd(), 'node_modules', 'vite', 'bin', 'vite.js');
const result = spawnSync(process.execPath, [viteCli, 'build'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    ELECTRON_BUILD: 'true',
  },
});

if (result.error) {
  console.error('Failed to run Vite build:', result.error);
  process.exit(1);
}

process.exit(result.status ?? 1);
