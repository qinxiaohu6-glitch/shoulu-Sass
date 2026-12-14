import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))

function withExtension(specifier) {
  if (/\.[a-z0-9]+$/i.test(specifier)) return specifier
  return `${specifier}.ts`
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('~~/')) {
    const rel = withExtension(specifier.slice(3))
    return nextResolve(pathToFileURL(join(root, rel)).href, context)
  }
  // Nuxt resolves extensionless TypeScript. Node does not.
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && specifier !== withExtension(specifier)) {
    return nextResolve(withExtension(specifier), context)
  }
  return nextResolve(specifier, context)
}

export async function load(url, context, nextLoad) {
  if (url.startsWith('file:') && url.includes('/nuxt/') && url.endsWith('.json')) {
    const text = readFileSync(fileURLToPath(url), 'utf8')
    return {
      format: 'module',
      shortCircuit: true,
      source: `export default ${text}\n`,
    }
  }
  return nextLoad(url, context)
}
