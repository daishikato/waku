import { buildParcelApp } from './cmd-build.js';
import { startParcelServer } from './cmd-start.js';
import type { ServeFlags } from './cmd-start.js';
import { loadConfig, loadDotEnv } from './loader.js';

export async function runDev(flags: ServeFlags) {
  process.env.NODE_ENV ??= 'development';
  loadDotEnv();
  const config = await loadConfig();
  await buildParcelApp(config, false);
  await startParcelServer(config, flags, true);
}
