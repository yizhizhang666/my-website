import { isIP } from 'node:net'

export interface ParsedVideo {
  title: string
  description: string
  coverUrl: string | null
  videoUrl: string | null
  images: string[]
}

export class VideoApiError extends Error {
  readonly code: string
  readonly status: number

  constructor(message: string, code: string, status: number) {
    super(message)
    this.name = 'VideoApiError'
    this.code = code
    this.status = status
  }
}

interface ClientOptions {
  apiKey: string
  baseUrl?: string
  fetcher?: typeof fetch
  requestTimeoutMs?: number
}

export function createVideoClient(options: ClientOptions) {
  const apiKey = typeof options.apiKey === 'string' ? options.apiKey.trim() : ''
  if (!apiKey) throw new VideoApiError('请先在服务端配置视频解析 API 密钥。', 'MISSING_API_KEY', 500)

  function containsSecret(value: string): boolean {
    let decoded = value
    for (let index = 0; index < 4; index += 1) {
      if (decoded.includes(apiKey)) return true
      const next = decoded.replace(/(?:%[\da-f]{2})+/gi, (encoded) => {
        try { return decodeURIComponent(encoded) } catch {
          return encoded.replace(/%([\da-f]{2})/gi, (_match, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
        }
      })
      if (next === decoded) return false
      decoded = next
    }
    return decoded.includes(apiKey)
  }

  let baseUrl: string
  try {
    const parsed = publicUrl(options.baseUrl ?? 'https://xjjuhe.site/v1')
    if (parsed.protocol !== 'https:' || parsed.href.includes('?') || parsed.href.includes('#')
      || containsSecret(parsed.href)) throw new Error('Invalid base URL')
    baseUrl = parsed.href.replace(/\/+$/, '')
  } catch {
    throw new VideoApiError('视频解析服务地址必须是无账号、密码和查询参数的公开 HTTPS 地址。', 'INVALID_CONFIG', 500)
  }
  const fetcher = options.fetcher ?? fetch
  const requestTimeoutMs = options.requestTimeoutMs ?? 60_000
  if (!Number.isFinite(requestTimeoutMs) || requestTimeoutMs <= 0 || requestTimeoutMs > 2_147_483_647) {
    throw new VideoApiError('请求超时时间必须是有效的正毫秒数。', 'INVALID_CONFIG', 500)
  }

  function invalidResponse(): VideoApiError {
    return new VideoApiError('视频解析服务返回的数据格式无效，请稍后重试。', 'INVALID_RESPONSE', 502)
  }

  function text(value: unknown): string {
    if (value == null) return ''
    if (typeof value !== 'string' || containsSecret(value)) throw invalidResponse()
    return value.trim()
  }

  function mediaUrl(value: unknown): string | null {
    if (value == null || (typeof value === 'string' && !value.trim())) return null
    if (typeof value !== 'string' || containsSecret(value)) throw invalidResponse()
    try {
      return publicUrl(value).href
    } catch {
      throw invalidResponse()
    }
  }

  function parsePayload(payload: unknown): ParsedVideo {
    if (!isRecord(payload)) throw invalidResponse()
    if (payload.success === false) {
      throw new VideoApiError('链接解析失败，请确认内容公开且平台受支持。', 'PARSE_FAILED', 422)
    }
    if (payload.success !== true || !isRecord(payload.data)) throw invalidResponse()
    const data = payload.data
    const videoUrl = mediaUrl(data.video)
    const coverUrl = mediaUrl(data.cover)
    if (data.images != null && !Array.isArray(data.images)) throw invalidResponse()
    const images = ((data.images ?? []) as unknown[]).map((item) => {
      const url = mediaUrl(isRecord(item) ? item.url : item)
      if (!url) throw invalidResponse()
      return url
    })
    const title = text(data.title) || (videoUrl ? '未命名视频' : '未命名图集')
    const description = text(data.description)
    if (!videoUrl && images.length === 0) {
      throw new VideoApiError('解析结果中没有可用的视频或图片，请检查链接内容。', 'NO_MEDIA', 422)
    }
    return { title, description, coverUrl, videoUrl, images }
  }

  function httpError(status: number): VideoApiError {
    if (status === 400) return new VideoApiError('链接无法解析，请检查链接是否正确、公开且受支持。', 'INVALID_INPUT', 400)
    if (status === 401) return new VideoApiError('视频解析 API 密钥无效或已过期，请检查服务端密钥配置。', 'AUTH_ERROR', 401)
    if (status === 403) return new VideoApiError('当前 API 密钥没有视频解析权限，请检查账户权限。', 'AUTH_ERROR', 403)
    if (status === 429) return new VideoApiError('视频解析请求过于频繁或额度不足，请稍后重试并检查账户额度。', 'RATE_LIMITED', 429)
    if (status >= 500) return new VideoApiError('视频解析服务暂时不可用，请稍后重试。', 'SERVICE_ERROR', 502)
    return new VideoApiError('视频解析服务拒绝了请求，请检查链接后重试。', 'HTTP_ERROR', 502)
  }

  function aborted(): VideoApiError {
    return new VideoApiError('视频解析已取消。', 'ABORTED', 499)
  }

  return {
    async parse(url: string, signal?: AbortSignal): Promise<ParsedVideo> {
      if (signal?.aborted) throw aborted()
      let inputUrl: string
      try {
        inputUrl = publicUrl(url).href
      } catch {
        throw new VideoApiError('请输入有效的公开 HTTP 或 HTTPS 视频链接。', 'INVALID_INPUT', 400)
      }
      const controller = new AbortController()
      let rejectCancellation!: (error: VideoApiError) => void
      const cancellation = new Promise<never>((_resolve, reject) => { rejectCancellation = reject })
      const cancel = (error: VideoApiError) => {
        rejectCancellation(error)
        controller.abort()
      }
      const onAbort = () => cancel(aborted())
      const timeout = setTimeout(() => cancel(new VideoApiError(
        '视频解析请求超时，请稍后重试。', 'REQUEST_TIMEOUT', 504,
      )), requestTimeoutMs)
      signal?.addEventListener('abort', onAbort, { once: true })

      const execute = async (): Promise<ParsedVideo> => {
        let response: Response
        try {
          response = await fetcher(`${baseUrl}/parse/video-watermark`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: inputUrl }),
            signal: controller.signal,
            redirect: 'error',
          })
        } catch {
          throw new VideoApiError('无法连接视频解析服务，请检查网络后重试。', 'NETWORK_ERROR', 502)
        }
        if (!response || typeof response.ok !== 'boolean' || typeof response.json !== 'function') throw invalidResponse()
        if (!response.ok) throw httpError(response.status)
        let payload: unknown
        try { payload = await response.json() } catch { throw invalidResponse() }
        return parsePayload(payload)
      }

      try {
        // Bound the entire request even when a fetcher or body reader ignores abort.
        return await Promise.race([execute(), cancellation])
      } finally {
        clearTimeout(timeout)
        signal?.removeEventListener('abort', onAbort)
      }
    },
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export function publicUrl(value: unknown): URL {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Invalid URL')
  const url = new URL(value.trim())
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || isNonPublicHost(url.hostname)) {
    throw new Error('Invalid URL')
  }
  return url
}

export function isNonPublicHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || !host.includes('.') && !host.includes(':')) return true
  if (isIP(host) === 4) {
    const [a, b] = host.split('.').map(Number)
    return a === 0 || a === 10 || a === 127 || a >= 224
      || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)
      || (a === 198 && (b === 18 || b === 19))
  }
  if (isIP(host) === 6) {
    // Public unicast IPv6 is in 2000::/3; this also excludes mapped private IPv4.
    const prefix = Number.parseInt(host.split(':')[0], 16)
    return !(prefix >= 0x2000 && prefix <= 0x3fff)
  }
  return false
}
