import brandAssets from '../generated/brand-assets.json'
import { publicAsset } from '../lib/site'

export function Brand({ compact = false }: { compact?: boolean }) {
  return <span className={`brand ${compact ? 'brand-compact' : ''}`}><span className="brand-mark brand-mark-sheep" aria-hidden="true"><img src={publicAsset(brandAssets.mascot)} alt="" width="48" height="48" /></span><span className="brand-name">咩咩羊<span className="brand-english">MIE MIE YANG</span></span></span>
}
