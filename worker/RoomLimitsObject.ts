// Counts the open rooms, listed or not, and who made how many. There is one of
// these objects. Everything is saved together, so a new room is one row.

import { DurableObject } from 'cloudflare:workers'
import { closeRooms, judgeNewRoom, type RoomCounts, type RoomVerdict } from '../shared/roomLimits.ts'

const CHECK_AGAIN_MS = 60_000

export class RoomLimitsObject extends DurableObject<Env> {
  private lastCheckedAt = 0

  /** Asks to open a room. The verdict "ok" also counts it. */
  async claim(code: string, address: string): Promise<Pick<RoomVerdict, 'verdict' | 'waitMs'>> {
    let result = judgeNewRoom(await this.load(), code, address, Date.now())
    if (result.verdict === 'tooManyOpen' && (await this.forgetClosedRooms())) {
      result = judgeNewRoom(await this.load(), code, address, Date.now())
    }
    if (result.verdict === 'ok') await this.ctx.storage.put('counts', result.counts)
    return { verdict: result.verdict, waitMs: result.waitMs }
  }

  /** A room closed. */
  async release(code: string): Promise<void> {
    const counts = await this.load()
    if (counts && code in counts.open) await this.ctx.storage.put('counts', closeRooms(counts, [code], Date.now()))
  }

  private async load(): Promise<RoomCounts | null> {
    return (await this.ctx.storage.get<RoomCounts>('counts')) ?? null
  }

  /**
   * Rooms report when they close, but that could fail once. So when we seem to
   * be full, ask the rooms themselves, at most once a minute.
   */
  private async forgetClosedRooms(): Promise<boolean> {
    const now = Date.now()
    if (now - this.lastCheckedAt < CHECK_AGAIN_MS) return false
    this.lastCheckedAt = now
    const counts = await this.load()
    // One that was claimed a moment ago may still be on its way.
    const codes = Object.entries(counts?.open ?? {}).filter(([, madeAt]) => now - madeAt >= CHECK_AGAIN_MS).map(([code]) => code)
    const areOpen = await Promise.all(codes.map((code) => this.ctx.exports.RoomObject.getByName(code).isStillOpen()))
    const closed = codes.filter((_, index) => !areOpen[index])
    if (closed.length === 0) return false
    // Load again: others may have come and gone while we asked.
    await this.ctx.storage.put('counts', closeRooms((await this.load())!, closed, now))
    return true
  }
}
