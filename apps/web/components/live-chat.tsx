'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import Link from 'next/link'
import { Send } from 'lucide-react'

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'
const POLL_MS = 4000

interface ChatMessage {
  id:         string
  content:    string
  created_at: string
  user_id:    string
  profiles: { display_name: string; username: string } | null
}

export function LiveChat({ sessionId, isLoggedIn }: { sessionId: string; isLoggedIn: boolean }) {
  const [messages, setMessages]  = useState<ChatMessage[]>([])
  const [text,     setText]      = useState('')
  const [sending,  setSending]   = useState(false)
  const [error,    setError]     = useState<string | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const lastIdRef = useRef<string | null>(null)

  const fetchMessages = useCallback(async () => {
    try {
      const url = lastIdRef.current
        ? `${API}/api/streaming/sessions/${sessionId}/chat?after=${lastIdRef.current}`
        : `${API}/api/streaming/sessions/${sessionId}/chat?limit=50`
      const res  = await fetch(url)
      if (!res.ok) return
      const data = await res.json() as { data?: { messages: ChatMessage[] } }
      const msgs = data.data?.messages ?? []
      if (msgs.length > 0) {
        lastIdRef.current = msgs[msgs.length - 1]!.id
        setMessages(prev => {
          const ids = new Set(prev.map(m => m.id))
          const next = msgs.filter(m => !ids.has(m.id))
          return [...prev, ...next].slice(-100)
        })
      }
    } catch { /* silent */ }
  }, [sessionId])

  useEffect(() => {
    fetchMessages()
    const timer = setInterval(fetchMessages, POLL_MS)
    return () => clearInterval(timer)
  }, [fetchMessages])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault()
    const content = text.trim()
    if (!content || sending) return
    setSending(true)
    setError(null)
    try {
      const res = await fetch(`${API}/api/streaming/sessions/${sessionId}/chat`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ content }),
      })
      if (res.status === 401) { setError('Sign in to chat'); return }
      if (!res.ok) throw new Error(`Status ${res.status}`)
      setText('')
      await fetchMessages()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="flex flex-col h-full">
      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2 min-h-0">
        {messages.length === 0 && (
          <p className="text-center text-xs py-6" style={{ color: 'var(--color-text-muted)' }}>
            Be the first to chat!
          </p>
        )}
        {messages.map(msg => (
          <div key={msg.id} className="flex gap-2">
            <div
              className="w-6 h-6 rounded-full shrink-0 flex items-center justify-center text-[10px] font-bold text-white"
              style={{ background: `hsl(${(msg.user_id.charCodeAt(0) * 37) % 360},60%,45%)` }}
            >
              {(msg.profiles?.display_name?.[0] ?? '?').toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <span className="text-xs font-semibold" style={{ color: 'var(--color-text-secondary)' }}>
                {msg.profiles?.display_name ?? 'User'}
              </span>
              <span className="text-xs ml-1.5 break-words" style={{ color: 'var(--color-text-primary)' }}>
                {msg.content}
              </span>
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="border-t px-3 py-3" style={{ borderColor: 'var(--color-glass-border)' }}>
        {error && (
          <p className="text-red-400 text-xs mb-2" role="alert">{error}</p>
        )}
        {isLoggedIn ? (
          <form onSubmit={sendMessage} className="flex gap-2">
            <input
              type="text"
              value={text}
              onChange={e => setText(e.target.value)}
              placeholder="Say something…"
              maxLength={200}
              className="flex-1 bg-transparent text-sm text-white placeholder-gray-600 focus:outline-none min-w-0"
              aria-label="Chat message"
            />
            <button
              type="submit"
              disabled={!text.trim() || sending}
              className="p-1.5 rounded-lg transition-colors disabled:opacity-30"
              style={{ background: 'rgba(168,85,247,0.2)', color: '#c084fc' }}
              aria-label="Send"
            >
              <Send size={14} />
            </button>
          </form>
        ) : (
          <Link
            href="/login"
            className="block w-full text-center py-2 rounded-lg text-sm font-medium"
            style={{ background: 'linear-gradient(135deg, #a855f7, #ec4899)', color: 'white' }}
          >
            Sign in to chat
          </Link>
        )}
      </div>
    </div>
  )
}
