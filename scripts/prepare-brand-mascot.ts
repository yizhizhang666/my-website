import { mkdir, readFile, writeFile, rename } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import sharp from 'sharp'

// Offline processing only; this command never calls an image generation service.
const { values } = parseArgs({ options: { input: { type: 'string' } } })
if (!values.input) throw new Error('请使用 --input 指定已经生成的绵羊原图。')
const projectRoot = fileURLToPath(new URL('../', import.meta.url))
const source = await readFile(resolve(projectRoot, values.input))
const { data, info } = await sharp(source).resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const { width, height } = info
const visited = new Uint8Array(width * height)
const queue = new Int32Array(width * height)
let head = 0
let tail = 0

function visit(x: number, y: number) {
  if (x < 0 || y < 0 || x >= width || y >= height) return
  const pixel = y * width + x
  if (visited[pixel]) return
  visited[pixel] = 1
  const offset = pixel * 4
  const minimum = Math.min(data[offset], data[offset + 1], data[offset + 2])
  const maximum = Math.max(data[offset], data[offset + 1], data[offset + 2])
  if (minimum < 235 || maximum - minimum > 18) return
  data[offset + 3] = 0
  queue[tail++] = pixel
}

for (let x = 0; x < width; x++) { visit(x, 0); visit(x, height - 1) }
for (let y = 0; y < height; y++) { visit(0, y); visit(width - 1, y) }
while (head < tail) {
  const pixel = queue[head++]
  const x = pixel % width
  const y = Math.floor(pixel / width)
  visit(x - 1, y)
  visit(x + 1, y)
  visit(x, y - 1)
  visit(x, y + 1)
}

const transparent = await sharp(data, { raw: { width, height, channels: 4 } }).trim({ background: '#00000000', threshold: 3 }).png().toBuffer()
const master = await sharp(transparent).resize(920, 920, { fit: 'contain', background: '#00000000' }).extend({ top: 52, right: 52, bottom: 52, left: 52, background: '#00000000' }).png().toBuffer()
const directory = join(projectRoot, 'public', 'images', 'brand')
await mkdir(directory, { recursive: true })
const pngPath = join(directory, 'miemieyang-sheep.png')
await writeFile(pngPath, master, { flag: 'wx' })
await writeFile(join(directory, 'miemieyang-sheep.webp'), await sharp(master).resize(512, 512).webp({ quality: 94 }).toBuffer(), { flag: 'wx' })
await writeFile(join(projectRoot, 'public', 'favicon-miemieyang.png'), await sharp(master).resize(64, 64).png().toBuffer(), { flag: 'wx' })
await writeFile(join(projectRoot, 'public', 'apple-touch-icon.png'), await sharp(master).resize(180, 180).png().toBuffer(), { flag: 'wx' })
const manifestPath = join(projectRoot, 'src', 'generated', 'brand-assets.json')
const temporaryManifest = `${manifestPath}.${process.pid}.tmp`
await writeFile(temporaryManifest, JSON.stringify({ mascot: '/images/brand/miemieyang-sheep.webp', download: '/images/brand/miemieyang-sheep.png', favicon: '/favicon-miemieyang.png' }, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' })
await rename(temporaryManifest, manifestPath)
console.log(`绵羊透明图案已保存：${pngPath}`)
console.log(`原图尺寸 ${width}×${height}，移除背景像素 ${tail}，保留封闭线条内的奶白色毛绒。`)
