// All jokes come from data/humor.json. This file gives them types, and finds
// mistakes in the file (npm run humor, and before every build).

import data from '../data/humor.json' with { type: 'json' }

export const AWARD_IDS = [
  'topDuck', 'deadDuck', 'uglyDuckling', 'luckyDuck', 'sittingDuck', 'oddDuck', 'totalQuack', 'lameDuck', 'ducksInARow',
  'chicken', 'spellQuack', 'insideJob', 'decoy', 'friendOfTheHost', 'financialAdviser', 'gooseEgg', 'silverDuck', 'participationDuck',
] as const
export type AwardId = (typeof AWARD_IDS)[number]

export const HECKLE_GROUPS = [
  'wrongTyped', 'wrong', 'wrongWithTopWager', 'rightWithLowestWager', 'rightWithZeroBet', 'onlyOneMissedIt', 'everybodyMissedIt', 'ranOutOfTime',
  'hostSkipped', 'waitingInLobby',
] as const
export type HeckleGroup = (typeof HECKLE_GROUPS)[number]

/** What the answers so far have in common. */
export const REMARK_SITUATIONS = ['severalAgree', 'everyoneDiffers', 'oneStandsAlone'] as const
export type RemarkSituation = (typeof REMARK_SITUATIONS)[number]

export type HeckleLine = { emoji: string; text: string }
export type StreakBadge = { streak: number; emoji: string; name: string }
export type AwardText = { id: AwardId; emoji: string; name: string; tagline: string; rule: string }

export type HelperTexts = {
  peek: { emoji: string; name: string; ask: string; note: string; waiting: string; plain: string; lines: HeckleLine[] }
  crumbs: { emoji: string; name: string; askFreeform: string; askChoice: string; button: string; start: string; lastNameStart: string; oneCharacter: string; plain: string; lines: HeckleLine[] }
  copied: { plain: string; lines: HeckleLine[] } // for the player whose answer was looked at
}

export type Humor = {
  helpers: HelperTexts
  finalIntro: { answer: string; plain: string } // what the last question is about
  heckleSettings: { onByDefault: boolean; showAboutOneIn: number }
  streakBadges: { right: StreakBadge[]; wrong: StreakBadge[] }
  awards: AwardText[]
  calculating: HeckleLine[] // always shown, also with heckles off
  answerRemarks: Record<RemarkSituation, HeckleLine[]>
  heckles: Record<HeckleGroup, HeckleLine[]>
}

export const humor = data as unknown as Humor

export const LONGEST_LINE = 60 // heckles and taglines
export const LONGEST_INTRO = 30 // one line next to step 3
export const LONGEST_NAME = 28 // badges and awards
/** What the game fills in, and where. */
const PLACEHOLDERS: Record<string, string> = { '{lead}': 'awards, lameDuck', '{wager}': 'heckles, wrongWithTopWager', '{count}': 'answerRemarks, severalAgree', '{name}': 'helpers, copied' }
const LONGEST_EMOJI = 12 // some emoji are made of several characters

/** Lists everything that's wrong with a joke file, naming each bad entry. */
export function findHumorMistakes(file: unknown): string[] {
  const mistakes: string[] = []
  const { helpers, finalIntro, heckleSettings, streakBadges, awards, calculating, answerRemarks, heckles } = (file ?? {}) as Partial<Record<string, any>>

  const checkText = (where: string, field: string, value: unknown, longest: number) => {
    if (typeof value !== 'string' || !value.trim()) return void mistakes.push(`${where}: "${field}" is missing or empty`)
    if (value.length > longest) mistakes.push(`${where}: "${value}" is ${value.length} characters, ${longest} is the most that fits`)
    for (const placeholder of value.match(/\{.*?\}/g) ?? []) {
      const place = PLACEHOLDERS[placeholder]
      if (!place) mistakes.push(`${where}: the game doesn't know ${placeholder}, only ${Object.keys(PLACEHOLDERS).join(' and ')}`)
      else if (!where.startsWith(place)) mistakes.push(`${where}: ${placeholder} is only filled in under "${place}"`)
    }
  }
  const checkEmoji = (where: string, value: unknown) => checkText(where, 'emoji', value, LONGEST_EMOJI)
  const checkList = (where: string, list: unknown): any[] => {
    if (Array.isArray(list) && list.length > 0) return list
    mistakes.push(`${where}: needs a list with at least one entry`)
    return []
  }

  if (typeof heckleSettings?.onByDefault !== 'boolean') mistakes.push('heckleSettings: "onByDefault" must be true or false')
  if (!Number.isInteger(heckleSettings?.showAboutOneIn) || heckleSettings.showAboutOneIn < 1) {
    mistakes.push('heckleSettings: "showAboutOneIn" must be a whole number from 1')
  }

  for (const kind of ['right', 'wrong']) {
    const seen = new Set<number>()
    checkList(`streakBadges, ${kind}`, streakBadges?.[kind]).forEach((badge, index) => {
      const where = `streakBadges, ${kind}, number ${index + 1}`
      checkEmoji(where, badge?.emoji)
      checkText(where, 'name', badge?.name, LONGEST_NAME)
      if (!Number.isInteger(badge?.streak) || badge.streak < 2) mistakes.push(`${where}: "streak" must be a whole number from 2`)
      if (seen.has(badge?.streak)) mistakes.push(`${where}: there is already a badge for a streak of ${badge.streak}`)
      seen.add(badge?.streak)
    })
  }

  const awardIds: unknown[] = checkList('awards', awards).map((award) => award?.id)
  for (const id of AWARD_IDS) {
    const count = awardIds.filter((other) => other === id).length
    if (count !== 1) mistakes.push(`awards: ${count === 0 ? `"${id}" is missing` : `"${id}" is there ${count} times`}`)
  }
  for (const award of Array.isArray(awards) ? awards : []) {
    const where = `awards, ${award?.id}`
    if (!AWARD_IDS.includes(award?.id)) mistakes.push(`${where}: the game has no award with this id`)
    checkEmoji(where, award?.emoji)
    checkText(where, 'name', award?.name, LONGEST_NAME)
    checkText(where, 'tagline', award?.tagline, LONGEST_LINE)
  }

  const checkLines = (where: string, list: unknown) => {
    checkList(where, list).forEach((line, index) => {
      checkEmoji(`${where}, number ${index + 1}`, line?.emoji)
      checkText(`${where}, number ${index + 1}`, 'text', line?.text, LONGEST_LINE)
    })
  }
  for (const helper of ['peek', 'crumbs'] as const) {
    checkEmoji(`helpers, ${helper}`, helpers?.[helper]?.emoji)
    checkText(`helpers, ${helper}`, 'name', helpers?.[helper]?.name, LONGEST_NAME)
    const others = helper === 'peek' ? ['ask', 'note', 'waiting', 'plain'] : ['askFreeform', 'askChoice', 'button', 'start', 'lastNameStart', 'oneCharacter', 'plain']
    for (const field of others) checkText(`helpers, ${helper}`, field, helpers?.[helper]?.[field], LONGEST_LINE)
    checkLines(`helpers, ${helper}`, helpers?.[helper]?.lines)
  }
  for (const field of ['answer', 'plain']) checkText('finalIntro', field, finalIntro?.[field], LONGEST_INTRO)
  checkText('helpers, copied', 'plain', helpers?.copied?.plain, LONGEST_LINE)
  checkLines('helpers, copied', helpers?.copied?.lines)
  for (const { text } of [{ text: helpers?.copied?.plain }, ...(helpers?.copied?.lines ?? [])]) {
    if (typeof text === 'string' && !text.includes('{name}')) mistakes.push(`helpers, copied: "${text}" doesn't say who it was; use {name}`)
  }
  checkLines('calculating', calculating)
  for (const situation of REMARK_SITUATIONS) checkLines(`answerRemarks, ${situation}`, answerRemarks?.[situation])
  for (const group of HECKLE_GROUPS) checkLines(`heckles, ${group}`, heckles?.[group])
  for (const group of Object.keys(heckles ?? {})) {
    if (!HECKLE_GROUPS.includes(group as HeckleGroup)) mistakes.push(`heckles, ${group}: the game never uses this group`)
  }
  return mistakes
}
