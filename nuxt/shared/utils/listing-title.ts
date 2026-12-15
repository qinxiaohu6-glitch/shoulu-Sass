/**
 * Product document titles.
 *
 * Include the product name and as much of the one-line description as fits.
 * Callers may reserve space for the site name.
 *
 * The budget is measured in display width, not characters: a Chinese character
 * takes two Latin ones in a result, so a Chinese title gets half as many
 * characters before it is cut.
 */

/** Roughly what a search result shows before it truncates, in Latin characters. */
export const TITLE_MAX_WIDTH = 60

/**
 * Characters that occupy two columns: CJK ideographs, kana, Hangul, and the
 * full-width forms. Everything else counts as one.
 */
const WIDE =
  /[\u1100-\u115f\u2e80-\u303e\u3041-\u33ff\u3400-\u4dbf\u4e00-\u9fff\ua000-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/

/** Display width of one code point. */
function charWidth(ch: string): number {
  return WIDE.test(ch) ? 2 : 1
}

/** Display width of a string, the unit the title budget is spent in. */
export function textWidth(text: string): number {
  let width = 0
  for (const ch of text) width += charWidth(ch)
  return width
}

/**
 * Cut to a width, preferring a word boundary.
 *
 * A Latin sentence is cut at the last space when one falls in the back half of
 * the slice, because "for writing, research…" reads and "for writing, resear…"
 * does not. A Chinese sentence has no spaces to cut at, so it is cut where the
 * budget runs out — trailing punctuation is dropped either way, since a comma
 * or a dash before an ellipsis looks like a typo.
 */
function fit(text: string, budget: number): string {
  let out = ''
  let width = 0
  for (const ch of text) {
    const next = charWidth(ch)
    if (width + next > budget) break
    out += ch
    width += next
  }
  const space = out.lastIndexOf(' ')
  if (space > out.length * 0.6) out = out.slice(0, space)
  return out.replace(/[\s,;:.·—–\-，、。；：]+$/u, '')
}

/**
 * `Name — one-liner`, cut so the whole thing fits a result.
 *
 * A name long enough to eat the budget keeps the title to itself: half a
 * description is worse than none.
 */
export function listingDocumentTitle(name: string, oneLiner: string, maxWidth = TITLE_MAX_WIDTH): string {
  const clean = name.replace(/\s+/g, ' ').trim()
  const line = oneLiner.replace(/\s+/g, ' ').trim()
  if (!line) return clean

  const head = `${clean} — `
  const budget = maxWidth - textWidth(head)
  if (budget < 20) return clean
  if (textWidth(line) <= budget) return head + line

  const cut = fit(line, budget - 1)
  return cut ? `${head}${cut}…` : clean
}
