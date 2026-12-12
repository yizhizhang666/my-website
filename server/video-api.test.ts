// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createVideoClient, VideoApiError } from './video-api'

const apiKey = 'test-video-secret'
const sourceUrl = 'https://www.douyin.com/video/123456789'
const videoData = {
  title: '山间散步',
  description: '一段旅行记录',
  cover: 'https://media.example.test/cover.jpg',
  video: 'https://media.example.test/video.mp4?signature=abc',
  images: [],
  live_photo: [],
  live_photo_media: [],
}

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json' },
})

const successResponse = (data: unknown = videoData) => jsonResponse({
  success: true, data, elapsed_ms: 120,
})

afterEach(() => {
  vi.useRealTimers()
})

describe('video client request and result contract', () => {
  it('posts the trimmed public URL once and returns only the normalized video fields', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(successResponse())

    const result = await createVideoClient({ apiKey: ` ${apiKey} `, fetcher }).parse(`  ${sourceUrl}  `)

    expect(result).toEqual({
      title: '山间散步',
      description: '一段旅行记录',
      coverUrl: 'https://media.example.test/cover.jpg',
      videoUrl: 'https://media.example.test/video.mp4?signature=abc',
      images: [],
    })
    expect(fetcher).toHaveBeenCalledTimes(1)
    const [url, init] = fetcher.mock.calls[0]
    expect(url).toBe('https://xjjuhe.site/v1/parse/video-watermark')
    expect(init?.method).toBe('POST')
    expect(init?.redirect).toBe('error')
    expect(new Headers(init?.headers).get('Authorization')).toBe(`Bearer ${apiKey}`)
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json')
    expect(JSON.parse(String(init?.body))).toEqual({ url: sourceUrl })
    expect(JSON.stringify(result)).not.toContain(apiKey)
  })

  it('joins a custom HTTPS base URL without duplicating the path separator', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(successResponse())

    await createVideoClient({ apiKey, baseUrl: 'https://provider.example.test/api/v1/', fetcher }).parse(sourceUrl)

    expect(fetcher.mock.calls[0][0]).toBe('https://provider.example.test/api/v1/parse/video-watermark')
  })

  it('normalizes an image album with strings and URL objects in the supplied order', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(successResponse({
      ...videoData,
      title: '  湖边图集  ',
      description: '  傍晚  ',
      cover: null,
      video: '',
      images: ['https://media.example.test/1.jpg', { url: 'http://media.example.test/2.jpg' }],
    }))

    await expect(createVideoClient({ apiKey, fetcher }).parse(sourceUrl)).resolves.toEqual({
      title: '湖边图集', description: '傍晚', coverUrl: null, videoUrl: null,
      images: ['https://media.example.test/1.jpg', 'http://media.example.test/2.jpg'],
    })
  })

  it.each([
    { data: { video: 'https://media.example.test/video.mp4' }, title: '未命名视频' },
    { data: { title: '  ', images: ['https://media.example.test/1.jpg'] }, title: '未命名图集' },
  ])('supplies a title without inventing creator or duration metadata: $title', async ({ data, title }) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(successResponse(data))

    await expect(createVideoClient({ apiKey, fetcher }).parse(sourceUrl)).resolves.toEqual({
      title, description: '', coverUrl: null, videoUrl: data.video ?? null, images: data.images ?? [],
    })
  })
})

describe('video client input and configuration validation', () => {
  it.each([
    '', '   ', 'not-a-url', '一段分享文字 https://example.test/video',
    'javascript:alert(1)', 'file:///etc/passwd', 'ftp://example.test/video',
    'https://user:password@example.test/video',
    'http://localhost/video', 'https://sub.localhost/video', 'http://LOCALHOST./video',
    'http://127.0.0.1/video', 'http://127.2.3.4/video', 'http://2130706433/video',
    'http://0.0.0.0/video', 'http://10.1.2.3/video', 'http://172.16.0.1/video',
    'http://172.31.255.254/video', 'http://192.168.1.1/video', 'http://169.254.169.254/video',
    'http://100.64.0.1/video', 'http://[::]/video', 'http://[::1]/video',
    'http://[fd00::1]/video', 'http://[fe80::1]/video', 'http://[::ffff:192.168.1.1]/video',
    null, undefined, 123,
  ])('rejects an invalid or nonpublic link before sending: %s', async (url) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(successResponse())

    const error = await createVideoClient({ apiKey, fetcher }).parse(url as string)
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(VideoApiError)
    expect(error).toMatchObject({
      code: 'INVALID_INPUT', status: 400,
      message: '请输入有效的公开 HTTP 或 HTTPS 视频链接。',
    })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('accepts a public HTTP share URL as documented', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(successResponse())

    await createVideoClient({ apiKey, fetcher }).parse('http://example.test/video')

    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({ url: 'http://example.test/video' })
  })

  it.each(['', '   ', undefined])('rejects a missing API key safely: %s', (key) => {
    expect(() => createVideoClient({ apiKey: key as string }))
      .toThrow(expect.objectContaining({ code: 'MISSING_API_KEY', status: 500 }))
  })

  it.each([
    'not-a-url', 'http://provider.example.test/v1',
    'https://user:password@provider.example.test/v1',
    'https://provider.example.test/v1?key=private', 'https://provider.example.test/v1?',
    'https://provider.example.test/v1#fragment', 'https://provider.example.test/v1#',
    'https://localhost/v1', 'https://127.0.0.1/v1',
    `https://provider.example.test/${apiKey}`,
  ])('rejects an unsafe base URL without echoing it: %s', (baseUrl) => {
    let error: unknown
    try { createVideoClient({ apiKey, baseUrl }) } catch (reason) { error = reason }

    expect(error).toBeInstanceOf(VideoApiError)
    expect(error).toMatchObject({ code: 'INVALID_CONFIG', status: 500 })
    expect(`${String(error)} ${JSON.stringify(error)}`).not.toMatch(/test-video-secret|password|private|provider\.example/)
  })
})

describe('video client safe response handling', () => {
  it.each([
    { status: 400, code: 'INVALID_INPUT', exposedStatus: 400, message: '链接无法解析，请检查链接是否正确、公开且受支持。' },
    { status: 401, code: 'AUTH_ERROR', exposedStatus: 401, message: '视频解析 API 密钥无效或已过期，请检查服务端密钥配置。' },
    { status: 403, code: 'AUTH_ERROR', exposedStatus: 403, message: '当前 API 密钥没有视频解析权限，请检查账户权限。' },
    { status: 429, code: 'RATE_LIMITED', exposedStatus: 429, message: '视频解析请求过于频繁或额度不足，请稍后重试并检查账户额度。' },
    { status: 500, code: 'SERVICE_ERROR', exposedStatus: 502, message: '视频解析服务暂时不可用，请稍后重试。' },
    { status: 503, code: 'SERVICE_ERROR', exposedStatus: 502, message: '视频解析服务暂时不可用，请稍后重试。' },
    { status: 404, code: 'HTTP_ERROR', exposedStatus: 502, message: '视频解析服务拒绝了请求，请检查链接后重试。' },
  ])('maps HTTP $status to a fixed safe message without retrying', async ({ status, code, exposedStatus, message }) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(`private upstream body ${apiKey}`, { status }),
    )

    const error = await createVideoClient({ apiKey, fetcher }).parse(sourceUrl).catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(VideoApiError)
    expect(error).toMatchObject({ code, status: exposedStatus, message })
    expect(`${String(error)} ${JSON.stringify(error)}`).not.toMatch(/test-video-secret|private upstream/)
    expect(error).not.toHaveProperty('cause')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('treats success:false in HTTP 200 as a failed parse without exposing its body', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({
      success: false, message: `private upstream body ${apiKey}`, data: videoData,
    }))

    const error = await createVideoClient({ apiKey, fetcher }).parse(sourceUrl).catch((reason: unknown) => reason)

    expect(error).toMatchObject({ code: 'PARSE_FAILED', status: 422, message: '链接解析失败，请确认内容公开且平台受支持。' })
    expect(`${String(error)} ${JSON.stringify(error)}`).not.toMatch(/test-video-secret|private upstream/)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it.each([
    {}, { video: null, images: [] }, { cover: 'https://media.example.test/cover.jpg' },
    { live_photo: ['https://media.example.test/photo.jpg'], live_photo_media: [] },
  ])('rejects a successful response without usable video or album media %#', async (data) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(successResponse(data))

    await expect(createVideoClient({ apiKey, fetcher }).parse(sourceUrl)).rejects.toMatchObject({
      code: 'NO_MEDIA', status: 422, message: '解析结果中没有可用的视频或图片，请检查链接内容。',
    })
  })

  it('sanitizes a network error without exposing its cause or retrying the paid POST', async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error(`Bearer ${apiKey} private upstream body`))

    const error = await createVideoClient({ apiKey, fetcher }).parse(sourceUrl).catch((reason: unknown) => reason)

    expect(error).toMatchObject({ code: 'NETWORK_ERROR', status: 502 })
    expect(`${String(error)} ${JSON.stringify(error)}`).not.toMatch(/test-video-secret|private upstream/)
    expect(error).not.toHaveProperty('cause')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('rejects malformed JSON using a safe message', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(`malformed ${apiKey}`))

    const error = await createVideoClient({ apiKey, fetcher }).parse(sourceUrl).catch((reason: unknown) => reason)

    expect(error).toMatchObject({ code: 'INVALID_RESPONSE', status: 502 })
    expect(`${String(error)} ${JSON.stringify(error)}`).not.toMatch(/test-video-secret|malformed/)
  })

  it.each([
    null, [], {}, { data: videoData }, { success: 'true', data: videoData },
    { success: true }, { success: true, data: null }, { success: true, data: [] },
    { success: true, data: { ...videoData, title: 42 } },
    { success: true, data: { ...videoData, description: [] } },
    { success: true, data: { ...videoData, cover: {} } },
    { success: true, data: { ...videoData, video: 1 } },
    { success: true, data: { ...videoData, images: 'https://media.example.test/1.jpg' } },
    { success: true, data: { ...videoData, images: [3] } },
    { success: true, data: { ...videoData, images: [{ url: null }] } },
  ])('rejects malformed response schemas %#', async (body) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(body))

    await expect(createVideoClient({ apiKey, fetcher }).parse(sourceUrl)).rejects.toMatchObject({
      code: 'INVALID_RESPONSE', status: 502,
    })
  })

  it.each([
    { cover: 'javascript:alert(1)' },
    { video: 'data:video/mp4;base64,abc' },
    { video: 'file:///private/video.mp4' },
    { video: 'https://user:password@media.example.test/video.mp4' },
    { images: ['ftp://media.example.test/1.jpg'] },
    { video: 'http://127.0.0.1/video.mp4' },
    { images: ['http://192.168.1.1/1.jpg'] },
  ])('rejects unsafe media URLs rather than returning them %#', async (data) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(successResponse({ ...videoData, ...data }))

    await expect(createVideoClient({ apiKey, fetcher }).parse(sourceUrl)).rejects.toMatchObject({
      code: 'INVALID_RESPONSE', status: 502,
    })
  })

  it.each([
    { title: `title ${apiKey}` },
    { description: `description ${apiKey}` },
    { cover: `https://media.example.test/cover.jpg?key=${apiKey}` },
    { video: `https://media.example.test/video.mp4?key=${apiKey}` },
    { video: 'https://media.example.test/video.mp4?key=test%2Dvideo%2Dsecret' },
    { video: 'https://media.example.test/video.mp4?key=test%2Dvideo%2Dsecret&broken=%zz' },
    { video: 'https://media.example.test/video.mp4?key=test%2Dvideo%2Dsecret&byte=%FF' },
    { images: [`https://media.example.test/1.jpg?key=${apiKey}`] },
    { images: [{ url: 'https://media.example.test/1.jpg?key=test%252Dvideo%252Dsecret' }] },
  ])('never returns a provider key echoed into text or media URLs %#', async (data) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(successResponse({ ...videoData, ...data }))

    const error = await createVideoClient({ apiKey, fetcher }).parse(sourceUrl).catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(VideoApiError)
    expect(error).toMatchObject({ code: 'INVALID_RESPONSE', status: 502 })
    expect(`${String(error)} ${JSON.stringify(error)}`).not.toMatch(/test(?:%25|%|-)2?D?video|private upstream/)
  })
})

describe('video client deadlines and cancellation', () => {
  it('enforces the default 60 second deadline even when fetch ignores abort, without retrying', async () => {
    vi.useFakeTimers()
    const fetcher = vi.fn<typeof fetch>().mockImplementation(() => new Promise<Response>(() => {}))
    const settled = vi.fn()
    const result = createVideoClient({ apiKey, fetcher }).parse(sourceUrl)
      .then(settled, (error: unknown) => { settled(); return error })

    await vi.advanceTimersByTimeAsync(59_999)
    expect(settled).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)

    expect(settled).toHaveBeenCalledTimes(1)
    expect(await result).toMatchObject({ code: 'REQUEST_TIMEOUT', status: 504 })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('applies the same hard deadline while reading the JSON body', async () => {
    vi.useFakeTimers()
    const response = successResponse()
    vi.spyOn(response, 'json').mockImplementation(() => new Promise(() => {}))
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response)
    const settled = vi.fn()
    const result = createVideoClient({ apiKey, fetcher, requestTimeoutMs: 20 }).parse(sourceUrl)
      .then(settled, (error: unknown) => { settled(); return error })

    await vi.advanceTimersByTimeAsync(20)

    expect(settled).toHaveBeenCalledTimes(1)
    expect(await result).toMatchObject({ code: 'REQUEST_TIMEOUT', status: 504 })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not send a request after the caller has already cancelled', async () => {
    const controller = new AbortController()
    controller.abort(`private cancellation ${apiKey}`)
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(successResponse())

    const error = await createVideoClient({ apiKey, fetcher }).parse(sourceUrl, controller.signal)
      .catch((reason: unknown) => reason)

    expect(error).toMatchObject({ code: 'ABORTED', status: 499 })
    expect(`${String(error)} ${JSON.stringify(error)}`).not.toMatch(/test-video-secret|private cancellation/)
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('cancels an in-flight request even if fetch ignores the abort signal', async () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    const fetcher = vi.fn<typeof fetch>().mockImplementation(() => new Promise<Response>(() => {}))
    const settled = vi.fn()
    const result = createVideoClient({ apiKey, fetcher }).parse(sourceUrl, controller.signal)
      .then(settled, (error: unknown) => { settled(); return error })

    controller.abort(`private cancellation ${apiKey}`)
    await vi.advanceTimersByTimeAsync(0)

    expect(settled).toHaveBeenCalledTimes(1)
    const error: unknown = await result
    expect(error).toMatchObject({ code: 'ABORTED', status: 499 })
    expect(`${String(error)} ${JSON.stringify(error)}`).not.toMatch(/test-video-secret|private cancellation/)
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('preserves caller cancellation when abort also causes an immediate network rejection', async () => {
    const controller = new AbortController()
    const fetcher = vi.fn<typeof fetch>().mockImplementation((_url, init) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error(`private abort ${apiKey}`)), { once: true })
    }))
    const result = createVideoClient({ apiKey, fetcher }).parse(sourceUrl, controller.signal)
      .catch((reason: unknown) => reason)

    controller.abort()

    await expect(result).resolves.toMatchObject({ code: 'ABORTED', status: 499 })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it.each([true, false])('cleans up its timer and caller listener after completion (success=%s)', async (succeeds) => {
    vi.useFakeTimers()
    const controller = new AbortController()
    const add = vi.spyOn(controller.signal, 'addEventListener')
    const remove = vi.spyOn(controller.signal, 'removeEventListener')
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(succeeds ? successResponse() : new Response('', { status: 503 }))

    await createVideoClient({ apiKey, fetcher }).parse(sourceUrl, controller.signal).catch(() => undefined)
    controller.abort()

    expect(add).toHaveBeenCalledTimes(1)
    expect(remove).toHaveBeenCalledWith('abort', add.mock.calls[0][1])
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, 2_147_483_648])('rejects an invalid deadline: %s', (requestTimeoutMs) => {
    expect(() => createVideoClient({ apiKey, requestTimeoutMs }))
      .toThrow(expect.objectContaining({ code: 'INVALID_CONFIG', status: 500 }))
  })
})
