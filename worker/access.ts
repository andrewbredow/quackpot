// The access code. Typing the right code sets a cookie, which the browser then
// sends along with everything, including the room's WebSocket.
//
// Rooms are listed for everyone who gets in, and playing uses up the free
// plan. So online the game stays closed until a code is set. Only `npm run dev`
// works without one.

import { addressKey, waitMessage } from '../shared/accessTries.ts'

const COOKIE = 'quackpot_access'
const ONE_YEAR = 365 * 24 * 60 * 60
const LONGEST_CODE = 200

/**
 * Addresses that have to wait, and until when. Saves asking AccessTriesObject
 * each time. Cloudflare may forget this or run several copies of it; then
 * AccessTriesObject simply says it again.
 */
const blockedUntil = new Map<string, number>()
const MOST_REMEMBERED = 1000

function fingerprintBytes(code: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(`quackpot:${code.trim().toLowerCase()}`))
}

/** The cookie holds a fingerprint of the code rather than the code itself. */
async function fingerprint(code: string): Promise<string> {
  return [...new Uint8Array(await fingerprintBytes(code))].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Compares without stopping at the first difference: how long that takes would
 * tell a guesser how close they are. Fingerprints all have the same length.
 */
async function isSameCode(a: string, b: string): Promise<boolean> {
  return crypto.subtle.timingSafeEqual(await fingerprintBytes(a), await fingerprintBytes(b))
}

/** Online without an access code: nobody may play. */
export function isClosed(env: Env): boolean {
  return !env.ACCESS_CODE && !import.meta.env.DEV
}

export async function hasAccess(request: Request, env: Env): Promise<boolean> {
  if (!env.ACCESS_CODE) return !isClosed(env)
  const cookies = (request.headers.get('Cookie') ?? '').split(/;\s*/)
  const cookie = cookies.find((candidate) => candidate.startsWith(`${COOKIE}=`))
  // Comparing the fingerprints' fingerprints makes the lengths equal again.
  return cookie !== undefined && isSameCode(cookie.slice(COOKIE.length + 1), await fingerprint(env.ACCESS_CODE))
}

export async function checkAccessCode(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (!env.ACCESS_CODE) return Response.json({ ok: true })

  const address = addressKey(request.headers.get('CF-Connecting-IP'))
  const stillBlockedMs = (blockedUntil.get(address) ?? 0) - Date.now()
  if (stillBlockedMs > 0) return waitResponse(stillBlockedMs)

  const { code } = await request.json<{ code?: unknown }>().catch(() => ({ code: null }))
  const isRight = typeof code === 'string' && code.length <= LONGEST_CODE && (await isSameCode(code, env.ACCESS_CODE))

  const waitMs = await ctx.exports.AccessTriesObject.getByName(address).judge(isRight)
  if (waitMs > 0) {
    if (blockedUntil.size >= MOST_REMEMBERED) blockedUntil.clear()
    blockedUntil.set(address, Date.now() + waitMs)
    return waitResponse(waitMs)
  }
  if (!isRight) return Response.json({ message: 'That code is not right.' }, { status: 403 })

  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
  const cookie = `${COOKIE}=${await fingerprint(env.ACCESS_CODE)}; Path=/; Max-Age=${ONE_YEAR}; HttpOnly; SameSite=Lax${secure}`
  return Response.json({ ok: true }, { headers: { 'Set-Cookie': cookie } })
}

function waitResponse(waitMs: number): Response {
  const headers = { 'Retry-After': String(Math.ceil(waitMs / 1000)) }
  return Response.json({ message: waitMessage(waitMs) }, { status: 429, headers })
}

export function closedResponse(): Response {
  const message = 'Quackpot is not open yet. Whoever runs it needs to set an access code first.'
  return Response.json({ message }, { status: 503 })
}
