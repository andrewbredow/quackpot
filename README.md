# Quackpot

Two party games for up to 20 phones, in the same room or far apart. In **Trivia** you bet big, answer right, or quack. In **Quackronym** everyone gets one letter and a list of categories, and nobody likes a copycat.

## Run it at home

You need Node 22.18 or newer.

```
npm install
npm run dev
```

It prints two addresses. Open the **Network** one (like `http://192.168.1.20:5173`) on any phone or computer on the same network. No Cloudflare account is needed.

## Join a game

One person picks a game under **Start a game**. The others scan the QR code, open the link, or type the 4-letter room code. Open rooms, which is the default, also show up on everyone's home screen. A phone that locks or reloads comes back with its score.

The host can turn on **Helpers** for any player, in the game options. That player gets, for every five questions in the game, one Peeking Duck (see the answer of someone who has locked in, who then hears about it) and one Breadcrumbs (the first letters of the answer, or two wrong options fewer). Only one of each works per question, also in the final. Only the host and that player can see who has them.

Next to your name or in the lobby, tap **Change your look** for another duck or a photo. There are 100 ducks, and nobody in a room has the same one.

If the host leaves, another player becomes the host and the game carries on. A room leaves the list as soon as nobody is connected, or within two minutes if the server was cut off. Its data is deleted when the last player leaves, or half an hour after everyone lost their connection.

For a screen without the browser's address bar, add the game to the home screen; the home page shows how. On Android that button only appears once the game is online, because Chrome wants https, but the lobby always has **Full screen**.

## The rules of Trivia

- Ten questions, or five or fifteen. For each one, wager from 1 up to the number of questions; every number can be used once. Right adds the wager, wrong adds nothing.
- Then The Quackpot: see the category, vote on the difficulty, wager 0, 10 or 20 (0, 5 or 10 after five questions), and answer. Right adds the wager, wrong takes it away.
- After each question the host can change anyone's result, or skip a bad question so that nobody loses a wager.

There are two ways to answer: Freeform, where you type, and multiple choice. Typed answers may have small typos, and a last name is enough for a person ("Lincoln"), unless a wrong option has the same one.

Some details that are easy to change, mostly in `shared/config.ts`:

- Scores never drop below zero.
- 30 seconds for freeform answers, 20 for multiple choice.
- No answer uses up your lowest wager.
- The scores are on screen while you vote and bet on the final.
- A tied vote is settled at random.
- The final is never true or false.
- The host is replaced after being gone for a minute, and gets the role back on returning.
- Only the host goes on after the results. If the host leaves, another player can.
- A three second countdown comes before the first question and before the question of the final. The final starts with a page about it, also for three seconds.
- There are three seconds of suspense before the results.
- If a category doesn't have enough questions of the chosen difficulty, others from that category fill up the game.
- Once you've answered, you see what the others answered, but not who is right. Tap an answer to heckle it: its owner hears a duck, and nobody sees who did it.
- Heckles are on. The game's own ones show up about one time in three.
- "A bit of everything" leaves out Video Games and Japanese Anime & Manga. You can still pick those by themselves.
- The family mix starts on easy; the host can raise it.

## The rules of Quackronym

- Three rounds. In each, a duck lays a letter, and everyone has three minutes for the same twelve categories. The host can change all three numbers; with three categories it's a mini game. The time follows the number of categories (45 seconds for 3, 1½ minutes for 6, 2½ for 9), until the host picks another. After each round the host can also end the game.
- An answer has to start with the letter. "The" and "a" don't count, and of a person the last name is fine too.
- One point for an answer nobody else has. The same answer is worth nothing to anyone, also with a typo in a long word. Points stack: every word with the letter is worth one, so Peter Pan gets two. The host can turn that off.
- You can use an answer once per list.
- Then everyone goes through the answers, one category at a time. Give an answer a thumbs up or down, and everyone sees whose it is. It's out when more than half of the other players who are there have their thumb down. Thumbs can change until the next round starts: anyone can look back at earlier categories, also from the scores, which follow.
- The host has the last word on every answer, and can go back to an earlier category of the round.

The letters are A to T without Q, and W. A room doesn't get the same letter or category again until it runs out.

| File | What's in it |
| --- | --- |
| `data/word-categories.json` | The categories, all our own, in groups. Every list is a mix of the groups |
| `data/word-humor.json` | The jokes, the awards, and the words that win Ducking Profane, Potty Mouth and Dirty Mind |
| `shared/words.ts` | The rules |
| `shared/wordMatching.ts` | The letter, stacking points, and which answers are the same |
| `shared/wordAwards.ts` | Who wins which award |
| `shared/games.ts` | The names of the games |

After changing one of the data files, run `npm run words`, which names any mistake.

## Find your way in the code

| Folder | What's in it |
| --- | --- |
| `shared/` | The rules, with tests. Plain TypeScript that knows nothing about screens or servers. |
| `worker/` | The server. `RoomObject.ts` is one game room, `OpenRoomsObject.ts` the list of open rooms, `RoomLimitsObject.ts` counts the open rooms, `AccessTriesObject.ts` counts wrong access codes. |
| `src/` | The React app: `screens/` has one file per screen, `components/` the pieces they share. |
| `data/` | The questions of Open Trivia DB, and in `the-trivia-api/` those of The Trivia API. |
| `build-settings.ts` | Choices for the whole game, made when it is built. |
| `scripts/` | Converting questions and playing test games. |

How a tap travels:

1. A screen calls `send({ type: 'answer', ... })`.
2. `worker/RoomObject.ts` passes it to `handleAction` in `shared/game.ts`, which changes the room.
3. The server saves the room, and `shared/view.ts` makes a version for each phone, without anything that phone shouldn't know yet.
4. `src/useRoom.ts` receives it, and React draws the screen for the current phase (see `src/screens/RoomScreen.tsx`).

The game has one look and no dark mode, on purpose.

If the layout looks wrong on a phone, tap **Screen info** on the home page or in the lobby. It shows what the phone says about its screen, and only exists in `npm run dev`.

Good places to start: `shared/game.ts` for the rules, `src/screens/QuestionScreen.tsx` for a typical screen, `src/styles.css` for the colors.

### Changing a difficulty

Every question has Open Trivia DB's own rating. `data/difficulty-ratings.json` holds ours, for how hard a question is to people who aren't experts: one rating for typing the answer and one for picking it. The game uses ours. To go back to the original ones, change `DIFFICULTY_RATINGS` in `build-settings.ts` and build again; both stay in the data. Players don't see this choice.

To correct one, add it to `data/difficulty-corrections.json` with the question's exact text, which always wins:

```json
{ "What is the capital of Scotland?": { "typed": "easy", "choice": "easy" } }
```

Then run `npm run ratings`, which names any mistake. A mixed game with our ratings asks 5 easy, 4 medium and 1 hard question out of ten. Some categories have only a few easy questions, so with our ratings every question has the same chance, instead of every category. See `shared/ratings.ts`.

### Correcting or leaving out a question

`data/questions.json` stays a plain copy of the source, so you can import it again at any time. Our own changes are in `data/question-fixes.json`, by the question's exact original text:

```json
{
  "A question that is wrong?": {
    "change": { "answer": "New answer", "wrong": ["One", "Two", "Three"] },
    "why": "The record was broken in 2021",
    "source": "https://example.com"
  },
  "A question nobody should get?": { "omit": true, "why": "The answer changes every year" }
}
```

`change` holds only what differs. It can also have an `accept` list: other typed answers that are just as right, like `["Canadiens"]` for Montreal Canadiens. Add a `rating` if the question became easier or harder. Then run `npm run fixes`, which names any mistake, and any entry that no longer matches a question. The game skips entries with a mistake.

### The second source: The Trivia API

`data/the-trivia-api/` has everything about the questions from The Trivia API, by their id. The question's text in these files is only there to read. `questions.json` holds the questions exactly as they came; what we think of them is in the other files:

| File | What's in it |
| --- | --- |
| `categories.json` | Our category for each of theirs, and for single questions |
| `choice-only.json` | Questions that make no sense without the choices, never asked in typed games |
| `people.json` | Questions whose answer is a person, so a last name is enough |
| `ratings.json` | Our difficulty ratings, typed and multiple choice; correct them right here |
| `fixes.json` | Corrections, and other typed answers that are just as right (`accept`) |
| `skipped.json` | Questions we leave out and why, with the question they repeat |

`npm run trivia-api` checks them. To get more questions, a limited number at a time:

```
npm run trivia-api:fetch -- food_and_drink=350 film_and_tv:topic:sitcoms=60
```

The numbers are how many to have in total. A new question isn't asked until it has a rating. Look for repeats of what we have, too: the check only finds the same words.

### Combining categories

Some categories of Open Trivia DB are too small to play on their own, so `data/category-groups.json` plays them together:

```json
{ "Arts & Books": ["Art", "Books", "Musicals & Theatres"] }
```

The first name is what players see, the list has the original names. A category that isn't in the file shows up by itself. `npm run categories` checks the file and lists what the game has. Family mix and "A bit of everything" go by the original names, in `shared/config.ts`.

### Changing the jokes

The helpers' names and texts are in the same file, under `helpers`; their rules are in `shared/helpers.ts`.

Awards, streak badges and heckles are all in [`data/humor.json`](data/humor.json), one per line. Change them, then run `npm run humor`: it checks the file and names any entry with a mistake. The rules for who gets what are in `shared/awards.ts` and `shared/heckles.ts`.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the game, and updates it while you edit |
| `npm test` | Tests the rules, answer matching and awards |
| `npm run typecheck` | Checks the types |
| `npm run build` | Checks the types and makes the version to deploy |
| `npm run simulate` | Plays full games with 12 pretend phones, and crashes the server once |
| `npm run limits` | Checks the safety limits: a full party of 20 must not notice them, a prankster must |
| `npm run playtest` | Plays full games on the real screens in five browsers and saves pictures; needs `npm run playtest:setup` once. Add `-- words` for only Quackronym |
| `npm run ratings` | Checks the difficulty ratings and your corrections |
| `npm run fixes` | Checks the corrected and left out questions |
| `npm run trivia-api` | Checks our files about the questions of The Trivia API |
| `npm run trivia-api:fetch -- music=300` | Gets more questions from The Trivia API |
| `npm run categories` | Checks the combined categories and counts their questions |
| `npm run humor` | Checks `data/humor.json` after you change the jokes |
| `npm run words` | Checks the categories and jokes of Quackronym after you change them |
| `npm run questions -- opentdb.json` | Rebuilds `data/questions.json` from an export |

`simulate`, `limits` and `playtest` start their own server with their own storage, so test rooms never show up in your games.

## Updates

The first screen shows which version a phone runs: the start of the commit's hash, or "dev" at home. Quackpot is one page that doesn't load again by itself, so a phone could go on with an old version for days. The server therefore says which version it runs, and a phone with another one reloads on the first screen, in the lobby or at the awards, never during a game. See `src/refresh.ts`.

## Putting it online later

This hasn't been tried yet. The game is set up for Cloudflare Workers, in `cloudflare.config.ts`:

1. Sign in with `npx cf auth login`.
2. Put `ACCESS_CODE=your-secret-word` in a file outside this repository.
3. Run `npm run deploy -- --secrets-file path/to/that/file`.

### Access code

Everyone has to type the code once per browser before they can see, join or start games. That keeps strangers out of the open rooms and from using up the free plan, so online the game stays closed until a code is set. After 30 wrong codes from one home address within ten minutes, that address has to wait. At home the code is off; `.env.development` shows how to try it.

### Safety limits

They keep a prank or a broken phone from using up the free plan. The numbers are together in `shared/config.ts`, under "Safety limits".

- **Messages:** a phone can send 30 at once and then 60 a minute. The rest is ignored, and heckles can't use up the last 10, so an answer or a bet always gets through. A phone that goes on far beyond that is hung up on.
- **Rooms:** 10 open at once, 10 new ones an hour from one home address, and 50 connections in each. A room closes after an hour in which no player did anything, even with phones connected, also in the middle of a game.
- **Access codes:** see above.

## Questions

The questions come from two sources, kept in separate files because their licenses differ.

Most come from [Open Trivia DB](https://opentdb.com), licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), by way of the export in [kickturn/opentdb-scraper](https://github.com/kickturn/opentdb-scraper). `data/questions.json` is a converted copy: HTML codes decoded, duplicates dropped, category names shortened, and answers that are people marked with `person` (see `scripts/find-people.ts`). Some questions were corrected and some left out, listed with the reasons in `data/question-fixes.json`. All of it is shared under CC BY-SA 4.0. The difficulty ratings in `data/difficulty-ratings.json` were added by us and are also shared under CC BY-SA 4.0.

The files in `data/the-trivia-api/` hold questions from [The Trivia API](https://the-trivia-api.com), licensed [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/): they may not be used commercially. Some were corrected and some left out, listed with the reasons in `fixes.json` and `skipped.json`. Our ratings and other notes about them are shared under CC BY-NC 4.0 too.

The game reads these copies and never contacts either site. Typed games leave out questions that only make sense with the choices in view, like "Which of these...".
