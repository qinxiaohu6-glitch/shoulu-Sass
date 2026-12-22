// Match known withdrawn routes only. A product slug of the same name is valid.
export function retiredPath(path: string) {
  return /^\/(?:(?:zh|en)\/)?(?:community|makers|blog|collections|tags|alternatives|spotlights|guest-post)(?:\.html)?(?:\/|$)/i.test(path)
    || /^\/(?:(?:zh|en)\/)?(?:sitemap-alternatives\.xml|spotlight-template\.md)\/?$/i.test(path)
    || /^\/api\/(?:spotlights|comparisons|guest-posts)(?:\/|$)/i.test(path)
}
