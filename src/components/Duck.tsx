import { DUCKS, type Accessory } from '../../shared/ducks.ts'

const OUTLINE = { stroke: '#0c2f38', strokeWidth: 2.5, strokeLinejoin: 'round', strokeLinecap: 'round' } as const

/** One of the 100 ducks, drawn on a 100 x 100 grid. */
export function Duck({ index }: { index: number }) {
  const { body, shade, accessory } = DUCKS[index % DUCKS.length]
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <DuckBody body={body} shade={shade} />
      <DuckAccessory accessory={accessory} />
    </svg>
  )
}

export function DuckBody({ body, shade }: { body: string; shade: string }) {
  return (
    <>
      <ellipse cx="50" cy="101" rx="36" ry="25" fill={body} {...OUTLINE} />
      <path d="M35 90q15 9 30 0" fill="none" stroke={shade} strokeWidth="4" strokeLinecap="round" />
      <circle cx="50" cy="52" r="29" fill={body} {...OUTLINE} />
      <path d="M44 26q6-9 12 0" fill="none" stroke={shade} strokeWidth="4" strokeLinecap="round" />
      <circle cx="39" cy="46" r="4.5" fill="#0c2f38" />
      <circle cx="61" cy="46" r="4.5" fill="#0c2f38" />
      <circle cx="40.5" cy="44.5" r="1.5" fill="#fff" />
      <circle cx="62.5" cy="44.5" r="1.5" fill="#fff" />
      <path d="M32 62q18-14 36 0q-18 19-36 0z" fill="#f47b20" {...OUTLINE} />
      <path d="M33 62q17 5 34 0" fill="none" {...OUTLINE} />
    </>
  )
}

function DuckAccessory({ accessory }: { accessory: Accessory }) {
  switch (accessory) {
    case 'topHat':
      return (
        <g {...OUTLINE}>
          <path d="M35 24V3h30v21z" fill="#2d3e50" />
          <path d="M35 23v-7h30v7z" fill="#e0483e" />
          <path d="M25 24h50v5H25z" fill="#2d3e50" />
        </g>
      )
    case 'partyHat':
      return (
        <g {...OUTLINE}>
          <path d="M50 3 33 28q17 6 34 0z" fill="#e0483e" />
          <path d="m42 15 19 5M37 23l18 6" stroke="#ffd23f" />
          <circle cx="50" cy="5" r="4.5" fill="#ffd23f" />
        </g>
      )
    case 'beanie':
      return (
        <g {...OUTLINE}>
          <path d="M24 32q2-23 26-23t26 23z" fill="#3a7bd5" />
          <path d="M21 30q29-8 58 0v8q-29-8-58 0z" fill="#fff" />
          <circle cx="50" cy="8" r="6" fill="#fff" />
        </g>
      )
    case 'cowboyHat':
      return (
        <g {...OUTLINE}>
          <path d="M34 24Q36 3 44 7q6 3 12 0 8-4 10 17z" fill="#a8692f" />
          <path d="M12 20q38 14 76 0-8 13-38 13T12 20z" fill="#a8692f" />
        </g>
      )
    case 'flower':
      return (
        <g {...OUTLINE} strokeWidth="2">
          {[0, 72, 144, 216, 288].map((angle) => (
            <circle key={angle} cx="73" cy="18" r="6.5" fill="#fff" transform={`rotate(${angle} 73 27)`} />
          ))}
          <circle cx="73" cy="27" r="5.5" fill="#ffd23f" />
        </g>
      )
    case 'sunglasses':
      return (
        <g {...OUTLINE}>
          <path d="M22 42h56" />
          <path d="M28 40h19v7q0 8-9 8t-10-8zM53 40h19v7q0 8-10 8t-9-8z" fill="#17252b" />
          <path d="m32 44 4 5M57 44l4 5" stroke="#fff" />
        </g>
      )
    case 'bowTie':
      return (
        <g {...OUTLINE}>
          <path d="M50 86 32 77v18zM50 86l18-9v18z" fill="#e0483e" />
          <circle cx="50" cy="86" r="5" fill="#e0483e" />
        </g>
      )
    case 'headphones':
      return (
        <g {...OUTLINE}>
          <path d="M20 50q-1-32 30-32t30 32" fill="none" strokeWidth="9" />
          <path d="M20 50q-1-32 30-32t30 32" fill="none" stroke="#e0483e" strokeWidth="4.5" />
          <rect x="12" y="43" width="13" height="22" rx="6" fill="#e0483e" />
          <rect x="75" y="43" width="13" height="22" rx="6" fill="#e0483e" />
        </g>
      )
    case 'bow':
      return (
        <g {...OUTLINE}>
          <path d="M50 19 28 8q-4 11 0 22zM50 19l22-11q4 11 0 22z" fill="#d6389a" />
          <circle cx="50" cy="19" r="6" fill="#d6389a" />
        </g>
      )
    case 'chefHat':
      return (
        <g {...OUTLINE}>
          <path d="M33 29V18q-9-3-5-11t13-4q9-6 18 0 9-4 13 4t-5 11v11z" fill="#fff" />
          <path d="M33 23h34" fill="none" />
        </g>
      )
  }
}

/**
 * A duck in a pot of gold: the one with the crown for the home screen, or any
 * other, in the colors of the final.
 */
export function PotDuck({ duck }: { duck?: number }) {
  const look = duck === undefined ? null : DUCKS[duck % DUCKS.length]
  const colors = look ? { coin: '#f4a91c', pot: '#0b5563', rim: '#0f6a7a', shine: '#b9dde3' } : { coin: '#ffc21a', pot: '#33444d', rim: '#465b66', shine: '#7b929e' }
  const coins = [[62, 118], [84, 110], [112, 116], [140, 112], [164, 119], [98, 122], [128, 123], [150, 125], [76, 125]]
  return (
    <svg viewBox="0 0 224 200" className="pot-duck" aria-hidden="true">
      <g transform="translate(57 14) scale(1.1)">
        {look && (
          <g className="bobbing">
            <DuckBody body={look.body} shade={look.shade} />
            <DuckAccessory accessory={look.accessory} />
          </g>
        )}
        {!look && <DuckBody body="#ffd84d" shade="#e0ae1a" />}
        <g {...OUTLINE} display={look ? 'none' : undefined}>
          <path d="M30 29 26 4l13 11L50 0l11 15L74 4l-4 25q-20 6-40 0z" fill="#ffd23f" />
          <circle cx="50" cy="21" r="3.5" fill="#e0483e" />
          <circle cx="37" cy="22" r="2.5" fill="#3a7bd5" />
          <circle cx="63" cy="22" r="2.5" fill="#3a7bd5" />
        </g>
      </g>
      <g {...OUTLINE}>
        {coins.map(([x, y]) => (
          <ellipse key={`${x}-${y}`} cx={x} cy={y} rx="15" ry="9" fill={colors.coin} />
        ))}
        <path d="M40 130q-22 66 34 66h76q56 0 34-66z" fill={colors.pot} />
        <rect x="30" y="121" width="164" height="16" rx="8" fill={colors.rim} />
        <path d="M62 150q-6 20 6 32" fill="none" stroke={colors.shine} strokeWidth="6" />
      </g>
    </svg>
  )
}
