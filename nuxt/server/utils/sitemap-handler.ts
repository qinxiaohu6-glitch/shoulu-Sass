import type { MapName } from '~~/shared/utils/seo-index'
import { useDb } from './db'
import { sitemapPart, xml } from './search-index'

export function sitemapHandler(name: MapName) {
  return defineEventHandler(async event => {
    setHeader(event, 'content-type', 'application/xml; charset=utf-8')
    setHeader(event, 'cache-control', 'public, max-age=0, s-maxage=120')
    return xml('urlset', await sitemapPart(await useDb(event), name))
  })
}
