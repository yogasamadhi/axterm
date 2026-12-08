/** Retain the product class vocabulary and add scoped CSS Module identities. */
export const cx = (...names: (string | undefined)[]): string =>
  names
    .filter(Boolean)
    .join(' ')
    .split(/\s+/u)
    .filter(Boolean)
    .map((name) => `${name} ax-ai-${name}`)
    .join(' ');
