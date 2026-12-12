/** Resolve public assets under both localhost and a GitHub Pages project path. */
export function publicAsset(path: string): string {
  return path.startsWith('/') && !path.startsWith('//')
    ? `${import.meta.env.BASE_URL}${path.slice(1)}`
    : path
}

export function isStaticSite(): boolean {
  return import.meta.env.MODE === 'pages'
}
