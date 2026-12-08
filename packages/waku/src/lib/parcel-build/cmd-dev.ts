import { rmSync } from 'node:fs';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { buildParcelApp } from './cmd-build.js';
import { startParcelServer } from './cmd-start.js';
import type { ServeFlags } from './cmd-start.js';
import { loadConfig, loadDotEnv } from './loader.js';

export async function runDev(flags: ServeFlags) {
  process.env.NODE_ENV ??= 'development';
  loadDotEnv();
  const config = await loadConfig();
  await mkdir('.cache', { recursive: true });
  config.distDir = await mkdtemp(join('.cache', 'waku-dev-'));
  process.once('exit', () =>
    rmSync(config.distDir, { recursive: true, force: true }),
  );
  await buildParcelApp(config, false);
  await startParcelServer(config, flags, true);
}
