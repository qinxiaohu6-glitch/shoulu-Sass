import type { DetailItem, LocalizedTool } from '../types/catalog.ts'

/** Recover pasted lists whose newlines were collapsed by the submission form.
 * Only treat a leading bullet followed by another bullet as a list. */
export function productBullets(text: string): string[] {
  const value = text.trim()
  if (!/^[-•*]\s+/.test(value)) return []
  const items = value.slice(1).trim().split(/\s+[-•*]\s+/).map(s => s.trim()).filter(Boolean)
  return items.length >= 2 && items.length <= 20 ? items : []
}

export function featureLine(text: string): DetailItem {
  const line = text.trim().replace(/^[-•*]\s+/, '')
  const parts = line.match(/^(.{1,80}?)(?:\s+[—–]\s+|:\s+|：\s*)(.+)$/u)
  if (parts) return { title: parts[1]!, desc: parts[2]! }
  return line.length > 80 ? { title: '', desc: line } : { title: line, desc: '' }
}

function tagline(name: string, short: string) {
  const text = short.trim()
  if (!name || !text.toLowerCase().startsWith(name.toLowerCase())) return text
  const rest = text.slice(name.length)
  const line = rest.replace(/^(?:\s+[-|·—–]\s+|[:：]\s*)/, '')
  return line !== rest && line ? line : text
}

/** The HTML and plain-text representations should expose the same information. */
export function productProfile(tool: LocalizedTool): LocalizedTool {
  const short = tagline(tool.name, tool.short)
  let long = tool.long.trim()
  const detail = tool.detail
  let features = detail.features.filter(row => row.title.trim() || row.desc.trim())
  const bullets = productBullets(long)
  if (bullets.length) {
    const rows = bullets.map(featureLine)
    const first = features[0]
    // Older imports often stored a single clipped 80-character sentence.
    if (!first || (features.length === 1 && !first.desc && first.title.length === 80)) {
      features = rows
      long = ''
    } else {
      // Keep editorial entries intact, including any that aren't in the list.
      const extra = rows.filter(row => !features.some(f => f.title === row.title && f.desc === row.desc))
      long = extra.map(f => '• ' + [f.title, f.desc].filter(Boolean).join(' — ')).join('\n')
    }
  }
  if (long === short || long === tool.short) long = ''
  return {
    ...tool, short, long: detail.overview?.trim() || long,
    detail: {
      ...detail, features,
      how_to_use: detail.how_to_use.filter(s => s.trim()),
      faqs: detail.faqs.filter(faq => faq.q.trim() && faq.a.trim()),
    },
  }
}
