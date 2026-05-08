'use client'

import { useState, useEffect } from 'react'
import { Gift, X, Loader2 } from 'lucide-react'

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'

interface GiftItem { id: string; name: string; emoji: string; credits: number }

const DEFAULT_GIFTS: GiftItem[] = [
  { id: 'rose',       name: 'Rose',       emoji: '🌹', credits: 10   },
  { id: 'heart',      name: 'Heart',      emoji: '❤️', credits: 50   },
  { id: 'diamond',    name: 'Diamond',    emoji: '💎', credits: 200  },
  { id: 'crown',      name: 'Crown',      emoji: '👑', credits: 500  },
  { id: 'rocket',     name: 'Rocket',     emoji: '🚀', credits: 1000 },
  { id: 'super_star', name: 'Super Star', emoji: '⭐', credits: 5000 },
]

export function GiftButton({ sessionId, isLoggedIn }: { sessionId: string; isLoggedIn: boolean }) {
  const [open,     setOpen]    = useState(false)
  const [gifts,    setGifts]   = useState<GiftItem[]>(DEFAULT_GIFTS)
  const [selected, setSelected] = useState<GiftItem | null>(null)
  const [loading,  setLoading]  = useState(false)
  const [sent,     setSent]     = useState(false)
  const [error,    setError]    = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    fetch(`${API}/api/streaming/gifts/catalog`)
      .then(r => r.json())
      .then((data: { data?: { catalog?: GiftItem[] } }) => {
        const catalog = data.data?.catalog
        if (catalog?.length) setGifts(catalog)
      })
      .catch(() => {})
  }, [open])

  async function sendGift() {
    if (!selected || loading) return
    if (!isLoggedIn) { window.location.href = '/login'; return }
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`${API}/api/streaming/sessions/${sessionId}/gifts`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ giftId: selected.id }),
      })
      if (res.status === 402) { setError('Insufficient credits — top up first'); return }
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { error?: { message?: string } }
        throw new Error(body.error?.message ?? `Error ${res.status}`)
      }
      setSent(true)
      setTimeout(() => { setOpen(false); setSent(false); setSelected(null) }, 1500)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send gift')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold transition-colors shrink-0"
        style={{ background: 'linear-gradient(135deg, #a855f7, #ec4899)', color: 'white' }}
      >
        <Gift size={15} /> Send Gift
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog" aria-modal aria-label="Send a gift"
        >
          <div className="w-full max-w-sm glass rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <Gift size={16} className="text-pink-400" /> Send a Gift
              </h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close">
                <X size={18} className="text-gray-400 hover:text-white" />
              </button>
            </div>

            {sent ? (
              <div className="text-center py-6">
                <div className="text-4xl mb-2">{selected?.emoji}</div>
                <p className="text-white font-semibold">Gift sent!</p>
                <p className="text-gray-400 text-sm mt-1">{selected?.credits.toLocaleString()} credits</p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2">
                  {gifts.map(gift => {
                    const isSel = selected?.id === gift.id
                    return (
                      <button
                        key={gift.id}
                        type="button"
                        onClick={() => setSelected(gift)}
                        className="rounded-xl p-3 text-center transition-all"
                        style={{
                          background:  isSel ? 'rgba(168,85,247,0.2)' : 'rgba(255,255,255,0.04)',
                          borderWidth:  1,
                          borderStyle: 'solid',
                          borderColor: isSel ? 'rgba(168,85,247,0.6)' : 'rgba(255,255,255,0.07)',
                        }}
                      >
                        <div className="text-2xl mb-1">{gift.emoji}</div>
                        <div className="text-[10px] text-gray-400">{gift.name}</div>
                        <div className="text-xs font-semibold text-purple-300 mt-0.5">{gift.credits.toLocaleString()}</div>
                      </button>
                    )
                  })}
                </div>

                {error && <p className="text-red-400 text-sm" role="alert">{error}</p>}

                <button
                  type="button"
                  onClick={sendGift}
                  disabled={!selected || loading}
                  className="w-full py-3 rounded-xl text-sm font-semibold transition-all flex items-center justify-center gap-2"
                  style={{
                    background: selected && !loading ? 'linear-gradient(135deg, #a855f7, #ec4899)' : 'rgba(255,255,255,0.06)',
                    color: selected && !loading ? 'white' : 'rgba(255,255,255,0.3)',
                  }}
                >
                  {loading ? <><Loader2 size={14} className="animate-spin" /> Sending…</> :
                    selected ? `Send ${selected.emoji} (${selected.credits.toLocaleString()} credits)` : 'Select a gift'}
                </button>

                {!isLoggedIn && (
                  <p className="text-xs text-gray-500 text-center">You must be signed in to send gifts</p>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
