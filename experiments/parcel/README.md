# Waku on Parcel

This production-build experiment runs two dynamic Waku routes on Node. Parcel creates the React Server Component, SSR, and browser graphs and generates the client and server references. Waku handles request parsing, routing, Flight streaming, HTML rendering, and hydration.

## Run the experiment

Run these commands from the repository root using the Node and pnpm versions in the repository manifests.

```sh
pnpm install --frozen-lockfile
pnpm --filter waku compile
pnpm --filter waku-parcel-experiment build
pnpm --filter waku-parcel-experiment start
```

Open `http://localhost:3000`. The home page renders on the server. After hydration, the counter calls a server function, and the About link navigates with a Waku Flight request.

Run the browser check after building.

```sh
pnpm exec playwright install chromium
pnpm exec playwright test --config experiments/parcel/playwright.config.ts
```

## Bundler boundary

- The server target uses Parcel's `react-server` context. The SSR entry is imported with `env: 'react-client'`, so the HTML renderer and client components use the default React condition. Parcel's `use server-entry` and `use client-entry` directives supply the browser bootstrap script and its asset URLs.
- The workspace's Parcel alias maps Waku's `react-server-dom-webpack/client` import to `react-server-dom-parcel/client`. The browser entry registers Waku's server-function callback with Parcel's Flight client. Vite remains a dependency of the Waku package.
- The demo uses `unstable_defineRouter` with explicit dynamic routes. Waku's immutable element cache still serializes through `react-server-dom-webpack` and deserializes through the Vite RSC plugin. Serving `fsRouter`'s default static routes needs a Parcel-compatible cache codec. The experiment covers dynamic SSR and leaves prerendering, managed file routing, HMR, and deployment adapters outside its scope.
