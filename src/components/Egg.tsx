const OUTLINE = { stroke: '#0c2f38', strokeWidth: 2.5, strokeLinejoin: 'round' } as const
const SHELL = 'M50 5c24 0 42 38 42 66 0 27-18 44-42 44S8 98 8 71C8 43 26 5 50 5z'
/** Where it breaks. */
const CRACK = '4 78 17 86 29 75 41 86 53 75 65 86 77 75 96 82'

/** An egg with the letter of the round on it. Without a letter it still has to come out. */
export function Egg({ letter }: { letter?: string }) {
  return (
    <svg viewBox="0 0 100 120" className="egg" aria-hidden="true">
      <path d={SHELL} fill="#fff8e1" {...OUTLINE} />
      <path d="M27 36q6-14 14-18" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
      <path d="M22 96q26 18 56 0" fill="none" stroke="#ecd9a0" strokeWidth="5" strokeLinecap="round" />
      <text x="50" y="91" textAnchor="middle" fontSize="60" fontFamily="'Lilita One', sans-serif" fill="#0c2f38">
        {letter ?? '?'}
      </text>
    </svg>
  )
}

/** The letter comes out of its shell, and the top flies off. */
export function HatchedEgg({ letter }: { letter: string }) {
  return (
    <svg viewBox="0 0 100 120" className="egg hatched" aria-hidden="true">
      <clipPath id="shell-top">
        <polygon points={`0 0 100 0 ${CRACK.split(' ').reduceRight<string[]>((points, _, index, all) => (index % 2 ? [...points, `${all[index - 1]} ${all[index]}`] : points), []).join(' ')}`} />
      </clipPath>
      <clipPath id="shell-bottom">
        <polygon points={`${CRACK} 100 120 0 120`} />
      </clipPath>
      <g className="hatchling">
        <path d="M46 10q-5-7-1-11M53 9q0-7 6-9" fill="none" stroke="#e0ae1a" strokeWidth="3.5" strokeLinecap="round" />
        <text x="50" y="82" textAnchor="middle" fontSize="98" fontFamily="'Lilita One', sans-serif" fill="#ffd23f" stroke="#0c2f38" strokeWidth="5" paintOrder="stroke" strokeLinejoin="round">
          {letter}
        </text>
      </g>
      <g clipPath="url(#shell-bottom)">
        <path d={SHELL} fill="#fff8e1" {...OUTLINE} />
        <path d="M22 96q26 18 56 0" fill="none" stroke="#ecd9a0" strokeWidth="5" strokeLinecap="round" />
      </g>
      <polyline points={CRACK} fill="none" clipPath="url(#shell-edge)" {...OUTLINE} />
      <clipPath id="shell-edge">
        <path d={SHELL} />
      </clipPath>
      <g className="shell-top">
        <path d={SHELL} fill="#fff8e1" clipPath="url(#shell-top)" {...OUTLINE} />
      </g>
    </svg>
  )
}
