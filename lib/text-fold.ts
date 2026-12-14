/** Letters that Unicode decomposition does not split into a base letter and a mark. */
const UNFOLDED: Record<string, string> = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' };

/** Lower case without accents, so "zalias" or "žalias" finds "Žalias": SQLite LIKE folds ASCII letters only. */
export function searchFold(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[ßæœøłđðþı]/g, char => UNFOLDED[char]).replace(/\s+/g, ' ').trim();
}

/** Folded words: letters and digits only, so "e-shop" reads as "e shop" and "el. paštas" as "el pastas". */
export function foldedWords(text: string): string[] {
  return searchFold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}
