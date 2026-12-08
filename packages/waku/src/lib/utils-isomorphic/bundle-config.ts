import { DEV_BUILD_ID } from '../constants.js';

export type BundleConfig = {
  basePath: string;
  rscBase: string;
  buildId: string;
};

export function getBasePath() {
  return (
    globalThis.__WAKU_BUNDLE_CONFIG__?.basePath ??
    import.meta.env?.WAKU_CONFIG_BASE_PATH ??
    '/'
  );
}

export function getRscBase() {
  return (
    globalThis.__WAKU_BUNDLE_CONFIG__?.rscBase ??
    import.meta.env?.WAKU_CONFIG_RSC_BASE ??
    'RSC'
  );
}

export function getBuildId() {
  return (
    globalThis.__WAKU_BUNDLE_CONFIG__?.buildId ?? import.meta.env?.WAKU_BUILD_ID
  );
}

export function isDevelopmentBuild() {
  return getBuildId() === DEV_BUILD_ID;
}
