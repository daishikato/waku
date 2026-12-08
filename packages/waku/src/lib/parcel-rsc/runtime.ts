import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  createTemporaryReferenceSet,
  decodeAction,
  decodeFormState,
  decodeReply,
  loadServerAction,
  renderToReadableStream,
} from 'react-server-dom-parcel/server.edge';
import type { Config } from '../../config.js';
import {
  BUILD_METADATA_FILE,
  BUILD_PRUNED_PAGES_FILE,
  BUILD_STYLESHEETS_FILE,
  DIST_PUBLIC,
  DIST_SERVER,
} from '../constants.js';
import { setAllEnv } from '../env.js';
import type {
  CreateServerEntryAdapter,
  HandleBuild,
  HandleRequest,
  ProcessBuild,
  ProcessRequest,
  ServerEntry,
} from '../types.js';
import { sanitizeLog } from '../utils-isomorphic/log.js';
import { joinPath } from '../utils-isomorphic/path.js';
import {
  hasRenderCancellationDigest,
  isRenderCancellation,
} from '../utils-isomorphic/render-cancellation.js';
import { encodeRscPath } from '../utils-isomorphic/rsc-path.js';
import { stringToStream } from '../utils-isomorphic/stream.js';
import { createRenderUtils } from '../utils-server/render.js';
import { parseRequestUrl } from '../utils-server/request-url.js';
import { getInput } from '../utils-server/request.js';
import { elementCacheCodec } from './element-cache-codec.js';
import type { createSsrEntry } from './ssr.js';

type Runtime = {
  config: Required<Config>;
  isBuild: boolean;
  buildId: string;
  ssr: ReturnType<typeof createSsrEntry>;
};

let runtime: Runtime | undefined;
let prunedPages: Promise<Set<string>> | undefined;

export function loadManagedPage<T>(path: string, load: () => Promise<T>) {
  return async () => {
    if (runtime?.isBuild && !globalThis.__WAKU_IS_BUILD__) {
      prunedPages ??= readFile(
        resolve(runtime.config.distDir, DIST_SERVER, BUILD_PRUNED_PAGES_FILE),
        'utf8',
      ).then((text) => new Set<string>(JSON.parse(text)));
      if ((await prunedPages).has(path)) {
        return undefined;
      }
    }
    return load();
  };
}

export function createStylesheetLoader(distDir: string) {
  let stylesheets: Promise<string[]> | undefined;
  return () =>
    (stylesheets ??= readFile(
      resolve(distDir, DIST_SERVER, BUILD_STYLESHEETS_FILE),
      'utf8',
    ).then(JSON.parse));
}

export function configureParcelRuntime(options: Runtime) {
  runtime = options;
  setAllEnv(process.env);
  globalThis.__WAKU_BUNDLE_CONFIG__ = {
    basePath: options.config.basePath,
    rscBase: options.config.rscBase,
    buildId: options.buildId,
  };
}

export function runFetch(
  serverEntry: ServerEntry,
  env: Readonly<Record<string, unknown>>,
  req: Request,
  ...args: unknown[]
) {
  setAllEnv(env);
  return serverEntry.fetch(req, ...args);
}

const loadServerFunction = async (id: string) => {
  try {
    return await loadServerAction(id);
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === `Invalid server action: ${id}` ||
        error.message === 'Server actions must be functions')
    ) {
      return undefined;
    }
    throw error;
  }
};

const toProcessRequest = (
  handleRequest: HandleRequest,
  { config, buildId, ssr, isBuild }: Runtime,
): ProcessRequest => {
  let buildMetadata: Promise<Record<string, string>> | undefined;
  const loadBuildMetadata = async (key: string) => {
    if (!isBuild) {
      return undefined;
    }
    buildMetadata ??= readFile(
      resolve(config.distDir, DIST_SERVER, BUILD_METADATA_FILE),
      'utf8',
    ).then(JSON.parse);
    return (await buildMetadata)[key];
  };
  return async (req) => {
    const temporaryReferences = createTemporaryReferenceSet();

    try {
      parseRequestUrl(new URL(req.url), config.basePath, config.rscBase);
    } catch {
      return null;
    }

    const renderUtils = createRenderUtils({
      temporaryReferences,
      renderToReadableStream,
      loadSsrEntryModule: async () => ssr,
      buildId,
      onError: (e) => {
        console.error('Error during rendering:', sanitizeLog(e));
      },
    });

    let res: Awaited<ReturnType<typeof handleRequest>>;
    let input: Parameters<HandleRequest>[0] | undefined;
    try {
      input = await getInput(
        req,
        config,
        temporaryReferences,
        decodeReply,
        decodeAction,
        async (result, body) =>
          (await decodeFormState(result, body)) ?? undefined,
        loadServerFunction,
      );
      res = await handleRequest(input, {
        ...renderUtils,
        loadBuildMetadata,
        unstable_elementCacheCodec: elementCacheCodec,
      });
    } catch (e) {
      if (isRenderCancellation(e) || hasRenderCancellationDigest(e)) {
        res =
          input?.type === 'rsc' || input?.type === 'call'
            ? await renderUtils.renderRsc({})
            : new Response(null, { status: 204 });
      } else if (e instanceof Response) {
        return e;
      } else {
        console.warn(sanitizeLog(e));
        return new Response('Internal Server Error', { status: 500 });
      }
    }

    if (res instanceof ReadableStream) {
      return new Response(res, {
        headers: {
          'cache-control': 'private, no-store',
          'content-type': 'text/x-component',
        },
      });
    }
    return res ?? null;
  };
};

const toProcessBuild =
  (handleBuild: HandleBuild, { config, buildId, ssr }: Runtime): ProcessBuild =>
  async ({ emitFile, unstable_registerPrunableFile }) => {
    const errors: unknown[] = [];
    const buildMetadata: Record<string, string> = {};
    const renderUtils = createRenderUtils({
      temporaryReferences: undefined,
      renderToReadableStream,
      loadSsrEntryModule: async () => ssr,
      buildId,
      onError: (e) => {
        errors.push(e);
      },
    });

    const getPublicFilePath = (fileName: string) => {
      if (fileName.includes('\\')) {
        throw new Error('fileName must not have a backslash: ' + fileName);
      }
      const filePath = joinPath(DIST_PUBLIC, fileName);
      if (!filePath.startsWith(DIST_PUBLIC + '/')) {
        throw new Error('fileName escapes the public directory: ' + fileName);
      }
      return filePath;
    };

    await handleBuild({
      renderRsc: renderUtils.renderRsc,
      renderHtml: renderUtils.renderHtml,
      unstable_elementCacheCodec: elementCacheCodec,
      rscPathToFileName: (rscPath) =>
        joinPath(config.rscBase, encodeRscPath(rscPath)),
      saveBuildMetadata: async (key, value) => {
        buildMetadata[key] = value;
      },
      generateFile: async (fileName, body) => {
        await emitFile(
          getPublicFilePath(fileName),
          typeof body === 'string' ? stringToStream(body) : body,
        );
      },
      generateDefaultHtml: async (fileName, options) => {
        const filePath = getPublicFilePath(fileName);
        const response = await renderUtils.renderHtmlFallback(options);
        await emitFile(filePath, response.body!);
      },
      unstable_registerPrunableFile,
    });
    if (errors.length) {
      throw new AggregateError(
        errors,
        'Render errors occurred while prerendering',
      );
    }
    await emitFile(
      joinPath(DIST_SERVER, BUILD_METADATA_FILE),
      stringToStream(JSON.stringify(buildMetadata)),
    );
  };

export const createServerEntryAdapter: CreateServerEntryAdapter =
  (fn) => (handlers, options) => {
    if (!runtime) {
      throw new Error(
        'A Waku adapter must load inside the Parcel server entry',
      );
    }
    const { config, isBuild } = runtime;
    const processRequest = toProcessRequest(handlers.handleRequest, runtime);
    const processBuild = toProcessBuild(handlers.handleBuild, runtime);
    return fn(
      {
        handlers,
        processRequest,
        processBuild,
        unstable_setAllEnv: setAllEnv,
        config,
        isBuild,
      },
      options,
    );
  };
