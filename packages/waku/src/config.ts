export interface Config {
  /**
   * The base path for serve HTTP.
   * Defaults to  "/".
   */
  basePath?: string;
  /**
   * The source directory relative to root.
   * Defaults to  "src".
   */
  srcDir?: string;
  /**
   * The dist directory relative to root.
   * This will be the folder to contain the built files.
   * Defaults to  "dist".
   */
  distDir?: string;
  /**
   * The private directory relative to root.
   * This folder will contain files that should be read only on the server.
   * Defaults to  "private".
   */
  privateDir?: string;
  /**
   * Base path for HTTP requests to indicate RSC requests.
   * Defaults to "RSC".
   */
  rscBase?: string;
  /**
   * Adapter module name
   * Defaults to "waku/adapters/node" or other platform-specific adapters based on environment variables.
   */
  unstable_adapter?: string;
  /** Keep previous output when prerendering a subset of routes. */
  unstable_preserveBuildOutput?: boolean;
  /** Packages loaded by the Node runtime instead of bundled into the server. */
  unstable_serverExternals?: string[];
  /** Map Parcel package specifiers to entries resolved from the app. */
  unstable_parcelPackageAliases?: Record<string, string>;
  /** Enable Parcel scope hoisting for compatible app graphs. */
  unstable_parcelScopeHoist?: boolean;
}

export function defineConfig(config: Config) {
  return config;
}
