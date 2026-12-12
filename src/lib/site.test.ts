import { afterEach, expect, it, vi } from 'vitest'
import { isStaticSite, publicAsset } from './site'

afterEach(() => vi.unstubAllEnvs())

it('resolves images under a project Pages path without changing absolute URLs', () => {
  vi.stubEnv('BASE_URL', '/my-website/')
  expect(publicAsset('/images/brand/miemieyang-sheep.webp')).toBe('/my-website/images/brand/miemieyang-sheep.webp')
  expect(publicAsset('https://example.com/cover.jpg')).toBe('https://example.com/cover.jpg')
})

it('keeps local development assets at the root and identifies static builds', () => {
  vi.stubEnv('BASE_URL', '/')
  expect(publicAsset('/images/demo-cover.svg')).toBe('/images/demo-cover.svg')
  vi.stubEnv('MODE', 'pages')
  expect(isStaticSite()).toBe(true)
  vi.stubEnv('MODE', 'development')
  expect(isStaticSite()).toBe(false)
})
