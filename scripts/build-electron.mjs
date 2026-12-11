import { spawnSync } from 'node:child_process';

const viteBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const result = spawnSync(viteBin, ['vite', 'build'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    ELECTRON_BUILD: 'true',
  },
});

process.exit(result.status ?? 1);
