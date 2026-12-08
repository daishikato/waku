'use client-entry';

import { createRoot, hydrateRoot } from 'react-dom/client';
import { setServerCallback } from 'react-server-dom-parcel/client.browser';
import { unstable_defaultRootOptions as defaultRootOptions } from 'waku/client';
import { Router } from 'waku/router/client';
import { callServerRsc } from '../../../packages/waku/dist/minimal/client-runtime.js';

setServerCallback(callServerRsc);
if (globalThis.__WAKU_HYDRATE__) {
  hydrateRoot(document, <Router />, defaultRootOptions);
} else {
  createRoot(document, defaultRootOptions).render(<Router />);
}
