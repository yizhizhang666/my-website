import sharp, { type Metadata } from 'sharp'

export async function prepareUiAssets(image: Uint8Array): Promise<{ left: Buffer; right: Buffer; cover: Buffer }> {
  let metadata: Metadata
  try {
    metadata = await sharp(image, { limitInputPixels: 36_000_000 }).metadata()
  } catch {
    throw new Error('无法读取生成素材，请保留原图并检查图片是否完整。')
  }
  const { width, height } = metadata
  if (!width || !height || width < 600 || height < 200 || width / height < 2 || width / height > 4) {
    throw new Error('首页素材需要横向宽幅图片，请使用 21:9 比例。')
  }
  const cropWidth = Math.floor(width * 0.37)
  const leftCrop = await sharp(image).extract({ left: 0, top: 0, width: cropWidth, height }).toBuffer()
  const rightCrop = await sharp(image).extract({ left: width - cropWidth, top: 0, width: cropWidth, height }).toBuffer()
  const leftSource = await sharp(leftCrop).trim({ background: '#ffffff', threshold: 14 }).toBuffer()
  const rightSource = await sharp(rightCrop).trim({ background: '#ffffff', threshold: 14 }).toBuffer()
  const [left, right, cover] = await Promise.all([
    sharp(leftSource).resize(380, 440, { fit: 'contain', background: '#ffffff' }).extend({ top: 20, bottom: 20, left: 20, right: 20, background: '#ffffff' }).webp({ quality: 90 }).toBuffer(),
    sharp(rightSource).resize(380, 440, { fit: 'contain', background: '#ffffff' }).extend({ top: 20, bottom: 20, left: 20, right: 20, background: '#ffffff' }).webp({ quality: 90 }).toBuffer(),
    sharp(leftSource).resize(640, 820, { fit: 'contain', background: '#fffbf5' }).extend({ top: 40, bottom: 40, left: 40, right: 40, background: '#fffbf5' }).webp({ quality: 91 }).toBuffer(),
  ])
  return { left, right, cover }
}
