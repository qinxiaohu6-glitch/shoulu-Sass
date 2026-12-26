import { isBotUserAgent, isCountablePath } from '~~/shared/utils/traffic'
import { recordMetric } from '~/utils/recordMetric'

export default defineNuxtPlugin(nuxt => {
  if (navigator.webdriver || isBotUserAgent(navigator.userAgent)) return
  const error = useError()
  const seen = new Set<string>()
  let previous = ''
  let observer: IntersectionObserver | undefined
  const eligible = () => !error.value && document.visibilityState === 'visible' && isCountablePath(location.pathname)

  function observePage() {
    if (previous !== location.pathname) {
      previous = ''
      seen.clear()
      observer?.disconnect()
    }
    if (!eligible()) return
    if (!previous) {
      previous = location.pathname
      recordMetric('view', previous)
    }
    if (!('IntersectionObserver' in window)) return
    observer ??= new IntersectionObserver(entries => {
      if (!eligible()) return
      for (const entry of entries) {
        const id = entry.target.getAttribute('data-dirtool-ad')
        if (id && entry.isIntersecting && entry.intersectionRatio >= 0.5 && !seen.has(id)) {
          seen.add(id)
          recordMetric('ad_view', id)
        }
      }
    }, { threshold: 0.5 })
    document.querySelectorAll('[data-dirtool-ad]').forEach(el => observer!.observe(el))
  }

  onNuxtReady(observePage)
  nuxt.hook('page:finish', observePage)
  document.addEventListener('visibilitychange', observePage)
  document.addEventListener('click', event => {
    if (!event.isTrusted || !eligible() || !(event.target instanceof Element)) return
    const id = event.target.closest('[data-dirtool-ad]')?.getAttribute('data-dirtool-ad')
    if (id) recordMetric('ad_click', id)
    const slug = event.target.closest('a[data-product-click]')?.getAttribute('data-product-click')
    if (slug) recordMetric('product_click', slug)
  }, true)
})
