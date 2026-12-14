import './fonts.mjs';
import { spawnSync } from 'node:child_process';
const base = (process.env.EXPO_BASE_URL || '').replace(/\/$/, '');
if (base && !/^\/[a-zA-Z0-9_.-]+$/.test(base)) throw new Error('Invalid base path');
const result = spawnSync(
  process.execPath,
  ['node_modules/expo/bin/cli', 'export', '--platform', 'web', '--max-workers', '1', '--output-dir', 'dist'],
  {
    stdio: 'inherit',
    env: { ...process.env, EXPO_NO_TELEMETRY: '1', CI: '1', EXPO_BASE_URL: base, NODE_ENV: 'production' },
  },
);
if (result.status !== 0) process.exit(result.status || 1);
await import('./postbuild-web.mjs');
