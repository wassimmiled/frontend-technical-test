// Case/accent-insensitive comparison key. Also expands French ligatures so that "coeur" matches "Cœur".
export const normalizeText = (s: string): string =>
  s
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
