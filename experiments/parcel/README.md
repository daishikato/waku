# Waku on Parcel

This production-build experiment serves two default static `fsRouter` routes on Node. Parcel creates the React Server Component, SSR, and browser graphs. Waku prerenders the HTML and Flight payloads, caches immutable elements, and handles requests that need the router at runtime.

## Run the experiment

Run these commands from the repository root using the Node and pnpm versions in the repository manifests.

```sh
pnpm install --frozen-lockfile
pnpm --filter waku compile
pnpm --filter waku-parcel-experiment build
pnpm --filter waku-parcel-experiment start
```

Open `http://localhost:3000`. The build writes HTML and Flight files to `experiments/parcel/dist/prerender/public` and stores Waku's cache metadata alongside that directory. After hydration, the counter calls a bound server function, and the About link navigates with a Waku Flight request.

Run the browser checks after building.

```sh
pnpm exec playwright install chromium firefox webkit
pnpm exec playwright test --config experiments/parcel/playwright.config.ts
```

## Bundler boundary

- The server target uses Parcel's `react-server` context. The SSR entry uses `env: 'react-client'`, so the HTML renderer and client components use the default React condition. Parcel's `use server-entry` and `use client-entry` directives supply the browser bootstrap script and its asset URLs.
- The workspace's Parcel alias maps Waku's `react-server-dom-webpack/client` import to `react-server-dom-parcel/client`. The browser entry registers Waku's server-function callback with Parcel's Flight client.
- The adapter supplies the same immutable element codec at build time and at request time. A patch to `react-server-dom-parcel@19.3.1` lets cache reads restore client references and bound server references for another Flight render. The default Waku codec still uses Vite.
- This fixture supplies the `fsRouter` module map explicitly. Automatic file discovery, server-bundle pruning, HMR, and deployment adapters are outside the experiment.
