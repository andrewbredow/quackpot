// Plays whole games by tapping through the real screens, in several
// phone-sized browsers at once.
//
//   npm run playtest:setup   (once, to get the browsers)
//   npm run playtest
//   npm run playtest -- words   (only Quackronym, which is much faster)
//
// It starts its own server with its own storage. It fails on browser errors, a
// page that scrolls, a main button outside the screen, and text or buttons that
// are too small or too faint. Every screen is saved to playtest-screens/ to
// look at. The phones are as tall as what you see with the browser's bars.

import assert from 'node:assert/strict'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import type { Browser, Locator, Page } from 'playwright'
import type { Ratings } from '../shared/ratings.ts'
import { DIFFICULTIES, type Question, type RoomView, type ServerMessage } from '../shared/types.ts'
import { askedQuestions, original } from './data.ts'
import { needsChoices } from '../shared/questions.ts'
import { fullestScreens, fullestWordScreens, showQuestion, withHelpers } from './pretend-rooms.ts'
import { addIphoneKeyboard, seenAboveKeyboard } from './iphone-keyboard.ts'
import { getTestServer } from './test-server.ts'

const root = new URL('..', import.meta.url).pathname
const screens = `${root}playtest-screens`
const libs = `${root}.browser-libs/root/usr/lib/x86_64-linux-gnu`
if (existsSync(`${root}.browsers`)) process.env.PLAYWRIGHT_BROWSERS_PATH = `${root}.browsers`
if (existsSync(libs)) {
  process.env.LD_LIBRARY_PATH = libs
  process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1'
}
if (existsSync(`${root}.browser-libs/fonts.conf`)) process.env.FONTCONFIG_FILE = `${root}.browser-libs/fonts.conf`
// Imported here because it reads the settings above while loading.
const { chromium, webkit } = await import('playwright')

// Made-up difficulty ratings: every third question is easy, and so on.
const testRatings: Ratings = Object.fromEntries(
  original.map((question, index) => {
    const typed = DIFFICULTIES[index % 3]
    return [question.text, { typed, choice: question.kind === 'truefalse' ? typed : DIFFICULTIES[(index + 1) % 3] }]
  }),
)
const questions = askedQuestions(testRatings)
// Not in .cloudflare, because the server refuses to read files from there.
const ratingsFile = `${root}node_modules/.test-ratings/ratings.json`
mkdirSync(`${root}node_modules/.test-ratings`, { recursive: true })
writeFileSync(ratingsFile, JSON.stringify(testRatings))

const testServer = await getTestServer(process.argv.slice(2).find((argument) => argument.startsWith('http')), ratingsFile)
const server = testServer.address
const problems = new Set<string>()
let screenNumber = 0

type Size = { width: number; height: number }

class Player {
  readonly name: string
  readonly page: Page

  constructor(name: string, page: Page) {
    this.name = name
    this.page = page
  }

  static async create(name: string, browser: Browser, viewport: Size): Promise<Player> {
    const isPhone = viewport.width < 600
    const context = await browser.newContext({ viewport, isMobile: isPhone, hasTouch: isPhone, deviceScaleFactor: isPhone ? 2 : 1 })
    const page = await context.newPage()
    page.setDefaultTimeout(15_000)
    page.on('console', (message) => {
      // Safari doesn't know this setting yet, and says so. That's fine.
      if (message.text().includes('interactive-widget')) return
      if (message.type() === 'error') problems.add(`${name}: console error: ${message.text()}`)
    })
    page.on('pageerror', (error) => problems.add(`${name}: page error: ${error.message}`))
    page.on('dialog', (dialog) => {
      problems.add(`${name}: the browser's own pop-up appeared: ${dialog.message()}`)
      void dialog.accept()
    })
    // Count the quacks, since nobody is listening.
    await page.addInitScript(() => {
      const original = AudioContext.prototype.createOscillator
      const counter = window as unknown as { quackTones: number }
      counter.quackTones = 0
      AudioContext.prototype.createOscillator = function () {
        counter.quackTones++
        return original.call(this)
      }
    })
    return new Player(name, page)
  }

  button(name: string | RegExp) {
    return this.page.getByRole('button', { name, exact: typeof name === 'string' })
  }

  async see(text: string | RegExp) {
    await this.page.getByText(text).first().waitFor()
  }

  quackTones(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as { quackTones: number }).quackTones)
  }
}

/** Saves a picture and checks the layout of whatever each player sees now. */
async function look(screen: string, players: Player[]) {
  screenNumber++
  const number = String(screenNumber).padStart(2, '0')
  await noteJokes(players)
  for (const { name, page } of players) {
    // Let short animations finish, or text would be measured halfway. The time
    // bar is one long animation.
    await page.evaluate(() => {
      const isShort = (animation: Animation) => Number(animation.effect?.getComputedTiming().endTime) < 3000
      return Promise.all(document.getAnimations().filter(isShort).map((animation) => animation.finished.catch(() => {})))
    })
    for (const problem of await page.evaluate(findLayoutProblems)) problems.add(`${screen} (${name}): ${problem}`)
    await page.screenshot({ path: `${screens}/${number}-${screen}-${name}.png` })
    // Lists scroll inside the screen, so scroll down for the rest.
    const hasMore = await page.evaluate(() => {
      const content = document.querySelector('.content')
      if (!content || content.scrollHeight <= content.clientHeight + 4) return false
      content.scrollTop = content.scrollHeight
      return true
    })
    if (hasMore) {
      await page.screenshot({ path: `${screens}/${number}-${screen}-${name}-end.png` })
      await page.evaluate(() => (document.querySelector('.content')!.scrollTop = 0))
    }
  }
}

/** Runs inside the page. */
function findLayoutProblems(): string[] {
  const found: string[] = []
  const describe = (element: Element) => `"${(element.textContent || element.getAttribute('aria-label') || element.tagName).trim().slice(0, 40)}"`

  const page = document.documentElement
  if (page.scrollWidth > innerWidth) found.push('scrolls sideways')
  if (Math.max(page.scrollHeight, document.body.scrollHeight) > innerHeight + 1) found.push('the page scrolls')
  const content = document.querySelector('.content')
  const mustFit = document.querySelector('.question-form, .final-category, .final-intro')
  // The very longest questions and options may scroll, once the question can't
  // get smaller or its box is down to the least height (78px in styles.css).
  const heading = document.querySelector<HTMLElement>('h1.question')
  const isVeryLong = heading !== null && (parseFloat(heading.style.fontSize) <= 21 || heading.clientHeight <= 79)
  if (content && mustFit && !isVeryLong && content.scrollHeight > content.clientHeight + 1) {
    found.push(`${content.scrollHeight - content.clientHeight}px does not fit`)
  }

  const ownAward = document.querySelector('.your-award')
  if (ownAward && content && content.scrollTop === 0 && ownAward.getBoundingClientRect().bottom > content.getBoundingClientRect().bottom) {
    found.push('your own award needs scrolling')
  }

  // The votes, the bets and the foot of the box never need scrolling.
  for (const element of document.querySelectorAll('.big-number, .get-ready h1, .final-intro h1, .steps li, .laying, .letter-screen h1, .letter-bar, .vote-option, .final-wagers .wager, .final-outcome, .locked-in footer, .helper-button, .clue, .copied-notice, dialog, dialog > .button')) {
    const box = element.getBoundingClientRect()
    if (box.bottom > innerHeight + 0.5 || box.top < -0.5) found.push(`${describe(element)} is outside the screen`)
  }
  const [list, ownScore] = [document.querySelector('.final-scores ol'), document.querySelector('.final-scores .you')]
  if (list && ownScore) {
    const [outer, inner] = [list.getBoundingClientRect(), ownScore.getBoundingClientRect()]
    if (inner.top < outer.top - 1 || inner.bottom > outer.bottom + 1) found.push('your own score is not in view')
  }

  // The category fits on one line, also in the select, which has no way to tell.
  const category = document.querySelector('.category')
  if (category && category.clientHeight > 30) found.push(`${describe(category)} takes more than one line`)
  for (const select of document.querySelectorAll('select')) {
    const style = getComputedStyle(select)
    const pen = document.createElement('canvas').getContext('2d')!
    pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    const space = select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
    const width = pen.measureText(select.selectedOptions[0]?.text ?? '').width
    if (width > space) found.push(`${describe(select)} cuts off "${select.selectedOptions[0].text}" (${Math.round(width)} of ${Math.round(space)}px)`)
  }

  const mainButton = document.querySelector('.bottom .button, .home > .button')
  if (mainButton) {
    const box = mainButton.getBoundingClientRect()
    if (box.top < 0 || box.bottom > innerHeight + 0.5) found.push(`main button ${describe(mainButton)} is outside the screen`)
  }

  for (const element of document.querySelectorAll('button, select, input:not([type=file]), label.button')) {
    const box = element.getBoundingClientRect()
    if (box.height === 0) continue // hidden while typing
    const least = element.matches('.wagers.many .wager') ? 47.5 : 55.5 // fifteen have to be a bit smaller
    if (box.height < least || box.width < least) found.push(`${describe(element)} is only ${Math.round(box.width)}x${Math.round(box.height)}`)
  }

  type Color = [number, number, number, number]
  const parse = (color: string): Color => {
    const [r, g, b, a = 1] = (color.match(/[\d.]+/g) ?? ['0', '0', '0', '0']).map(Number)
    return [r, g, b, a]
  }
  const brightness = ([r, g, b]: Color) => {
    const [red, green, blue] = [r, g, b].map((value) => {
      const share = value / 255
      return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue
  }
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (texts.nextNode()) {
    const element = texts.currentNode.parentElement!
    if (!texts.currentNode.textContent?.trim() || element.getClientRects().length === 0 || element.closest('script, style, option, .visually-hidden')) continue
    const box = element.getBoundingClientRect()
    if (box.right > innerWidth + 1 || box.left < -1) found.push(`${describe(element)} is cut off`)
    const style = getComputedStyle(element)
    if (parseFloat(style.fontSize) < 18 && !element.matches('.build')) found.push(`${describe(element)} is only ${style.fontSize}`)

    let behind: Element | null = element
    while (behind && parse(getComputedStyle(behind).backgroundColor)[3] < 1) behind = behind.parentElement
    const [light, dark] = [brightness(parse(style.color)), brightness(parse(getComputedStyle(behind ?? document.body).backgroundColor))].sort((a, b) => b - a)
    const contrast = (light + 0.05) / (dark + 0.05)
    if (contrast < 4.5) found.push(`${describe(element)} has contrast ${contrast.toFixed(1)}`)
  }
  return found
}

/** Which jokes came by on the real screens. */
const jokesSeen = new Set<string>()
async function noteJokes(players: Player[]) {
  for (const { page } of players) {
    for (const text of await page.locator('.heckle, .streak-badge, .award-title').allInnerTexts()) jokesSeen.add(text.replace(/\s+/g, ' ').trim())
  }
}

// ---------- Playing ----------

async function readQuestion(player: Player): Promise<Question> {
  const text = await player.page.locator('h1.question').innerText()
  const options = await player.page.locator('.options button').allInnerTexts()
  const matches = questions.filter((question) => question.text.replace(/\s+/g, ' ') === text.replace(/\s+/g, ' '))
  const question = matches.find((candidate) => options.length === 0 || options.includes(candidate.answer))
  assert(question, `Unknown question: ${text}`)
  return question
}

async function answer(player: Player, isRight: boolean, wager: number | null) {
  const question = await readQuestion(player)
  const field = player.page.getByLabel('Your answer').and(player.page.locator('input'))
  if (await field.count()) await field.fill(isRight ? question.answer.toLowerCase() : 'a rubber duck')
  else await player.page.locator('.options button').getByText(isRight ? question.answer : question.wrong[0], { exact: true }).click()
  if (wager !== null) await player.page.locator('.wagers').getByRole('button', { name: String(wager), exact: true }).click()
  await player.button('Lock it in').click()
}

/** What a duck looks like. Browsers may list the same attributes in another order. */
function drawing(avatar: Locator): Promise<string> {
  return avatar.evaluate((element) =>
    [...element.querySelectorAll('*')].map((part) => part.tagName + [...part.attributes].map(({ name, value }) => `${name}=${value}`).sort().join()).join('|'),
  )
}

/** The host turns helpers on for someone, in the lobby. */
async function giveHelpers(host: Player, player: Player) {
  await host.button('Nobody').click()
  await host.page.getByRole('dialog').getByRole('switch', { name: player.name }).click()
  await player.see(/Yours this game/)
  await look('helper-setting', [host, player])
  await host.button('Done').click()
  await host.button('1 player').waitFor()
}

/** `player` looks at `target`'s answer and gets a hint, while the others wait. */
async function useHelpers(player: Player, target: Player, others: Player[]) {
  const question = await readQuestion(player)
  await player.button(/^Peeking Duck/).click()
  await look('peeking-duck', [player])
  await player.page.getByRole('dialog').getByRole('button', { name: target.name }).click()
  await player.button('Got it').waitFor()
  await target.page.locator('.copied-notice').waitFor()
  await look('peeked', [player, target])
  await player.button('Got it').click()
  assert((await player.page.locator('.clue').innerText()).includes(`${target.name}: `))
  assert.equal(await player.button(/^Peeking Duck/).count(), 0, 'once per question')

  const isTrueFalse = question.kind === 'truefalse'
  assert.equal(await player.button(/^Breadcrumbs/).count(), isTrueFalse ? 0 : 1)
  if (!isTrueFalse) {
    await player.button(/^Breadcrumbs/).click()
    await player.button('Drop the crumbs').click()
    await player.button('Got it').waitFor()
    await look('crumbs', [player])
    await player.button('Got it').click()
    const options = await player.page.locator('.options button').allInnerTexts()
    if (options.length > 0) assert(options.length === 2 && options.includes(question.answer), 'two options are left')
    else await player.page.locator('.clue').nth(1).waitFor()
  }
  await look('clues', [player])
  await player.page.reload() // what they learned is still there
  await player.page.locator('.clue').first().waitFor()
  for (const other of others) assert.equal(await other.page.locator('.copied-notice').count(), 0, 'nobody else is told')
}

/** Leaving always asks first, inside the game. */
async function leave(player: Player, warning: RegExp) {
  await player.button('Leave the game').click()
  await player.page.getByRole('dialog').getByText(warning).waitFor()
  await player.page.getByRole('dialog').getByRole('button', { name: /^Leave the/ }).click()
  await player.see('Got a room code?')
}

/** The places of the question, the box and the player's own answer. */
function whereThingsAre(player: Player) {
  return player.page.evaluate(() =>
    ['.top-bar', '.category', 'h1.question', '.locked-in', '.locked-in h2', '.answer-row.yours'].map((selector) => {
      const element = document.querySelector<HTMLElement>(selector)!
      const { top, left } = element.getBoundingClientRect()
      return [selector, Math.round(top), Math.round(left), getComputedStyle(element).fontSize]
    }),
  )
}

async function enterName(player: Player, button: string) {
  await player.page.getByLabel('Your name').fill(player.name)
  await player.button(button).click()
}

async function createRoom(host: Player): Promise<string> {
  await host.page.goto(server)
  await host.button('Trivia').click()
  await enterName(host, 'Create the room')
  return host.page.locator('.room-code').innerText()
}

async function scoreOf(viewer: Player, name: string): Promise<number> {
  const row = viewer.page.locator('.results li, .standings li').filter({ has: viewer.page.getByText(name, { exact: true }) })
  await viewer.page.waitForTimeout(2200) // the scores start from before the question, and count
  return Number((await row.locator('.score').innerText()).replace('Total', ''))
}

async function playFinal(all: Player[], host: Player, bets = ['20', '10', '0']) {
  await Promise.all(all.map((player) => player.see('Final round')))
  await look('final-intro', all.slice(0, 2))
  await Promise.all(all.map((player) => player.see('How hard should it be?')))
  await look('vote', all)
  // Votes show up live as faces, and can be changed.
  await all[0].button('Easy').click()
  await all[0].button('Hard').click()
  await all[1].button('Hard').click()
  await all[2].page.locator('.vote-option', { hasText: 'Hard' }).locator('.vote-faces .avatar').nth(1).waitFor()
  assert.equal(await all[2].page.locator('.vote-option', { hasText: 'Easy' }).locator('.avatar').count(), 0, 'a changed vote moves')
  await look('vote-live', [all[0], all[2]])
  for (const player of all.slice(2)) await player.button('Easy').click()
  await all[0].page.locator('.vote-option', { hasText: 'Easy' }).locator('.avatar').nth(2).waitFor()

  await Promise.all(all.map((player) => player.see(/ it is!/)))
  await look('final-wager', all)
  for (const [index, player] of all.entries()) await player.button(bets[index % 3]).click()

  await Promise.all(all.map((player) => player.see('No take-backs!')))
  await Promise.all(all.map((player) => player.see(/You bet/)))
  await look('final-question', all)
  for (const [index, player] of all.entries()) await answer(player, index % 2 === 0, null)
  await Promise.all(all.map((player) => player.see('Scores')))
  await look('final-reveal', all)
  await host.button('See the awards').click()
  await Promise.all(all.map((player) => player.see('Final scores')))
  await look('awards', all)
}

/** Everyone picks how they look while waiting for the start. */
async function changeLooks([ann, bob, cat, dot]: Player[]) {
  const own = (player: Player) => drawing(player.page.locator('.your-duck .avatar'))
  const asSeenBy = (viewer: Player, name: string) =>
    viewer.page.locator('.player-grid li').filter({ has: viewer.page.getByText(name, { exact: true }) }).locator('.avatar').innerHTML()
  const preview = (player: Player) => drawing(player.page.locator('.look-preview .avatar'))

  // Bob steps through a few ducks, starting with a tap on his own.
  const before = await own(bob)
  await bob.page.locator('.your-duck').click()
  await look('look', [bob])
  for (let i = 0; i < 3; i++) await bob.button('Next duck').click()
  const chosen = await preview(bob)
  assert.notEqual(chosen, before)
  await bob.button('Done').click()
  const bobOnAnns = ann.page.locator('.player-grid li').filter({ has: ann.page.getByText('Bob', { exact: true }) }).locator('.avatar')
  for (let i = 0; i < 50 && (await drawing(bobOnAnns)) !== chosen; i++) await ann.page.waitForTimeout(100)
  assert.equal(await drawing(bobOnAnns), chosen)
  assert.equal(await own(bob), chosen)

  // The host takes a photo, which everyone sees without closing the window.
  await ann.button('Change your look').click()
  await ann.page.locator('dialog input[type=file]').setInputFiles({ name: 'me.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(PORTRAIT) })
  await cat.page.locator('.player-grid img').nth(1).waitFor()
  await look('look-photo', [ann])
  await ann.button('Back to a duck').click()
  await ann.page.keyboard.press('Escape')
  await cat.page.locator('.player-grid img').nth(1).waitFor({ state: 'detached' })
  assert((await asSeenBy(cat, 'Ann')).includes('<svg'), 'Ann is a duck again')

  // Dot had a photo from the start, and stops to be a duck without closing.
  await dot.button('Change your look').click()
  await dot.button('Back to a duck').click()
  await look('look-duck', [dot])
  await cat.page.locator('.player-grid img').waitFor({ state: 'detached' })
  await dot.button('Done').click()
  // The choice is still there after a reload.
  await bob.page.reload()
  await bob.page.locator('.your-duck').waitFor()
  assert.equal(await own(bob), chosen)
}

async function typedGame(all: Player[]) {
  const [ann, bob, cat, dot] = all
  await ann.page.goto(server)
  await ann.see('Difficulty ratings added by us')
  await look('home', [ann])
  await ann.button('Screen info').click()
  await look('screen-info', [ann])
  await ann.button('Close').click()
  await ann.button('Trivia').click()
  await look('profile', [ann])
  await enterName(ann, 'Create the room')
  const code = await ann.page.locator('.room-code').innerText()
  console.log(`Typed game in room ${code}`)
  assert.equal(await ann.page.getByRole('switch', { name: /Open room/ }).getAttribute('aria-checked'), 'true')

  // Players don't choose whose ratings to use, see build-settings.ts.
  assert.equal(await ann.page.getByText('Difficulty ratings').count(), 0)
  await ann.button('Freeform').scrollIntoViewIfNeeded()
  await look('options', [ann])

  // Bob types the code, Cat follows the link, Dot adds a photo, the rest use the open rooms list.
  await bob.page.goto(server)
  await bob.page.getByLabel('Got a room code?').fill(code.toLowerCase())
  await bob.button('Join').click()
  await enterName(bob, 'Join the game')
  await cat.page.goto(`${server}/join/${code}`)
  // Cat wants the duck Ann has, and gets another one.
  const annsDuck = await drawing(ann.page.locator('.your-duck .avatar'))
  await cat.button('Change your look').click()
  for (let i = 0; i < 100 && (await drawing(cat.page.locator('.look-preview .avatar'))) !== annsDuck; i++) await cat.button('Next duck').click()
  await cat.button('Done').click()
  assert.equal(await drawing(cat.page.locator('.photo-picker .avatar')), annsDuck)
  await enterName(cat, 'Join the game')
  await cat.see('Someone already had your duck')
  assert.notEqual(await drawing(cat.page.locator('.your-duck .avatar')), annsDuck)
  await dot.page.goto(`${server}/join/${code}`)
  await dot.button('Change your look').click()
  await dot.see('If someone already has this duck')
  await look('profile-look', [dot])
  await dot.page.locator('input[type=file]').setInputFiles({ name: 'me.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(PORTRAIT) })
  await dot.button('Back to a duck').waitFor()
  await dot.button('Done').click()
  await dot.see('Looking good!')
  await look('profile-photo', [dot])
  await enterName(dot, 'Join the game')
  for (const player of all.slice(4)) {
    await player.page.goto(server)
    await player.button(new RegExp(`${ann.name}’s room`)).click()
    await enterName(player, 'Join the game')
  }
  await Promise.all(all.map((player) => player.see(`${all.length} of 20 ducks in the pond`)))
  await ann.page.locator('.player-grid img').waitFor() // Dot's photo has arrived
  await look('lobby', all)
  await changeLooks(all)

  await giveHelpers(ann, cat)
  const quiet = await cat.quackTones()
  await ann.button('Start the game').click()
  await Promise.all(all.map((player) => player.page.locator('.get-ready').waitFor()))
  await bob.see('Question 1 is next')
  await Promise.all(all.map((player) => player.see('Question 1 of 10')))
  assert.equal((await cat.quackTones()) - quiet, 3, 'a soft quack for each number')
  await look('question', all)
  await answer(ann, true, 10)
  await ann.see('Locked in!')
  await look('locked-in', [ann])
  await answer(bob, false, 9)
  // Listen on Cat's Chrome: the test version of WebKit needs a sound card.
  const tonesBefore = await cat.quackTones()
  await answer(cat, false, 3)
  for (const player of all.slice(3, -1)) await answer(player, true, 3)
  // Ann heckles Bob's answer: he hears it, and everyone who has answered sees it.
  const heard = await cat.quackTones()
  await ann.page.locator('.answer-button').first().click()
  await ann.page.getByRole('button', { name: 'Quack', exact: true }).click()
  await cat.page.locator('.answer-counts', { hasText: '1' }).waitFor()
  await look('heckled', [ann, cat])
  assert((await cat.quackTones()) > heard, 'Cat gave the same answer as Bob, and hears the heckle')
  assert.equal(await dot.page.locator('.answer-counts > *').count(), 1, 'Dot sees it too')
  assert.equal(await all.at(-1)!.page.locator('.answer-row').count(), 0, 'someone who is still thinking sees nothing')
  await ann.page.locator('.answer-button').first().click()
  const before = await whereThingsAre(ann)
  await answer(all.at(-1)!, true, 3)
  await Promise.all(all.map((player) => player.page.locator('.calculating').waitFor()))
  // Measured first: the suspense only lasts three seconds.
  assert.equal(JSON.stringify(await whereThingsAre(ann)), JSON.stringify(before), 'nothing moves during the suspense')
  await look('calculating', [ann])

  await Promise.all(all.map((player) => player.see('Scores')))
  await bob.see('Quack!')
  // First the old scores, then the rows slide to their new places.
  const order = (player: Player) => player.page.locator('.results strong').allInnerTexts()
  assert.deepEqual(await order(bob), all.map(({ name }) => name), 'in the order they joined, as nobody had points')
  assert((await bob.page.locator('.results .score').allInnerTexts()).every((text) => /0$/.test(text)), 'everyone still at 0')
  await bob.page.locator('.results[aria-busy=false]').waitFor()
  const [first, last] = [(await order(bob))[0], (await order(bob)).at(-1)]
  assert.deepEqual([first, last], ['Ann', 'Cat'], 'the most points on top, and Cat joined after Bob')
  await look('reveal', all)
  assert((await cat.quackTones()) > tonesBefore, 'a wrong answer quacks')
  assert.equal(await ann.quackTones(), 4, 'a right answer does not: Ann heard the countdown and their own heckle')
  await cat.page.reload() // no replay
  await cat.page.locator('.results').waitFor()
  assert.equal(await cat.page.locator('.results').getAttribute('aria-busy'), 'false')
  assert.equal((await order(cat))[0], 'Ann')
  assert.equal(await scoreOf(ann, 'Bob'), 0)

  // The host changes a result.
  await ann.button(/^Mark Bob right/).click()
  await bob.see('Right!')
  assert.equal(await scoreOf(bob, 'Bob'), 9)
  await look('reveal-corrected', [ann, bob])

  // A skipped question comes back with all wagers intact.
  const skipped = await ann.page.locator('.answer-question').innerText()
  await ann.button('Bad question? Skip it').click()
  await ann.see('Skip this question?')
  await look('confirm-skip', [ann])
  for (let i = 0; i < 5; i++) {
    await ann.page.keyboard.press('Tab')
    const isOutside = await ann.page.evaluate(() => document.activeElement !== document.body && !document.activeElement!.closest('dialog'))
    assert(!isOutside, 'the focus stays inside the confirm window')
  }
  await ann.page.keyboard.press('Escape')
  await ann.page.getByRole('dialog').waitFor({ state: 'detached' })
  await ann.button('Bad question? Skip it').click()
  await ann.button('Skip it').click()
  await Promise.all(all.map((player) => player.page.locator('h1.question').waitFor()))
  assert.notEqual(await ann.page.locator('h1.question').innerText(), skipped)
  assert.equal(await ann.page.locator('.wager.used').count(), 0)

  const shown: string[] = []
  for (let round = 1; round <= 10; round++) {
    await Promise.all(all.map((player) => player.see(`Question ${round} of 10`)))
    const difficulty = (await ann.page.locator('.category span').innerText()).toLowerCase()
    assert.equal(difficulty, (await readQuestion(ann)).everyday!.typed, 'the phone shows our own rating')
    shown.push(difficulty)
    if (round === 6) {
      await cat.page.reload()
      await cat.see('Question 6 of 10')
      assert.equal(await cat.page.locator('.wager.used').count(), 5, 'a reloaded phone still has its wagers')
      await look('after-reload', [cat])
    }
    for (const [index, player] of all.entries()) {
      if (round === 2 && player === cat) await useHelpers(cat, ann, [bob, dot])
      await answer(player, (round + index) % 3 !== 0, round)
    }
    await Promise.all(all.map((player) => player.see('Scores')))
    await noteJokes(all)
    if (await ann.page.locator('.streak-badge').count()) await look(`streak-${round}`, [ann])
    await ann.button(round === 10 ? 'On to the Quackpot' : 'Next question').click()
  }
  assert.deepEqual(DIFFICULTIES.map((difficulty) => shown.filter((other) => other === difficulty).length), [5, 4, 1], 'a mixed game is 5 easy, 4 medium, 1 hard')
  await playFinal(all, ann)

  // The winner picks a category, and the host starts again.
  const pickers: Player[] = []
  for (const player of all) if (await player.page.getByText('You pick the next category').count()) pickers.push(player)
  assert.equal(pickers.length, 1, 'one player picks the next category')
  await pickers[0].page.getByLabel('Category').selectOption('Arts & Books')
  const others = all.filter((player) => player !== pickers[0])
  await Promise.all(others.map((player) => player.see(`${pickers[0].name} picked Arts & Books.`)))
  await ann.button('Play again').click()
  await Promise.all(all.map((player) => player.see('Question 1 of 10')))
  assert.equal((await readQuestion(ann)).category, 'Arts & Books')

  // Nobody presses the button in time: what is on screen gets sent.
  await bob.page.locator('.wagers').getByRole('button', { name: '7', exact: true }).click()
  for (const player of all.slice(2)) await leave(player, /You will lose your score/)
  await ann.page.getByText('Scores').waitFor({ timeout: 45_000 })
  await look('reveal-timeout', [ann, bob])
}

async function choiceGame(all: Player[]) {
  const [ann, ...others] = all
  // Ann hosts, so Bob takes over; he closes the room as the last one out.
  await leave(ann, /Another player becomes the host/)
  await others[0].see('You’re the host now')
  await leave(others[0], /the room will close/)
  const code = await createRoom(ann)
  console.log(`Multiple choice game in room ${code}`)
  await ann.button('Multiple choice').click()
  await ann.button('5').click()
  await ann.page.locator('.choice button[aria-pressed=true]', { hasText: /^5$/ }).waitFor()

  // The family mix comes first, starts on easy, and gives the difficulty back.
  const category = ann.page.getByLabel('Category')
  const isOn = async (difficulty: string) => (await ann.button(difficulty).getAttribute('aria-pressed')) === 'true'
  assert.equal(await category.locator('option').first().innerText(), 'Family mix')
  await ann.button('Hard').click()
  await category.selectOption('Family mix')
  await ann.see(/^Mixes Animals/)
  assert(await isOn('Easy'), 'the family mix starts on easy')
  await category.scrollIntoViewIfNeeded()
  await look('family-mix', [ann])
  await category.selectOption('Movies, TV & Celebrities')
  await ann.page.getByText(/^Mixes Animals/).waitFor({ state: 'detached' })
  await look('long-category', [ann])
  await category.selectOption('A bit of everything')
  await ann.page.getByText(/^Mixes Animals/).waitFor({ state: 'detached' })
  assert(await isOn('Hard'), 'leaving the family mix puts the difficulty back')
  await ann.button('Mixed').click()
  for (const player of others) {
    await player.page.goto(`${server}/join/${code}`)
    await enterName(player, 'Join the game')
  }
  await Promise.all(all.map((player) => player.see(`${all.length} of 20 ducks in the pond`)))
  await others[0].see('Multiple choice')
  await giveHelpers(ann, others[2])
  await ann.button('Start the game').click()

  for (let round = 1; round <= 5; round++) {
    await Promise.all(all.map((player) => player.see(`Question ${round} of 5`)))
    if (round <= 3) await look(`choice-question-${round}`, all)
    for (const [index, player] of all.entries()) {
      if (round === 2 && player === others[2]) await useHelpers(player, others[0], [ann, others[1]])
      await answer(player, (round * index) % 2 === 0, 6 - round)
    }
    await Promise.all(all.map((player) => player.see('Scores')))
    if (round === 1) await look('choice-reveal', all)
    await noteJokes(all)
    if (await ann.page.locator('.streak-badge').count()) await look(`streak-${round}`, [ann])
    await ann.button(round === 5 ? 'On to the Quackpot' : 'Next question').click()
  }
  await playFinal(all, ann, ['10', '5', '0'])

  // The host leaves in the middle of the next game, on the results screen.
  const [bob] = others
  await ann.button('Change the game options').click()
  await ann.see('Game options')
  // The invitation is folded away after the first game, and opens with a tap.
  const invite = ann.page.getByRole('button', { name: `Room code ${code}` })
  assert.equal(await invite.getAttribute('aria-expanded'), 'false')
  assert.equal(await ann.page.locator('.qr-code').count(), 0)
  await look('invite-folded', [ann, bob])
  await invite.click()
  await ann.page.locator('.qr-code').waitFor()
  const heckles = ann.page.getByRole('switch', { name: /Heckles/ })
  assert.equal(await heckles.getAttribute('aria-checked'), 'true')
  await heckles.click()
  await ann.page.locator('[role=switch][aria-checked=false]', { hasText: 'Heckles' }).waitFor()
  await ann.button('Remove Dot').click()
  await ann.see('Remove Dot?')
  await look('confirm-remove', [ann])
  await ann.button('Keep').click()
  await ann.button('Start the game').click()
  await Promise.all(all.map((player) => player.see('Question 1 of 5')))
  for (const player of all) await answer(player, true, 5)
  await Promise.all(all.map((player) => player.see('Scores')))
  await ann.button('Leave the game').click()
  await look('confirm-leave-host', [ann])
  await ann.button('Stay').click()
  await leave(ann, /Another player becomes the host/)
  await bob.see('You’re the host now')
  await others[1].see('Bob is the host now')
  await look('new-host', [bob, others[1]])
  await bob.button('OK').click()
  await bob.button('Next question').click()
  await Promise.all(others.map((player) => player.see('Question 2 of 5')))
  for (const player of others) await answer(player, true, 4)
  await Promise.all(others.map((player) => player.see('Scores')))
  assert.equal(await scoreOf(bob, 'Bob'), 9)

  // Ann comes back to the same room, and is the host again.
  await ann.page.goto(`${server}/join/${code}`)
  await enterName(ann, 'Join the game')
  await ann.button('Next question').waitFor()
  await bob.see('Ann is the host now')
  await look('host-is-back', [ann, bob])

}

/** A game of Quackronym, with one round of twelve and one of six. */
async function wordGame(all: Player[]) {
  const [ann, bob, cat, dot, ellie] = all
  await ann.page.goto(server)
  await bob.page.goto(server)
  await bob.see('Start a game')
  await look('words-home', [ann, bob])
  await ann.button('Quackronym').click()
  await enterName(ann, 'Create the room')
  const code = await ann.page.locator('.room-code').innerText()
  console.log(`Quackronym in room ${code}`)
  for (const player of all.slice(1)) {
    await player.page.goto(`${server}/join/${code}`)
    await enterName(player, 'Join the game')
  }
  await Promise.all(all.map((player) => player.see(`${all.length} of 20 ducks in the pond`)))
  await ann.page.getByRole('group', { name: 'Rounds' }).getByRole('button', { name: '2' }).click()
  await bob.see('2 rounds, each with a new letter')
  await look('words-lobby', [ann, bob])
  await ann.button('Mini: 3').click()
  await bob.see('Mini game: 3 categories in 45 seconds')
  await look('words-lobby-mini', [ann])
  await ann.button('12').click()
  await bob.see('12 categories in 3 minutes')
  await ann.button('Start the game').click()

  for (let round = 1; round <= 2; round++) {
    await Promise.all(all.map((player) => player.page.locator('.laid').waitFor()))
    await ann.page.waitForTimeout(1000) // for the shell to fly off
    const letter = (await ann.page.locator('.laid .egg text').textContent())!.trim()
    if (round === 1) await look('words-letter', all.slice(0, 2))
    await Promise.all(all.map((player) => player.page.locator('.word-field input').first().waitFor()))
    const fill = async (player: Player, answers: string[]) => {
      for (const [index, answer] of answers.entries()) if (answer) await player.page.locator('.word-field input').nth(index).fill(answer)
    }
    const other = letter === 'Z' ? 'X' : 'Z'
    await fill(ann, [`${letter}umble`, `${letter}ig ${letter}ag`, `${letter}oop`, `${letter}umble`])
    await ann.see('Used')
    await ann.see('+2')
    await fill(bob, [`${letter}umbles`, `${letter}ocks`, `${other}ebra`])
    await bob.see(new RegExp(`^(Not ${letter}|Last name\\?)$`)) // the second if the category is about people
    if (round === 1) {
      await look('words-writing', all)
      // Enter goes to the next field.
      await ann.page.locator('.word-field input').first().press('Enter')
      assert.equal(await ann.page.evaluate(() => document.activeElement?.id), 'word-1')
      // What was written survives a reload.
      await bob.page.waitForTimeout(3500)
      await bob.page.reload()
      await bob.page.locator('.word-field input').first().waitFor()
      assert.equal(await bob.page.locator('.word-field input').nth(1).inputValue(), `${letter}ocks`)
    }
    for (const player of [cat, dot, ellie]) await fill(player, [`${letter}${player.name.slice(-3)}`])
    await ann.button(/^Done with/).click()
    await ann.see('Pens down!')
    if (round === 1) await look('words-written', [ann])
    await ann.button('Wait, one more thing').click()
    assert.equal(await ann.page.locator('.word-field input').first().inputValue(), `${letter}umble`)
    for (const player of all) await player.button(/^Done with/).click()

    await Promise.all(all.map((player) => player.see('Category 1 of 12')))
    await cat.see('Same answer, no points')
    if (round === 1) await look('words-review', all)
    await ann.button('Next category').click()
    await Promise.all(all.map((player) => player.see('Category 2 of 12')))
    // Bob's answer goes, with three votes of the four others.
    const bobs = (player: Player) => player.page.locator('.answer-button', { hasText: 'ocks' })
    const thumb = (player: Player, which: string) => player.page.locator('.answer-row', { hasText: 'ocks' }).getByRole('button', { name: new RegExp(`^Thumbs ${which}`) })
    await thumb(dot, 'up').click()
    for (const player of [cat, dot, ellie]) {
      await thumb(player, 'down').click()
      await player.page.locator('.thumb.down[aria-pressed=true]').waitFor()
    }
    await bob.see('Voted out by Cat, Dot and Grandma Ellie')
    assert(await thumb(bob, 'down').isDisabled(), 'not on your own answer')
    if (round === 1) {
      await look('words-voted-out', all)
      await bobs(cat).click()
      await cat.button('Ha!').click()
      await bob.page.locator('.answer-counts', { hasText: '1' }).waitFor()
      await bobs(ann).click()
      await ann.button('Host: count it').click()
      await bob.see('The host let it in')
      await look('words-overruled', [ann, bob])
    }
    await ann.button('Next category').click()
    await bob.see(`Doesn’t start with ${letter}`)
    for (let number = 4; number <= 12; number++) {
      await ann.button('Next category').click()
      await Promise.all(all.map((player) => player.see(`Category ${number} of 12`)))
      if (number === 5 && round === 1) await look('words-nobody', [ann])
    }
    await ann.button('See the scores').click()
    await Promise.all(all.map((player) => player.see('Scores')))
    // Ann: two words with the letter are two points, plus one, and the first and last don't count.
    await ann.see('3 points')
    assert.equal(await scoreOf(bob, 'Ann'), 3 * round)
    assert.equal(await scoreOf(ann, 'Bob'), 1)
    if (round === 1) {
      await look('words-scores', all)
      // Three look back from the scores: with their thumbs Ann loses two points, and gets them back.
      const anns = (player: Player, which: string) => player.page.locator('.answer-row', { hasText: 'ag' }).getByRole('button', { name: new RegExp(`^Thumbs ${which}`) })
      for (const player of [cat, dot, ellie]) {
        await player.button('Back to the answers').click()
        await player.see('Back to 12 of 12')
        for (let number = 11; number >= 2; number--) {
          await player.button('Previous category').click()
          await player.see(`Back to ${number} of 12`)
        }
        await anns(player, 'down').click()
      }
      await cat.see('Voted out by you, Dot and Grandma Ellie')
      await look('words-look-back', [cat, dot])
      assert.equal(await scoreOf(ann, 'Ann'), 1)
      await anns(cat, 'up').click()
      await dot.see('2 of 3 thumbs down: you and Grandma Ellie')
      assert.equal(await scoreOf(ann, 'Ann'), 3)
      await cat.button('To the scores').click()
      await cat.see('Scores')
    }
    if (round === 1) {
      await ann.button('End game').click()
      await look('words-end-game', [ann])
      await ann.button('Play on').click()
    }
    await ann.button(round === 1 ? 'Next round' : 'See the awards').click()
  }
  await Promise.all(all.map((player) => player.see('Final scores')))
  await look('words-awards', all)

  // A mini game that the host ends after one round.
  await ann.button('Change the game options').click()
  await ann.button('Mini: 3').click()
  await bob.see('Mini game: 3 categories in 45 seconds')
  await ann.button('Start the game').click()
  await Promise.all(all.map((player) => player.page.locator('.word-field input').first().waitFor()))
  assert.equal(await ann.page.locator('.word-field input').count(), 3)
  for (const player of all) {
    await player.page.locator('.word-field input').first().fill('Quack')
    await player.button(/^Done with/).click()
  }
  for (const next of ['Next category', 'Next category', 'See the scores']) await ann.button(next).click()
  await ann.button('End game').click()
  await ann.page.getByRole('dialog').getByRole('button', { name: 'End game' }).click()
  await Promise.all(all.map((player) => player.see('Final scores')))
}

/** Shows pretend rooms at a few sizes, with the longest questions and 20 players. */
async function worstCases(browser: Browser, name: string, viewport: Size, withQuestions = true, onlyWords = false) {
  const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  const page = await context.newPage()
  const player = new Player(name, page)
  page.on('pageerror', (error) => problems.add(`${name}: page error: ${error.message}`))
  let show: (view: RoomView, heckles?: ServerMessage) => void = () => {}
  await page.addInitScript(() => localStorage.setItem('quackpot.name', 'Me'))
  await page.addInitScript(() => localStorage.setItem('quackpot.room', 'WXYZ'))
  await page.routeWebSocket(/\/socket$/, (socket) => {
    show = (view, heckles) => {
      socket.send(JSON.stringify({ type: 'room', room: view }))
      if (heckles) socket.send(JSON.stringify(heckles))
    }
    socket.onMessage((message) => {
      if (message === 'ping') socket.send('pong')
      else if (String(message).includes('"join"')) show(fullest[0].view)
    })
  })
  const fullest = [...(onlyWords ? [] : fullestScreens(questions)), ...fullestWordScreens(20), ...fullestWordScreens(2)]
  await page.goto(`${server}/join/WXYZ`)
  await page.locator('.top-bar').waitFor()
  for (const { name: screen, view, heckles, opens = [] } of fullest) {
    show(view, heckles)
    await page.waitForTimeout(150)
    await look(`fullest-${screen}`, [player])
    for (const button of opens) {
      await player.button(new RegExp(`^${button}`)).click()
      await page.locator('dialog').waitFor()
      await look(`fullest-${screen}-${button.toLowerCase().replace(/ /g, '-')}`, [player])
      await page.keyboard.press('Escape')
      await page.locator('dialog').waitFor({ state: 'detached' })
    }
    // The biggest answer opened, to heckle it or vote on it.
    if ((screen.startsWith('locked-in') || screen.startsWith('words-review')) && (await page.locator('.answer-button').count())) {
      await page.locator('.answer-button').first().click()
      await page.locator('.heckle-buttons, .row-actions').first().waitFor()
      await look(`fullest-${screen}-open`, [player])
      await page.locator('.answer-button').first().click()
    }
  }
  // While typing with the keyboard open, helpers and what they said stay in view.
  if (viewport.width < 600) {
    for (const { name: screen, view } of fullest.filter((one) => one.name === 'helpers-typed-20' || one.name === 'helpers-typed-used')) {
      show(view)
      await page.locator('.answer-input').click()
      await page.setViewportSize({ width: viewport.width, height: viewport.height - 260 })
      await page.waitForTimeout(250)
      await look(`keyboard-${screen}`, [player])
      await page.setViewportSize(viewport)
      await page.waitForTimeout(100)
    }
  }
  if (viewport.width < 600) {
    show(fullest.find((one) => one.name === 'words-writing-20')!.view)
    const fields = page.locator('.word-field input')
    await fields.first().click() // the keyboard only comes after a tap
    await page.setViewportSize({ width: viewport.width, height: viewport.height - 260 })
    await page.waitForTimeout(100)
    for (const place of [0, 5]) {
      await fields.nth(place).click()
      await fields.nth(place).fill(place ? 'Waffles' : 'Pancakes')
      await page.waitForTimeout(250)
      const isInView = await fields.nth(place).evaluate((field) => {
        const [box, label] = [field.getBoundingClientRect(), field.closest('li')!.querySelector('label')!.getBoundingClientRect()]
        const list = document.querySelector('.content')!.getBoundingClientRect()
        return label.top >= list.top - 1 && box.bottom <= list.bottom + 1
      })
      if (!isInView) problems.add(`${name}: category ${place + 1} is not in view while typing`)
      await look(`keyboard-words-${place}`, [player])
    }
    await page.setViewportSize(viewport)
    await page.waitForTimeout(250) // the host's notice comes back with it
  }
  if (!withQuestions) return context.close()

  // One of those rooms had another host. That notice would take up space.
  if (await player.button('OK').count()) await player.button('OK').click()

  // Every 12th question, and all the long ones, as each kind of question screen.
  const sample = questions.filter((question, index) => index % 12 === 0 || question.text.length > 190)
  const tooLong: Record<string, number> = {}
  let smallest = 30
  const measure = async (kind: string) => {
    const { missing, size } = await page.evaluate(() => {
      const content = document.querySelector('.content')!
      const heading = document.querySelector<HTMLElement>('h1.question')!
      const missing = Math.max(content.scrollHeight - content.clientHeight, heading.scrollHeight - heading.clientHeight)
      return { missing, size: parseFloat(heading.style.fontSize) }
    })
    tooLong[kind] = (tooLong[kind] ?? 0) + (missing > 1 ? 1 : 0)
    smallest = Math.min(smallest, size)
  }
  const appears = (question: Question) => page.waitForFunction((text) => document.querySelector('h1.question')?.textContent === text, question.text)
  for (const question of sample) {
    if (question.kind === 'choice') {
      show(showQuestion(question, 'choice', false))
      await appears(question)
      await measure('options')
      await page.locator('.options button').first().click()
      await measure('wagers')
    }
    // Two helpers next to the main button, and what they said above the answer.
    if (question.kind === 'choice' && !needsChoices(question)) {
      const text = `${question.text}   `
      show(withHelpers({ ...question, text }, 'typed', false, 2, true, 'Leonardo da Vinci'))
      await page.waitForFunction((text) => document.querySelector('h1.question')?.textContent === text, text)
      await measure('typed with two clues')
    }
    show(showQuestion({ ...question, text: `${question.text} ` }, question.kind === 'choice' ? 'typed' : 'choice', question.kind === 'choice'))
    await page.waitForFunction((text) => document.querySelector('h1.question')?.textContent === text, `${question.text} `)
    await measure(question.kind === 'choice' ? 'typed' : 'true or false')
  }
  const counts = Object.entries(tooLong).map(([kind, count]) => `${kind} ${count}`).join(', ')
  console.log(`${viewport.width}x${viewport.height}: ${sample.length} questions, smallest text ${smallest}px, still have to scroll: ${counts}`)

  // Fifteen wagers, on the same questions.
  const tooLongWith15: Record<string, number> = {}
  for (const [index, question] of sample.entries()) {
    if (question.kind !== 'choice') continue
    const mode = index % 2 ? 'typed' : 'choice'
    show(showQuestion({ ...question, text: `${question.text}  ` }, mode, false, 15))
    await page.waitForFunction((text) => document.querySelector('h1.question')?.textContent === text, `${question.text}  `)
    if (mode === 'choice') await page.locator('.options button').first().click()
    const missing = await page.evaluate(() => {
      const [content, heading] = [document.querySelector('.content')!, document.querySelector('h1.question')!]
      return Math.max(content.scrollHeight - content.clientHeight, heading.scrollHeight - heading.clientHeight)
    })
    if (missing > 1) tooLongWith15[mode] = (tooLongWith15[mode] ?? 0) + 1
    if (index % 100 === 0) await look(`fifteen-${mode}-${index}`, [player])
  }
  console.log(`  with 15 wagers, still have to scroll: typed ${tooLongWith15.typed ?? 0}, multiple choice ${tooLongWith15.choice ?? 0}`)

  // Typing, with the keyboard taking 260 pixels.
  const typed = sample.filter((question) => question.kind === 'choice').sort((a, b) => b.text.length - a.text.length)[40]
  show(showQuestion(typed, 'typed', false))
  await appears(typed)
  await page.locator('.answer-input').click()
  await page.setViewportSize({ width: viewport.width, height: viewport.height - 260 })
  await page.locator('.answer-input').fill('my answer')
  await page.waitForTimeout(200)
  await look('typing', [player])
  await context.close()
}

/**
 * An iPhone opened from the home screen, which may report less height than the
 * screen has, and change its mind. The main button must never be cut off.
 */
async function iphoneApp(browser: Browser) {
  for (const [first, then] of [[852, 852], [793, 793], [852, 793], [793, 852], [852, 759]]) {
    const context = await browser.newContext({ viewport: { width: 393, height: first }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
    const page = await context.newPage()
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { value: true })
      Object.defineProperty(screen, 'height', { value: 852 })
    })
    await page.goto(server)
    // The strips for the clock and the home bar.
    await page.addStyleTag({ content: ':root { --inset-top: 59px !important; --inset-bottom: 34px !important }' })
    await page.getByRole('button', { name: 'Trivia' }).click()
    await page.setViewportSize({ width: 393, height: then })
    await page.getByLabel('Your name').fill('Zoë')
    await page.getByRole('button', { name: 'Create the room' }).click()
    const button = page.getByRole('button', { name: 'Start the game' })
    await button.waitFor()
    const bottom = await button.evaluate((element) => element.getBoundingClientRect().bottom)
    // Above the home bar, with a small gap: 12 to 34 points from the end of the screen or page.
    if (bottom > then - 12 + 0.5) problems.add(`home screen iPhone, ${first} then ${then}: the button ends at ${bottom}`)
    if (bottom < then - 34 - 0.5) problems.add(`home screen iPhone, ${first} then ${then}: a gap of ${then - bottom} below the button`)
    await page.screenshot({ path: `${screens}/00-iphone-app-${first}-${then}.png` })
    await page.getByRole('button', { name: 'Leave the game' }).click()
    await page.getByRole('dialog').getByRole('button', { name: /^Leave the/ }).click()
    await context.close()
  }
}

/**
 * Sitting on the first screen for a minute: nothing may reload or move. Also
 * when something that isn't ours is blocked, like the statistics script that
 * Cloudflare adds to the page and ad blockers stop, and when the list of open
 * rooms fails.
 */
async function sitsStill(browser: Browser, name: string) {
  const rooms = [{ code: 'QXYZ', game: 'trivia', hostName: 'Nana', playerCount: 3, isPlaying: false }]
  const answers = { 'no rooms': { json: [] }, 'open rooms': { json: rooms }, 'too many requests': { status: 429, body: 'Slow down' }, 'server trouble': { status: 500, json: { message: 'Oops' } } }
  await Promise.all(
    Object.entries(answers).map(async ([what, answer]) => {
      const context = await browser.newContext({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true })
      const page = await context.newPage()
      let loads = 0
      page.on('load', () => loads++)
      await page.route('**/api/rooms', (route) => route.fulfill(answer))
      await page.route('https://statistics.example/**', (route) => route.abort())
      await page.route(server, async (route) => {
        const html = await (await route.fetch()).text()
        await route.fulfill({ contentType: 'text/html', body: html.replace('</body>', '<script type="module" src="https://statistics.example/beacon.min.js"></script></body>') })
      })
      await page.goto(server)
      await page.locator('.build').waitFor()
      await page.waitForTimeout(3000)
      await page.evaluate(() => {
        const watched = window as unknown as { changes: number }
        watched.changes = 0
        new MutationObserver((list) => (watched.changes += list.length)).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
      })
      await page.waitForTimeout(60_000)
      if (loads !== 1) problems.add(`first screen, ${what} (${name}): loaded ${loads} times in a minute`)
      const changes = await page.evaluate(() => (window as unknown as { changes?: number }).changes)
      if (changes !== 0) problems.add(`first screen, ${what} (${name}): ${changes ?? 'unknown'} changes on the page in a minute`)
      await context.close()
    }),
  )
}

/** Writing a whole list on an iPhone without ever closing the keyboard: the timer, your field and the next category stay in view. */
async function iphoneTyping(browser: Browser) {
  const view = fullestWordScreens(5).find(({ name }) => name === 'words-writing-5')!.view
  const phones = [['se', 375, 553, 260], ['iphone', 390, 664, 300], ['max', 440, 790, 250]] as const
  for (const [phone, width, height, keyboard] of phones) {
    for (const how of ['enter', 'arrows', 'slides'] as const) {
      const context = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
      const page = await context.newPage()
      await addIphoneKeyboard(page, keyboard, how === 'slides')
      await page.addInitScript(() => {
        localStorage.setItem('quackpot.name', 'Me')
        localStorage.setItem('quackpot.room', 'WXYZ')
      })
      await page.routeWebSocket(/\/socket$/, (socket) => {
        socket.onMessage((message) => {
          if (message === 'ping') socket.send('pong')
          else if (String(message).includes('"join"')) socket.send(JSON.stringify({ type: 'room', room: view }))
        })
      })
      await page.goto(`${server}/join/WXYZ`)
      const fields = page.locator('.word-field input')
      await fields.first().click()
      for (let index = 0; index < 12; index++) {
        await page.waitForTimeout(600)
        const seen = await seenAboveKeyboard(page)
        const hidden = await page.evaluate(
          ({ top, height, index }) => {
            const list = document.querySelector('.content')!.getBoundingClientRect()
            const isSeen = (element: Element | undefined, from: number) => {
              const box = element?.getBoundingClientRect()
              return !box || (box.top >= Math.max(top, from) - 1 && box.bottom <= top + height + 1)
            }
            const labels = document.querySelectorAll('.word-list label')
            const things = { timer: isSeen(document.querySelector('.letter-bar')!, 0), field: isSeen(document.activeElement!, list.top), category: isSeen(labels[index], list.top), 'next category': isSeen(labels[index + 1], list.top) }
            return Object.entries(things).filter(([, isSeen]) => !isSeen).map(([name]) => name)
          },
          { ...seen, index },
        )
        for (const thing of hidden) {
          if (phone === 'se' && thing === 'next category') continue // only its first line fits
          problems.add(`typing on ${phone}, ${how}, category ${index + 1}: the ${thing} is out of view`)
        }
        if (index === 10) await page.screenshot({ path: `${screens}/00-typing-${phone}-${how}.png`, clip: { x: 0, y: seen.top, width, height: seen.height } })
        // Enter, or the arrows above the keyboard, which the page doesn't hear about.
        if (how === 'enter') await page.keyboard.press('Enter')
        else if (index < 11) await fields.nth(index + 1).evaluate((field: HTMLInputElement) => field.focus())
      }
      await fields.last().evaluate((field: HTMLInputElement) => field.blur())
      await page.waitForTimeout(600)
      const end = await page.locator('.bottom .button').evaluate((button) => button.getBoundingClientRect().bottom)
      if (end > height || end < height - 40) problems.add(`typing on ${phone}, ${how}: the button ends at ${end} of ${height} without the keyboard`)
      await context.close()
    }
  }
}

/** Right after an update the game's own file may be missing. Then the page is empty, and loads again. */
async function repairsItself(browser: Browser) {
  const page = await (await browser.newContext()).newPage()
  let loads = 0
  page.on('load', () => loads++)
  await page.route(server, async (route) => {
    const html = await (await route.fetch()).text()
    const isMissing = loads < 2
    await route.fulfill({ contentType: 'text/html', body: isMissing ? html.replace(/src="\/src\/main\.tsx[^"]*"/, 'src="/assets/index-missing.js"') : html })
  })
  await page.route('**/assets/index-missing.js', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
  await page.goto(server)
  await page.locator('.build').waitFor({ timeout: 20_000 })
  await page.waitForTimeout(5000)
  assert.equal(loads, 3, 'two loads without the file, one with, and then no more')
  await page.context().close()
}

/**
 * A phone that hears from the server that there is a new version. It reloads
 * where that costs nothing, once, and ends up where it was.
 */
async function refreshes(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  const player = new Player('Refresher', page)
  page.on('pageerror', (error) => problems.add(`Refresher: page error: ${error.message}`))
  let loads = 0
  let build = 'testing' // what the server says; the page itself stays "testing"
  let phase: string | null = null
  page.on('load', () => loads++)
  await page.route('**/api/info', async (route) => {
    const info = await (await route.fetch()).json()
    await route.fulfill({ json: { ...info, build } })
  })
  await page.routeWebSocket(/\/socket$/, (socket) => {
    const real = socket.connectToServer()
    real.onMessage((message) => {
      const text = String(message).replace('"build":"testing"', `"build":"${build}"`)
      socket.send(phase && text.startsWith('{"type":"room"') ? text.replace(/"phase":"\w+"/, `"phase":"${phase}"`) : text)
    })
  })
  const comesToFront = () => page.evaluate(() => void window.dispatchEvent(new Event('pageshow')))
  const expectLoads = async (count: number, why: string) => {
    for (let i = 0; i < 40 && loads < count; i++) await page.waitForTimeout(100)
    await page.waitForTimeout(1500) // and no more than that
    assert.equal(loads, count, why)
  }

  await page.goto(server)
  await player.see('testing')
  await look('build', [player])
  await comesToFront()
  await expectLoads(1, 'the same version: nothing happens')
  build = 'newer01'
  await page.getByLabel('Got a room code?').fill('AB')
  await comesToFront()
  await expectLoads(1, 'not while a code is being typed')
  await page.getByLabel('Got a room code?').fill('')
  await page.getByLabel('Got a room code?').blur()
  await comesToFront()
  await expectLoads(2, 'on the first screen it reloads')
  await comesToFront()
  await expectLoads(2, 'but only once, even if it still gets the old version')

  // In the lobby, back to the same room as the host.
  await player.button('Trivia').click()
  await enterName(player, 'Create the room')
  const code = await page.locator('.room-code').innerText()
  await player.button('5').click()
  await page.locator('.choice button[aria-pressed=true]', { hasText: /^5$/ }).waitFor()
  await player.button('Change your look').click()
  build = 'newer02'
  await player.button('Next duck').click()
  await expectLoads(2, 'not while choosing a look')
  const duck = await drawing(page.locator('.look-preview .avatar'))
  await player.button('Done').click()
  await expectLoads(3, 'in the lobby it reloads')
  assert.equal(await page.locator('.room-code').innerText(), code)
  assert.equal(await drawing(page.locator('.your-duck .avatar')), duck)

  // Not in the middle of a game, but at the awards.
  await player.button('Multiple choice').click()
  await player.button('Start the game').click()
  await player.page.locator('.get-ready').waitFor()
  build = 'newer03'
  for (let round = 1; round <= 5; round++) {
    await player.see(`Question ${round} of 5`)
    await answer(player, true, round)
    await player.button(round === 5 ? 'On to the Quackpot' : 'Next question').click()
  }
  await player.button('Easy').click()
  await player.button('10').click()
  await player.see(/You bet/)
  await comesToFront()
  await answer(player, true, null)
  await player.button('See the awards').waitFor()
  assert.equal(loads, 3, 'never during a game')
  await player.button('See the awards').click()
  await expectLoads(4, 'at the awards it reloads')
  await player.see('Final scores')
  assert.equal(await scoreOf(player, 'Refresher'), 25)

  // A screen this version doesn't know.
  build = 'newer04'
  phase = 'mystery'
  await player.button('Play again').click()
  await expectLoads(5, 'an unknown screen reloads at once, and only once')
  await context.close()
}

const PORTRAIT = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200"><rect width="900" height="1200" fill="#7a9"/><circle cx="450" cy="560" r="260" fill="#e8b98a"/><circle cx="360" cy="520" r="26"/><circle cx="540" cy="520" r="26"/><path d="M340 660q110 90 220 0" fill="none" stroke="#000" stroke-width="18"/></svg>`

rmSync(screens, { recursive: true, force: true })
mkdirSync(screens, { recursive: true })
// Chrome is careful with pages that a test has changed, when they are on a home network.
const chrome = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks'] })
const safari = await webkit.launch()
const all = [
  await Player.create('Ann', chrome, { width: 360, height: 560 }),
  await Player.create('Bob', safari, { width: 390, height: 664 }),
  await Player.create('Cat', chrome, { width: 412, height: 750 }),
  await Player.create('Dot', safari, { width: 375, height: 550 }),
  await Player.create('Grandma Ellie', chrome, { width: 1280, height: 800 }),
]
const onlyWords = process.argv.includes('words')
async function playWords() {
  const others = [await Player.create('Ann', chrome, { width: 360, height: 560 }), await Player.create('Bob', safari, { width: 390, height: 664 }), ...(await Promise.all([Player.create('Cat', chrome, { width: 412, height: 750 }), Player.create('Dot', safari, { width: 375, height: 550 }), Player.create('Grandma Ellie', chrome, { width: 1280, height: 800 })]))]
  try {
    await wordGame(others)
  } catch (error) {
    for (const { name, page } of others) await page.screenshot({ path: `${screens}/failed-words-${name}.png` }).catch(() => {})
    throw error
  }
  // Everyone out, or the next game finds two rooms of Ann's.
  await Promise.all(others.map(({ page }) => page.context().close()))
}
try {
  await playWords()
  await iphoneTyping(safari)
  if (onlyWords) {
    await worstCases(chrome, 'small', { width: 360, height: 560 }, false, true)
    await worstCases(safari, 'iphone', { width: 390, height: 664 }, false, true)
    await finish()
  }
  await worstCases(chrome, 'small', { width: 360, height: 560 })
  await worstCases(safari, 'iphone-se', { width: 375, height: 550 })
  await worstCases(safari, 'iphone', { width: 390, height: 664 })
  // The same full screens at a few more sizes.
  await worstCases(safari, 'iphone-8', { width: 375, height: 667 }, false)
  await worstCases(safari, 'iphone-14', { width: 390, height: 844 }, false)
  await worstCases(chrome, 'laptop', { width: 1280, height: 800 }, false)
  await iphoneApp(safari)
  await Promise.all([sitsStill(chrome, 'chrome'), sitsStill(safari, 'safari'), repairsItself(chrome), repairsItself(safari)])
  await refreshes(chrome)
  await typedGame(all)
  await choiceGame(all)
} catch (error) {
  for (const { name, page } of all) await page.screenshot({ path: `${screens}/failed-${name}.png` }).catch(() => {})
  problems.add(`Stopped early: ${(error as Error).stack}`)
}
await finish()

/** Says what went wrong, if anything. */
async function finish(): Promise<never> {
  await chrome.close()
  await safari.close()
  testServer.stop()

  const badges = [...jokesSeen].filter((text) => text.includes(' in a row'))
  if (badges.length === 0 && !onlyWords) problems.add('no streak badge appeared, though Ann got ten right in a row')
  console.log(`Jokes seen: ${[...jokesSeen].join(' | ')}`)

  if (problems.size > 0) {
    console.error(`\n${problems.size} problems:`)
    for (const problem of problems) console.error(`- ${problem}`)
    process.exit(1)
  }
  console.log(`${onlyWords ? 'Quackronym' : 'All games'} played through on ${all.length} screens, no problems. Pictures are in playtest-screens/.`)
  process.exit(0)
}
