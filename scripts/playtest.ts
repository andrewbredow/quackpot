// Plays whole games by tapping through the real screens, in several
// phone-sized browsers at once.
//
//   npm run playtest:setup   (once, to get the browsers)
//   npm run dev              (in one terminal)
//   npm run playtest         (in another)
//
// It fails on browser errors, sideways scrolling, a main button outside the
// screen, and text or buttons that are too small or too faint. Every screen is
// saved to playtest-screens/ to look at.

import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import type { Browser, Page } from 'playwright'
import type { Question } from '../shared/types.ts'

const root = new URL('..', import.meta.url).pathname
const screens = `${root}playtest-screens`
const libs = `${root}.browser-libs/root/usr/lib/x86_64-linux-gnu`
if (existsSync(`${root}.browsers`)) process.env.PLAYWRIGHT_BROWSERS_PATH = `${root}.browsers`
if (existsSync(libs)) {
  process.env.LD_LIBRARY_PATH = libs
  process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1'
}
// Imported here because it reads the settings above while loading.
const { chromium, webkit } = await import('playwright')

// Use the network address like a real phone would: browsers switch some
// features off there that do work on localhost.
const addresses = Object.values(networkInterfaces()).flatMap((list) => list ?? [])
const networkAddress = addresses.find((address) => address.family === 'IPv4' && !address.internal)?.address
const server = process.argv[2] ?? `http://${networkAddress}:5173`

const questions: Question[] = JSON.parse(readFileSync(`${root}data/questions.json`, 'utf8'))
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
      if (message.type() === 'error') problems.add(`${name}: console error: ${message.text()}`)
    })
    page.on('pageerror', (error) => problems.add(`${name}: page error: ${error.message}`))
    page.on('dialog', (dialog) => dialog.accept())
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
  for (const { name, page } of players) {
    // Let animations finish, or text would be measured halfway.
    await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))))
    for (const problem of await page.evaluate(findLayoutProblems)) problems.add(`${screen} (${name}): ${problem}`)
    await page.screenshot({ path: `${screens}/${number}-${screen}-${name}.png` })
    const isLong = await page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 4)
    if (isLong) await page.screenshot({ path: `${screens}/${number}-${screen}-${name}-full.png`, fullPage: true })
  }
}

/** Runs inside the page. */
function findLayoutProblems(): string[] {
  const found: string[] = []
  const describe = (element: Element) => `"${(element.textContent || element.getAttribute('aria-label') || element.tagName).trim().slice(0, 40)}"`

  if (document.documentElement.scrollWidth > innerWidth) found.push('scrolls sideways')

  const mainButton = document.querySelector('.bottom .button, .home > .button')
  if (mainButton) {
    const box = mainButton.getBoundingClientRect()
    if (box.top < 0 || box.bottom > innerHeight + 0.5) found.push(`main button ${describe(mainButton)} is outside the screen`)
  }

  for (const element of document.querySelectorAll('button, select, input:not([type=file]), label.button')) {
    const box = element.getBoundingClientRect()
    if (box.height < 55.5 || box.width < 55.5) found.push(`${describe(element)} is only ${Math.round(box.width)}x${Math.round(box.height)}`)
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
    if (!texts.currentNode.textContent?.trim() || element.closest('script, style, option, .visually-hidden')) continue
    const box = element.getBoundingClientRect()
    if (box.right > innerWidth + 1 || box.left < -1) found.push(`${describe(element)} is cut off`)
    const style = getComputedStyle(element)
    if (parseFloat(style.fontSize) < 18) found.push(`${describe(element)} is only ${style.fontSize}`)

    let behind: Element | null = element
    while (behind && parse(getComputedStyle(behind).backgroundColor)[3] < 1) behind = behind.parentElement
    const [light, dark] = [brightness(parse(style.color)), brightness(parse(getComputedStyle(behind ?? document.body).backgroundColor))].sort((a, b) => b - a)
    const contrast = (light + 0.05) / (dark + 0.05)
    if (contrast < 4.5) found.push(`${describe(element)} has contrast ${contrast.toFixed(1)}`)
  }
  return found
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

async function enterName(player: Player, button: string) {
  await player.page.getByLabel('Your name').fill(player.name)
  await player.button(button).click()
}

async function createRoom(host: Player): Promise<string> {
  await host.page.goto(server)
  await host.button('Start a game').click()
  await enterName(host, 'Create the room')
  return host.page.locator('.room-code').innerText()
}

async function scoreOf(viewer: Player, name: string): Promise<number> {
  const row = viewer.page.locator('.results li, .standings li').filter({ has: viewer.page.getByText(name, { exact: true }) })
  return Number(await row.locator('.score').innerText())
}

async function playFinal(all: Player[], host: Player) {
  await Promise.all(all.map((player) => player.see('How hard should it be?')))
  await look('vote', all)
  await all[0].button('Hard').click()
  await all[1].button('Hard').click()
  await look('vote-waiting', [all[0]])
  for (const player of all.slice(2)) await player.button('Easy').click()

  await Promise.all(all.map((player) => player.see(/ it is!/)))
  await look('final-wager', all)
  for (const [index, player] of all.entries()) await player.button(['20', '10', '0'][index % 3]).click()

  await Promise.all(all.map((player) => player.see(/You wagered/)))
  await look('final-question', all)
  for (const [index, player] of all.entries()) await answer(player, index % 2 === 0, null)
  await Promise.all(all.map((player) => player.see('Scores')))
  await look('final-reveal', all)
  await host.button('See the awards').click()
  await Promise.all(all.map((player) => player.see('Final scores')))
  await look('awards', all)
}

async function typedGame(all: Player[]) {
  const [ann, bob, cat, dot] = all
  await ann.page.goto(server)
  await look('home', [ann])
  await ann.button('Start a game').click()
  await look('profile', [ann])
  await enterName(ann, 'Create the room')
  const code = await ann.page.locator('.room-code').innerText()
  console.log(`Typed game in room ${code}`)
  await ann.page.getByRole('switch', { name: /Open room/ }).click()

  // Bob types the code, Cat follows the link, Dot adds a photo, the rest use the open rooms list.
  await bob.page.goto(server)
  await bob.page.getByLabel('Got a room code?').fill(code.toLowerCase())
  await bob.button('Join').click()
  await enterName(bob, 'Join the game')
  await cat.page.goto(`${server}/join/${code}`)
  await enterName(cat, 'Join the game')
  await dot.page.goto(`${server}/join/${code}`)
  await dot.page.locator('input[type=file]').setInputFiles({ name: 'me.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(PORTRAIT) })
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

  await ann.button('Start the game').click()
  await Promise.all(all.map((player) => player.see('Question 1 of 10')))
  await look('question', all)
  await answer(ann, true, 10)
  await ann.see('Locked in!')
  await look('locked-in', [ann])
  await answer(bob, false, 9)
  // Listen on Cat's Chrome: the test version of WebKit needs a sound card.
  const tonesBefore = await cat.quackTones()
  await answer(cat, false, 3)
  for (const player of all.slice(3)) await answer(player, true, 3)

  await Promise.all(all.map((player) => player.see('Scores')))
  await bob.see('Quack!')
  await look('reveal', all)
  assert((await cat.quackTones()) > tonesBefore, 'a wrong answer quacks')
  assert.equal(await ann.quackTones(), 0, 'a right answer does not')
  assert.equal(await scoreOf(ann, 'Bob'), 0)

  // The host changes a result.
  await ann.button('Mark Bob right').click()
  await bob.see('Right!')
  assert.equal(await scoreOf(bob, 'Bob'), 9)
  await look('reveal-corrected', [ann, bob])

  // A skipped question comes back with all wagers intact.
  const skipped = await ann.page.locator('.answer-question').innerText()
  await ann.button('Bad question? Skip it').click()
  await Promise.all(all.map((player) => player.see('Your wager')))
  assert.notEqual(await ann.page.locator('h1.question').innerText(), skipped)
  assert.equal(await ann.page.locator('.wager.used').count(), 0)

  for (let round = 1; round <= 10; round++) {
    await Promise.all(all.map((player) => player.see(`Question ${round} of 10`)))
    if (round === 6) {
      await cat.page.reload()
      await cat.see('Question 6 of 10')
      assert.equal(await cat.page.locator('.wager.used').count(), 5, 'a reloaded phone still has its wagers')
      await look('after-reload', [cat])
    }
    for (const [index, player] of all.entries()) await answer(player, (round + index) % 3 !== 0, round)
    await Promise.all(all.map((player) => player.see('Scores')))
    await ann.button(round === 10 ? 'On to the Quackpot' : 'Next question').click()
  }
  await playFinal(all, ann)

  // The winner picks a category, and the host starts again.
  const pickers: Player[] = []
  for (const player of all) if (await player.page.getByText('You pick the next category').count()) pickers.push(player)
  assert.equal(pickers.length, 1, 'one player picks the next category')
  await pickers[0].page.getByLabel('Category').selectOption('Geography')
  const others = all.filter((player) => player !== pickers[0])
  await Promise.all(others.map((player) => player.see(`${pickers[0].name} picked Geography.`)))
  await ann.button('Play again').click()
  await Promise.all(all.map((player) => player.see('Question 1 of 10')))
  assert.equal((await readQuestion(ann)).category, 'Geography')

  // Nobody presses the button in time: what is on screen gets sent.
  await bob.page.getByLabel('Your answer').and(bob.page.locator('input, .options')).first().waitFor()
  await bob.page.locator('.wagers').getByRole('button', { name: '7', exact: true }).click()
  for (const player of all.slice(2)) await player.button('Leave the game').click()
  await cat.see('Got a room code?')
  await ann.page.getByText('Scores').waitFor({ timeout: 45_000 })
  await look('reveal-timeout', [ann, bob])
}

async function choiceGame(all: Player[]) {
  const [ann, ...others] = all
  await ann.button('Leave the game').click()
  await ann.see('Got a room code?')
  const code = await createRoom(ann)
  console.log(`Multiple choice game in room ${code}`)
  await ann.button('Multiple choice').click()
  for (const player of others) {
    await player.page.goto(`${server}/join/${code}`)
    await enterName(player, 'Join the game')
  }
  await Promise.all(all.map((player) => player.see(`${all.length} of 20 ducks in the pond`)))
  await others[0].see('Multiple choice')
  await ann.button('Start the game').click()

  for (let round = 1; round <= 10; round++) {
    await Promise.all(all.map((player) => player.see(`Question ${round} of 10`)))
    if (round <= 3) await look(`choice-question-${round}`, all)
    for (const [index, player] of all.entries()) await answer(player, (round * index) % 2 === 0, 11 - round)
    await Promise.all(all.map((player) => player.see('Scores')))
    if (round === 1) await look('choice-reveal', all)
    await ann.button(round === 10 ? 'On to the Quackpot' : 'Next question').click()
  }
  await playFinal(all, ann)
  await ann.button('Change the game options').click()
  await ann.see('Game options')
}

const PORTRAIT = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200"><rect width="900" height="1200" fill="#7a9"/><circle cx="450" cy="560" r="260" fill="#e8b98a"/><circle cx="360" cy="520" r="26"/><circle cx="540" cy="520" r="26"/><path d="M340 660q110 90 220 0" fill="none" stroke="#000" stroke-width="18"/></svg>`

rmSync(screens, { recursive: true, force: true })
mkdirSync(screens, { recursive: true })
const chrome = await chromium.launch()
const safari = await webkit.launch()
const all = [
  await Player.create('Ann', chrome, { width: 360, height: 640 }),
  await Player.create('Bob', safari, { width: 390, height: 844 }),
  await Player.create('Cat', chrome, { width: 412, height: 915 }),
  await Player.create('Dot', safari, { width: 375, height: 667 }),
  await Player.create('Grandma Ellie', chrome, { width: 1280, height: 800 }),
]
try {
  await typedGame(all)
  await choiceGame(all)
} catch (error) {
  for (const { name, page } of all) await page.screenshot({ path: `${screens}/failed-${name}.png` }).catch(() => {})
  problems.add(`Stopped early: ${(error as Error).stack}`)
}
await chrome.close()
await safari.close()

if (problems.size > 0) {
  console.error(`\n${problems.size} problems:`)
  for (const problem of problems) console.error(`- ${problem}`)
  process.exit(1)
}
console.log(`Both games played through on ${all.length} screens, no problems. Pictures are in playtest-screens/.`)
