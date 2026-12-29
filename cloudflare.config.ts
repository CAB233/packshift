import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'sticker-convert',
    compatibilityDate: '2026-12-29',
    entrypoint: 'worker/index.ts',
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*'],
    },
    env: {
      ASSETS: bindings.assets(),
    },
  },
});
