interface Reference {}

type ImportManifestEntry = {
  id: string;
  chunks: string[];
  name: string;
};

type ModuleLoading = null | {
  prefix: string;
  crossOrigin?: 'use-credentials' | '';
};

type ServerConsumerModuleMap = null | {
  [clientId: string]: {
    [clientExportName: string]: ImportManifestEntry;
  };
};

type ServerConsumerManifest = {
  moduleMap: ServerConsumerModuleMap;
  moduleLoading: ModuleLoading;
  serverModuleMap: null | ServerManifest;
};

type ServerManifest = {
  [id: string]: ImportManifestEntry;
};

type ClientManifest = {
  [id: string]: ImportManifestEntry;
};

declare module 'react-server-dom-webpack/server.edge' {
  interface TemporaryReferenceSet {}

  type Options = {
    debugChannel?: { readable?: ReadableStream; writable?: WritableStream };
    environmentName?: string;
    identifierPrefix?: string;
    signal?: AbortSignal;
    temporaryReferences?: TemporaryReferenceSet | undefined;
    onError?: ((error: unknown) => string | undefined) | undefined;
    onPostpone?: ((reason: string) => void) | undefined;
  };

  export function renderToReadableStream(
    model: ReactClientValue,
    webpackMap: ClientManifest,
    options?: Options,
  ): ReadableStream;
  export function decodeReply<T>(
    body: string | FormData,
    webpackMap: ServerManifest,
    options?: { temporaryReferences?: TemporaryReferenceSet },
  ): Promise<T>;
  export function decodeAction<T>(
    body: FormData,
    serverManifest: ServerManifest,
  ): Promise<() => T> | null;
  export function decodeFormState<S>(
    actionResult: S,
    body: FormData,
    serverManifest: ServerManifest,
  ): Promise<ReactFormState | null>;
  export function createTemporaryReferenceSet(): TemporaryReferenceSet;
}

declare module 'react-server-dom-webpack/client' {
  type TemporaryReferenceSet = Map<string, Reference | symbol>;

  type CallServerCallback = <T, A extends unknown[] = unknown[]>(
    string,
    args: A,
  ) => Promise<T>;

  type Options<T> = {
    callServer?: CallServerCallback<T>;
    debugChannel?:
      { writable?: WritableStream; readable?: ReadableStream } | undefined;
    findSourceMapURL?: (filename: string, environmentName: string) => string;
    temporaryReferences?: TemporaryReferenceSet;
  };

  export function createFromFetch<T>(
    promiseForResponse: Promise<Response>,
    options?: Options<T>,
  ): PromiseLike<T>;
  export function encodeReply(
    value: ReactServerValue,
    options?: { temporaryReferences?: TemporaryReferenceSet },
  ): Promise<string | URLSearchParams | FormData>;
  export function createTemporaryReferenceSet(): TemporaryReferenceSet;
}

declare module 'react-server-dom-webpack/client.edge' {
  export type Options = {
    serverConsumerManifest: ServerConsumerManifest;
    nonce?: string;
  };
  export function createFromReadableStream<T>(
    stream: ReadableStream,
    options?: Options,
  ): Promise<T>;
}

declare module 'react-server-dom-parcel/client' {
  export * from 'react-server-dom-webpack/client';
}

declare module 'react-server-dom-parcel/client.browser' {
  export * from 'react-server-dom-parcel/client';
  export function setServerCallback(
    callback: (id: string, args: unknown[]) => Promise<unknown>,
  ): void;
}

declare module 'react-server-dom-parcel/client.edge' {
  export function createFromReadableStream<T>(
    stream: ReadableStream<Uint8Array>,
    options?: {
      unstable_cachedReferences?: {
        client(
          metadata: [
            id: string,
            exportName: string,
            bundles: string[],
            importMap?: Record<string, string>,
          ],
        ): object;
        server(
          id: string,
          bound: PromiseLike<unknown[]> | null,
        ): (...args: never[]) => never;
      };
    },
  ): Promise<T>;
}

declare module 'react-server-dom-parcel/server.edge' {
  export type TemporaryReferenceSet = WeakMap<object, string>;
  export function renderToReadableStream(
    model: unknown,
    options?: {
      temporaryReferences?: TemporaryReferenceSet;
      onError?: (error: unknown) => string | undefined | void;
    },
  ): ReadableStream;
  export function createTemporaryReferenceSet(): TemporaryReferenceSet;
  export function decodeReply(
    body: string | FormData,
    options?: object,
  ): Promise<unknown>;
  export function decodeAction(
    body: FormData,
  ): Promise<() => Promise<void>> | null;
  export function decodeFormState(
    result: unknown,
    body: FormData,
  ): Promise<import('react-dom/client').ReactFormState | null>;
  export function loadServerAction(id: string): Promise<unknown>;
  export function createClientReference(
    id: string,
    exportName: string,
    bundles: string[],
    importMap?: Record<string, string>,
  ): object;
  export function registerServerReference<
    T extends (...args: never[]) => unknown,
  >(reference: T, id: string, exportName: string): T;
}
