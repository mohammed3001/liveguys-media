import type { Metadata } from 'next'
import './globals.css'
import { Navbar } from '@/components/navbar'

export const metadata: Metadata = {
  title: { default: 'liveguys', template: '%s · liveguys' },
  description: 'Live streaming and exclusive content platform',
  openGraph: {
    type: 'website',
    siteName: 'liveguys',
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-mesh min-h-screen" style={{ color: 'var(--color-text-primary)' }}>
        <Navbar />
        {children}
      </body>
    </html>
  )
}
