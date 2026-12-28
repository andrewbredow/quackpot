// The list of public rooms on the home screen. There is one of these objects;
// rooms tell it when they open, change or empty out.

import { DurableObject } from 'cloudflare:workers'
import type { OpenRoom } from '../shared/types.ts'

type Entry = OpenRoom & { updatedAt: number }

// Rooms remove themselves. This only catches one that never got to.
const FORGET_AFTER_MS = 6 * 60 * 60_000

export class OpenRoomsObject extends DurableObject<Env> {
  async put(room: OpenRoom): Promise<void> {
    await this.ctx.storage.put<Entry>(room.code, { ...room, updatedAt: Date.now() })
  }

  async remove(code: string): Promise<void> {
    await this.ctx.storage.delete(code)
  }

  async list(): Promise<OpenRoom[]> {
    const entries = [...(await this.ctx.storage.list<Entry>()).values()]
    const oldest = Date.now() - FORGET_AFTER_MS
    const forgotten = entries.filter((entry) => entry.updatedAt < oldest).map((entry) => entry.code)
    if (forgotten.length > 0) await this.ctx.storage.delete(forgotten)

    return entries
      .filter((entry) => entry.updatedAt >= oldest)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 20)
      .map(({ code, hostName, playerCount, isPlaying }) => ({ code, hostName, playerCount, isPlaying }))
  }
}
