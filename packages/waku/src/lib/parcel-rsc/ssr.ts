import { createFromReadableStream } from 'react-server-dom-parcel/client.edge';
import type { Config } from '../../config.js';
import { createHtmlRenderer } from '../utils-server/render-html.js';
import {
  createBootstrapScriptContent,
  createHtmlFallback,
} from '../utils-server/ssr.js';

export function createSsrEntry(
  bootstrapScript: string,
  buildId: string,
  htmlShell: string,
  { basePath, rscBase }: Pick<Required<Config>, 'basePath' | 'rscBase'>,
) {
  if (!bootstrapScript) {
    throw new Error('Parcel did not generate a client bootstrap script');
  }
  return {
    INTERNAL_renderHtmlStream: createHtmlRenderer({
      createFromReadableStream,
      getBootstrapScriptContent: () =>
        createBootstrapScriptContent(bootstrapScript, buildId),
      buildId,
      bundleConfig: { basePath, rscBase, buildId },
    }),
    INTERNAL_renderHtmlFallback(
      options?: Parameters<typeof createHtmlFallback>[2],
    ) {
      return createHtmlFallback(htmlShell, bootstrapScript, {
        ...options,
        buildId,
        bundleConfig: { basePath, rscBase, buildId },
      });
    },
  };
}
