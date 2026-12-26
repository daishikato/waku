import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

test('exits with code 1 and shows usage for an unknown router subcommand', () => {
  const cli = fileURLToPath(new URL('../cli.js', import.meta.url));
  const { status, stderr, stdout } = spawnSync(process.execPath, [cli, 'router', 'typgen'], {
    encoding: 'utf8',
  });

  expect(stderr).toContain('Unknown router subcommand: typgen');
  expect(stdout).toContain('Usage: waku router');
  expect(status).toBe(1);
});
