// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { downloadImage, imageExtension } from './image-assets'

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0])

afterEach(() => vi.useRealTimers())

describe('image assets', () => {
  it('identifies supported image signatures instead of trusting file names', () => {
    expect(imageExtension(png)).toBe('png')
    expect(imageExtension(new Uint8Array([255, 216, 255, 224]))).toBe('jpg')
    expect(imageExtension(new TextEncoder().encode('RIFF1234WEBP'))).toBe('webp')
    expect(() => imageExtension(new TextEncoder().encode('<html>not an image</html>'))).toThrow('图片格式')
  })

  it('downloads a validated image without sending the provider key to its CDN', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(png, { headers: { 'content-type': 'image/png' } }))
    expect(await downloadImage('https://cdn.example.com/a.png', { fetcher })).toEqual(png)
    const options = fetcher.mock.calls[0][1]
    expect(options?.headers).toBeUndefined()
  })

  it('rejects non-HTTPS or credential-bearing media URLs before fetching', async () => {
    const fetcher = vi.fn<typeof fetch>()
    await expect(downloadImage('http://cdn.example.com/a.png', { fetcher })).rejects.toThrow('HTTPS')
    await expect(downloadImage('https://name:secret@cdn.example.com/a.png', { fetcher })).rejects.toThrow('HTTPS')
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('rejects HTML even if the URL has a png suffix', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('<html>an error</html>'))
    await expect(downloadImage('https://cdn.example.com/a.png', { fetcher })).rejects.toThrow('图片格式')
  })

  it('rejects announced oversized downloads', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(png, { headers: { 'content-length': String(21 * 1024 * 1024) } }))
    await expect(downloadImage('https://cdn.example.com/a.png', { fetcher })).rejects.toThrow('20MB')
  })

  it('redacts underlying download errors', async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error('private signed URL or token'))
    await expect(downloadImage('https://cdn.example.com/a.png', { fetcher })).rejects.toThrow('下载图片失败')
    await expect(downloadImage('https://cdn.example.com/a.png', { fetcher })).rejects.not.toThrow('private')
  })

  it('stops before network access when already aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const fetcher = vi.fn<typeof fetch>()
    await expect(downloadImage('https://cdn.example.com/a.png', { fetcher, signal: controller.signal })).rejects.toThrow('取消')
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('bounds a stalled body stream even when the reader ignores the fetch signal', async () => {
    vi.useFakeTimers()
    const stream = new ReadableStream<Uint8Array>({ start() {} })
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(stream))
    const result = downloadImage('https://cdn.example.com/a.png', { fetcher })
    const check = expect(result).rejects.toThrow('超时')
    await vi.advanceTimersByTimeAsync(60_001)
    await check
  })

  it('does not leak raw stream errors', async () => {
    const stream = new ReadableStream<Uint8Array>({ start(controller) { controller.error(new Error('private-download-token')) } })
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(stream))
    await expect(downloadImage('https://cdn.example.com/a.png', { fetcher })).rejects.toThrow('下载图片失败')
  })
})
