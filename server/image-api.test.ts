// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createImageClient, ImageApiError, type AspectRatio } from './image-api'

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

afterEach(() => {
  vi.useRealTimers()
})

describe('image client request contract', () => {
  it('submits the trimmed prompt with the fixed model and a single image', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({ id: 'job-123', status: 'queued', progress: 0 }),
    )
    const client = createImageClient({ apiKey: 'test-key', fetcher })

    await expect(client.submit({ prompt: '  城市夜景  ', aspectRatio: '16:9' })).resolves.toEqual({
      id: 'job-123', status: 'queued', progress: 0,
    })

    expect(fetcher).toHaveBeenCalledTimes(1)
    const [url, init] = fetcher.mock.calls[0]
    expect(url).toBe('https://xjjuhe.site/v1/videos')
    expect(init?.method).toBe('POST')
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer test-key')
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json')
    expect(JSON.parse(String(init?.body))).toEqual({
      model: 'nano_banana_2', prompt: '城市夜景', aspect_ratio: '16:9', n: 1,
    })
  })

  it('uses auto for an omitted ratio and joins a custom base URL safely', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({ task_id: 'task_42', status: 'processing', progress: 12 }),
    )
    const client = createImageClient({ apiKey: 'test-key', baseUrl: 'https://example.test/api/v1/', fetcher })

    await client.submit({ prompt: 'portrait' })

    expect(fetcher.mock.calls[0][0]).toBe('https://example.test/api/v1/videos')
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).aspect_ratio).toBe('auto')
  })

  it('gets a task by ID without submitting a new task', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({ task_id: 'task_42', status: 'processing', progress: 12 }),
    )
    const client = createImageClient({ apiKey: 'test-key', fetcher })

    await expect(client.get('task_42')).resolves.toEqual({ id: 'task_42', status: 'processing', progress: 12 })

    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0][0]).toBe('https://xjjuhe.site/v1/videos/task_42')
    expect(fetcher.mock.calls[0][1]?.method).toBe('GET')
    expect(fetcher.mock.calls[0][1]?.body).toBeUndefined()
  })

  it.each(['1:1', '9:16', '16:9', '3:4', '4:3', '3:2', '2:3', '5:4', '4:5', '21:9', 'auto'])(
    'accepts the supported ratio %s', async (aspectRatio) => {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ id: 'job', status: 'queued' }))
      const client = createImageClient({ apiKey: 'test-key', fetcher })

      await client.submit({ prompt: 'portrait', aspectRatio: aspectRatio as AspectRatio })

      expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).aspect_ratio).toBe(aspectRatio)
    },
  )

  it.each(['', '  \n  ', 'x'.repeat(10_001)])('rejects an empty or oversized prompt before sending', async (prompt) => {
    const fetcher = vi.fn<typeof fetch>()
    const client = createImageClient({ apiKey: 'test-key', fetcher })

    await expect(client.submit({ prompt })).rejects.toMatchObject({ code: 'INVALID_INPUT' })

    expect(fetcher).not.toHaveBeenCalled()
  })

  it('accepts a trimmed prompt of exactly 10000 characters', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ id: 'job', status: 'queued' }))
    const client = createImageClient({ apiKey: 'test-key', fetcher })

    await client.submit({ prompt: `  ${'x'.repeat(10_000)}  ` })

    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).prompt).toHaveLength(10_000)
  })

  it('rejects an unsupported ratio before sending', async () => {
    const fetcher = vi.fn<typeof fetch>()
    const client = createImageClient({ apiKey: 'test-key', fetcher })

    await expect(client.submit({ prompt: 'portrait', aspectRatio: '2:1' as AspectRatio }))
      .rejects.toMatchObject({ code: 'INVALID_INPUT' })

    expect(fetcher).not.toHaveBeenCalled()
  })

  it.each([null, undefined, 123])('rejects a non-string prompt safely: %s', async (prompt) => {
    const fetcher = vi.fn<typeof fetch>()

    await expect(createImageClient({ apiKey: 'test-key', fetcher }).submit({ prompt: prompt as unknown as string }))
      .rejects.toMatchObject({ code: 'INVALID_INPUT' })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it.each(['', '   '])('rejects a missing API key during client creation', (apiKey) => {
    expect(() => createImageClient({ apiKey })).toThrow(ImageApiError)
    expect(() => createImageClient({ apiKey })).toThrow(expect.objectContaining({ code: 'MISSING_API_KEY' }))
  })
})

describe('image client response validation', () => {
  it.each([
    { id: 'accepted-job-123', status: 'processing', progress: '0' },
    { task_id: 'accepted-job-123', status: 'unknown' },
    { id: 'accepted-job-123', status: 'completed', url: 'http://images.example.test/result.png' },
  ])('retains a validated submitted task ID when the response is malformed %#', async (body) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(body))

    await expect(createImageClient({ apiKey: 'test-key', fetcher }).submit({ prompt: 'portrait' }))
      .rejects.toMatchObject({ code: 'INVALID_RESPONSE', taskId: 'accepted-job-123' })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it.each(['../unsafe', 'task?query=1', 'test-key'])('does not preserve an unsafe submitted task ID: %s', async (id) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ id, status: 'processing', progress: '0' }))

    const error = await createImageClient({ apiKey: 'test-key', fetcher }).submit({ prompt: 'portrait' })
      .catch((reason: unknown) => reason)

    expect(error).toMatchObject({ code: 'INVALID_RESPONSE', taskId: undefined })
  })

  it('normalizes a completed task into a usable image result', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({
      task_id: 'task_42', status: 'completed', url: 'https://images.example.test/art.png',
    }))

    await expect(createImageClient({ apiKey: 'test-key', fetcher }).get('task_42')).resolves.toEqual({
      id: 'task_42', status: 'completed', progress: 100, imageUrl: 'https://images.example.test/art.png',
    })
  })

  it.each(['private upstream text test-key', { message: 'private upstream text test-key', code: 'private' }])(
    'returns a safe failed job when HTTP 200 contains an upstream error', async (error) => {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
        jsonResponse({ id: 'job', status: 'failed', error }),
      )

      const job = await createImageClient({ apiKey: 'test-key', fetcher }).get('job')

      expect(job).toMatchObject({ id: 'job', status: 'failed', progress: 0, error: expect.stringMatching(/失败/) })
      expect(JSON.stringify(job)).not.toMatch(/test-key|private upstream text|private/)
    },
  )

  it.each([
    { status: 401, code: 'AUTH_ERROR', message: /密钥/ },
    { status: 403, code: 'AUTH_ERROR', message: /权限/ },
    { status: 429, code: 'RATE_LIMITED', message: /频繁|限流/ },
    { status: 500, code: 'SERVICE_ERROR', message: /服务/ },
    { status: 502, code: 'SERVICE_ERROR', message: /服务/ },
    { status: 400, code: 'HTTP_ERROR', message: /请求/ },
  ])('maps HTTP $status without exposing a non-JSON error body', async ({ status, code, message }) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('private upstream text test-key', { status }),
    )

    const error = await createImageClient({ apiKey: 'test-key', fetcher }).get('job').catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(ImageApiError)
    expect(error).toMatchObject({ code, taskId: 'job', message })
    expect(String(error)).not.toMatch(/test-key|private upstream text/)
  })

  it('sanitizes network failures without attaching an unsafe cause', async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error('request Bearer test-key failed: private upstream body'))

    const error = await createImageClient({ apiKey: 'test-key', fetcher }).submit({ prompt: 'portrait' })
      .catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(ImageApiError)
    expect(error).toMatchObject({ code: 'NETWORK_ERROR' })
    expect(String(error)).not.toMatch(/test-key|private upstream body/)
    expect(error).not.toHaveProperty('cause')
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('sanitizes malformed JSON in a successful HTTP response', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('not-json test-key', { status: 200 }))

    await expect(createImageClient({ apiKey: 'test-key', fetcher }).get('job'))
      .rejects.toMatchObject({ code: 'INVALID_RESPONSE', taskId: 'job' })
  })

  it.each([
    null,
    [],
    {},
    { id: 'job', status: 'unknown' },
    { id: 'job', status: 'processing', progress: -1 },
    { id: 'job', status: 'processing', progress: 101 },
    { id: 'job', status: 'processing', progress: '50' },
    { id: 'other-job', status: 'queued' },
    { id: '../unsafe', status: 'queued' },
    { id: 'test-key', status: 'queued' },
    { id: 'job', status: 'completed' },
    { id: 'job', status: 'completed', url: 'http://images.example.test/image.png' },
    { id: 'job', status: 'completed', url: 'https://name:password@images.example.test/image.png' },
    { id: 'job', status: 'completed', url: 'javascript:alert(1)' },
    { id: 'job', status: 'completed', url: 'https://images.example.test/image.png?key=test-key' },
  ])('rejects an unsafe or malformed task response %#', async (body) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(body))

    await expect(createImageClient({ apiKey: 'test-key', fetcher }).get('job'))
      .rejects.toMatchObject({ code: 'INVALID_RESPONSE', taskId: 'job' })
  })

  it.each(['../task', 'task/child', 'task?other=1', 'task#hash', '%2e%2e', '', '  task  '])(
    'rejects a task ID with path or query ambiguity before making a request: %s', async (id) => {
      const fetcher = vi.fn<typeof fetch>()
      const client = createImageClient({ apiKey: 'test-key', fetcher })

      await expect(client.get(id)).rejects.toMatchObject({ code: 'INVALID_INPUT' })
      expect(fetcher).not.toHaveBeenCalled()
    },
  )

  it.each([
    'not-a-url',
    'http://provider.example.test/v1',
    'https://name:password@provider.example.test/v1',
    'https://provider.example.test/v1?key=test-key',
    'https://provider.example.test/v1#fragment',
    'https://provider.example.test/v1?',
    'https://provider.example.test/v1#',
  ])('rejects an unsafe base URL without echoing it', (baseUrl) => {
    let error: unknown
    try { createImageClient({ apiKey: 'test-key', baseUrl }) } catch (reason) { error = reason }

    expect(error).toBeInstanceOf(ImageApiError)
    expect(error).toMatchObject({ code: 'INVALID_CONFIG' })
    expect(String(error)).not.toMatch(/test-key|password|provider\.example/)
  })
})

describe('image client timeouts and cancellation', () => {
  it('times out a submission after 30 seconds without submitting it again', async () => {
    vi.useFakeTimers()
    const fetcher = vi.fn<typeof fetch>().mockImplementation(() => new Promise<Response>(() => {}))
    const settled = vi.fn()
    const result = createImageClient({ apiKey: 'test-key', fetcher }).submit({ prompt: 'portrait' })
      .then(settled, (error: unknown) => { settled(); return error })

    await vi.advanceTimersByTimeAsync(29_999)
    expect(settled).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(settled).toHaveBeenCalledTimes(1)
    expect(await result).toMatchObject({ code: 'REQUEST_TIMEOUT' })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(fetcher.mock.calls[0][1]?.method).toBe('POST')
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('applies the request deadline while reading the response body', async () => {
    vi.useFakeTimers()
    const response = jsonResponse({})
    vi.spyOn(response, 'json').mockImplementation(() => new Promise(() => {}))
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response)
    const settled = vi.fn()
    const result = createImageClient({ apiKey: 'test-key', fetcher, requestTimeoutMs: 20 }).get('job')
      .then(settled, (error: unknown) => { settled(); return error })

    await vi.advanceTimersByTimeAsync(20)

    expect(settled).toHaveBeenCalledTimes(1)
    expect(await result).toMatchObject({ code: 'REQUEST_TIMEOUT', taskId: 'job' })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not submit when the caller has already cancelled', async () => {
    const controller = new AbortController()
    controller.abort('private test-key')
    const fetcher = vi.fn<typeof fetch>()

    const error = await createImageClient({ apiKey: 'test-key', fetcher }).submit({ prompt: 'portrait' }, controller.signal)
      .catch((reason: unknown) => reason)

    expect(error).toMatchObject({ code: 'ABORTED' })
    expect(String(error)).not.toMatch(/private|test-key/)
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('cancels an in-flight request even if its fetcher ignores abort', async () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    const fetcher = vi.fn<typeof fetch>().mockImplementation(() => new Promise<Response>(() => {}))
    const settled = vi.fn()
    const result = createImageClient({ apiKey: 'test-key', fetcher }).get('job', controller.signal)
      .then(settled, (error: unknown) => { settled(); return error })

    controller.abort('private test-key')
    await vi.advanceTimersByTimeAsync(0)

    expect(settled).toHaveBeenCalledTimes(1)
    expect(await result).toMatchObject({ code: 'ABORTED', taskId: 'job' })
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('detaches caller cancellation and clears the timer after success', async () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ id: 'job', status: 'queued' }))

    await createImageClient({ apiKey: 'test-key', fetcher }).get('job', controller.signal)
    controller.abort()

    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('rejects an invalid request timeout: %s', (requestTimeoutMs) => {
    expect(() => createImageClient({ apiKey: 'test-key', requestTimeoutMs }))
      .toThrow(expect.objectContaining({ code: 'INVALID_CONFIG' }))
  })
})

describe('image client polling', () => {
  it('keeps failure details safe when a progress observer mutates its snapshot', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ id: 'job', status: 'failed' }))

    const error = await createImageClient({ apiKey: 'test-key', fetcher }).wait('job', {
      onProgress: (job) => { job.error = 'private test-key' },
    }).catch((reason: unknown) => reason)

    expect(error).toMatchObject({ code: 'JOB_FAILED', taskId: 'job' })
    expect(String(error)).not.toMatch(/private|test-key/)
  })

  it('sanitizes an exception from the progress callback and cleans up the wait', async () => {
    vi.useFakeTimers()
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ id: 'job', status: 'processing' }))

    const error = await createImageClient({ apiKey: 'test-key', fetcher }).wait('job', {
      onProgress: () => { throw new Error('private upstream content test-key') },
    }).catch((reason: unknown) => reason)

    expect(error).toMatchObject({ code: 'PROGRESS_CALLBACK_ERROR', taskId: 'job' })
    expect(String(error)).not.toMatch(/private upstream content|test-key/)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('polls every three seconds, reports progress, and returns the completed job', async () => {
    vi.useFakeTimers()
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ id: 'job', status: 'queued' }))
      .mockResolvedValueOnce(jsonResponse({ id: 'job', status: 'processing', progress: 55 }))
      .mockResolvedValueOnce(jsonResponse({ id: 'job', status: 'completed', url: 'https://images.example.test/final.png' }))
    const progress: number[] = []
    const result = createImageClient({ apiKey: 'test-key', fetcher }).wait('job', {
      onProgress: (job) => progress.push(job.progress),
    }).catch((error: unknown) => error)

    await vi.advanceTimersByTimeAsync(0)
    expect(fetcher).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(2_999)
    expect(fetcher).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetcher).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(3_000)

    expect(await result).toEqual({
      id: 'job', status: 'completed', progress: 100, imageUrl: 'https://images.example.test/final.png',
    })
    expect(progress).toEqual([0, 55, 100])
    expect(fetcher.mock.calls.every(([url, init]) => url === 'https://xjjuhe.site/v1/videos/job' && init?.method === 'GET')).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('stops on an HTTP 200 failed task and retains its task ID for resuming', async () => {
    vi.useFakeTimers()
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({
      id: 'job', status: 'failed', error: { message: 'private test-key' },
    }))

    const error = await createImageClient({ apiKey: 'test-key', fetcher }).wait('job')
      .catch((reason: unknown) => reason)

    expect(error).toMatchObject({ code: 'JOB_FAILED', taskId: 'job' })
    expect(String(error)).not.toMatch(/private|test-key/)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('enforces the default 180 second total wait budget', async () => {
    vi.useFakeTimers()
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () =>
      jsonResponse({ id: 'job', status: 'processing', progress: 10 }),
    )
    const settled = vi.fn()
    const result = createImageClient({ apiKey: 'test-key', fetcher }).wait('job')
      .then(settled, (error: unknown) => { settled(); return error })

    await vi.advanceTimersByTimeAsync(179_999)
    expect(settled).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)

    expect(settled).toHaveBeenCalledTimes(1)
    expect(await result).toMatchObject({ code: 'WAIT_TIMEOUT', taskId: 'job' })
    expect(fetcher).toHaveBeenCalledTimes(60)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('aborts an in-flight poll at the total wait deadline', async () => {
    vi.useFakeTimers()
    const fetcher = vi.fn<typeof fetch>().mockImplementation(() => new Promise<Response>(() => {}))
    const settled = vi.fn()
    const result = createImageClient({ apiKey: 'test-key', fetcher }).wait('job', { maxWaitMs: 50 })
      .then(settled, (error: unknown) => { settled(); return error })

    await vi.advanceTimersByTimeAsync(50)

    expect(settled).toHaveBeenCalledTimes(1)
    expect(await result).toMatchObject({ code: 'WAIT_TIMEOUT', taskId: 'job' })
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('cancels during the polling delay without another request or lingering listener', async () => {
    vi.useFakeTimers()
    const controller = new AbortController()
    const add = vi.spyOn(controller.signal, 'addEventListener')
    const remove = vi.spyOn(controller.signal, 'removeEventListener')
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ id: 'job', status: 'queued' }))
    const result = createImageClient({ apiKey: 'test-key', fetcher }).wait('job', { signal: controller.signal })
      .catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(0)

    controller.abort('private test-key')
    expect(await result).toMatchObject({ code: 'ABORTED', taskId: 'job' })
    await vi.advanceTimersByTimeAsync(10_000)

    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(add).toHaveBeenCalledTimes(1)
    expect(remove).toHaveBeenCalledWith('abort', add.mock.calls[0][1])
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([{ maxWaitMs: 0 }, { maxWaitMs: -1 }, { pollIntervalMs: 0 }, { pollIntervalMs: Number.NaN }])(
    'rejects invalid polling durations before requesting %#', async (options) => {
      const fetcher = vi.fn<typeof fetch>()

      await expect(createImageClient({ apiKey: 'test-key', fetcher }).wait('job', options))
        .rejects.toMatchObject({ code: 'INVALID_INPUT', taskId: 'job' })
      expect(fetcher).not.toHaveBeenCalled()
    },
  )
})
