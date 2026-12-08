import { defineConfig } from 'waku/config';

export default defineConfig({
  unstable_parcelPackageAliases: {
    'styled-components': 'styled-components/dist/styled-components.esm.js',
    buffer: 'buffer/index.js',
    events: 'events/events.js',
    process: 'process/browser.js',
    stream: 'stream-browserify',
    util: 'util/util.js',
  },
});
