import type { NextConfig } from 'next'

const config: NextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: [{ protocol: 'https', hostname: '*.r2.dev' }],
  },
  // Provide placeholder values so Supabase client doesn't throw during
  // static prerender when real env vars aren't present (e.g. CI build).
  env: {
    NEXT_PUBLIC_SUPABASE_URL:      process.env.NEXT_PUBLIC_SUPABASE_URL      ?? 'https://placeholder.supabase.co',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? 'placeholder-anon-key',
    NEXT_PUBLIC_API_URL:           process.env.NEXT_PUBLIC_API_URL            ?? 'https://api.liveguys.app',
  },
}

export default config
