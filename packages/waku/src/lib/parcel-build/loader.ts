import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as dotenv from 'dotenv';
import type { Config } from '../../config.js';
import { resolveConfig } from '../utils-build/config.js';

let dotEnvKeys: string[] = [];

export function loadDotEnv() {
  for (const key of dotEnvKeys) {
    delete process.env[key];
  }
  const existingKeys = new Set(Object.keys(process.env));
  dotenv.config({ path: ['.env.local', '.env'], quiet: true });
  dotEnvKeys = Object.keys(process.env).filter((key) => !existingKeys.has(key));
}

export async function loadConfig(): Promise<Required<Config>> {
  const configFile = [
    'waku.config.ts',
    'waku.config.mts',
    'waku.config.js',
    'waku.config.mjs',
  ].find((file) => existsSync(file));
  const config: Config | undefined = configFile
    ? (await import(pathToFileURL(resolve(configFile)).href)).default
    : undefined;
  return resolveConfig(config);
}
