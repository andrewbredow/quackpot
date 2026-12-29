// How the game runs on Cloudflare. `npm run dev` uses this too, with a local
// copy of everything, so no Cloudflare account is needed to play at home.

import { bindings, defineConfig, exports } from 'cf/config'
import * as entrypoint from './worker/index.ts' with { type: 'cf-worker' }

export default defineConfig({
  worker: {
    name: 'quackpot',
    entrypoint,
    compatibilityDate: '2026-12-01',
    domains: ['quackpot.fun'],
    assets: {
      // Unknown addresses like /join/DUCK get the app itself.
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*'],
    },
    env: {
      // Without this the online game stays closed, see "Access code" in the README.
      ACCESS_CODE: bindings.secret(),
    },
    exports: {
      // SQLite storage is the kind that Cloudflare's free plan allows.
      RoomObject: exports.durableObject({ storage: 'sqlite' }),
      OpenRoomsObject: exports.durableObject({ storage: 'sqlite' }),
      RoomLimitsObject: exports.durableObject({ storage: 'sqlite' }),
      AccessTriesObject: exports.durableObject({ storage: 'sqlite' }),
    },
  },
})
