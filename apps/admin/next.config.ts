import type { NextConfig } from 'next'
import path from 'path'

const config: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: path.join(__dirname, '../../'),
  images: {
    remotePatterns: [{ protocol: 'https', hostname: '*.r2.dev' }],
  },
  env: {
    NEXT_PUBLIC_SUPABASE_URL:      process.env.NEXT_PUBLIC_SUPABASE_URL      ?? 'https://placeholder.supabase.co',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? 'placeholder-anon-key',
    NEXT_PUBLIC_API_URL:           process.env.NEXT_PUBLIC_API_URL            ?? 'http://localhost:4801',
  },
  async redirects() {
    return [{ source: '/', destination: '/dashboard', permanent: false }]
  },
}

export default config
