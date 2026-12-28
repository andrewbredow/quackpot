// The optional access code. Typing the right code sets a cookie, which the
// browser then sends along with everything, including the room's WebSocket.


const COOKIE = 'quackpot_access'
const ONE_YEAR = 365 * 24 * 60 * 60

/** The cookie holds a fingerprint of the code rather than the code itself. */
async function fingerprint(code: string): Promise<string> {
  const bytes = new TextEncoder().encode(`quackpot:${code.trim().toLowerCase()}`)
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function hasAccess(request: Request, env: Env): Promise<boolean> {
  if (!env.ACCESS_CODE) return true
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
