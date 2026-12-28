// Filled in by Vite: true for `npm run dev`, false in a version for deploying.
interface ImportMeta {
  readonly env: { readonly DEV: boolean }
  /** Includes files that may be missing. */
  glob<Content>(pattern: string, options: { query: string; import: string; eager: true }): Record<string, Content>
}
