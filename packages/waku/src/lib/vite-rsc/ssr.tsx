import {
  createFromReadableStream as createFromReadableStreamBase,
  getClientEntryUrl,
} from '@vitejs/plugin-rsc/ssr';
import htmlShell from 'virtual:vite-rsc-waku/html-shell';
import htmlTransform from 'virtual:vite-rsc-waku/html-transform';
import { createHtmlRenderer } from '../utils-server/render-html.js';
import {
  createBootstrapScriptContent,
  createHtmlFallback,
} from '../utils-server/ssr.js';

const createFromReadableStream = <T,>(
  stream: ReadableStream<Uint8Array>,
): Promise<T> => {
  // DEV: hold the stream ~5s so React's late debug-channel chunks settle before close. https://github.com/wakujs/waku/pull/2154
  return createFromReadableStreamBase<T>(
    import.meta.env.DEV
      ? stream.pipeThrough(
          new TransformStream({
            flush: () => new Promise((r) => setTimeout(r, 5000)),
          }),
        )
      : stream,
  );
};

export const renderHtmlStream = createHtmlRenderer({
  createFromReadableStream,
  getBootstrapScriptContent: () =>
    createBootstrapScriptContent(getClientEntryUrl()),
  htmlTransform,
});

export async function renderHtmlFallback(
  options?: Parameters<typeof createHtmlFallback>[2],
) {
  return createHtmlFallback(htmlShell, getClientEntryUrl(), options);
}
