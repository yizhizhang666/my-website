export const DEMO_SHARE_TEXT = '把日子过成喜欢的样子，分享给你：https://example.com/qingcun/demo';

import type { VideoData } from './video-types'
import { isStaticSite, publicAsset } from './site'
export type { VideoData } from './video-types'

function trimSharePunctuation(value: string): string {
  const bracketPairs = [
    ['(', ')'],
    ['[', ']'],
    ['{', '}'],
  ] as const;

  while (value) {
    const lastCharacter = value.at(-1);
    if (lastCharacter && /[.,!?;:…]/u.test(lastCharacter)) {
      value = value.slice(0, -1);
      continue;
    }

    const pair = bracketPairs.find(([, closing]) => closing === lastCharacter);
    if (pair && value.split(pair[1]).length > value.split(pair[0]).length) {
      value = value.slice(0, -1);
      continue;
    }

    break;
  }

  return value;
}

export function extractUrl(input: string): string | null {
  const candidates = input.matchAll(/https?:\/\/[^\s<>"'`“”‘’《》〈〉「」『』【】（），。！？；：、]+/gi);

  for (const match of candidates) {
    const candidate = trimSharePunctuation(match[0]);

    try {
      const url = new URL(candidate);
      if ((url.protocol === 'http:' || url.protocol === 'https:') && url.hostname) {
        return candidate;
      }
    } catch {
      // A share message may contain an incomplete link before a usable one.
    }
  }

  return null;
}

export async function extractDemoVideo(input: string, signal?: AbortSignal): Promise<VideoData> {
  if (signal?.aborted) {
    throw new DOMException('已取消本次演示。', 'AbortError');
  }

  if (!input.trim()) {
    throw new Error('请先粘贴视频链接或分享文案。');
  }

  const sourceUrl = extractUrl(input);
  if (!sourceUrl) {
    throw new Error('未找到有效链接，请粘贴以 http:// 或 https:// 开头的视频分享链接。');
  }

  // This prototype only simulates processing; it never requests the submitted URL.
  return new Promise<VideoData>((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      cleanup();
      reject(new DOMException('已取消本次演示。', 'AbortError'));
    };

    const timeout = setTimeout(() => {
      cleanup();
      resolve({
        id: 'qingcun-demo',
        title: '把日子过成喜欢的样子',
        creator: '咩咩羊 · 灵感片段',
        duration: '00:18',
        coverUrl: publicAsset('/images/demo-cover.svg'),
        sourceUrl,
        isDemo: true,
      });
    }, 1100);

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function extractVideo(input: string, signal?: AbortSignal): Promise<VideoData> {
  if (signal?.aborted) throw new DOMException('已取消本次解析。', 'AbortError')
  if (!input.trim()) throw new Error('请先粘贴视频链接或分享文案。')
  const sourceUrl = extractUrl(input)
  if (!sourceUrl) throw new Error('未找到有效链接，请粘贴以 http:// 或 https:// 开头的视频分享链接。')
  if (isStaticSite()) throw new Error('当前为静态展示站，暂未连接视频解析服务。你可以点击「体验示例」查看效果。')
  const controller = new AbortController()
  let timedOut = false
  const onAbort = () => controller.abort()
  signal?.addEventListener('abort', onAbort, { once: true })
  const timeout = setTimeout(() => { timedOut = true; controller.abort() }, 65_000)
  try {
    const response = await fetch('/api/video/parse', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: sourceUrl }), signal: controller.signal,
    })
    let payload
    try { payload = await response.json() } catch { throw new Error('解析服务没有返回有效结果，请确认本地服务已启动。') }
    if (!response.ok || payload?.success !== true) {
      throw new Error(typeof payload?.error?.message === 'string' ? payload.error.message : '解析服务暂时不可用，请稍后重试。')
    }
    const data = payload.data as VideoData | undefined
    const localMedia = (url: unknown) => typeof url === 'string' && /^\/api\/video\/media\/[a-zA-Z0-9_-]+(?:\?download=1)?$/.test(url)
    if (!data || data.isDemo !== false || typeof data.id !== 'string' || typeof data.title !== 'string'
      || typeof data.coverUrl !== 'string' || (data.coverUrl && !localMedia(data.coverUrl))
      || (data.videoUrl && (!localMedia(data.videoUrl) || !localMedia(data.downloadUrl)))
      || (data.images !== undefined && (!Array.isArray(data.images) || data.images.some(item => !item || !localMedia(item.previewUrl) || !localMedia(item.downloadUrl))))
      || (!data.videoUrl && !data.images?.length)) {
      throw new Error('解析服务返回的媒体信息不完整，请重新提取。')
    }
    return data
  } catch (error) {
    if (timedOut) throw new Error('视频解析超时，请稍后手动重试。')
    if (signal?.aborted) throw new DOMException('已取消本次解析。', 'AbortError')
    if (error instanceof TypeError) throw new Error('无法连接解析服务，请检查本地服务是否仍在运行。')
    throw error
  } finally {
    clearTimeout(timeout)
    signal?.removeEventListener('abort', onAbort)
  }
}
