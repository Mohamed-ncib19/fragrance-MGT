/** Comparison key: "Vendeur  Été" and "vendeur ete" are the same name. */
export const nameKey = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
