import { type ReactNode, use } from 'react';
import { preinit } from 'react-dom';
import type { ReactFormState } from 'react-dom/client';
import { renderToReadableStream } from 'react-dom/server.edge';
import { injectRSCPayload } from 'rsc-html-stream/server';
// SSR must share Minimal's slot context.
import { INTERNAL_ServerRoot } from '../../minimal/client-runtime.js';
import type { BundleConfig } from '../utils-isomorphic/bundle-config.js';
import { hasRenderCancellationDigest } from '../utils-isomorphic/render-cancellation.js';
import { batchReadableStream } from '../utils-isomorphic/stream.js';
import { getBootstrapPreamble } from './ssr.js';

type RenderHtmlStream = (
  rscStream: ReadableStream<Uint8Array>,
  rscHtmlStream: ReadableStream<Uint8Array>,
  options: {
    rscPath: string | undefined;
    formState: ReactFormState | undefined;
    nonce: string | undefined;
    extraScriptContent: string | undefined;
    debugId: string | undefined;
    onError: (e: unknown) => string | undefined;
  },
) => Promise<{ stream: ReadableStream; status: number | undefined }>;

type RscElementsPayload = Record<string, unknown>;
type RscHtmlPayload = ReactNode;

// Runs in the SSR graph, where React uses its default condition.
export function createHtmlRenderer({
  createFromReadableStream,
  getBootstrapScriptContent,
  getStylesheets,
  buildId,
  bundleConfig,
  htmlTransform,
}: {
  createFromReadableStream: <T>(
    stream: ReadableStream<Uint8Array>,
  ) => Promise<T>;
  getBootstrapScriptContent: () => string;
  getStylesheets?: () => Promise<string[]>;
  buildId?: string | undefined;
  bundleConfig?: BundleConfig | undefined;
  htmlTransform?: (() => TransformStream<Uint8Array, Uint8Array>) | undefined;
}): RenderHtmlStream {
  return async (rscStream, rscHtmlStream, options) => {
    const stylesheets = (await getStylesheets?.()) ?? [];
    const [stream1, stream2] = rscStream.tee();

    let elementsPromise: Promise<RscElementsPayload>;
    let htmlPromise: Promise<RscHtmlPayload>;

    // deserialize RSC stream back to React VDOM
    const SsrRoot = () => {
      // RSC stream needs to be deserialized inside SSR component.
      // This is for ReactDomServer preinit/preload (e.g. client reference modulepreload, css)
      // https://github.com/facebook/react/pull/31799#discussion_r1886166075
      // FIXME unlike the client, this does not adopt the payload, so it keeps
      // its reserved keys and unstable_isImmutableElement reads no etags from it
      elementsPromise ??= createFromReadableStream<RscElementsPayload>(stream1);
      htmlPromise ??= createFromReadableStream<RscHtmlPayload>(rscHtmlStream);
      for (const href of stylesheets) {
        preinit(href, { as: 'style' });
      }
      return (
        <INTERNAL_ServerRoot elementsPromise={elementsPromise}>
          {use(htmlPromise)}
        </INTERNAL_ServerRoot>
      );
    };

    // render html
    const bootstrapScriptContent = getBootstrapScriptContent();
    let htmlStream: Awaited<ReturnType<typeof renderToReadableStream>>;
    let status: number | undefined;
    try {
      htmlStream = await renderToReadableStream(<SsrRoot />, {
        bootstrapScriptContent:
          getBootstrapPreamble({
            buildId,
            bundleConfig,
            hydrate: true,
            initialRsc: true,
            debugId: options.debugId,
          }) +
          bootstrapScriptContent +
          (options.extraScriptContent || ''),
        onError: options.onError,
        ...(options.nonce ? { nonce: options.nonce } : {}),
        ...(options.formState ? { formState: options.formState } : {}),
      });
    } catch (e) {
      status = hasRenderCancellationDigest(e) ? undefined : 500;
      // SSR empty html and go full CSR on browser, which can revive RSC errors.
      const ssrErrorRoot = (
        <html>
          <head>
            {stylesheets.map((href) => (
              <link
                rel="stylesheet"
                href={href}
                precedence="default"
                key={href}
              />
            ))}
          </head>
          <body></body>
        </html>
      );
      htmlStream = await renderToReadableStream(ssrErrorRoot, {
        bootstrapScriptContent:
          getBootstrapPreamble({
            buildId,
            bundleConfig,
            hydrate: false,
            initialRsc: true,
            debugId: options.debugId,
          }) +
          bootstrapScriptContent +
          (options.extraScriptContent || ''),
        ...(options.nonce ? { nonce: options.nonce } : {}),
      });
    }
    let responseStream: ReadableStream<Uint8Array> = htmlStream.pipeThrough(
      injectRSCPayload(
        batchReadableStream(stream2),
        options.nonce ? { nonce: options.nonce } : {},
      ),
    );
    if (htmlTransform) {
      responseStream = responseStream.pipeThrough(htmlTransform());
    }

    return { stream: responseStream, status };
  };
}
