// Finding the last name in someone's full name.

const SUFFIXES = /,? (jr|sr|[ivx]+)\.?$/i
const PARTICLES = ['van', 'von', 'der', 'den', 'de', 'da', 'di', 'du', 'del', 'della', 'la', 'le', 'dos', 'bin', 'al']

// People in the questions whose family name comes first, so that "Mao" is
// enough for Mao Zedong. Wrong options are here too: with two Kims in a
// question, "Kim" is not enough.
const FAMILY_NAME_FIRST = [
  'Ding Ning', 'Dong Biwu', 'Kim Il Sung', 'Li Xiannian', 'Li Xiaoxia', 'Liu Shaoqi', 'Lu Bu', 'Ma Long', 'Mao Zedong', 'Sun Tzu',
  'Wang Shu', 'Zhang Jike',
  // Not in the questions yet, but likely in a newer export.
  'Deng Xiaoping', 'Ho Chi Minh', 'Kim Jong Il', 'Kim Jong Un', 'Kim Jong-il', 'Kim Jong-un', 'Xi Jinping', 'Yao Ming',
].map((name) => name.toLowerCase())

/**
 * The ways to write a last name: "Robert De Niro" gives "De Niro" and "Niro",
 * "Martin Luther King Jr." gives "King". Empty if there is only one name,
 * like "Madonna" or "Henry VIII".
 */
export function lastNamesOf(fullName: string): string[] {
  const words = fullName
    .replace(/\s*\([^)]*\)/g, '')
    .replace(SUFFIXES, '')
    .trim()
    .split(/\s+/)
  if (FAMILY_NAME_FIRST.includes(words.join(' ').toLowerCase())) return [words[0]]

  const last = words.length - 1
  if (last < 1 || words[last].replace(/[^\p{L}]/gu, '').length < 2) return []

  // Step back over "van der", but always leave a first name.
  let start = last
  while (start > 1 && PARTICLES.includes(words[start - 1].toLowerCase())) start--
  return start < last ? [words.slice(start).join(' '), words[last]] : [words[last]]
}
