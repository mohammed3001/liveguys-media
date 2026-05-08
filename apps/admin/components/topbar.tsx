'use client'
import { usePathname } from 'next/navigation'
import { Bell, Search, ChevronDown } from 'lucide-react'

const ROUTE_LABELS: Record<string, string> = {
  '/dashboard':            'Dashboard',
  '/users':                'Users',
  '/creators':             'Creators',
  '/content':              'Content · Posts',
  '/comments':             'Content · Comments',
  '/reports':              'Content · Reports',
  '/media':                'Content · Media',
  '/streams':              'Live Streams',
  '/payments/providers':   'Payments · Providers',
  '/payments/routing':     'Payments · Routing',
  '/payments/transactions':'Payments · Transactions',
  '/payouts':              'Payouts',
  '/gifts':                'Gifts',
  '/credit-packages':      'Credit Packages',
  '/kyc/reviews':          'KYC · Reviews',
  '/notifications':        'Notifications',
  '/config':               'Configuration',
  '/audit-logs':           'Audit Logs',
}

function pageTitle(pathname: string) {
  for (const [prefix, label] of Object.entries(ROUTE_LABELS)) {
    if (pathname === prefix || pathname.startsWith(prefix + '/')) return label
  }
  return 'Admin Panel'
}

export function Topbar() {
  const pathname = usePathname()
  const title = pageTitle(pathname)

  return (
    <header
      className="sticky top-0 z-40 flex items-center justify-between gap-4 px-6 h-14"
      style={{
        background: 'rgba(6,6,8,0.72)',
        backdropFilter: 'blur(24px) saturate(180%)',
        WebkitBackdropFilter: 'blur(24px) saturate(180%)',
        borderBottom: '1px solid var(--color-glass-border)',
      }}
    >
      {/* Page title */}
      <h1 className="text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>
        {title}
      </h1>

      {/* Right controls */}
      <div className="flex items-center gap-2">
        {/* Search */}
        <div className="relative hidden sm:block">
          <Search
            size={13}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-600"
          />
          <input
            type="text"
            placeholder="Search…"
            className="input-glass pl-7 pr-3 py-1.5 text-xs w-44 focus:w-56 transition-all duration-200"
          />
        </div>

        {/* Notifications */}
        <button
          className="relative w-8 h-8 flex items-center justify-center rounded-lg transition-colors"
          style={{ color: 'var(--color-text-muted)' }}
          onMouseEnter={e => (e.currentTarget.style.background = 'var(--color-glass-200)')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
          aria-label="Notifications"
        >
          <Bell size={15} />
          <span
            className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full"
            style={{ background: 'var(--color-danger)' }}
          />
        </button>

        {/* Avatar */}
        <button
          className="flex items-center gap-2 pl-2 pr-2.5 py-1 rounded-lg transition-colors"
          style={{ color: 'var(--color-text-secondary)' }}
          onMouseEnter={e => (e.currentTarget.style.background = 'var(--color-glass-200)')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >
          <div
            className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white"
            style={{ background: 'linear-gradient(135deg, #a855f7, #ec4899)' }}
          >
            A
          </div>
          <span className="text-xs font-medium hidden sm:block" style={{ color: 'var(--color-text-secondary)' }}>
            Admin
          </span>
          <ChevronDown size={11} className="text-gray-600" />
        </button>
      </div>
    </header>
  )
}
