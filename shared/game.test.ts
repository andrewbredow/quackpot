import { beforeEach, describe, expect, test } from 'vitest'
import * as config from './config.ts'
import { DUCKS } from './ducks.ts'
import { checkClock, createRoom, currentScore, handleAction, join, setConnected, wagersLeft, type Tools } from './game.ts'
import type { Action, Difficulty, Player, Question, Room } from './types.ts'
import { viewFor } from './view.ts'

// Four categories with plenty of questions. Every right answer is "Right 12"
// or so; the number makes sure no other question's answer is accepted.
const questions: Question[] = Array.from({ length: 240 }, (_, index) => ({
  kind: index % 8 === 0 ? 'truefalse' : 'choice',
  difficulty: (['easy', 'medium', 'hard'] as Difficulty[])[index % 3],
  category: ['Animals', 'Geography', 'History', 'Music'][Math.floor(index / 60)],
  text: `Question ${index}`,
  answer: index % 8 === 0 ? 'True' : `Right ${index}`,
  wrong: index % 8 === 0 ? ['False'] : [`Wrong ${index}a`, `Wrong ${index}b`, `Wrong ${index}c`],
}))

let time: number
let tools: Tools
let room: Room
let ann: Player
let bob: Player
let cat: Player

beforeEach(() => {
  time = 1_000_000
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  tools = { questions, now: () => time, random }
  room = createRoom('DUCK', tools)
  ann = join(room, 'token-ann', 'Ann', false, tools)
  bob = join(room, 'token-bob', 'Bob', false, tools)
  cat = join(room, 'token-cat', 'Cat', false, tools)
})

const act = (player: Player, action: Action) => handleAction(room, player.id, action, tools)
const rightAnswer = () => room.round!.question.answer
const answer = (player: Player, isRight: boolean, wager: number | null) =>
  act(player, { type: 'answer', answer: isRight ? rightAnswer() : room.round!.options ? 'False' : 'Nonsense', wager })
const score = (player: Player) => currentScore(room, player.id)
function timeOut() {
  time = room.deadline! + config.GRACE_MS
  checkClock(room, tools)
}
function playToVote() {
  act(ann, { type: 'start' })
  for (let wager = 1; wager <= 10; wager++) {
    answer(ann, true, wager)
    answer(bob, false, wager)
    answer(cat, wager <= 4, wager) // 1 + 2 + 3 + 4 = 10 points
    act(ann, { type: 'next' })
  }
}

describe('joining', () => {
  test('the first player is the host', () => expect(room.hostId).toBe(ann.id))

  test('20 players fit, each with their own duck, and the 21st does not', () => {
    for (let i = 4; i <= 20; i++) join(room, `token-${i}`, `P${i}`, false, tools)
    expect(new Set(room.players.map((player) => player.duck)).size).toBe(20)
    expect(new Set(DUCKS.map((duck) => duck.body + duck.accessory)).size).toBe(20)
    expect(() => join(room, 'token-21', 'Late', false, tools)).toThrow('full')
  })

  test('a full lobby makes room by dropping someone who left', () => {
    for (let i = 4; i <= 20; i++) join(room, `token-${i}`, `P${i}`, false, tools)
    setConnected(room, bob.id, false, tools)
    join(room, 'token-21', 'Late', false, tools)
    expect(room.players).toHaveLength(20)
    expect(room.players).not.toContain(bob)
  })

  test('two people with the same name can be told apart', () => {
    expect(join(room, 'token-x', 'ann', false, tools).name).toBe('ann 2')
  })
})

describe('the ten questions', () => {
  test('right adds the wager, wrong adds nothing', () => {
    act(ann, { type: 'start' })
    answer(ann, true, 8)
    answer(bob, false, 9)
    expect(room.phase).toBe('question') // still waiting for Cat
    answer(cat, true, 3)
    expect(room.phase).toBe('reveal')
    expect([score(ann), score(bob), score(cat)]).toEqual([8, 0, 3])
  })

  test('each wager works once', () => {
    act(ann, { type: 'start' })
    for (const player of [ann, bob, cat]) answer(player, true, 10)
    act(ann, { type: 'next' })
    expect(wagersLeft(room, ann.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
    for (const player of [ann, bob, cat]) answer(player, true, 10) // 10 is gone: the lowest is used
    expect(score(ann)).toBe(11)
  })

  test('no answer uses up the lowest wager', () => {
    act(ann, { type: 'start' })
    answer(ann, true, 5)
    timeOut()
    expect(room.phase).toBe('reveal')
    expect(wagersLeft(room, bob.id)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10])
  })

  test('only the first answer counts', () => {
    act(ann, { type: 'start' })
    answer(ann, false, 5)
    answer(ann, true, 6)
    timeOut()
    expect(score(ann)).toBe(0)
  })

  test('answers still arrive during the grace period', () => {
    act(ann, { type: 'start' })
    time = room.deadline! + 500
    checkClock(room, tools)
    expect(room.phase).toBe('question')
    answer(ann, true, 4)
    timeOut()
    expect(score(ann)).toBe(4)
  })

  test('true/false can be turned off', () => {
    act(ann, { type: 'settings', settings: { trueFalse: false } })
    act(ann, { type: 'start' })
    for (let i = 0; i < 10; i++) {
      expect(room.round!.question.kind).toBe('choice')
      timeOut()
      act(ann, { type: 'next' })
    }
  })

  test('multiple choice shows four shuffled buttons, true/false always two', () => {
    act(ann, { type: 'settings', settings: { mode: 'choice' } })
    expect(room.settings.answerSeconds).toBe(config.DEFAULT_CHOICE_SECONDS)
    const positions = new Set<number>()
    for (let i = 0; i < 30; i++) {
      act(ann, { type: 'start' })
      const { options, question } = room.round!
      if (question.kind === 'truefalse') expect(options).toEqual(['True', 'False'])
      else {
        expect([...options!].sort()).toEqual([question.answer, ...question.wrong].sort())
        positions.add(options!.indexOf(question.answer))
      }
      room.phase = 'lobby'
    }
    expect(positions.size).toBe(4)
  })
})

describe('the host', () => {
  test('only the host can run the game', () => {
    expect(() => act(bob, { type: 'start' })).toThrow('Only the host')
    act(ann, { type: 'start' })
    timeOut()
    for (const action of [{ type: 'next' }, { type: 'skip' }, { type: 'correct', playerId: bob.id, correct: true }] as Action[]) {
      expect(() => act(bob, action)).toThrow('Only the host')
    }
  })

  test('can change a result, both ways', () => {
    act(ann, { type: 'start' })
    answer(ann, true, 8)
    answer(bob, false, 9)
    answer(cat, true, 3)
    act(ann, { type: 'correct', playerId: bob.id, correct: true })
    act(ann, { type: 'correct', playerId: cat.id, correct: false })
    expect([score(ann), score(bob), score(cat)]).toEqual([8, 9, 0])
  })

  test('can skip a question, and everyone gets their wager back', () => {
    act(ann, { type: 'start' })
    const first = room.round!.questionId
    for (const player of [ann, bob, cat]) answer(player, true, 10)
    act(ann, { type: 'skip' })
    expect(room.phase).toBe('question')
    expect(room.round!.number).toBe(1)
    expect(room.round!.questionId).not.toBe(first)
    expect(score(ann)).toBe(0)
    expect(wagersLeft(room, ann.id)).toEqual(config.WAGERS)
  })

  test('is replaced after being gone for a minute, but not sooner', () => {
    setConnected(room, ann.id, false, tools)
    time += 59_000
    checkClock(room, tools)
    expect(room.hostId).toBe(ann.id)
    time += 1_000
    checkClock(room, tools)
    expect(room.hostId).toBe(bob.id)
    join(room, 'token-ann', 'Ann', false, tools)
    expect(room.hostId).toBe(bob.id)
  })

  test('is replaced at once when they leave', () => {
    act(ann, { type: 'leave' })
    expect(room.hostId).toBe(bob.id)
  })
})

describe('a new host can carry on', () => {
  // Bob takes over at different moments, and gets the game to the awards.
  const everyoneAnswers = () => {
    for (const player of room.players) if (room.phase === 'question') answer(player, true, null)
  }
  function playOnAsBob() {
    for (let step = 0; step < 40 && room.phase !== 'awards'; step++) {
      if (room.phase === 'lobby') act(bob, { type: 'start' })
      else if (room.phase === 'question') everyoneAnswers()
      else if (room.phase === 'reveal') act(bob, { type: 'next' })
      else timeOut()
    }
  }
  const moments: Record<string, () => void> = {
    lobby: () => {},
    question: () => act(ann, { type: 'start' }),
    reveal: () => {
      act(ann, { type: 'start' })
      everyoneAnswers()
    },
    vote: playToVote,
    finalWager: () => {
      playToVote()
      timeOut()
    },
    awards: () => {
      playToVote()
      timeOut()
      timeOut()
      timeOut()
      act(ann, { type: 'next' })
    },
  }

  for (const [phase, getThere] of Object.entries(moments)) {
    test(`when the host leaves during: ${phase}`, () => {
      getThere()
      expect(room.phase).toBe(phase)
      act(ann, { type: 'leave' })
      expect(room.hostId).toBe(bob.id)
      expect(room.phase).toBe(phase)
      if (phase === 'awards') act(bob, { type: 'start' })
      playOnAsBob()
      expect(room.phase).toBe('awards')
      expect(room.awards.flatMap((award) => award.playerIds)).not.toContain(ann.id)
    })

    test(`when the host drops out for a minute during: ${phase}`, () => {
      getThere()
      setConnected(room, ann.id, false, tools)
      time += config.HOST_GONE_MS
      checkClock(room, tools)
      expect(room.hostId).toBe(bob.id)
      if (room.phase === 'awards') act(bob, { type: 'start' })
      playOnAsBob()
      expect(room.phase).toBe('awards')
    })
  }

  test('if everyone else is away, whoever returns first takes over', () => {
    setConnected(room, bob.id, false, tools)
    setConnected(room, cat.id, false, tools)
    act(ann, { type: 'leave' })
    time += config.HOST_GONE_MS
    join(room, 'token-cat', 'Cat', false, tools)
    checkClock(room, tools)
    expect(room.hostId).toBe(cat.id)
  })
})

describe('the family mix', () => {
  const pick = (category: string) => act(ann, { type: 'settings', settings: { category } })
  const setDifficulty = (difficulty: Difficulty) => act(ann, { type: 'settings', settings: { difficulty } })

  test('starts on easy, and leaving it puts the old difficulty back', () => {
    setDifficulty('hard')
    pick(config.FAMILY)
    expect(room.settings.difficulty).toBe('easy')
    pick('Music')
    expect(room.settings).toMatchObject({ category: 'Music', difficulty: 'hard' })
  })

  test('a difficulty picked by hand stays', () => {
    pick(config.FAMILY)
    setDifficulty('medium')
    pick(config.FAMILY) // again: changes nothing
    expect(room.settings.difficulty).toBe('medium')
    pick('Music')
    expect(room.settings.difficulty).toBe('medium')
  })

  test('works the same for a winner who picks it', () => {
    playToVote()
    timeOut()
    timeOut()
    timeOut()
    act(ann, { type: 'next' })
    act(ann, { type: 'pickCategory', category: config.FAMILY })
    expect(room.settings).toMatchObject({ category: config.FAMILY, difficulty: 'easy' })
    act(ann, { type: 'pickCategory', category: 'Music' })
    expect(room.settings).toMatchObject({ category: 'Music', difficulty: 'mixed' })
  })
})

test('new rooms are listed, and the host can turn that off', () => {
  expect(room.settings.isPublic).toBe(true)
  act(ann, { type: 'settings', settings: { isPublic: false } })
  expect(room.settings.isPublic).toBe(false)
})

describe('coming and going', () => {
  test('a disconnected player does not hold up the question', () => {
    act(ann, { type: 'start' })
    answer(ann, true, 5)
    answer(bob, true, 5)
    setConnected(room, cat.id, false, tools)
    expect(room.phase).toBe('reveal')
  })

  test('a returning phone gets its score, duck and wagers back', () => {
    act(ann, { type: 'start' })
    for (const player of [ann, bob, cat]) answer(player, true, 7)
    setConnected(room, bob.id, false, tools)
    act(ann, { type: 'next' })
    expect(join(room, 'token-bob', 'Bob', false, tools)).toBe(bob)
    expect(score(bob)).toBe(7)
    expect(wagersLeft(room, bob.id)).not.toContain(7)
  })

  test('a late joiner starts at zero and can play', () => {
    act(ann, { type: 'start' })
    for (const player of [ann, bob, cat]) answer(player, true, 7)
    act(ann, { type: 'next' })
    const dan = join(room, 'token-dan', 'Dan', false, tools)
    expect(score(dan)).toBe(0)
    answer(dan, true, 10)
    timeOut()
    expect(score(dan)).toBe(10)
  })
})

describe('The Quackpot', () => {
  test('goes vote, wager, question, awards', () => {
    playToVote()
    expect([score(ann), score(bob), score(cat)]).toEqual([55, 0, 10])
    expect(room.phase).toBe('vote')
    expect(viewFor(room, ann.id, time).final!.category).toBeTruthy()

    act(ann, { type: 'vote', difficulty: 'hard' })
    act(bob, { type: 'vote', difficulty: 'easy' })
    act(cat, { type: 'vote', difficulty: 'hard' })
    expect(room.phase).toBe('finalWager')
    expect(room.final!.difficulty).toBe('hard')

    act(ann, { type: 'finalWager', wager: 20 })
    act(bob, { type: 'finalWager', wager: 20 })
    act(cat, { type: 'finalWager', wager: 15 }) // not allowed
    expect(room.phase).toBe('finalWager')
    act(cat, { type: 'finalWager', wager: 10 })
    expect(room.phase).toBe('question')
    expect(room.round!.question).toMatchObject({ kind: 'choice', difficulty: 'hard', category: room.final!.category })

    answer(ann, false, null)
    answer(bob, false, null)
    answer(cat, true, null)
    // Wrong subtracts, but never below zero.
    expect([score(ann), score(bob), score(cat)]).toEqual([35, 0, 20])

    act(ann, { type: 'next' })
    expect(room.phase).toBe('awards')
    expect(room.awards[0]).toMatchObject({ id: 'topDuck', playerIds: [ann.id] })
  })

  test('skipping the final question keeps the wagers', () => {
    playToVote()
    timeOut() // nobody votes
    act(ann, { type: 'finalWager', wager: 20 })
    timeOut()
    timeOut()
    expect(score(ann)).toBe(35)
    act(ann, { type: 'skip' })
    expect(score(ann)).toBe(55)
    answer(ann, true, null)
    timeOut()
    expect(score(ann)).toBe(75)
  })

  test('a tied vote picks one of the tied difficulties', () => {
    playToVote()
    act(ann, { type: 'vote', difficulty: 'hard' })
    act(bob, { type: 'vote', difficulty: 'easy' })
    timeOut()
    expect(['hard', 'easy']).toContain(room.final!.difficulty)
  })

  test('the winner picks the next category without becoming host', () => {
    act(ann, { type: 'start' })
    for (let round = 1; round <= 10; round++) {
      answer(bob, true, round)
      timeOut()
      act(ann, { type: 'next' })
    }
    timeOut()
    timeOut()
    timeOut()
    act(ann, { type: 'next' })
    expect(room.pickerId).toBe(bob.id)
    act(ann, { type: 'pickCategory', category: 'Music' })
    expect(room.settings.category).toBe('mixed')
    act(bob, { type: 'pickCategory', category: 'Music' })
    expect(room.settings.category).toBe('Music')
    expect(room.hostId).toBe(ann.id)

    act(ann, { type: 'start' })
    expect(room.round!.question.category).toBe('Music')
    expect(score(bob)).toBe(0)
  })
})

test('phones are told the answer only during the reveal', () => {
  act(ann, { type: 'settings', settings: { trueFalse: false } })
  act(ann, { type: 'start' })
  answer(bob, true, 5)
  const before = JSON.stringify(viewFor(room, ann.id, time))
  expect(before).not.toContain(rightAnswer())
  expect(before).not.toContain('token-')
  timeOut()
  expect(viewFor(room, ann.id, time).correctAnswer).toBe(rightAnswer())
})

test('nonsense from a phone changes nothing', () => {
  const junk = [{ type: 'settings', settings: { answerSeconds: 1e9, category: 'x', mode: 5 } }, { type: 'settings' }, { type: 'nope' }, {}]
  const before = JSON.stringify(room)
  for (const action of junk) act(ann, action as Action)
  expect(JSON.stringify(room)).toBe(before)
  act(ann, { type: 'start' })
  act(ann, { type: 'answer' } as Action)
  act(ann, { type: 'vote', difficulty: 'hard' })
  expect(room.phase).toBe('question')
})
