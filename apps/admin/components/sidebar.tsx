'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import clsx from 'clsx'
import {
  LayoutDashboard, Users, CreditCard, Shield,
  Settings, ChevronDown, Star, FileText,
  MessageCircle, Flag, Gift, Coins, DollarSign,
  Bell, Radio, Image, ClipboardList, AlertTriangle,
  Zap, Compass,
} from 'lucide-react'
import { useState } from 'react'

interface NavItem {
  label:    string
  href?:    string
  icon:     React.ReactNode
  badge?:   string
  color?:   string
  children?: { label: string; href: string; badge?: string }[]
}

const NAV: NavItem[] = [
  {
    label: 'Dashboard',
    href:  '/dashboard',
    icon:  <LayoutDashboard size={16} />,
  },

  // ── People ──────────────────────────────────────────────
  { label: 'Users',    href: '/users',    icon: <Users size={16} /> },
  { label: 'Creators', href: '/creators', icon: <Star  size={16} /> },

  // ── Content ─────────────────────────────────────────────
  {
    label: 'Content',
    icon:  <FileText size={16} />,
    children: [
      { label: 'Posts',    href: '/content' },
      { label: 'Comments', href: '/comments' },
      { label: 'Reports',  href: '/reports' },
      { label: 'Media',    href: '/media' },
    ],
  },

  // ── Streaming ────────────────────────────────────────────
  { label: 'Live Streams', href: '/streams', icon: <Radio    size={16} />, color: 'text-red-400' },
  { label: 'Discover',     href: '/discover', icon: <Compass size={16} />, color: 'text-purple-400' },

  // ── Monetization ─────────────────────────────────────────
  {
    label: 'Payments',
    icon:  <CreditCard size={16} />,
    children: [
      { label: 'Providers',     href: '/payments/providers' },
      { label: 'Routing Rules', href: '/payments/routing' },
      { label: 'Transactions',  href: '/payments/transactions' },
    ],
  },
  { label: 'Payouts',         href: '/payouts',         icon: <DollarSign size={16} /> },
  { label: 'Gifts',           href: '/gifts',           icon: <Gift       size={16} /> },
  { label: 'Credit Packages', href: '/credit-packages', icon: <Coins      size={16} /> },

  // ── Compliance ───────────────────────────────────────────
  {
    label: 'KYC',
    icon:  <Shield size={16} />,
    color: 'text-amber-400',
    children: [
      { label: 'Reviews', href: '/kyc/reviews' },
    ],
  },

  // ── Platform ─────────────────────────────────────────────
  { label: 'Notifications', href: '/notifications', icon: <Bell         size={16} /> },
  { label: 'Config',        href: '/config',        icon: <Settings     size={16} /> },
  { label: 'Audit Logs',    href: '/audit-logs',    icon: <ClipboardList size={16} /> },
]

function NavGroup({ label }: { label: string }) {
  return (
    <p className="px-3 pt-4 pb-1 text-[10px] font-semibold tracking-widest uppercase"
       style={{ color: 'var(--color-text-muted)' }}>
      {label}
    </p>
  )
}

function NavLink({ item }: { item: NavItem }) {
  const pathname = usePathname()
  const isActive = item.href
    ? pathname === item.href || pathname.startsWith(item.href + '/')
    : item.children?.some(c => pathname.startsWith(c.href)) ?? false

  const [open, setOpen] = useState(() =>
    item.children?.some(c => pathname.startsWith(c.href)) ?? false
  )

  const iconColor = item.color ?? (isActive ? 'text-purple-400' : 'text-gray-500')

  if (item.children) {
    return (
      <div>
        <button
          onClick={() => setOpen(v => !v)}
          className={clsx(
            'nav-item w-full justify-between',
            (open || isActive) && 'bg-white/5 text-gray-200'
          )}
        >
          <span className="flex items-center gap-2.5">
            <span className={iconColor}>{item.icon}</span>
            {item.label}
          </span>
          <ChevronDown
            size={13}
            className={clsx('text-gray-600 transition-transform duration-200', open && 'rotate-180')}
          />
        </button>

        <div className={clsx(
          'overflow-hidden transition-all duration-200',
          open ? 'max-h-96 opacity-100' : 'max-h-0 opacity-0'
        )}>
          <div className="ml-8 mt-0.5 mb-1 space-y-0.5 border-l pl-3"
               style={{ borderColor: 'var(--color-glass-border)' }}>
            {item.children.map(child => (
              <Link
                key={child.href}
                href={child.href}
                className={clsx(
                  'block px-2 py-1.5 rounded-md text-[13px] transition-colors',
                  pathname === child.href || pathname.startsWith(child.href + '/')
                    ? 'text-purple-300 font-medium'
                    : 'text-gray-500 hover:text-gray-200'
                )}
              >
                {child.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <Link
      href={item.href!}
      className={clsx('nav-item', isActive && 'active')}
    >
      <span className={isActive ? 'text-purple-400' : iconColor}>{item.icon}</span>
      {item.label}
      {item.badge && (
        <span className="ml-auto badge badge-red text-[10px]">{item.badge}</span>
      )}
    </Link>
  )
}

export function Sidebar() {
  return (
    <aside className="glass-sidebar fixed left-0 top-0 h-screen w-60 flex flex-col z-50">
      {/* Logo */}
      <div className="px-5 py-5" style={{ borderBottom: '1px solid var(--color-glass-border)' }}>
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg flex items-center justify-center"
               style={{ background: 'linear-gradient(135deg, #a855f7, #ec4899)' }}>
            <Zap size={14} className="text-white" />
          </div>
          <div>
            <span className="text-sm font-bold text-white tracking-tight">liveguys</span>
            <span className="ml-1.5 text-[9px] font-semibold tracking-widest uppercase"
                  style={{ color: 'var(--color-text-muted)' }}>
              admin
            </span>
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
        {NAV.map(item => <NavLink key={item.label} item={item} />)}
      </nav>

      {/* Footer */}
      <div className="px-4 py-4" style={{ borderTop: '1px solid var(--color-glass-border)' }}>
        <p className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
          liveguys platform
        </p>
        <p className="text-[10px] mt-0.5" style={{ color: 'var(--color-text-muted)', opacity: 0.6 }}>
          v1.0 · admin panel
        </p>
      </div>
    </aside>
  )
}
