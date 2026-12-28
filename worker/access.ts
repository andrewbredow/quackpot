// The access code. Typing the right code sets a cookie, which the browser then
// sends along with everything, including the room's WebSocket.
//
// Rooms are listed for everyone who gets in, and playing uses up the free
// plan. So online the game stays closed until a code is set. Only `npm run dev`
// works without one.


const COOKIE = 'quackpot_access'
const ONE_YEAR = 365 * 24 * 60 * 60

/** The cookie holds a fingerprint of the code rather than the code itself. */
async function fingerprint(code: string): Promise<string> {
  const bytes = new TextEncoder().encode(`quackpot:${code.trim().toLowerCase()}`)
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Online without an access code: nobody may play. */
export function isClosed(env: Env): boolean {
  return !env.ACCESS_CODE && !import.meta.env.DEV
}

export async function hasAccess(request: Request, env: Env): Promise<boolean> {
  if (!env.ACCESS_CODE) return !isClosed(env)
  const cookies = request.headers.get('Cookie') ?? ''
  return cookies.split(/;\s*/).includes(`${COOKIE}=${await fingerprint(env.ACCESS_CODE)}`)
}

export async function checkAccessCode(request: Request, env: Env): Promise<Response> {
  const { code } = await request.json<{ code?: unknown }>()
  const isRight = !env.ACCESS_CODE || (await fingerprint(String(code))) === (await fingerprint(env.ACCESS_CODE))
  if (!isRight) return Response.json({ message: 'That code is not right.' }, { status: 403 })

  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
  const cookie = `${COOKIE}=${await fingerprint(String(code))}; Path=/; Max-Age=${ONE_YEAR}; HttpOnly; SameSite=Lax${secure}`
  return Response.json({ ok: true }, { headers: { 'Set-Cookie': cookie } })
}

export function closedResponse(): Response {
  const message = 'Quackpot is not open yet. Whoever runs it needs to set an access code first.'
  return Response.json({ message }, { status: 503 })
}
