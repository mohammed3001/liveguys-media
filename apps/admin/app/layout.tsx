import type { Metadata } from 'next'
import './globals.css'
import { Sidebar } from '@/components/sidebar'
import { Topbar } from '@/components/topbar'

export const metadata: Metadata = {
  title: 'liveguys Admin',
  robots: 'noindex, nofollow',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-ambient" style={{ color: 'var(--color-text-primary)' }}>
        <Sidebar />
        <div className="ml-60 flex flex-col min-h-screen">
          <Topbar />
          <main className="flex-1 p-6 overflow-y-auto">
            {children}
          </main>
        </div>
      </body>
    </html>
  )
}
