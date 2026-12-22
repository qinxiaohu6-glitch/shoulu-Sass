import nitro from '../.output/server/index.mjs'
import manifest from '../.output/public/_nuxt/builds/latest.json'
import { serve } from '../shared/utils/public-edge.ts'

export default {
  ...nitro,
  async fetch(request, env, context) {
    const response = await serve(request, env, context, caches.default, manifest.id, req => nitro.fetch(req, env, context))
    if (response.status >= 500) {
      // Do not log the query string, full path, headers, or any order data.
      const section = new URL(request.url).pathname.replace(/^\/zh\//, '/').split('/')[1] || 'home'
      console.error('dirtool.response', {
        status: response.status, method: request.method, build: manifest.id,
        section: /^(home|products|categories|apps|submit|api|tools|privacy-policy|terms-of-service)$/.test(section) ? section : 'other',
        ray: request.headers.get('cf-ray'),
      })
    }
    return response
  },
}
