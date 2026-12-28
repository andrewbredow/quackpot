import { hostname, networkInterfaces } from 'node:os'
import { cloudflare } from '@cloudflare/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/** This computer's address on the home network, like 192.168.1.20. */
function networkAddress(): string {
  const addresses = Object.values(networkInterfaces()).flatMap((list) => list ?? [])
  return addresses.find((address) => address.family === 'IPv4' && !address.internal)?.address ?? 'localhost'
}

export default defineConfig(({ command, mode }) => ({
  // The unit tests are plain TypeScript and don't need the Cloudflare plugin.
  plugins: mode === 'test' ? [] : [react(), cloudflare()],
  define: {
    // "localhost" in a QR code is useless to a phone, so the lobby swaps this in.
    __NETWORK_ADDRESS__: JSON.stringify(command === 'serve' ? networkAddress() : ''),
  },
  server: {
    // Names a home network may give this computer. Its number address always works.
    allowedHosts: [hostname(), '.local', '.lan', '.home'],
    // The test browsers are big and never change.
    watch: { ignored: ['**/.browsers/**', '**/.browser-libs/**', '**/playtest-screens/**'] },
  },
}))
