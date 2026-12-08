declare global {
  var __WAKU_IS_BUILD__: boolean | undefined;
  var __WAKU_BUNDLE_CONFIG__:
    import('./utils-isomorphic/bundle-config.js').BundleConfig | undefined;
  var __WAKU_RSC_RELOAD_LISTENERS__: (() => void)[] | undefined;
  var __WAKU_REFETCH_RSC__: (() => void) | undefined;
  var __WAKU_SERVER_ENV__: Readonly<Record<string, string>> | undefined;
  var __WAKU_INITIAL_RSC__:
    import('./utils-client/initial-rsc.js').InitialRscEntry | undefined;
  var __WAKU_ROUTER_PREFETCH__:
    ((path: string, callback: (id: string) => void) => void) | undefined;
  var __WAKU_DENO_ADAPTER_HONO__:
    (typeof import('hono/tiny'))['Hono'] | undefined;
  var __WAKU_DENO_ADAPTER_SERVE_STATIC__:
    | ((options: { root: string }) => import('hono').MiddlewareHandler)
    | undefined;
}
