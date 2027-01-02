import { afterEach, expect, test, vi } from 'vitest';
import { getEnv } from '../src/lib/env.js';
import { INTERNAL_runFetch } from '../src/lib/vite-entries/entry.server.js';

vi.mock('virtual:vite-rsc-waku/server-entry', () => ({
  default: { fetch: async () => new Response(getEnv('NAME')) },
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

test('reads the environment of a request without copying it', async () => {
  vi.stubGlobal('__WAKU_SERVER_ENV__', undefined);
  const ownKeys = vi.fn(Reflect.ownKeys);
  const env = new Proxy<Record<string, string>>({ NAME: 'value' }, { ownKeys });
  const response = await INTERNAL_runFetch(env, new Request('http://localhost/'));
  expect(await response.text()).toBe('value');
  expect(ownKeys).not.toHaveBeenCalled();
});
