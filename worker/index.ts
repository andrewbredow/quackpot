// The front door. Everything under /api/ comes here; the app's own files are
// served by Cloudflare directly.

import { BUILD } from '../shared/build.ts'
import { addressKey } from '../shared/accessTries.ts'
import { asGame } from '../shared/games.ts'
import { listCategories } from '../shared/questions.ts'
import { hasRatings } from '../shared/ratings.ts'
import { refusalMessage } from '../shared/roomLimits.ts'
import type { AppInfo } from '../shared/types.ts'
import { checkAccessCode, closedResponse, hasAccess, isClosed } from './access.ts'
import { questions } from './questions.ts'

export { AccessTriesObject } from './AccessTriesObject.ts'
export { OpenRoomsObject } from './OpenRoomsObject.ts'
export { RoomLimitsObject } from './RoomLimitsObject.ts'
export { RoomObject } from './RoomObject.ts'

// No vowels, so a code never spells a word. No look-alikes either.
const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'
const categories = listCategories(questions)

function randomCode(): string {
  const numbers = crypto.getRandomValues(new Uint32Array(4))
  return [...numbers].map((number) => CODE_LETTERS[number % CODE_LETTERS.length]).join('')
}

async function createRoom(request: Request, ctx: ExecutionContext): Promise<Response> {
  const address = addressKey(request.headers.get('CF-Connecting-IP'))
  // Without a game it's a phone with an older version, which only knows trivia.
  const { game } = (await request.json<{ game?: unknown }>().catch(() => null)) ?? {}
  const limits = ctx.exports.RoomLimitsObject.getByName('limits')
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = randomCode()
    const { verdict, waitMs } = await limits.claim(code, address)
    if (verdict === 'codeTaken') continue
    if (verdict !== 'ok') return Response.json({ message: refusalMessage(verdict, waitMs) }, { status: 429 })
    const isNew = await ctx.exports.RoomObject.getByName(code).create(code, asGame(game))
    if (isNew) return Response.json({ code })
  }
  return Response.json({ message: 'Could not find a free room code. Please try again.' }, { status: 503 })
}

async function handleApi(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const { pathname } = new URL(request.url)
  const route = `${request.method} ${pathname}`

  if (isClosed(env)) return closedResponse()
  if (route === 'POST /api/access') return checkAccessCode(request, env, ctx)

  const isAllowed = await hasAccess(request, env)
  if (route === 'GET /api/info') {
    const info: AppInfo = { needsAccessCode: !isAllowed, categories, hasRatings: hasRatings(questions), build: BUILD }
    return Response.json(info)
  }
  if (!isAllowed) return Response.json({ message: 'Please enter the access code first.' }, { status: 401 })

  if (route === 'GET /api/rooms') return Response.json(await ctx.exports.OpenRoomsObject.getByName('list').list())
  if (route === 'POST /api/rooms') return createRoom(request, ctx)

  const socketRoute = pathname.match(/^\/api\/rooms\/([A-Z]{4})\/socket$/)
  if (socketRoute && request.headers.get('Upgrade') === 'websocket') {
    return ctx.exports.RoomObject.getByName(socketRoute[1]).fetch(request)
  }
  return Response.json({ message: 'Not found' }, { status: 404 })
}

export default {
  async fetch(request, env, ctx) {
    try {
      return await handleApi(request, env, ctx)
    } catch (error) {
      console.error(error)
      return Response.json({ message: 'Something went wrong. Please try again.' }, { status: 500 })
    }
  },
} satisfies ExportedHandler<Env>
