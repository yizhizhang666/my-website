export interface VideoImage {
  previewUrl: string
  downloadUrl: string
}

export interface VideoData {
  id: string
  title: string
  description?: string
  creator?: string
  duration?: string
  coverUrl: string
  sourceUrl: string
  isDemo: boolean
  videoUrl?: string
  downloadUrl?: string
  coverDownloadUrl?: string
  expiresAt?: number
  images?: VideoImage[]
}
