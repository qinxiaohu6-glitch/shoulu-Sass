import { sitemapNames } from '~~/shared/utils/seo-index'
import { origin, xml } from '../utils/search-index'

export default defineEventHandler(event => {
  setHeader(event, 'content-type', 'application/xml; charset=utf-8')
  return xml('sitemapindex', sitemapNames.map(name =>
    `<sitemap><loc>${origin}/sitemap-${name}.xml</loc></sitemap>`).join(''))
})
