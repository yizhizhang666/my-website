// @vitest-environment node
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { prepareUiAssets } from './prepare-ui-assets'

describe('website illustration preparation', () => {
  it('makes optimized left/right artwork and a portrait cover from one wide image', async () => {
    const source = await sharp(Buffer.from('<svg width="900" height="384"><rect width="900" height="384" fill="white"/><rect x="60" y="55" width="150" height="270" rx="25" fill="#f9b1ba"/><rect x="700" y="65" width="120" height="240" rx="20" fill="#f07690"/></svg>')).png().toBuffer()
    const result = await prepareUiAssets(source)
    const left = await sharp(result.left).metadata()
    const right = await sharp(result.right).metadata()
    const cover = await sharp(result.cover).metadata()
    expect(left).toMatchObject({ width: 420, height: 480, format: 'webp' })
    expect(right).toMatchObject({ width: 420, height: 480, format: 'webp' })
    expect(cover).toMatchObject({ width: 720, height: 900, format: 'webp' })
  })

  it('rejects broken or non-wide input instead of replacing usable illustrations', async () => {
    await expect(prepareUiAssets(new Uint8Array([1, 2, 3]))).rejects.toThrow('素材')
    const square = await sharp({ create: { width: 512, height: 512, channels: 3, background: 'white' } }).png().toBuffer()
    await expect(prepareUiAssets(square)).rejects.toThrow('横向')
  })
})
