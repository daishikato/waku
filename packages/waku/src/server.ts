export { getEnv } from './lib/env.js';

export async function serializeRsc(element: unknown): Promise<Uint8Array> {
  const { elementCacheCodec } =
    await import('./lib/parcel-rsc/element-cache-codec.js');
  return elementCacheCodec.serialize(element);
}

/** Restores an immutable element and its references for another Flight render. */
export async function deserializeRsc(bytes: Uint8Array): Promise<unknown> {
  const { elementCacheCodec } =
    await import('./lib/parcel-rsc/element-cache-codec.js');
  return elementCacheCodec.deserialize(bytes);
}
