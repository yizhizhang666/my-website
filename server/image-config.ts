import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseEnv } from 'node:util'

export function resolveImageConfig(localText: string | null, environment: Record<string, string | undefined>) {
  const local = localText === null ? {} : parseEnv(localText)
  return {
    apiKey: local.XJJUHE_API_KEY ?? environment.XJJUHE_API_KEY ?? '',
    baseUrl: local.XJJUHE_BASE_URL ?? environment.XJJUHE_BASE_URL ?? 'https://xjjuhe.site/v1',
  }
}

export async function readImageConfig(projectRoot: string) {
  let localText: string | null = null
  try {
    localText = await readFile(join(projectRoot, '.env.local'), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error('无法读取项目本地生图配置。')
  }
  return resolveImageConfig(localText, process.env)
}
