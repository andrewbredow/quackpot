/**
 * Decoration only, so screen readers skip it. The invisible character at the
 * end asks for the color version of emoji that also exist as plain symbols.
 */
export function Emoji({ children }: { children: string }) {
  return (
    <span className="emoji" aria-hidden="true">
      {children}
      {'️'}
    </span>
  )
}
