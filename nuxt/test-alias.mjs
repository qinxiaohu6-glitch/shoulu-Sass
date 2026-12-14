/**
 * Lets `node --test` load Nuxt's `~~/` imports.
 *
 * The suite runs as plain Node, not inside `nuxt dev`. Server modules still
 * import `~~/shared/...`. This registers a resolver before the tests load.
 */
import { register } from 'node:module'
import { pathToFileURL } from 'node:url'

register('./test-alias-hooks.mjs', import.meta.url)
