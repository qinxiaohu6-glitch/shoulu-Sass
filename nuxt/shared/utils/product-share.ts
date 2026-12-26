import shareImages from '../content/share-images.json'

const images: Record<string, string> = shareImages

export function productShareImage(kind: 'products' | 'apps', slug: string) {
  return images[kind + '/' + slug]
}
