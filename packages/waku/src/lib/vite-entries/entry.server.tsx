import serverEntry from 'virtual:vite-rsc-waku/server-entry';

export { serverEntry as unstable_serverEntry };

export async function INTERNAL_runFetch(
  env: Readonly<Record<string, string>>,
  req: Request,
  ...args: any[]
) {
  globalThis.__WAKU_SERVER_ENV__ = env;
  return serverEntry.fetch(req, ...args);
}

export default serverEntry.defaultExport;
