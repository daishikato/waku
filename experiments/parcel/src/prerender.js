import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { encodeRscPath } from '../../../packages/waku/dist/lib/utils-isomorphic/rsc-path.js';
import { createRenderUtils } from '../../../packages/waku/dist/lib/utils-server/render.js';
import { elementCacheCodec } from './element-cache-codec.js';

const prerenderDirectory = './dist/prerender';
export const publicDirectory = `${prerenderDirectory}/public`;
export const metadataFile = `${prerenderDirectory}/metadata.json`;

export async function prerender(handleBuild, renderOptions) {
  const errors = [];
  const renderUtils = createRenderUtils({
    ...renderOptions,
    onError: (error) => errors.push(error),
  });
  const publicRoot = resolve(publicDirectory);
  const metadata = {};
  const generateFile = async (fileName, body) => {
    const filePath = resolve(publicRoot, `./${fileName}`);
    if (!filePath.startsWith(publicRoot + sep)) {
      throw new Error(
        `Prerender output is outside the public directory: ${fileName}`,
      );
    }
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(
      filePath,
      typeof body === 'string' ? body : Readable.fromWeb(body),
    );
  };

  await rm(prerenderDirectory, { recursive: true, force: true });
  await mkdir(prerenderDirectory, { recursive: true });
  await handleBuild({
    ...renderUtils,
    unstable_elementCacheCodec: elementCacheCodec,
    rscPathToFileName: (rscPath) => `RSC/${encodeRscPath(rscPath)}`,
    saveBuildMetadata: async (key, value) => {
      metadata[key] = value;
    },
    generateFile,
    generateDefaultHtml: async (fileName, options) => {
      const response = await renderUtils.renderHtmlFallback(options);
      await generateFile(fileName, response.body ?? '');
    },
    unstable_registerPrunableFile() {},
  });
  if (errors.length) {
    throw new AggregateError(
      errors,
      'Render errors occurred while prerendering',
    );
  }
  await writeFile(metadataFile, JSON.stringify(metadata));
}
