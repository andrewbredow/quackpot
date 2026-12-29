// Counts wrong access codes. There is one of these objects for every address
// that types a code. It forgets everything after ten minutes.

import { DurableObject } from 'cloudflare:workers'
import { judgeTry, type Tries } from '../shared/accessTries.ts'
import { TRIES_WINDOW_MS } from '../shared/config.ts'

export class AccessTriesObject extends DurableObject<Env> {
  /**
   * Takes the outcome of a try and says whether it may count. Everything goes
   * through this one call, so sending many tries at once doesn't get around it.
   * Returns how long to wait, or 0.
   */
  async judge(isRight: boolean): Promise<number> {
    const saved = (await this.ctx.storage.get<Tries>('tries')) ?? null
    const { isAllowed, tries, hasChanged, waitMs } = judgeTry(saved, isRight, Date.now())
    if (hasChanged && tries) {
      await this.ctx.storage.put('tries', tries)
      if (tries.wrong === 1) await this.ctx.storage.setAlarm(tries.startedAt + TRIES_WINDOW_MS)
    }
    return isAllowed ? 0 : waitMs
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll()
  }
}
