'use client'

import { useState } from 'react'
import { PlusIcon, XIcon } from 'lucide-react'

interface RoutingRule {
  id: string
  priority: number
  name: string
  is_active: boolean
  conditions: Record<string, string[]>
  gateway_code: string
  fallback_gateway_codes: string[]
}

export function AddRuleButton() {
  const [open,    setOpen]    = useState(false)
  const [loading, setLoading] = useState(false)
  const [error,   setError]   = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    const fd      = new FormData(e.currentTarget)
    const payload = {
      name:         fd.get('name') as string,
      priority:     Number(fd.get('priority')),
      gateway_code: fd.get('gateway_code') as string,
      fallback_gateway_codes: (fd.get('fallbacks') as string).split(',').map(s => s.trim()).filter(Boolean),
      conditions:   { countries: (fd.get('countries') as string).split(',').map(s => s.trim().toUpperCase()).filter(Boolean) },
      is_active:    fd.get('is_active') === 'on',
    }
    try {
      const res = await fetch('/api/admin/routing-rules', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(payload),
      })
      if (!res.ok) { const b = await res.json() as { error?: { message?: string } }; throw new Error(b.error?.message) }
      setOpen(false)
      window.location.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create rule')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 btn-primary text-sm px-4 py-2"
      >
        <PlusIcon className="w-4 h-4" /> Add Rule
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" role="dialog" aria-modal>
          <div className="glass-card w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">Add Routing Rule</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close">
                <XIcon className="w-5 h-5 text-gray-400 hover:text-white" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">Rule Name *</label>
                  <input name="name" required placeholder="Iraqi IQD topup" className="input-field w-full" />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">Priority *</label>
                  <input name="priority" type="number" required defaultValue={100} min={1} max={999} className="input-field w-full" />
                </div>
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Gateway Code *</label>
                <input name="gateway_code" required placeholder="aps" className="input-field w-full font-mono" />
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Fallback Gateways (comma-separated)</label>
                <input name="fallbacks" placeholder="coinbase, cryptomus" className="input-field w-full font-mono" />
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Countries (comma-separated, empty = all)</label>
                <input name="countries" placeholder="IQ, SA, AE" className="input-field w-full font-mono" />
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" name="is_active" id="rule-active" defaultChecked />
                <label htmlFor="rule-active" className="text-sm text-gray-300">Active immediately</label>
              </div>
              {error && <p className="text-red-400 text-sm">{error}</p>}
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setOpen(false)} className="flex-1 btn-ghost py-2 text-sm">Cancel</button>
                <button type="submit" disabled={loading} className="flex-1 btn-primary py-2 text-sm">
                  {loading ? 'Creating…' : 'Create Rule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}

export function EditRuleButton({ rule }: { rule: RoutingRule }) {
  const [open,    setOpen]    = useState(false)
  const [loading, setLoading] = useState(false)
  const [error,   setError]   = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    const fd      = new FormData(e.currentTarget)
    const payload = {
      name:         fd.get('name') as string,
      priority:     Number(fd.get('priority')),
      gateway_code: fd.get('gateway_code') as string,
      fallback_gateway_codes: (fd.get('fallbacks') as string).split(',').map(s => s.trim()).filter(Boolean),
      conditions:   { countries: (fd.get('countries') as string).split(',').map(s => s.trim().toUpperCase()).filter(Boolean) },
      is_active:    fd.get('is_active') === 'on',
    }
    try {
      const res = await fetch(`/api/admin/routing-rules/${rule.id}`, {
        method:  'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(payload),
      })
      if (!res.ok) { const b = await res.json() as { error?: { message?: string } }; throw new Error(b.error?.message) }
      setOpen(false)
      window.location.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update rule')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="text-gray-400 hover:text-white text-xs transition-colors">
        Edit
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" role="dialog" aria-modal>
          <div className="glass-card w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">Edit Rule</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close">
                <XIcon className="w-5 h-5 text-gray-400 hover:text-white" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">Rule Name *</label>
                  <input name="name" required defaultValue={rule.name} className="input-field w-full" />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">Priority *</label>
                  <input name="priority" type="number" required defaultValue={rule.priority} min={1} max={999} className="input-field w-full" />
                </div>
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Gateway Code *</label>
                <input name="gateway_code" required defaultValue={rule.gateway_code} className="input-field w-full font-mono" />
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Fallback Gateways</label>
                <input name="fallbacks" defaultValue={rule.fallback_gateway_codes.join(', ')} className="input-field w-full font-mono" />
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Countries (empty = all)</label>
                <input name="countries" defaultValue={(rule.conditions.countries ?? []).join(', ')} className="input-field w-full font-mono" />
              </div>
              <div className="flex items-center gap-2">
                <input type="checkbox" name="is_active" id={`rule-active-${rule.id}`} defaultChecked={rule.is_active} />
                <label htmlFor={`rule-active-${rule.id}`} className="text-sm text-gray-300">Active</label>
              </div>
              {error && <p className="text-red-400 text-sm">{error}</p>}
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setOpen(false)} className="flex-1 btn-ghost py-2 text-sm">Cancel</button>
                <button type="submit" disabled={loading} className="flex-1 btn-primary py-2 text-sm">
                  {loading ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}
