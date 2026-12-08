import { rm, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import type { Parcel } from '@parcel/core';
import { BUILD_PRUNED_PAGES_FILE } from '../constants.js';

type BundleGraph = Awaited<ReturnType<Parcel['run']>>['bundleGraph'];

export async function pruneStaticPages(
  graph: BundleGraph,
  srcDir: string,
  serverDir: string,
  managedEntry: string,
  prunable: ReadonlySet<string>,
) {
  const pages: string[] = [];
  const bundles = graph.getBundles();
  const removable = new Set(
    bundles.filter((bundle) => {
      const entry = bundle.getMainEntry();
      if (
        !entry ||
        !bundle.env.isServer() ||
        bundle.type !== 'js' ||
        bundle.getEntryAssets().length !== 1
      ) {
        return false;
      }
      const path = relative(resolve(srcDir), entry.filePath)
        .split(sep)
        .join('/');
      if (
        !path.startsWith('pages/') ||
        /(?:^|\/)(?:_|404(?:\.|\/))|[[\]]/.test(path) ||
        !prunable.has(new URL(path, 'http://localhost').pathname.slice(1)) ||
        graph
          .getIncomingDependencies(entry)
          .some(
            (dependency) =>
              dependency.priority !== 'lazy' ||
              dependency.resolveFrom !== managedEntry,
          )
      ) {
        return false;
      }

      // A server function or a dependency from another bundle can still use
      // code packaged with this page after the page itself is prerendered.
      const assets = new Set<string>();
      bundle.traverseAssets((asset) => {
        assets.add(asset.filePath);
      });
      let shared = false;
      bundle.traverseAssets((asset, _context, actions) => {
        if (
          (Array.isArray(asset.meta.directives) &&
            asset.meta.directives.includes('use server')) ||
          graph
            .getIncomingDependencies(asset)
            .some(
              (dependency) =>
                dependency.resolveFrom &&
                !assets.has(dependency.resolveFrom) &&
                (asset.id !== entry.id ||
                  dependency.resolveFrom !== managedEntry),
            )
        ) {
          shared = true;
          actions.stop();
        }
      });
      if (shared) {
        return false;
      }
      pages.push(path);
      return true;
    }),
  );

  // Browser assets have already been copied to the public directory.
  for (const bundle of bundles) {
    if (bundle.type !== 'js') {
      const parents = graph.getReferencingBundles(bundle);
      if (parents.length && parents.every((parent) => removable.has(parent))) {
        removable.add(bundle);
      }
    }
  }
  await writeFile(
    join(serverDir, BUILD_PRUNED_PAGES_FILE),
    JSON.stringify(pages),
  );
  await Promise.all(
    [...removable].flatMap(({ filePath }) => [
      rm(filePath, { force: true }),
      rm(filePath + '.map', { force: true }),
    ]),
  );
}
