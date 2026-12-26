import { defineConfig, exports } from 'cf/config'
import * as entrypoint from './worker/index.ts' with { type: 'cf-worker' }

export default defineConfig({
  worker: {
    name: 'bughouse-rooms',
    entrypoint,
    compatibilityDate: '2026-12-17',
    workersDev: true,
    previewUrls: false,
    exports: { GameRoom: exports.durableObject({ storage: 'sqlite' }) },
    observability: {
      enabled: true,
      headSamplingRate: 0.02,
      traces: { enabled: true, headSamplingRate: 0.01 },
    },
  },
})
