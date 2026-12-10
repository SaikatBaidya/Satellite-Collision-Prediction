import type { NextConfig } from 'next'

const publicUrl = process.env.FIGMA_PUBLIC_URL
const basePath = publicUrl?.startsWith('/') ? publicUrl.replace(/\/+$/, '') : ''

const config: NextConfig = {
  output: 'export',
  trailingSlash: true,
  basePath,
  assetPrefix: publicUrl && !basePath ? publicUrl.replace(/\/+$/, '') : undefined,
  env: { NEXT_PUBLIC_ASSET_BASE: publicUrl?.replace(/\/+$/, '') ?? '' },
  devIndicators: false,
}

export default config
