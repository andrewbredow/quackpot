// The 20 ducks. Ten colors and ten accessories, combined so that two ducks of
// the same color never share an accessory.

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

export const DUCKS: DuckLook[] = Array.from({ length: 20 }, (_, index) => {
  const [name, body, shade] = COLORS[index % 10]
  // The second set of ten is shifted by five, so the pairs all differ.
  const accessory = ACCESSORIES[(index + (index < 10 ? 0 : 5)) % 10]
  return { name, body, shade, accessory }
})
