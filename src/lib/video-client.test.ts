import { afterEach, describe, expect, it, vi } from 'vitest'
import { extractVideo } from './video'

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

describe('real video client', () => {
  it('explains the static deployment limit without requesting a nonexistent backend', async () => {
    vi.stubEnv('MODE', 'pages')
    const fetcher = vi.fn()
    vi.stubGlobal('fetch', fetcher)
    await expect(extractVideo('https://example.com/video')).rejects.toThrow('静态展示站')
    expect(fetcher).not.toHaveBeenCalled()
  })
  it('sends only the extracted share link to the local API', async () => {
    const video = { id: 'abc', title: '真实片段', coverUrl: '', sourceUrl: 'https://v.douyin.com/abc/', isDemo: false, videoUrl: '/api/video/media/token', downloadUrl: '/api/video/media/token?download=1' }
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: true, data: video }), { headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetcher)
    expect(await extractVideo('复制这条 https://v.douyin.com/abc/，看看')).toEqual(video)
    expect(fetcher).toHaveBeenCalledWith('/api/video/parse', expect.objectContaining({ method: 'POST', body: JSON.stringify({ url: 'https://v.douyin.com/abc/' }) }))
    expect(fetcher.mock.calls[0][1].headers).not.toHaveProperty('Authorization')
  })

  it('never calls the API for invalid input', async () => {
    const fetcher = vi.fn()
    vi.stubGlobal('fetch', fetcher)
    await expect(extractVideo('')).rejects.toThrow('请先粘贴')
    await expect(extractVideo('not a URL')).rejects.toThrow('有效链接')
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('reports an API failure instead of silently returning a demo', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: false, error: { message: '暂时无法解析该链接' } }), { status: 422 })))
    await expect(extractVideo('https://example.com/video')).rejects.toThrow('暂时无法解析该链接')
  })

  it('reports unavailable local API without exposing server HTML', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>private error</html>')))
    await expect(extractVideo('https://example.com/video')).rejects.toThrow('解析服务')
  })

  it('passes cancellation to the fetch request', async () => {
    const controller = new AbortController()
    controller.abort()
    const fetcher = vi.fn()
    vi.stubGlobal('fetch', fetcher)
    await expect(extractVideo('https://example.com/video', controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetcher).not.toHaveBeenCalled()
  })
})
