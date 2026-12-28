// Finding the last name in someone's full name.

const SUFFIXES = /,? (jr|sr|[ivx]+)\.?$/i
const PARTICLES = ['van', 'von', 'der', 'den', 'de', 'da', 'di', 'du', 'del', 'della', 'la', 'le', 'dos', 'bin', 'al']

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
  const last = words.length - 1
  if (last < 1 || words[last].replace(/[^\p{L}]/gu, '').length < 2) return []

  // Step back over "van der", but always leave a first name.
  let start = last
  while (start > 1 && PARTICLES.includes(words[start - 1].toLowerCase())) start--
  return start < last ? [words.slice(start).join(' '), words[last]] : [words[last]]
}
