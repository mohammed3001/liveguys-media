'use client'

import { useState, useTransition } from 'react'

export function GatewayToggle({ code, isActive }: { code: string; isActive: boolean }) {
  const [active, setActive]   = useState(isActive)
  const [pending, startTransition] = useTransition()
  const [error,   setError]   = useState<string | null>(null)

  async function toggle() {
    const next = !active
    setError(null)
    startTransition(async () => {
      try {
        const res = await fetch(`/api/admin/gateways/${code}/toggle`, {
          method:  'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body:    JSON.stringify({ is_active: next }),
        })
        if (!res.ok) throw new Error(`Status ${res.status}`)
        setActive(next)
      } catch {
        setError('Failed to update — try again')
      }
    })
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        aria-checked={active}
        role="switch"
        className="relative w-12 h-6 rounded-full transition-colors disabled:opacity-50"
        style={{ background: active ? '#22c55e' : '#374151' }}
      >
        <span
          className="absolute top-1 w-4 h-4 bg-white rounded-full transition-transform"
          style={{ transform: active ? 'translateX(28px)' : 'translateX(4px)' }}
        />
      </button>
      {error && <span className="text-red-400 text-xs">{error}</span>}
    </div>
  )
}
