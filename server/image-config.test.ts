// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { resolveImageConfig } from './image-config'

describe('image API configuration', () => {
  it('uses the project key instead of an older inherited key', () => {
    expect(resolveImageConfig('XJJUHE_API_KEY="project-secret"\nXJJUHE_BASE_URL=https://xjjuhe.site/v1\n', { XJJUHE_API_KEY: 'old-inherited-secret' })).toEqual({ apiKey: 'project-secret', baseUrl: 'https://xjjuhe.site/v1' })
  })
  it('uses explicit environment settings when no local file exists', () => {
    expect(resolveImageConfig(null, { XJJUHE_API_KEY: 'environment-secret' })).toEqual({ apiKey: 'environment-secret', baseUrl: 'https://xjjuhe.site/v1' })
  })
  it('does not silently reuse a global key when the local key is empty', () => {
    expect(resolveImageConfig('XJJUHE_API_KEY=', { XJJUHE_API_KEY: 'old-inherited-secret' }).apiKey).toBe('')
  })
  it('only exposes the two image provider configuration fields', () => {
    expect(resolveImageConfig('XJJUHE_API_KEY="project-secret"\nNODE_OPTIONS=unexpected\n', {})).toEqual({ apiKey: 'project-secret', baseUrl: 'https://xjjuhe.site/v1' })
  })
})
