import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseEnv } from 'node:util'

export function resolveVideoConfig(localText: string | null, environment: Record<string, string | undefined>) {
  const local = localText === null ? {} : parseEnv(localText)
  return {
    apiKey: local.XJJUHE_VIDEO_API_KEY ?? environment.XJJUHE_VIDEO_API_KEY ?? '',
    baseUrl: local.XJJUHE_VIDEO_BASE_URL ?? environment.XJJUHE_VIDEO_BASE_URL ?? 'https://xjjuhe.site/v1',
  }
}

export async function readVideoConfig(projectRoot: string) {
  // Read on each request so a key saved in the document takes effect immediately.
  try {
    const document = await readFile(join(projectRoot, '去水印密钥.local.txt'), 'utf8')
    return resolveVideoConfig(document, {})
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error('无法读取去水印密钥.local.txt。')
  }
  let text: string | null = null
  try {
    text = await readFile(join(projectRoot, '.env.local'), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error('无法读取视频解析配置。')
  }
  return resolveVideoConfig(text, process.env)
}
