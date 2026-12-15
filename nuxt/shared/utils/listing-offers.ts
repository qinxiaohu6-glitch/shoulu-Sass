import { pricingFaq, tiers } from '../content/pricing.ts'
import { effectiveQuote } from './pricing-effective.ts'

export function listingOffer(id: 'free' | 'boost', zh: boolean) {
  const tier = tiers.find((entry) => entry.id === id && entry.forSale !== false)!
  const quote = effectiveQuote('listing', id)
  const lang = zh ? 'zh' : 'en'
  return {
    id,
    name: tier.name[lang],
    description: tier.tagline[lang],
    price: quote.priceLabel,
    unit: tier.unit[lang],
    original: quote.strikeLabel || undefined,
    features: tier.features[lang],
    badge: tier.badge?.[lang],
    cta: tier.cta[lang],
    featured: id === 'boost',
  }
}

export function listingFaq(zh: boolean, price = effectiveQuote('listing', 'boost').priceLabel) {
  const lang = zh ? 'zh' : 'en'
  return pricingFaq.map(({ q, a }) => ({ q: q[lang], a: a[lang].replace('{price}', price) }))
}
