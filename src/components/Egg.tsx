const OUTLINE = { stroke: '#0c2f38', strokeWidth: 2.5, strokeLinejoin: 'round' } as const

/** An egg with the letter of the round on it. Without a letter it still has to come out. */
export function Egg({ letter }: { letter?: string }) {
  return (
    <svg viewBox="0 0 100 120" className="egg" aria-hidden="true">
      <path d="M50 5c24 0 42 38 42 66 0 27-18 44-42 44S8 98 8 71C8 43 26 5 50 5z" fill="#fff8e1" {...OUTLINE} />
      <path d="M27 36q6-14 14-18" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
      <path d="M22 96q26 18 56 0" fill="none" stroke="#ecd9a0" strokeWidth="5" strokeLinecap="round" />
      <text x="50" y="91" textAnchor="middle" fontSize="60" fontFamily="'Lilita One', sans-serif" fill="#0c2f38">
        {letter ?? '?'}
      </text>
    </svg>
  )
}
