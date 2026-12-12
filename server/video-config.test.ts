// @vitest-environment node
import { expect, it } from 'vitest'
import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readVideoConfig, resolveVideoConfig } from './video-config'

it('keeps video credentials separate and prefers the project configuration', () => {
  expect(resolveVideoConfig('XJJUHE_VIDEO_API_KEY=project-video-key', { XJJUHE_VIDEO_API_KEY: 'global-old-key', XJJUHE_API_KEY: 'image-key' })).toEqual({ apiKey: 'project-video-key', baseUrl: 'https://xjjuhe.site/v1' })
  expect(resolveVideoConfig(null, { XJJUHE_API_KEY: 'image-key' }).apiKey).toBe('')
  expect(resolveVideoConfig('XJJUHE_VIDEO_API_KEY=', { XJJUHE_VIDEO_API_KEY: 'global-old-key' }).apiKey).toBe('')
})

it('reads the separate key document on every request, including an intentionally empty key', async () => {
  const root = await mkdtemp(join(tmpdir(), 'video-config-'))
  try {
    await writeFile(join(root, '.env.local'), 'XJJUHE_VIDEO_API_KEY=old-key')
    await writeFile(join(root, '去水印密钥.local.txt'), 'XJJUHE_VIDEO_API_KEY=')
    expect((await readVideoConfig(root)).apiKey).toBe('')
    await writeFile(join(root, '去水印密钥.local.txt'), 'XJJUHE_VIDEO_API_KEY=new-key')
    expect((await readVideoConfig(root)).apiKey).toBe('new-key')
  } finally {
    await unlink(join(root, '.env.local'))
    await unlink(join(root, '去水印密钥.local.txt'))
    await rmdir(root)
  }
})
