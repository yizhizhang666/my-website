import { mkdir, readFile, writeFile, rename, unlink } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { createImageClient, ImageApiError, type AspectRatio, type ImageJob } from '../server/image-api'
import { downloadImage, imageExtension } from '../server/image-assets'
import { prepareUiAssets } from '../server/prepare-ui-assets'
import { readImageConfig } from '../server/image-config'

const projectRoot = fileURLToPath(new URL('../', import.meta.url))
const { values } = parseArgs({
  options: {
    prompt: { type: 'string' },
    'prompt-file': { type: 'string' },
    ratio: { type: 'string' },
    resume: { type: 'string' },
    apply: { type: 'boolean', default: false },
    'dry-run': { type: 'boolean', default: false },
  },
})

const prompt = values.prompt ?? await readFile(resolve(projectRoot, values['prompt-file'] ?? 'prompts/ui-illustration.txt'), 'utf8')
const aspectRatio = (values.ratio ?? '21:9') as AspectRatio
const controller = new AbortController()
let configuredKey = ''
process.once('SIGINT', () => controller.abort())

async function saveRecord(job: ImageJob, extra: Record<string, unknown> = {}) {
  const directory = join(projectRoot, 'artifacts', 'image-jobs')
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, `${job.id}.json`), JSON.stringify({ id: job.id, model: 'nano_banana_2', status: job.status, progress: job.progress, aspectRatio, updatedAt: new Date().toISOString(), ...extra }, null, 2) + '\n', 'utf8')
}

async function main() {
  if (values['dry-run']) {
    console.log(JSON.stringify({ endpoint: 'https://xjjuhe.site/v1/videos', model: 'nano_banana_2', aspectRatio, imagesPerSubmission: 1, applyToUI: values.apply, resume: values.resume ?? null, promptCharacters: prompt.trim().length, liveRequest: false }, null, 2))
    return
  }

  const config = await readImageConfig(projectRoot)
  configuredKey = config.apiKey
  const client = createImageClient(config)
  const initial = values.resume ? await client.get(values.resume, controller.signal) : await client.submit({ prompt, aspectRatio }, controller.signal)
  await saveRecord(initial)
  console.log(`任务已保存：${initial.id}。不会自动重复提交。`)
  let lastState = ''
  const completed = await client.wait(initial.id, {
    signal: controller.signal,
    maxWaitMs: 180_000,
    pollIntervalMs: 3000,
    onProgress(job) {
      const state = `${job.status}:${job.progress}`
      if (state !== lastState) console.log(`生成进度：${job.status} ${job.progress}%`)
      lastState = state
    },
  })
  if (!completed.imageUrl) throw new Error('任务已完成，但没有可下载的图片。请保留任务编号。')

  const bytes = await downloadImage(completed.imageUrl, { signal: controller.signal })
  const extension = imageExtension(bytes)
  const suffix = `${completed.id}-${Date.now()}`
  const originalDirectory = join(projectRoot, 'artifacts', 'generated-ui')
  await mkdir(originalDirectory, { recursive: true })
  const originalPath = join(originalDirectory, `${suffix}.${extension}`)
  await writeFile(originalPath, bytes, { flag: 'wx' })
  await saveRecord(completed, { sourceFile: originalPath })
  console.log(`原图已保存：${originalPath}`)

  if (values.apply) {
    const assets = await prepareUiAssets(bytes)
    const directory = join(projectRoot, 'public', 'images', 'generated')
    await mkdir(directory, { recursive: true })
    const manifest: Record<string, string> = {}
    for (const [name, buffer] of Object.entries(assets)) {
      const filename = `${name}-${suffix}.webp`
      await writeFile(join(directory, filename), buffer, { flag: 'wx' })
      manifest[name] = `/images/generated/${filename}`
    }
    const manifestPath = join(projectRoot, 'src', 'generated', 'ui-assets.json')
    const temporaryManifest = `${manifestPath}.${process.pid}.tmp`
    try {
      await writeFile(temporaryManifest, JSON.stringify(manifest, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' })
      await rename(temporaryManifest, manifestPath)
    } finally {
      await unlink(temporaryManifest).catch(() => {})
    }
    await saveRecord(completed, { sourceFile: originalPath, assets: manifest })
    console.log('已应用首页左右插画和示例封面。原有素材保留，可通过素材清单恢复。')
  }
}

try {
  await main()
} catch (error) {
  if (error instanceof ImageApiError) {
    console.error(`生图接口错误 [${error.code}]：${error.message}`)
    if (error.taskId) console.error(`任务未重复提交，可恢复查询：npm run ui:generate -- --resume ${error.taskId}`)
  } else {
    const message = error instanceof Error ? error.message : '素材生成失败。'
    let safeMessage = message
    for (const key of [configuredKey, process.env.XJJUHE_API_KEY]) {
      if (key) safeMessage = safeMessage.split(key).join('[已隐藏]')
    }
    console.error(safeMessage)
  }
  process.exitCode = 1
}
