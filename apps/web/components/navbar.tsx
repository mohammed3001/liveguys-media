'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Zap, Search, Bell, User, Menu, X } from 'lucide-react'
import clsx from 'clsx'
import { useState } from 'react'

const NAV_LINKS = [
  { label: 'Live',       href: '/live' },
  { label: 'Feed',       href: '/feed' },
  { label: 'Creators',   href: '/creators' },
  { label: 'Events',     href: '/events' },
]

export function Navbar() {
  const pathname = usePathname()
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <header
      className="fixed top-0 left-0 right-0 z-50 h-14 flex items-center px-4 md:px-6"
      style={{
        background: 'rgba(5,5,7,0.72)',
        backdropFilter: 'blur(24px) saturate(180%)',
        WebkitBackdropFilter: 'blur(24px) saturate(180%)',
        borderBottom: '1px solid rgba(255,255,255,0.07)',
      }}
    >
      {/* Logo */}
      <Link href="/" className="flex items-center gap-2 mr-6 flex-shrink-0">
        <div
          className="w-7 h-7 rounded-lg flex items-center justify-center"
          style={{ background: 'linear-gradient(135deg, #a855f7, #ec4899)' }}
        >
          <Zap size={14} className="text-white" />
        </div>
        <span className="text-sm font-bold tracking-tight text-white">liveguys</span>
      </Link>

      {/* Desktop nav links */}
      <nav className="hidden md:flex items-center gap-1 mr-auto">
        {NAV_LINKS.map(link => (
          <Link
            key={link.href}
            href={link.href}
            className={clsx(
              'px-3 py-1.5 rounded-lg text-sm font-medium transition-colors',
              pathname.startsWith(link.href)
                ? 'text-white bg-white/8'
                : 'text-gray-400 hover:text-white hover:bg-white/5'
            )}
          >
            {link.label}
          </Link>
        ))}
      </nav>

      {/* Right actions */}
      <div className="flex items-center gap-2 ml-auto md:ml-0">
        {/* Search */}
        <button
          className="w-8 h-8 flex items-center justify-center rounded-lg text-gray-500 hover:text-white hover:bg-white/8 transition-colors"
          aria-label="Search"
        >
          <Search size={16} />
        </button>

        {/* Notifications */}
        <button
          className="relative w-8 h-8 flex items-center justify-center rounded-lg text-gray-500 hover:text-white hover:bg-white/8 transition-colors"
          aria-label="Notifications"
        >
          <Bell size={16} />
        </button>

        {/* Auth buttons */}
        <Link
          href="/login"
          className="hidden sm:block text-sm font-medium px-3 py-1.5 rounded-lg transition-colors"
          style={{ color: 'var(--color-text-secondary)' }}
          onMouseEnter={e => ((e.currentTarget as HTMLElement).style.color = 'var(--color-text-primary)')}
          onMouseLeave={e => ((e.currentTarget as HTMLElement).style.color = 'var(--color-text-secondary)')}
        >
          Sign in
        </Link>
        <Link
          href="/register"
          className="btn-brand text-sm px-3 py-1.5 hidden sm:block"
        >
          Join free
        </Link>

        {/* Mobile menu toggle */}
        <button
          className="md:hidden w-8 h-8 flex items-center justify-center rounded-lg text-gray-500 hover:text-white transition-colors"
          onClick={() => setMenuOpen(v => !v)}
          aria-label="Menu"
        >
          {menuOpen ? <X size={16} /> : <Menu size={16} />}
        </button>
      </div>

      {/* Mobile dropdown */}
      {menuOpen && (
        <div
          className="absolute top-14 left-0 right-0 md:hidden py-2 px-4 space-y-1"
          style={{
            background: 'rgba(5,5,7,0.95)',
            backdropFilter: 'blur(24px)',
            borderBottom: '1px solid rgba(255,255,255,0.07)',
          }}
        >
          {NAV_LINKS.map(link => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setMenuOpen(false)}
              className={clsx(
                'block px-3 py-2 rounded-lg text-sm font-medium transition-colors',
                pathname.startsWith(link.href)
                  ? 'text-white bg-white/8'
                  : 'text-gray-400 hover:text-white'
              )}
            >
              {link.label}
            </Link>
          ))}
          <div className="flex gap-2 pt-2 pb-1">
            <Link href="/login"  className="btn-glass text-sm flex-1 text-center">Sign in</Link>
            <Link href="/register" className="btn-brand text-sm flex-1 text-center">Join free</Link>
          </div>
        </div>
      )}
    </header>
  )
}
