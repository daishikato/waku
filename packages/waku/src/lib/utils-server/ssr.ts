import { createElement } from 'react';
import { renderToReadableStream } from 'react-dom/server.edge';
import { DEV_BUILD_ID } from '../constants.js';
import type { BundleConfig } from '../utils-isomorphic/bundle-config.js';

// DEV: hold the stream ~5s so React's late debug-channel chunks settle before close. https://github.com/wakujs/waku/pull/2154
const createInitialRscEntryCode = (debugId: string | undefined) =>
  `
  (() => {
    const e = {};
    e.response = Promise.resolve(new Response(new ReadableStream({
      start(c) {
        const d = Array.isArray(window.__FLIGHT_DATA) ? window.__FLIGHT_DATA : (window.__FLIGHT_DATA = []);
        const t = new TextEncoder();
        const f = (s) => c.enqueue(typeof s === 'string' ? t.encode(s) : s);
        d.forEach(f);
        d.length = 0;
        d.push = f;
        const close = ${import.meta.env?.DEV ? '() => setTimeout(() => c.close(), 5000)' : '() => c.close()'};
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', close);
        } else {
          close();
        }
      }
    })));
    ${debugId ? `e.debugId = ${JSON.stringify(debugId)};` : ''}
    return e;
  })()
`
    .split('\n')
    .map((line) => line.trim())
    .join('');

const getRecoveryBuildId = (buildId?: string): string | undefined => {
  if (!buildId || buildId === DEV_BUILD_ID) {
    return undefined;
  }
  return buildId;
};

// https://github.com/wakujs/waku/issues/2238
// Must run before the bootstrap import. Defer reload until DOMContentLoaded
// (streaming HTML is unreliable). Persist a build-id marker so a broken build
// cannot loop forever.
const LEAVING_WINDOW_MS = 5000;

const getVersionSkewRecoveryCode = (id?: string): string => {
  const buildId = getRecoveryBuildId(id);
  if (!buildId) {
    return '';
  }
  return `
    {
      let leavingUntil = 0;
      window.addEventListener('beforeunload', function () {
        leavingUntil = Infinity;
        setTimeout(function () {
          if (leavingUntil === Infinity) {
            leavingUntil = Date.now() + ${LEAVING_WINDOW_MS};
          }
        });
      });
      window.addEventListener('pageshow', function (e) {
        if (e.persisted) {
          leavingUntil = 0;
        }
      });
      window.addEventListener('waku:chunk-load-error', function (e) {
        if (Date.now() < leavingUntil) {
          return;
        }
        var key = 'waku:preload-error-build-id';
        var canRetry = false;
        try {
          canRetry = sessionStorage.getItem(key) !== ${JSON.stringify(buildId)};
          sessionStorage.setItem(key, ${JSON.stringify(buildId)});
        } catch {
          canRetry = false;
        }
        if (!canRetry) {
          return;
        }
        e.preventDefault();
        var reload = function () {
          window.location.reload();
        };
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', reload);
        } else {
          reload();
        }
      });
      globalThis.__WAKU_ON_CHUNK_LOAD_ERROR__ = function () {
        window.dispatchEvent(new Event('waku:chunk-load-error', { cancelable: true }));
      };
    }
  `;
};

// Parcel supplies an expression that loads the initial browser bundles and entry.
export function createBootstrapScriptContent(
  bootstrap: string,
  buildId?: string,
): string {
  if (!getRecoveryBuildId(buildId)) {
    return `${bootstrap};`;
  }
  return `Promise.resolve().then(() => (${bootstrap})).catch((error) => {
    if (window.dispatchEvent(new Event('waku:chunk-load-error', { cancelable: true }))) {
      throw error;
    }
  });`;
}

export function getBootstrapPreamble(options: {
  buildId?: string | undefined;
  bundleConfig?: BundleConfig | undefined;
  hydrate: boolean;
  initialRsc: boolean;
  debugId?: string | undefined;
}) {
  return `
    ${options.bundleConfig ? `globalThis.__WAKU_BUNDLE_CONFIG__ = ${JSON.stringify(options.bundleConfig)};` : ''}
    ${getVersionSkewRecoveryCode(options.buildId ?? import.meta.env?.WAKU_BUILD_ID)}
    ${options.hydrate ? 'globalThis.__WAKU_HYDRATE__ = true;' : ''}
    ${
      options.initialRsc
        ? `
    globalThis.__WAKU_INITIAL_RSC__ = ${createInitialRscEntryCode(
      options.debugId,
    )};
    `
        : ''
    }
  `
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

export async function createHtmlFallback(
  html: string,
  bootstrap: string,
  options?: {
    stylesheets?: string[] | undefined;
    buildId?: string | undefined;
    bundleConfig?: BundleConfig | undefined;
    nonce?: string | undefined;
    extraScriptContent?: string | undefined;
  },
) {
  const script =
    getBootstrapPreamble({
      buildId: options?.buildId,
      bundleConfig: options?.bundleConfig,
      hydrate: false,
      initialRsc: false,
    }) +
    createBootstrapScriptContent(bootstrap, options?.buildId) +
    (options?.extraScriptContent || '');
  const stream = await renderToReadableStream(
    createElement('script', { nonce: options?.nonce }, script),
  );
  const scriptHtml = await new Response(stream).text();
  if (options?.stylesheets?.length) {
    const linkStream = await renderToReadableStream(
      options.stylesheets.map((href) =>
        createElement('link', { key: href, rel: 'stylesheet', href }),
      ),
    );
    const links = await new Response(linkStream).text();
    html = html.replace('</head>', () => links + '</head>');
  }
  return html.replace('</body>', () => `${scriptHtml}</body>`);
}
