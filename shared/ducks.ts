// The 100 ducks: ten colors with ten accessories each.

export type Accessory =
  | 'topHat' | 'partyHat' | 'beanie' | 'cowboyHat' | 'flower'
  | 'sunglasses' | 'bowTie' | 'headphones' | 'bow' | 'chefHat'

export type DuckLook = { name: string; body: string; shade: string; accessory: Accessory }

const COLORS: [name: string, body: string, shade: string][] = [
  ['Yellow', '#ffd84d', '#e0ae1a'],
  ['Pink', '#ff9ec4', '#dd6a97'],
  ['Green', '#8fd36a', '#5fa53b'],
  ['White', '#ffffff', '#c4d3d8'],
  ['Purple', '#b99af0', '#8a66cf'],
  ['Red', '#f0716a', '#c0443f'],
  ['Blue', '#7dbdf5', '#4488c7'],
  ['Brown', '#b98a5e', '#8a5f38'],
  ['Mint', '#8fe6cd', '#50b397'],
  ['Gray', '#a3adb8', '#73808d'],
]
const ACCESSORIES: Accessory[] = [
  'topHat', 'flower', 'sunglasses', 'partyHat', 'headphones',
  'cowboyHat', 'beanie', 'chefHat', 'bow', 'bowTie',
]

// Each set of ten has every color and every accessory once. Every next set
// shifts the accessories, so that all pairs differ. A step through the list
// changes both, and rooms remember ducks by their place in it.
const SHIFTS = [0, 5, 2, 7, 1, 6, 3, 8, 4, 9]

export const DUCKS: DuckLook[] = SHIFTS.flatMap((shift) =>
  COLORS.map(([name, body, shade], index) => ({ name, body, shade, accessory: ACCESSORIES[(index + shift) % ACCESSORIES.length] })),
)

export function isDuck(value: unknown): value is number {
  return Number.isInteger(value) && DUCKS[value as number] !== undefined
}

/** The next duck in the list that nobody has. There are more ducks than players. */
export function nextFreeDuck(duck: number, taken: number[]): number {
  let next = duck
  do next = (next + 1) % DUCKS.length
  while (taken.includes(next))
  return next
}
