import { localizedPublicPath } from '~~/shared/utils/product-routes'

/** Match the server's language policy before rendering an internal link. */
export function usePublicPath() {
  const localize = useLocalePath()
  const { user: me } = useSession()
  return (...args: Parameters<typeof localize>) => {
    const path = localizedPublicPath(localize(...args))
    if (!me.value && /^\/(zh\/)?settings\/(tickets|submissions)$/.test(path)) {
      return localize({ path: '/sign-in', query: { next: path } })
    }
    return path
  }
}
