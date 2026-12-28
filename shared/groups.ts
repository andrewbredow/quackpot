// Small categories of Open Trivia DB, played as one. The groups are in
// data/category-groups.json, so that data/questions.json keeps the original
// names. A category that is in no group stays as it is.

import { FAMILY, MIXED } from './config.ts'
import type { Question } from './types.ts'

/** The name players see, and the original categories in it. */
export type Groups = Record<string, string[]>

export function groupCategories(questions: Question[], groups: Groups): Question[] {
  const groupOf = new Map(Object.entries(groups).flatMap(([name, members]) => members.map((member) => [member, name] as const)))
  return questions.map((question) => {
    const group = groupOf.get(question.category)
    return group ? { ...question, category: group, originalCategory: question.category } : question
  })
}

/** The name in Open Trivia DB. The mixes go by these. */
export function originalCategoryOf(question: Question): string {
  return question.originalCategory ?? question.category
}

/**
 * The category as it is called now, also for an old name that a room or phone
 * still has. Null if there is no such category.
 */
export function currentCategory(questions: Question[], category: unknown): string | null {
  if (typeof category !== 'string') return null
  if (category === MIXED || category === FAMILY) return category
  const question = questions.find((candidate) => candidate.category === category) ?? questions.find((candidate) => candidate.originalCategory === category)
  return question?.category ?? null
}

/**
 * `mistakes` have to be repaired, `notes` are only good to know, and `good` are
 * the groups without mistakes, the only ones the game uses.
 */
export function checkGroups(questions: Question[], groups: unknown): { mistakes: string[]; notes: string[]; good: Groups } {
  const mistakes: string[] = []
  const notes: string[] = []
  const good: Groups = {}
  if (typeof groups !== 'object' || groups === null || Array.isArray(groups)) {
    return { mistakes: ['The file must look like { "Arts & Books": ["Art", "Books"] }'], notes, good }
  }
  const existing = new Set(questions.map((question) => question.category))
  const used = new Set<unknown>()
  for (const [name, members] of Object.entries(groups as Record<string, unknown>)) {
    const problems: string[] = []
    if (!name.trim() || name === MIXED || name === FAMILY) problems.push('needs another name')
    if (!Array.isArray(members) || members.length === 0 || !members.every((member) => typeof member === 'string')) {
      problems.push('needs a list of categories, like ["Art", "Books"]')
    } else {
      if (existing.has(name) && !members.includes(name)) problems.push('has the name of a category that is not in it')
      for (const member of members) {
        if (used.has(member)) problems.push(`has "${member}", which is already in a group`)
        used.add(member)
        if (!existing.has(member)) notes.push(`"${name}" has "${member}", which is not a category (any more)`)
      }
    }
    if (problems.length === 0) good[name] = members as string[]
    else mistakes.push(...problems.map((problem) => `"${name}" ${problem}`))
  }
  return { mistakes, notes, good }
}
