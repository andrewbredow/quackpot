// Starts a separate copy of the game for tests, with its own port and storage.
// Test rooms never mix with the rooms in `npm run dev`.

import { spawn } from 'node:child_process'
import { rmSync } from 'node:fs'
import { networkInterfaces } from 'node:os'

const root = new URL('..', import.meta.url).pathname
const PORT = 5299

export type TestServer = { address: string; restart: () => Promise<void>; stop: () => void }

/** Uses the server at the given address, or starts one. */
export async function getTestServer(address?: string, ratingsFile?: string): Promise<TestServer> {
  const notOurs = async () => {
    throw new Error('Only a server started by the test can be restarted')
  }
  if (address) return { address, restart: notOurs, stop: () => {} }

  rmSync(`${root}.cloudflare/test-state`, { recursive: true, force: true })
  let server = await start(ratingsFile)
  process.on('exit', () => server.kill('SIGKILL'))
  return {
    // The network address, because browsers switch some features off there
    // that do work on localhost. Real phones have to do without them too.
    address: `http://${networkAddress()}:${PORT}`,
    restart: async () => {
      server.kill('SIGKILL') // no goodbyes, like a crash
      await new Promise((resolve) => server.once('exit', resolve))
      server = await start(ratingsFile)
    },
    stop: () => server.kill('SIGKILL'),
  }
}

async function start(ratingsFile?: string) {
  const server = spawn(process.execPath, [`${root}node_modules/vite/bin/vite.js`, 'dev', '--host'], {
    cwd: root,
    env: { ...process.env, QUACKPOT_TEST_SERVER: 'yes', QUACKPOT_TEST_BUILD: 'testing', ...(ratingsFile && { QUACKPOT_TEST_RATINGS: ratingsFile }) },
    stdio: 'ignore',
  })
  for (let attempt = 0; attempt < 150; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 200))
    if (server.exitCode !== null) throw new Error(`The test server did not start. Is port ${PORT} in use?`)
    const isUp = await fetch(`http://localhost:${PORT}/api/info`).then((response) => response.ok, () => false)
    if (isUp) return server
  }
  throw new Error('The test server took too long to start')
}

function networkAddress(): string {
  const addresses = Object.values(networkInterfaces()).flatMap((list) => list ?? [])
  return addresses.find((address) => address.family === 'IPv4' && !address.internal)?.address ?? 'localhost'
}
