import { createFromReadableStream } from 'react-server-dom-parcel/client.edge';
import { createHtmlRenderer } from '../../../packages/waku/dist/lib/utils-server/render-html.js';

export function createSsrEntry(bootstrapScript) {
  if (!bootstrapScript) {
    throw new Error('Parcel did not generate a client bootstrap script');
  }
  return {
    INTERNAL_renderHtmlStream: createHtmlRenderer({
      createFromReadableStream,
      getBootstrapScriptContent: () => `${bootstrapScript};`,
    }),
    async INTERNAL_renderHtmlFallback() {
      throw new Error('The Parcel experiment requires SSR');
    },
  };
}
