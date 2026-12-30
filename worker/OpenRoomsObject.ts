// The list of open rooms on the home screen. There is one of these objects;
// rooms tell it when they open, change or empty out.

import { DurableObject } from 'cloudflare:workers'
import { LIST_REFRESH_MS } from '../shared/config.ts'
import { asGame } from '../shared/games.ts'
import type { OpenRoom } from '../shared/types.ts'

type Entry = OpenRoom & { updatedAt: number }

export class OpenRoomsObject extends DurableObject<Env> {
  async put(room: OpenRoom): Promise<void> {
    await this.ctx.storage.put<Entry>(room.code, { ...room, updatedAt: Date.now() })
  }

  async remove(code: string): Promise<void> {
    await this.ctx.storage.delete(code)
  }

  async list(): Promise<OpenRoom[]> {
    const entries = [...(await this.ctx.storage.list<Entry>()).values()]
    const isFresh = (entry: Entry) => Date.now() - entry.updatedAt < 2 * LIST_REFRESH_MS

    // A room normally removes itself. One that went quiet was cut off, by a
    // server restart for example. Drop it, and wake it so it can clean up too.
    const silent = entries.filter((entry) => !isFresh(entry)).map((entry) => entry.code)
    if (silent.length > 0) await this.ctx.storage.delete(silent)
    for (const code of silent) this.ctx.waitUntil(this.ctx.exports.RoomObject.getByName(code).checkPresence())

    return entries
      .filter(isFresh)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 20)
      .map(({ code, game, hostName, playerCount, isPlaying }) => ({ code, game: asGame(game), hostName, playerCount, isPlaying }))
  }
}
