import assets from '../generated/ui-assets.json'
import brandAssets from '../generated/brand-assets.json'
import { publicAsset } from '../lib/site'

export function HeroArt() {
  if (assets.left && assets.right) {
    return <div className="hero-art generated-hero mascot-hero" aria-hidden="true">
      <div className="art-left"><img src={publicAsset(brandAssets.mascot)} alt="" width="512" height="512" fetchPriority="high" /></div>
      <div className="art-right"><img src={publicAsset(assets.right)} alt="" width="420" height="480" fetchPriority="high" /></div>
    </div>
  }
  return <div className="hero-art" aria-hidden="true">
    <div className="art-left">
      <svg viewBox="0 0 245 238" fill="none">
        <circle cx="110" cy="123" r="84" fill="#F8EADD" />
        <path d="m181 40 3-11m8 20 11-4M36 161l-9 6" stroke="#DBAA98" strokeWidth="2" strokeLinecap="round" />
        <g transform="rotate(-11 110 111)">
          <rect x="53" y="36" width="122" height="157" rx="15" fill="#E7D4C1" fillOpacity=".45" transform="translate(3 5)" />
          <rect x="53" y="36" width="122" height="157" rx="15" fill="#FFFEF9" stroke="#E9DDCF" />
          <rect x="63" y="47" width="102" height="113" rx="8" fill="#F8D8D0" />
          <circle cx="132" cy="79" r="15" fill="#FFF0CD" />
          <path d="M63 133c22-32 37-36 62-10s25 7 40-4v33a8 8 0 0 1-8 8H71a8 8 0 0 1-8-8v-19Z" fill="#D8AB99" />
          <path d="M63 147c24-20 49-18 73-6s20 4 29-1v12a8 8 0 0 1-8 8H71a8 8 0 0 1-8-8v-5Z" fill="#B8BA9C" />
          <circle cx="115" cy="103" r="20" fill="#FFFEF9" fillOpacity=".88" />
          <path d="m111 95 12 8-12 8V95Z" fill="#B66D72" />
          <rect x="65" y="173" width="44" height="4" rx="2" fill="#E4D8CC" />
          <rect x="65" y="181" width="26" height="3" rx="1.5" fill="#EFE6DD" />
          <path d="m150 172-5-3a4 4 0 0 0-4 7l9 6 9-6a4 4 0 0 0-4-7l-5 3Z" fill="#ED9CAB" />
        </g>
        <path d="M169 172c33 18 39 6 29-1-10-7-28 10-14 24 9 9 25 6 37 0m-6-4 7 3-3 7" stroke="#AD8777" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        <text x="32" y="223" fill="#AC8E7D" fontSize="13" fontFamily="Georgia, serif" fontStyle="italic" transform="rotate(-7 32 223)">little moments, big love.</text>
      </svg>
    </div>
    <div className="art-right">
      <svg viewBox="0 0 242 239" fill="none">
        <circle cx="128" cy="127" r="77" fill="#FCE7E6" />
        <path d="M33 93c12-30 40-40 55-40m-8-6 10 6-8 7" stroke="#CDAE9A" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="3 5" />
        <g transform="rotate(11 133 117)">
          <rect x="81" y="48" width="105" height="140" rx="16" fill="#D9A0A3" fillOpacity=".15" transform="translate(3 5)" />
          <rect x="81" y="48" width="105" height="140" rx="16" fill="#F6B6C2" stroke="#EDA7B4" />
          <rect x="90" y="57" width="87" height="119" rx="10" fill="#FFF6EB" />
          <path d="M117 58h33l-2 5h-29l-2-5Z" fill="#F6B6C2" />
          <rect x="99" y="80" width="68" height="53" rx="5" fill="#F7DCD3" />
          <path d="m112 108 12-11 15 17 8-8 20 21v2a4 4 0 0 1-4 4h-60a4 4 0 0 1-4-4v-8l13-13Z" fill="#DBB9A4" />
          <circle cx="151" cy="93" r="7" fill="#FFF5D5" />
          <rect x="100" y="144" width="47" height="4" rx="2" fill="#E5D4C9" />
          <rect x="100" y="154" width="32" height="3" rx="1.5" fill="#EDE1D5" />
        </g>
        <g transform="rotate(-8 76 164)">
          <rect x="41" y="130" width="68" height="63" rx="16" fill="#FFFDF7" stroke="#EFDCC9" />
          <path d="M75 143v27m-10-9 10 10 10-10m-22 13v6h25v-6" stroke="#C57B83" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        <path d="m201 93 2 7 7 2-7 2-2 7-2-7-7-2 7-2 2-7Z" fill="#D7B098" />
        <path d="m191 185 3 3 7-9" stroke="#B4B998" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <text x="99" y="220" fill="#B28D8C" fontSize="14" fontFamily="Georgia, serif" fontStyle="italic" transform="rotate(5 99 220)">saved with love ♡</text>
      </svg>
    </div>
  </div>
}
