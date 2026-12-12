export type AspectRatio = '1:1' | '9:16' | '16:9' | '3:4' | '4:3' | '3:2' | '2:3' | '5:4' | '4:5' | '21:9' | 'auto'

export interface ImageRequest {
  prompt: string
  aspectRatio?: AspectRatio
}

export interface ImageJob {
  id: string
  status: 'queued' | 'processing' | 'completed' | 'failed'
  progress: number
  imageUrl?: string
  error?: string
}

export class ImageApiError extends Error {
  readonly code: string
  readonly taskId?: string

  constructor(message: string, code: string, taskId?: string) {
    super(message)
    this.name = 'ImageApiError'
    this.code = code
    this.taskId = taskId
  }
}

interface ClientOptions {
  apiKey: string
  baseUrl?: string
  fetcher?: typeof fetch
  requestTimeoutMs?: number
}

interface WaitOptions {
  signal?: AbortSignal
  maxWaitMs?: number
  pollIntervalMs?: number
  onProgress?: (job: ImageJob) => void
}

export function createImageClient(options: ClientOptions) {
  const apiKey = typeof options.apiKey === 'string' ? options.apiKey.trim() : ''
  if (!apiKey) {
    throw new ImageApiError('请先配置图片服务 API 密钥。', 'MISSING_API_KEY')
  }
  let baseUrl: string
  try {
    const parsed = new URL(options.baseUrl ?? 'https://xjjuhe.site/v1')
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.href.includes('?') || parsed.href.includes('#')) {
      throw new Error('Invalid base URL')
    }
    baseUrl = parsed.href.replace(/\/+$/, '')
  } catch {
    throw new ImageApiError('图片服务地址必须是无账号、密码和查询参数的 HTTPS 地址。', 'INVALID_CONFIG')
  }
  const fetcher = options.fetcher ?? fetch
  const requestTimeoutMs = options.requestTimeoutMs ?? 30_000
  if (!validDuration(requestTimeoutMs)) {
    throw new ImageApiError('请求超时时间必须是有效的正毫秒数。', 'INVALID_CONFIG')
  }
  const ratios: readonly AspectRatio[] = ['1:1', '9:16', '16:9', '3:4', '4:3', '3:2', '2:3', '5:4', '4:5', '21:9', 'auto']

  function validDuration(value: number): boolean {
    return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 2_147_483_647
  }

  function containsSecret(value: string): boolean {
    if (value.includes(apiKey)) return true
    try { return decodeURIComponent(value).includes(apiKey) } catch { return false }
  }

  function isTaskId(value: unknown): value is string {
    return typeof value === 'string' && /^[A-Za-z0-9_-]{1,256}$/.test(value) && !containsSecret(value)
  }

  function validateTaskId(id: string): void {
    if (!isTaskId(id)) {
      throw new ImageApiError('任务编号格式无效，请使用提交后返回的任务编号。', 'INVALID_INPUT')
    }
  }

  function invalidResponse(taskId?: string): ImageApiError {
    return new ImageApiError('图片服务返回的数据格式无效，请稍后重试或联系服务提供方。', 'INVALID_RESPONSE', taskId)
  }

  function parseJob(payload: unknown, taskId?: string): ImageJob {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw invalidResponse(taskId)
    const data = payload as Record<string, unknown>
    const id = data.id ?? data.task_id
    const errorTaskId = taskId ?? (isTaskId(id) ? id : undefined)
    const status = data.status
    const progress = data.progress === undefined ? 0 : data.progress
    if (!isTaskId(id) || (taskId !== undefined && id !== taskId)
      || (status !== 'queued' && status !== 'processing' && status !== 'completed' && status !== 'failed')
      || typeof progress !== 'number' || !Number.isFinite(progress) || progress < 0 || progress > 100) {
      throw invalidResponse(errorTaskId)
    }
    const job: ImageJob = { id, status, progress: status === 'completed' ? 100 : progress }
    if (status === 'failed') {
      // Provider error strings and objects may contain prompts, credentials, or internal details.
      job.error = '图片生成失败，请检查提示词或稍后重试。'
    }
    if (status === 'completed') {
      if (typeof data.url !== 'string' || containsSecret(data.url)) throw invalidResponse(errorTaskId)
      try {
        const url = new URL(data.url)
        if (url.protocol !== 'https:' || url.username || url.password) throw invalidResponse(errorTaskId)
        job.imageUrl = url.href
      } catch {
        throw invalidResponse(errorTaskId)
      }
    }
    return job
  }

  function httpError(status: number, taskId?: string): ImageApiError {
    if (status === 401) return new ImageApiError('API 密钥无效或已过期，请检查密钥配置。', 'AUTH_ERROR', taskId)
    if (status === 403) return new ImageApiError('当前 API 密钥没有访问此模型的权限，请检查账户权限。', 'AUTH_ERROR', taskId)
    if (status === 429) return new ImageApiError('请求过于频繁或额度不足，请稍后重试并检查账户额度。', 'RATE_LIMITED', taskId)
    if (status >= 500) return new ImageApiError('图片服务暂时不可用，请稍后重试。', 'SERVICE_ERROR', taskId)
    return new ImageApiError('图片服务拒绝了请求，请检查输入和服务配置。', 'HTTP_ERROR', taskId)
  }

  function aborted(taskId?: string): ImageApiError {
    return new ImageApiError('操作已取消；已经提交的任务可能仍会继续生成。', 'ABORTED', taskId)
  }

  async function request(path: string, method: 'POST' | 'GET', signal?: AbortSignal, body?: string, taskId?: string): Promise<ImageJob> {
    if (signal?.aborted) throw aborted(taskId)
    const controller = new AbortController()
    let rejectCancellation!: (error: ImageApiError) => void
    const cancellation = new Promise<never>((_resolve, reject) => { rejectCancellation = reject })
    const cancel = (error: ImageApiError) => {
      rejectCancellation(error)
      controller.abort()
    }
    const onAbort = () => cancel(aborted(taskId))
    const timeout = setTimeout(() => cancel(new ImageApiError(
      '图片服务请求超时；如已有任务编号，请继续查询，避免重复提交。', 'REQUEST_TIMEOUT', taskId,
    )), requestTimeoutMs)
    signal?.addEventListener('abort', onAbort, { once: true })

    const execute = async (): Promise<ImageJob> => {
      let response: Response
      try {
        response = await fetcher(`${baseUrl}${path}`, {
          method,
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body,
          signal: controller.signal,
          redirect: 'error',
        })
      } catch {
        throw new ImageApiError('无法连接图片服务，请检查网络连接后重试。', 'NETWORK_ERROR', taskId)
      }
      if (!response || typeof response.ok !== 'boolean' || typeof response.json !== 'function') throw invalidResponse(taskId)
      if (!response.ok) throw httpError(response.status, taskId)
      let payload: unknown
      try { payload = await response.json() } catch { throw invalidResponse(taskId) }
      return parseJob(payload, taskId)
    }

    try {
      // Racing cancellation also bounds a fetcher or body reader that ignores AbortSignal.
      return await Promise.race([execute(), cancellation])
    } finally {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', onAbort)
    }
  }

  async function get(id: string, signal?: AbortSignal): Promise<ImageJob> {
    validateTaskId(id)
    return request(`/videos/${id}`, 'GET', signal, undefined, id)
  }

  function delay(milliseconds: number, signal: AbortSignal, taskId: string): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) { reject(aborted(taskId)); return }
      const onAbort = () => {
        clearTimeout(timeout)
        signal.removeEventListener('abort', onAbort)
        reject(aborted(taskId))
      }
      const timeout = setTimeout(() => {
        signal.removeEventListener('abort', onAbort)
        resolve()
      }, milliseconds)
      signal.addEventListener('abort', onAbort, { once: true })
    })
  }

  return {
    async submit(input: ImageRequest, signal?: AbortSignal): Promise<ImageJob> {
      const prompt = typeof input?.prompt === 'string' ? input.prompt.trim() : ''
      const aspectRatio = input?.aspectRatio ?? 'auto'
      if (!prompt || prompt.length > 10_000 || !ratios.includes(aspectRatio)) {
        throw new ImageApiError('请输入 1–10000 字符的提示词，并选择支持的画面比例。', 'INVALID_INPUT')
      }
      return request('/videos', 'POST', signal, JSON.stringify({ model: 'nano_banana_2', prompt, aspect_ratio: aspectRatio, n: 1 }))
    },
    get,
    async wait(id: string, waitOptions: WaitOptions = {}): Promise<ImageJob> {
      validateTaskId(id)
      const maxWaitMs = waitOptions.maxWaitMs ?? 180_000
      const pollIntervalMs = waitOptions.pollIntervalMs ?? 3_000
      if (!validDuration(maxWaitMs) || !validDuration(pollIntervalMs)) {
        throw new ImageApiError('等待时间和查询间隔必须是有效的正毫秒数。', 'INVALID_INPUT', id)
      }
      if (waitOptions.signal?.aborted) throw aborted(id)
      const controller = new AbortController()
      let timedOut = false
      const onAbort = () => controller.abort()
      const timeout = setTimeout(() => {
        timedOut = true
        controller.abort()
      }, maxWaitMs)
      waitOptions.signal?.addEventListener('abort', onAbort, { once: true })
      try {
        while (true) {
          const job = await get(id, controller.signal)
          try {
            waitOptions.onProgress?.({ ...job })
          } catch {
            throw new ImageApiError('更新任务进度时发生错误，请使用原任务编号继续查询。', 'PROGRESS_CALLBACK_ERROR', id)
          }
          if (controller.signal.aborted) throw aborted(id)
          if (job.status === 'completed') return job
          if (job.status === 'failed') throw new ImageApiError(job.error!, 'JOB_FAILED', id)
          await delay(pollIntervalMs, controller.signal, id)
        }
      } catch (error) {
        if (timedOut) throw new ImageApiError('等待超时，任务可能仍在生成，请使用原任务编号继续查询。', 'WAIT_TIMEOUT', id)
        if (waitOptions.signal?.aborted) throw aborted(id)
        throw error
      } finally {
        clearTimeout(timeout)
        waitOptions.signal?.removeEventListener('abort', onAbort)
      }
    },
  }
}
