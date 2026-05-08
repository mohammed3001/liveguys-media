import type { MetadataRoute } from 'next'

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://liveguys.com'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        // Allow all well-behaved bots to crawl public content
        userAgent: '*',
        allow:     ['/'],
        disallow:  [
          '/api/',
          '/profile/',
          '/kyc/',
          '/onboarding/',
          '/upload/',
          '/settings/',
          '/dashboard/',
          '/wallet/',
          '/auth/',
          '/_next/',
        ],
      },
      {
        // Block AI training crawlers
        userAgent: ['GPTBot', 'Google-Extended', 'CCBot', 'anthropic-ai', 'Claude-Web'],
        disallow:  ['/'],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host:    SITE_URL,
  }
}
