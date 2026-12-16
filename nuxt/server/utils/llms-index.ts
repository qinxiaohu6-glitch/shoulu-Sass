import { publicProductName } from '~~/shared/utils/public-name'
import { localizeTool } from '~~/shared/utils/catalog'
import { productProfile } from '~~/shared/utils/product-profile'
import { useDb } from './db'
import { origin, searchIndex } from './search-index'

function clean(text: string = '') {
  return text.replace(/<[^>]+>/g, ' ').replace(/[<>[\]`]/g, '').replace(/\s+/g, ' ').trim()
}

export function llmsIndex(full: boolean) {
  return defineEventHandler(async event => {
    const db = await useDb(event)
    const { items, categories, comparisons } = await searchIndex(db, full)
    const lines = [
      '# DirTool', '',
      '> An AI and software directory for SaaS and mobile apps. Product information comes from publishers. Check the publisher for current limits and pricing.', '',
      '## Directory', '',
      `- [All software](${origin}/products)`, `- [Mobile apps](${origin}/apps)`,
      `- [Full listing data](${origin}/llms-full.txt)`, '',
      '## Categories', '',
      ...categories.map(c => `- [${clean(c.name_en)}](${origin}/categories/${c.slug})`),
      '', '## Comparisons', '', `- [Launch platforms](${origin}/alternatives)`,
      ...comparisons.map(c => `- [${clean(c.subject.name)} alternatives](${origin}/alternatives/${c.subject.slug})`),
    ]
    const sorted = new Map(items.map(t => [t.slug,t]))
    if (!full) {
      const votes = await db.prepare('SELECT slug, COUNT(*) AS score FROM votes GROUP BY slug ORDER BY score DESC, slug LIMIT 100').all<{ slug: string }>()
      const popular = votes.results.flatMap(r => sorted.get(r.slug) ?? []).slice(0,10)
      lines.push('', popular.length ? '## Popular by votes' : '## Recent listings', '')
      for (const t of popular.length ? popular : items.slice(0,10)) {
        lines.push(`- [${clean(publicProductName(t.name_en))}](${origin}/${t.listing_type === 'app' ? 'apps' : 'products'}/${t.slug}) — ${clean(t.short_en)}`)
      }
    } else {
      const names = new Map(categories.map(c => [c.slug,c.name_en]))
      for (const t of items) {
        const tool = productProfile(localizeTool(t,'en'))
        const d = tool.detail
        const app = tool.listing_type === 'app'
        lines.push('', '## ' + clean(tool.name), '', '- Directory: ' + origin + (app ? '/apps/' : '/products/') + t.slug,
          '- Publisher: ' + clean(tool.url), '- Category: ' + clean(names.get(t.category) || t.category || (app ? 'Mobile apps' : 'Software')),
          '- Summary: ' + clean(tool.short || tool.long),
          '- Features: ' + (clean(d.features.map(f => [f.title, f.desc].filter(Boolean).join(' — ')).join(' · ')) || clean(tool.long || tool.short)),
          '- Pricing: ' + (clean(d.pricing?.label) || 'Not confirmed'),
          '- Use cases: ' + (clean(d.use_cases.map(f => [f.title,f.desc].filter(Boolean).join(' — ')).join(' · ')) || 'Not specified'))
      }
    }
    setHeader(event,'content-type','text/markdown; charset=utf-8')
    setHeader(event,'cache-control','public, max-age=0, s-maxage=120')
    return lines.join('\n') + '\n'
  })
}
