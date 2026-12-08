# Waku on Parcel

This Node fixture uses the regular Waku CLI to build and serve default static fsRouter routes. Waku discovers the page modules, prerenders HTML and Flight files to `dist/public`, and stores the immutable element cache in `dist/server/__waku_build_metadata.json`. The home route has a hydrated counter that calls a bound server function. The About route loads its own client chunk.

## Run

From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm --filter waku compile
pnpm --filter waku-parcel-experiment build
pnpm --filter waku-parcel-experiment start --port 3100
```

Open `http://localhost:3100`. Stop the server before running the browser tests.

```sh
pnpm exec playwright test --config experiments/parcel/playwright.config.ts
pnpm exec playwright test e2e/parcel-recovery.prd.spec.ts --workers=1
```

## Parcel integration

- Waku's Parcel build uses separate React server, SSR, and browser graphs. The implementation lives under `packages/waku/src/lib/parcel-*`.
- The workspace patches `react-server-dom-parcel` so the immutable cache can restore client references and bound server references for another Flight render.
- The workspace patches Parcel's browser import helper so a failed lazy chunk reaches the same Waku recovery handler as a failed bootstrap import. Recovery allows one reload per build in the current browser session and suppresses it during page unload.
- This branch exercises the Node production path. Development performs an initial build and serves the result. Hot updates and deployment-adapter parity are still open.
