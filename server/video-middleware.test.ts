// @vitest-environment node
import { createServer, type Server } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createVideoMiddleware } from './video-middleware'
import { createMediaStore } from './video-media'

const servers: Server[] = []
afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => {
    server.closeAllConnections()
    server.close(() => resolve())
  })))
})

async function setup(apiKey = 'test-video-secret') {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
    success: true,
    data: { title: '真实标题', video: 'https://cdn.example.com/movie.mp4', cover: 'https://cdn.example.com/cover.jpg', images: [] },
  })))
  const middleware = createVideoMiddleware('.', {
    readConfig: async () => ({ apiKey, baseUrl: 'https://xjjuhe.site/v1' }), fetcher,
  })
  const server = createServer((req, res) => { middleware(req, res, () => { res.statusCode = 404; res.end() }) })
  servers.push(server)
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing test address')
  return { url: `http://127.0.0.1:${address.port}`, fetcher }
}

describe('local video API', () => {
  it('checks cached media availability locally without parsing or downloading again', async () => {
    const { url, fetcher } = await setup()
    const parsed = await fetch(`${url}/api/video/parse`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://v.douyin.com/sample/' }),
    }).then(response => response.json())
    const response = await fetch(`${url}${parsed.data.videoUrl}`, { method: 'HEAD' })
    expect(response.status).toBe(204)
    expect(await response.text()).toBe('')
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect((await fetch(`${url}/api/video/media/old`, { method: 'HEAD' })).status).toBe(410)
  })
  it('connects the documented provider response to preview and download routes without exposing the key', async () => {
    const { url, fetcher } = await setup()
    const response = await fetch(`${url}/api/video/parse`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://v.douyin.com/sample/' }),
    })
    const body = await response.json()
    expect(response.status).toBe(200)
    expect(body.data).toMatchObject({ title: '真实标题', isDemo: false, sourceUrl: 'https://v.douyin.com/sample/' })
    expect(body.data.videoUrl).toMatch(/^\/api\/video\/media\/[a-f0-9]+$/)
    expect(body.data.downloadUrl).toBe(`${body.data.videoUrl}?download=1`)
    expect(body.data.coverUrl).toMatch(/^\/api\/video\/media\//)
    expect(JSON.stringify(body)).not.toContain('test-video-secret')
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0][0]).toBe('https://xjjuhe.site/v1/parse/video-watermark')
  })

  it('rejects requests from another website before any paid call', async () => {
    const { url, fetcher } = await setup()
    const response = await fetch(`${url}/api/video/parse`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://another-site.example' },
      body: JSON.stringify({ url: 'https://v.douyin.com/sample/' }),
    })
    expect(response.status).toBe(403)
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('explains missing credentials without calling the provider', async () => {
    const { url, fetcher } = await setup('')
    const response = await fetch(`${url}/api/video/parse`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://v.douyin.com/sample/' }),
    })
    expect(response.status).toBe(503)
    expect((await response.json()).error.message).toContain('去水印密钥.local.txt')
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('rejects oversized input and unknown media tokens locally', async () => {
    const { url, fetcher } = await setup()
    const response = await fetch(`${url}/api/video/parse`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'x'.repeat(20_000) }),
    })
    expect(response.status).toBe(413)
    expect((await fetch(`${url}/api/video/media/unknown?url=https://cdn.example.com/test`)).status).toBe(410)
    expect(fetcher).not.toHaveBeenCalled()
  })
})

it('expires media tokens and refuses private destinations', () => {
  let now = 0
  const store = createMediaStore(() => now)
  const path = store.add('https://cdn.example.com/video.mp4', '片段.mp4', 'video')
  expect(store.get(path.split('/').at(-1)!)).toMatchObject({ url: 'https://cdn.example.com/video.mp4' })
  now = 31 * 60_000
  expect(store.get(path.split('/').at(-1)!)).toBeUndefined()
  expect(() => store.add('http://127.0.0.1/private', 'x.mp4', 'video')).toThrow()
})
