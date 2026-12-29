import { execFileSync } from 'node:child_process'
import { hostname, networkInterfaces } from 'node:os'
import { cloudflare } from '@cloudflare/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

/** This computer's address on the home network, like 192.168.1.20. */
function networkAddress(): string {
  const addresses = Object.values(networkInterfaces()).flatMap((list) => list ?? [])
  return addresses.find((address) => address.family === 'IPv4' && !address.internal)?.address ?? 'localhost'
}

/** The start of the commit's hash. Cloudflare says which commit it builds; elsewhere git knows. */
function buildName(command: string): string {
  if (process.env.QUACKPOT_TEST_BUILD) return process.env.QUACKPOT_TEST_BUILD // to test the automatic refresh
  if (command === 'serve') return 'dev'
  const fromCloudflare = process.env.WORKERS_CI_COMMIT_SHA
  if (fromCloudflare) return fromCloudflare.slice(0, 7)
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).slice(0, 7)
  } catch {
    return 'dev' // a copy without git
  }
}

// Test games run on their own server with their own storage, so they never
// show up in the rooms you play in. See scripts/test-server.ts.
const isTestServer = process.env.QUACKPOT_TEST_SERVER === 'yes'

export default defineConfig(({ command, mode }) => ({
  // The unit tests are plain TypeScript and don't need the Cloudflare plugin.
  plugins: mode === 'test' ? [] : [react(), cloudflare(isTestServer ? { persistState: { path: '.cloudflare/test-state' } } : {})],
  define: {
    __BUILD__: JSON.stringify(buildName(command)),
    // "localhost" in a QR code is useless to a phone, so the lobby swaps this in.
    __NETWORK_ADDRESS__: JSON.stringify(command === 'serve' ? networkAddress() : ''),
  },
  resolve: {
    // The playtest brings its own difficulty ratings, made up.
    alias: isTestServer && process.env.QUACKPOT_TEST_RATINGS ? [{ find: /^.*\/difficulty-ratings\.json$/, replacement: process.env.QUACKPOT_TEST_RATINGS }] : [],
  },
  cacheDir: isTestServer ? 'node_modules/.vite-test' : undefined,
  // Some tests pick thousands of questions, which takes a while on a busy computer.
  test: { testTimeout: 30_000 },
  server: {
    ...(isTestServer && { port: 5299, strictPort: true, hmr: false }),
    // Names a home network may give this computer. Its number address always works.
    allowedHosts: [hostname(), '.local', '.lan', '.home'],
    // The test browsers are big and never change.
    watch: { ignored: ['**/.browsers/**', '**/.browser-libs/**', '**/playtest-screens/**'] },
  },
}))
