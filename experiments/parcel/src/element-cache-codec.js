import { createFromReadableStream } from 'react-server-dom-parcel/client.edge';
import {
  createClientReference,
  registerServerReference,
  renderToReadableStream,
} from 'react-server-dom-parcel/server.edge';
import {
  bytesToStream,
  streamToBytes,
} from '../../../packages/waku/dist/lib/utils-isomorphic/stream.js';

/** @type {import('waku/minimal/server').Unstable_ElementCacheCodec} */
export const elementCacheCodec = {
  async serialize(element) {
    let failed = false;
    let renderError;
    const bytes = await streamToBytes(
      renderToReadableStream(element, {
        onError(error) {
          failed = true;
          renderError = error;
        },
      }),
    );
    if (failed) {
      throw renderError;
    }
    return bytes;
  },
  async deserialize(bytes) {
    return createFromReadableStream(bytesToStream(bytes), {
      // Cache reads turn Flight references back into values the RSC renderer
      // can serialize without executing either referenced module.
      unstable_cachedReferences: {
        client([id, name, bundles, importMap]) {
          return createClientReference(id, name, bundles, importMap);
        },
        server(id, bound) {
          const separator = id.lastIndexOf('#');
          const reference = registerServerReference(
            () => {
              throw new Error(
                'Cannot call a server function decoded from the Parcel element cache',
              );
            },
            id.slice(0, separator),
            id.slice(separator + 1),
          );
          // Parcel's server renderer serializes $$bound as a thenable.
          Object.defineProperty(reference, '$$bound', { value: bound });
          return reference;
        },
      },
    });
  },
};
