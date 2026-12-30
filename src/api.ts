// The few plain web requests. Everything during a game goes over the
// WebSocket instead, see useRoom.ts.

import type { GameId } from '../shared/games.ts'
import type { AppInfo, OpenRoom } from '../shared/types.ts'

async function request<T>(path: string, body?: object): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, body && { method: 'POST', body: JSON.stringify(body) })
  } catch {
    throw new Error('Can’t reach the game. Check your internet connection.')
  }
  const result = await response.json()
  if (!response.ok) throw new Error(result.message)
  return result
}

export const getInfo = () => request<AppInfo>('/api/info')
export const getOpenRooms = () => request<OpenRoom[]>('/api/rooms')
export const createRoom = (game: GameId) => request<{ code: string }>('/api/rooms', { game })
export const sendAccessCode = (code: string) => request<{ ok: true }>('/api/access', { code })
