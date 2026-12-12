import { readdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { readImageConfig } from '../server/image-config'
import { readVideoConfig } from '../server/video-config'

const { apiKey } = await readImageConfig(resolve('.'))
const videoConfig = await readVideoConfig(resolve('.'))
const keys = [...new Set([
  apiKey.trim(), videoConfig.apiKey.trim(), process.env.XJJUHE_API_KEY?.trim(), process.env.XJJUHE_VIDEO_API_KEY?.trim(),
].filter((value): value is string => Boolean(value)))]
if (!apiKey) {
  console.error('请先配置本地 XJJUHE_API_KEY，才能检查密钥是否进入构建产物。')
  process.exitCode = 1
} else {
  const matches: string[] = []
  let checked = 0
  async function visit(directory: string) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) {
        await visit(path)
      } else {
        const buffer = await readFile(path)
        checked += 1
        if (keys.some(key => buffer.includes(Buffer.from(key)))) matches.push(path)
      }
    }
  }
  await visit(resolve('dist'))
  if (matches.length) {
    console.error(`检查未通过：${matches.length} 个客户端文件包含服务端密钥。请勿发布。`)
    process.exitCode = 1
  } else {
    console.log(`检查通过：${checked} 个构建文件均不包含服务端密钥。`)
  }
}
