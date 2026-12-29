import { beforeEach, describe, expect, test } from 'vitest'
import * as config from './config.ts'
import { DUCKS, nextFreeDuck } from './ducks.ts'
import { changeLook, checkClock, createRoom, currentScore, finishPhase, handleAction, join, setConnected, upgradeRoom, wagersLeft, type Tools } from './game.ts'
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

const actOnly = (player: Player, action: Action) => handleAction(room, player.id, action, tools)
/** Most tests don't care about the short pauses, so skip them. */
function skipPauses() {
  while (room.phase === 'countdown' || room.phase === 'finalIntro' || room.phase === 'calculating' || (room.phase === 'vote' && room.final!.isClosed)) {
    time = room.deadline!
    checkClock(room, tools)
  }
}
function act(player: Player, action: Action) {
  actOnly(player, action)
  skipPauses()
}
const rightAnswer = () => room.round!.question.answer
const answer = (player: Player, isRight: boolean, wager: number | null) =>
  act(player, { type: 'answer', answer: isRight ? rightAnswer() : room.round!.options ? 'False' : 'Nonsense', wager })
const score = (player: Player) => currentScore(room, player.id)
function timeOut() {
  time = room.deadline! + config.GRACE_MS
  checkClock(room, tools)
  skipPauses()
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
    // Every color and every accessory twice, so that they are easy to tell apart.
    for (const look of ['body', 'accessory'] as const) {
      const worn = room.players.map((player) => DUCKS[player.duck][look])
      expect(new Set(worn).size).toBe(10)
      for (const one of worn) expect(worn.filter((other) => other === one)).toHaveLength(2)
    }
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

  test('a very long option can be picked too', () => {
    act(ann, { type: 'settings', settings: { mode: 'choice', trueFalse: false } })
    act(ann, { type: 'start' })
    const long = `Right ${'x'.repeat(200)}`
    room.round!.question = { ...room.round!.question, answer: long }
    room.round!.options = [long, 'a', 'b', 'c']
    for (const player of [ann, bob, cat]) answer(player, true, 7)
    expect(score(ann)).toBe(7)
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
    expect(wagersLeft(room, ann.id)).toEqual(config.wagersFor(10))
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
    expect(room.hostId).toBe(ann.id) // back in charge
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
    skipPauses()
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

describe('what a phone is told before the reveal', () => {
  const view = (player: Player) => viewFor(room, player.id, time)

  test('someone who still has to answer gets nothing at all', () => {
    act(ann, { type: 'settings', settings: { trueFalse: false } })
    act(ann, { type: 'start' })
    answer(bob, true, 5)
    expect(view(ann).answers).toBeNull()
    expect(JSON.stringify(view(ann))).not.toContain(rightAnswer())
    expect(JSON.stringify(view(ann))).not.toContain('token-')
    timeOut()
    expect(view(ann).correctAnswer).toBe(rightAnswer())
  })

  test('someone who has answered gets the answers, but not what is right or wagered', () => {
    act(ann, { type: 'settings', settings: { trueFalse: false } })
    act(ann, { type: 'start' })
    answer(bob, true, 5)
    answer(ann, false, 7)
    expect(room.phase).toBe('question') // Cat is still thinking
    expect(view(cat).answers).toBeNull()
    for (const { answers, correctAnswer, results, yourBadge, players } of [view(ann), view(bob)]) {
      expect([correctAnswer, results, yourBadge]).toEqual([null, null, null])
      expect(answers).toEqual([
        { id: bob.id, text: rightAnswer(), playerIds: [bob.id] },
        { id: ann.id, text: 'Nonsense', playerIds: [ann.id] },
      ])
      expect(players.map((player) => player.score)).toEqual([0, 0, 0])
    }
    expect([view(ann).yourWager, view(bob).yourWager]).toEqual([7, 5])
    // A phone that comes back gets the same again.
    setConnected(room, bob.id, false, tools)
    join(room, 'token-bob', 'Bob', false, tools)
    expect(view(bob).answers).toHaveLength(2)
  })

  test('running out of time counts as having answered, and it is the same in the final', () => {
    playToVote()
    timeOut()
    timeOut()
    actOnly(ann, { type: 'answer', answer: '', wager: null }) // what a phone sends at zero
    actOnly(bob, { type: 'answer', answer: 'Hello', wager: null })
    expect(view(ann).answers).toEqual([{ id: bob.id, text: 'Hello', playerIds: [bob.id] }])
    expect(view(cat).answers).toBeNull()
    time = room.deadline! + config.GRACE_MS
    checkClock(room, tools)
    expect(room.phase).toBe('calculating')
    expect(view(cat).answers).toHaveLength(1)
    expect(view(cat).correctAnswer).toBeNull()
    skipPauses()
    expect(view(cat).answers).toBeNull() // the results take over
  })

  test('the same answers go together, but typos are not forgiven', () => {
    act(ann, { type: 'settings', settings: { trueFalse: false } })
    act(ann, { type: 'start' })
    const type = (player: Player, text: string) => {
      time += 1000
      actOnly(player, { type: 'answer', answer: text, wager: 1 })
    }
    type(cat, 'Ice-cream!')
    type(ann, 'ice CREAM')
    const dan = join(room, 'token-dan', 'Dan', false, tools)
    join(room, 'token-eve', 'Eve', false, tools)
    type(dan, 'ice crem')
    expect(view(ann).answers).toEqual([
      { id: cat.id, text: 'Ice-cream!', playerIds: [cat.id, ann.id] },
      { id: dan.id, text: 'ice crem', playerIds: [dan.id] },
    ])
  })

  test('options are only the same if they are exactly the same', () => {
    act(ann, { type: 'settings', settings: { mode: 'choice', trueFalse: false } })
    act(ann, { type: 'start' })
    room.round!.options = ['cos(x)', '-cos(x)', 'a', 'b']
    actOnly(ann, { type: 'answer', answer: 'cos(x)', wager: 1 })
    actOnly(bob, { type: 'answer', answer: '-cos(x)', wager: 1 })
    expect(view(ann).answers!.map((row) => row.text)).toEqual(['cos(x)', '-cos(x)'])
  })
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

describe('a host who comes back', () => {
  test('gets the role back, also after leaving for real', () => {
    act(ann, { type: 'start' })
    act(ann, { type: 'leave' })
    expect(room.hostId).toBe(bob.id)
    const annAgain = join(room, 'token-ann', 'Ann', false, tools)
    expect(annAgain.id).not.toBe(ann.id) // a new player, but the same browser
    expect(room.hostId).toBe(annAgain.id)
  })

  test('the first host goes before a later one', () => {
    act(ann, { type: 'leave' })
    act(bob, { type: 'leave' })
    expect(room.hostId).toBe(cat.id)
    const bobAgain = join(room, 'token-bob', 'Bob', false, tools)
    expect(room.hostId).toBe(bobAgain.id)
    const annAgain = join(room, 'token-ann', 'Ann', false, tools)
    expect(room.hostId).toBe(annAgain.id)
    setConnected(room, bobAgain.id, false, tools)
    join(room, 'token-bob', 'Bob', false, tools)
    expect(room.hostId).toBe(annAgain.id)
  })

  test('someone who was never host does not take over', () => {
    act(cat, { type: 'leave' })
    join(room, 'token-cat', 'Cat', false, tools)
    expect(room.hostId).toBe(ann.id)
  })
})

test('only the host moves the results on, however long it takes', () => {
  act(ann, { type: 'start' })
  timeOut()
  expect(room.deadline).toBeNull()
  time += 24 * 60 * 60_000
  checkClock(room, tools)
  expect(room.phase).toBe('reveal')
  expect(() => act(bob, { type: 'next' })).toThrow('Only the host')
  act(ann, { type: 'next' })
  expect(room.round!.number).toBe(2)
})

describe('the number of questions', () => {
  for (const rounds of [5, 10, 15]) {
    test(`${rounds}: as many wagers, then the final`, () => {
      act(ann, { type: 'settings', settings: { rounds } })
      act(ann, { type: 'start' })
      for (let number = 1; number <= rounds; number++) {
        expect(room.round!.number).toBe(number)
        expect(wagersLeft(room, ann.id)).toHaveLength(rounds - number + 1)
        expect(viewFor(room, ann.id, time).isFinal).toBe(false)
        for (const player of [ann, bob, cat]) answer(player, player === ann, number)
        act(ann, { type: 'next' })
      }
      expect(score(ann)).toBe((rounds * (rounds + 1)) / 2)
      expect(room.phase).toBe('vote')
      timeOut()
      const most = Math.max(...config.finalWagersFor(rounds))
      act(ann, { type: 'finalWager', wager: most })
      timeOut()
      expect(viewFor(room, ann.id, time)).toMatchObject({ isFinal: true, roundNumber: rounds + 1, yourWager: most })
      answer(ann, false, null)
      timeOut()
      expect(score(ann)).toBe((rounds * (rounds + 1)) / 2 - most)
      act(ann, { type: 'next' })
      expect(room.phase).toBe('awards')
      expect(room.askedThisGame).toHaveLength(rounds + 1)
    })
  }

  test('final bets are smaller after five questions', () => {
    expect(config.ROUNDS_CHOICES.map(config.finalWagersFor)).toEqual([[0, 5, 10], [0, 10, 20], [0, 10, 20]])
    act(ann, { type: 'settings', settings: { rounds: 5 } })
    act(ann, { type: 'start' })
    for (let number = 1; number <= 5; number++) {
      timeOut()
      act(ann, { type: 'next' })
    }
    timeOut()
    act(ann, { type: 'finalWager', wager: 20 }) // not in this game
    expect(room.final!.wagers).toEqual({})
    act(ann, { type: 'finalWager', wager: 5 })
    expect(room.final!.wagers).toEqual({ [ann.id]: 5 })
  })

  test('is ten unless the host changes it, and only to a number we offer', () => {
    expect(room.settings.rounds).toBe(10)
    for (const rounds of [0, 7, 1000, -5]) act(ann, { type: 'settings', settings: { rounds } })
    expect(room.settings.rounds).toBe(10)
  })

  test('a late joiner has a wager for every question, and skips only the lowest', () => {
    act(ann, { type: 'settings', settings: { rounds: 15 } })
    act(ann, { type: 'start' })
    timeOut()
    act(ann, { type: 'next' })
    const dan = join(room, 'token-dan', 'Dan', false, tools)
    expect(wagersLeft(room, dan.id)).toEqual(config.wagersFor(15))
    timeOut()
    expect(wagersLeft(room, dan.id)).toEqual(config.wagersFor(15).slice(1))
  })

  test('the winner picking a category keeps it', () => {
    act(ann, { type: 'settings', settings: { rounds: 5 } })
    act(ann, { type: 'start' })
    for (let number = 1; number <= 5; number++) {
      for (const player of [ann, bob, cat]) answer(player, player === ann, number)
      act(ann, { type: 'next' })
    }
    timeOut()
    timeOut()
    timeOut()
    act(ann, { type: 'next' })
    act(ann, { type: 'pickCategory', category: 'Music' })
    expect(room.settings).toMatchObject({ rounds: 5, category: 'Music' })
  })
})

test('a room whose results used to go on by themselves now waits', () => {
  act(ann, { type: 'start' })
  timeOut()
  room.deadline = time + 60_000
  expect(upgradeRoom(room, tools).deadline).toBeNull()
})

describe('the suspense before the results', () => {
  const answerAll = () => {
    for (const player of [ann, bob, cat]) {
      actOnly(player, { type: 'answer', answer: player === ann ? rightAnswer() : 'Nonsense', wager: 5 })
    }
  }
  const secretsIn = (player: Player) => {
    const view = viewFor(room, player.id, time)
    return [view.correctAnswer, view.results, view.yourBadge].filter((value) => value !== null)
  }

  test('lasts three seconds after the last answer, and gives nothing away', () => {
    act(ann, { type: 'settings', settings: { trueFalse: false, heckles: false } })
    act(ann, { type: 'start' })
    answerAll()
    expect(room.phase).toBe('calculating')
    expect(secretsIn(bob)).toEqual([])
    // The question and Bob's own answer stay on his screen.
    expect(viewFor(room, bob.id, time)).toMatchObject({ yourAnswer: 'Nonsense', yourWager: 5, question: { text: room.round!.question.text } })
    expect(viewFor(room, bob.id, time).players.map((player) => player.score)).toEqual([0, 0, 0])
    expect(viewFor(room, bob.id, time).heckle).toBeTruthy() // the line shows with heckles off too
    time += config.CALCULATING_MS - 1
    checkClock(room, tools)
    expect(room.phase).toBe('calculating')
    time += 1
    checkClock(room, tools)
    expect(room.phase).toBe('reveal')
    expect(score(ann)).toBe(5)
  })

  test('also comes when time runs out, and late answers are refused', () => {
    act(ann, { type: 'start' })
    time = room.deadline! + config.GRACE_MS
    checkClock(room, tools)
    expect(room.phase).toBe('calculating')
    actOnly(ann, { type: 'answer', answer: rightAnswer(), wager: 10 })
    skipPauses()
    expect(score(ann)).toBe(0)
  })

  test('also comes in the final, still in Quackpot colors', () => {
    playToVote()
    timeOut()
    timeOut()
    answerAll()
    expect(room.phase).toBe('calculating')
    expect(viewFor(room, bob.id, time)).toMatchObject({ isFinal: true, roundNumber: 11 })
  })
})

describe('voting on the difficulty', () => {
  const vote = (player: Player, difficulty: Difficulty) => actOnly(player, { type: 'vote', difficulty })
  const votes = () => viewFor(room, cat.id, time).final!.votes

  test('everyone sees the votes come in, and can change theirs', () => {
    playToVote()
    vote(ann, 'hard')
    expect(votes()).toEqual({ [ann.id]: 'hard' })
    vote(ann, 'easy')
    vote(bob, 'medium')
    expect(votes()).toEqual({ [ann.id]: 'easy', [bob.id]: 'medium' })
  })

  test('the last vote stays on screen for two seconds, and closes the vote', () => {
    playToVote()
    vote(ann, 'hard')
    vote(bob, 'easy')
    vote(cat, 'hard')
    expect(room.phase).toBe('vote')
    vote(cat, 'easy') // too late
    expect(votes()[cat.id]).toBe('hard')
    time += config.VOTE_HOLD_MS - 1
    checkClock(room, tools)
    expect(room.phase).toBe('vote')
    time += 1
    checkClock(room, tools)
    expect(room.phase).toBe('finalWager')
    expect(viewFor(room, ann.id, time).final).toMatchObject({ difficulty: 'hard', wasTie: false })
  })

  test('a tie is announced', () => {
    playToVote()
    vote(ann, 'hard')
    vote(bob, 'easy')
    timeOut()
    expect(viewFor(room, ann.id, time).final!.wasTie).toBe(true)
  })

  test('nobody voting is not a tie', () => {
    playToVote()
    timeOut()
    expect(room.final!.wasTie).toBe(false)
  })
})

describe('changing your look in the lobby', () => {
  const others = (player: Player) => room.players.filter((other) => other !== player).map((other) => other.duck)
  const allDiffer = () => expect(new Set(room.players.map((player) => player.duck)).size).toBe(room.players.length)

  test('there are 100 different ducks, and the first 20 are what rooms already saved', () => {
    expect(DUCKS).toHaveLength(100)
    expect(new Set(DUCKS.map((duck) => duck.body + duck.accessory)).size).toBe(100)
    expect([DUCKS[0], DUCKS[9], DUCKS[13]].map(({ name, accessory }) => `${name} ${accessory}`)).toEqual(['Yellow topHat', 'Gray bowTie', 'White bow'])
  })

  test('any free duck, and only your own look changes', () => {
    const before = others(ann)
    const wanted = nextFreeDuck(ann.duck, before)
    expect(changeLook(room, ann.id, wanted, false)).toBe(true)
    expect(ann.duck).toBe(wanted)
    expect(others(ann)).toEqual(before)
  })

  test('two people picking the same duck: the second gets the next free one', () => {
    ann.duck = 41
    changeLook(room, bob.id, 40, false)
    changeLook(room, cat.id, 40, false)
    expect([bob.duck, cat.duck]).toEqual([40, 42])
  })

  test('works in a full room, all the way around the list', () => {
    for (let i = 4; i <= 20; i++) join(room, `token-${i}`, `P${i}`, false, tools)
    const seen = new Set<number>()
    for (let step = 0; step < 81; step++) {
      changeLook(room, ann.id, nextFreeDuck(ann.duck, others(ann)), false)
      seen.add(ann.duck)
      allDiffer()
    }
    expect(seen.size).toBe(81) // all but the other nineteen
    changeLook(room, ann.id, bob.duck, false)
    allDiffer()
  })

  test('from duck to photo and back', () => {
    const { duck } = ann
    changeLook(room, ann.id, duck, true)
    expect(viewFor(room, bob.id, time).players[0]).toMatchObject({ hasPhoto: true, duck })
    changeLook(room, ann.id, duck, false)
    expect(viewFor(room, bob.id, time).players[0]).toMatchObject({ hasPhoto: false, duck })
  })

  test('not during a game, but again in the lobby after it', () => {
    act(ann, { type: 'start' })
    const { duck } = bob
    expect(changeLook(room, bob.id, nextFreeDuck(duck, others(bob)), true)).toBe(false)
    join(room, 'token-bob', 'Bob', true, tools, nextFreeDuck(duck, others(bob))) // nor by reconnecting
    expect(bob).toMatchObject({ duck, hasPhoto: false })
    room.phase = 'lobby'
    expect(changeLook(room, bob.id, 77, true)).toBe(true)
  })

  test('nonsense is refused', () => {
    const before = JSON.stringify(room)
    for (const duck of [-1, 100, 1.5, '3', null, undefined, NaN]) expect(changeLook(room, ann.id, duck, true)).toBe(false)
    expect(changeLook(room, 'nobody', 5, false)).toBe(false)
    expect(JSON.stringify(room)).toBe(before)
  })

  test('the duck from last time comes along to the next room, if it is free', () => {
    const next = createRoom('POND', tools)
    expect(join(next, 'token-ann', 'Ann', false, tools, 63).duck).toBe(63)
    expect(join(next, 'token-bob', 'Bob', false, tools, 63).duck).not.toBe(63)
    expect(join(next, 'token-cat', 'Cat', false, tools, 'junk').duck).toBeLessThan(100)
  })

  test('a choice made while the connection was gone still counts', () => {
    setConnected(room, bob.id, false, tools)
    join(room, 'token-bob', 'Bob', false, tools, 55)
    expect(bob).toMatchObject({ duck: 55, connected: true })
    const { duck } = cat
    join(room, 'token-cat', 'Cat', false, tools) // never chose one
    expect(cat.duck).toBe(duck)
  })
})

describe('the points in the score list', () => {
  const pointsOf = (player: Player) => viewFor(room, ann.id, time).results!.find((result) => result.playerId === player.id)!

  test('are what was really won or lost, together with the bet', () => {
    playToVote() // Ann 55, Bob 0, Cat 10
    finishPhase(room, tools)
    act(ann, { type: 'finalWager', wager: 10 })
    act(bob, { type: 'finalWager', wager: 0 })
    act(cat, { type: 'finalWager', wager: 20 })
    answer(ann, true, null)
    answer(bob, true, null)
    answer(cat, false, null)
    expect(room.phase).toBe('reveal')
    expect(pointsOf(ann)).toMatchObject({ points: 10, wager: 10, correct: true })
    expect(pointsOf(bob)).toMatchObject({ points: 0, wager: 0, correct: true })
    expect(pointsOf(cat)).toMatchObject({ points: -10, wager: 20, correct: false }) // had only ten
    // What the phones start their animation from: the scores before this question.
    const before = room.players.map((player) => score(player) - pointsOf(player).points)
    expect(before).toEqual([55, 0, 10])
    act(ann, { type: 'correct', playerId: cat.id, correct: true })
    expect(pointsOf(cat)).toMatchObject({ points: 20, wager: 20 })
  })

  test('a wrong answer in a normal question costs nothing', () => {
    act(ann, { type: 'start' })
    answer(ann, true, 7)
    answer(bob, false, 9)
    timeOut()
    expect([ann, bob, cat].map((player) => pointsOf(player).points)).toEqual([7, 0, 0])
    expect(pointsOf(cat)).toMatchObject({ answered: false, wager: 1 })
  })
})

describe('the countdown', () => {
  const see = (player: Player) => viewFor(room, player.id, time)

  test('three seconds before the first question, which nobody can see yet', () => {
    actOnly(ann, { type: 'start' })
    expect(see(bob)).toMatchObject({ phase: 'countdown', timeLeftMs: 3000, roundNumber: 1, isFinal: false, question: null, final: null })
    expect(room.askedThisGame).toEqual([])
    actOnly(ann, { type: 'start' }) // a second tap
    actOnly(bob, { type: 'answer', answer: 'x', wager: 1 })
    actOnly(ann, { type: 'next' })
    actOnly(ann, { type: 'skip' })
    expect(room.phase).toBe('countdown')
    time += 2999
    checkClock(room, tools)
    expect(room.phase).toBe('countdown')
    time += 1
    checkClock(room, tools)
    expect(see(bob)).toMatchObject({ phase: 'question', timeLeftMs: 30_000, roundNumber: 1 })
  })

  /** To the results of the last normal question. */
  function playAlmostToTheFinal() {
    act(ann, { type: 'start' })
    for (let wager = 1; wager <= 10; wager++) {
      timeOut()
      if (wager < 10) act(ann, { type: 'next' })
    }
  }
  const letItPass = () => {
    time = room.deadline!
    checkClock(room, tools)
  }

  test('the final: a page about it, vote, bets, countdown, question', () => {
    playAlmostToTheFinal()
    actOnly(ann, { type: 'next' })
    expect(see(cat)).toMatchObject({ phase: 'finalIntro', timeLeftMs: 3000, isFinal: true, roundNumber: 11, final: null, results: null })
    actOnly(ann, { type: 'next' }) // the host can't hurry it
    actOnly(bob, { type: 'vote', difficulty: 'easy' })
    expect(room.phase).toBe('finalIntro')
    letItPass()
    expect(see(cat)).toMatchObject({ phase: 'vote', timeLeftMs: config.VOTE_SECONDS * 1000 }) // with all of its time

    for (const player of [ann, bob, cat]) actOnly(player, { type: 'vote', difficulty: 'hard' })
    letItPass()
    expect(room.phase).toBe('finalWager')
    const asked = room.askedThisGame.length
    for (const player of [ann, bob, cat]) actOnly(player, { type: 'finalWager', wager: 10 })
    expect(see(cat)).toMatchObject({ phase: 'countdown', timeLeftMs: 3000, isFinal: true, question: null, yourWager: 10 })
    expect(room.askedThisGame).toHaveLength(asked)
    actOnly(ann, { type: 'finalWager', wager: 20 }) // no take-backs
    expect(room.final!.wagers[ann.id]).toBe(10)
    letItPass()
    expect(see(cat)).toMatchObject({ phase: 'question', timeLeftMs: 30_000, isFinal: true, roundNumber: 11 })
  })

  test('the countdown of the final also comes when time for the bets runs out', () => {
    playAlmostToTheFinal()
    act(ann, { type: 'next' })
    time = room.deadline! + config.GRACE_MS
    checkClock(room, tools) // the vote
    time = room.deadline! + config.GRACE_MS
    checkClock(room, tools) // the bets
    expect(room.phase).toBe('countdown')
  })

  test('the page about the final goes on without the host, or anyone', () => {
    playAlmostToTheFinal()
    actOnly(ann, { type: 'next' })
    actOnly(ann, { type: 'leave' })
    expect(room.hostId).toBe(bob.id)
    for (const player of [bob, cat]) setConnected(room, player.id, false, tools)
    time += 1000
    join(room, 'token-cat', 'Cat', false, tools)
    expect(see(cat)).toMatchObject({ phase: 'finalIntro', timeLeftMs: 2000 })
    letItPass()
    expect(room.phase).toBe('vote')
  })

  test('a room saved when the countdown still came before the vote goes on to the vote', () => {
    playAlmostToTheFinal()
    const saved: Room = { ...structuredClone(room), phase: 'countdown', deadline: time + 1200 }
    room = upgradeRoom(saved, tools)
    expect(see(cat)).toMatchObject({ phase: 'finalIntro', timeLeftMs: 1200 })
    letItPass()
    expect(room.phase).toBe('vote')
    // The one before the first question stays what it is, also in a second game.
    const starting: Room = { ...structuredClone(room), phase: 'countdown', history: [], final: null }
    expect(upgradeRoom(starting, tools).phase).toBe('countdown')
  })

  test('the next game has one too', () => {
    playToVote()
    while (room.phase !== 'awards') {
      if (room.phase === 'reveal') act(ann, { type: 'next' })
      else finishPhase(room, tools)
    }
    actOnly(ann, { type: 'start' })
    expect(see(ann)).toMatchObject({ phase: 'countdown', isFinal: false, roundNumber: 1 })
  })

  test('goes on when the host or everyone leaves, and for someone who comes back or joins', () => {
    actOnly(ann, { type: 'start' })
    actOnly(ann, { type: 'leave' })
    expect(room.hostId).toBe(bob.id)
    setConnected(room, bob.id, false, tools)
    setConnected(room, cat.id, false, tools)
    expect(room.phase).toBe('countdown')
    time += 1000
    join(room, 'token-bob', 'Bob', false, tools)
    const dan = join(room, 'token-dan', 'Dan', false, tools)
    expect(see(bob).timeLeftMs).toBe(2000)
    expect(see(dan).phase).toBe('countdown')
    time += 2000
    checkClock(room, tools)
    expect(room.phase).toBe('question')
  })
})
