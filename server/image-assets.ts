const MAX_IMAGE_BYTES = 20 * 1024 * 1024

export function imageExtension(bytes: Uint8Array): 'png' | 'jpg' | 'webp' {
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)) return 'png'
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'jpg'
  if (new TextDecoder().decode(bytes.slice(0, 4)) === 'RIFF' && new TextDecoder().decode(bytes.slice(8, 12)) === 'WEBP') return 'webp'
  throw new Error('返回内容不是支持的图片格式（PNG / JPEG / WEBP）。')
}

export async function downloadImage(url: string, options: { fetcher?: typeof fetch; signal?: AbortSignal } = {}): Promise<Uint8Array> {
  if (options.signal?.aborted) throw new Error('已取消图片下载。')
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error()
  } catch {
    throw new Error('结果图片必须使用不包含凭据的 HTTPS 地址。')
  }

  const controller = new AbortController()
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  let rejectCancellation!: (error: Error) => void
  const cancellation = new Promise<never>((_resolve, reject) => { rejectCancellation = reject })
  const cancel = (message: string) => {
    rejectCancellation(new Error(message))
    controller.abort()
    void reader?.cancel().catch(() => {})
  }
  const onAbort = () => cancel('已取消图片下载。')
  options.signal?.addEventListener('abort', onAbort, { once: true })
  const timeout = setTimeout(() => cancel('下载图片超时，请使用已保存的任务编号重试。'), 60_000)
  const execute = async () => {
    let response: Response
    try {
      response = await (options.fetcher ?? fetch)(url, { signal: controller.signal, redirect: 'error' })
    } catch {
      if (options.signal?.aborted) throw new Error('已取消图片下载。')
      throw new Error('下载图片失败，请使用已保存的任务编号重试。')
    }
    if (!response.ok || !response.body) throw new Error('下载图片失败，请使用已保存的任务编号重试。')
    if (Number(response.headers.get('content-length')) > MAX_IMAGE_BYTES) {
      await response.body.cancel()
      throw new Error('图片超过 20MB 下载限制。')
    }

    reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    let length = 0
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        length += value.byteLength
        if (length > MAX_IMAGE_BYTES) {
          await reader.cancel()
          throw new Error('图片超过 20MB 下载限制。')
        }
        chunks.push(value)
      }
    } finally {
      reader.releaseLock()
    }
    const bytes = new Uint8Array(length)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.byteLength
    }
    imageExtension(bytes)
    return bytes
  }
  try {
    return await Promise.race([execute(), cancellation])
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === '图片超过 20MB 下载限制。' || message.startsWith('返回内容不是支持的图片格式') || message === '已取消图片下载。' || message.startsWith('下载图片超时')) throw error
    throw new Error('下载图片失败，请使用已保存的任务编号重试。')
  } finally {
    clearTimeout(timeout)
    options.signal?.removeEventListener('abort', onAbort)
  }
}
