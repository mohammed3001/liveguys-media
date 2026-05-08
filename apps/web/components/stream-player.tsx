'use client'

import { useEffect, useRef, useState } from 'react'
import { Radio, Users, AlertCircle } from 'lucide-react'

interface StreamPlayerProps {
  streamId:     string
  hlsUrl:       string | null
  thumbnailUrl: string | null
  title:        string | null
  viewerCount:  number
  isLive:       boolean
}

type PlayerState = 'idle' | 'loading' | 'playing' | 'error' | 'ended'

export function StreamPlayer({
  streamId,
  hlsUrl,
  thumbnailUrl,
  title,
  viewerCount,
  isLive,
}: StreamPlayerProps) {
  const videoRef   = useRef<HTMLVideoElement>(null)
  const [state, setState]     = useState<PlayerState>('idle')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    const video = videoRef.current
    if (!video || !hlsUrl || !isLive) return

    setState('loading')

    // Native HLS: Safari, iOS, newer Edge
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = hlsUrl
      video.load()
      video.play().catch(() => {})
      setState('playing')
      return
    }

    // hls.js for Chrome / Firefox — dynamic import so it's code-split
    let hlsInstance: { destroy(): void } | null = null

    import('hls.js').then(({ default: Hls }) => {
      if (!Hls.isSupported()) {
        setState('error')
        setErrorMsg('Your browser does not support live streaming.')
        return
      }

      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        liveSyncDurationCount: 3,
        liveMaxLatencyDurationCount: 10,
      })
      hlsInstance = hls

      hls.loadSource(hlsUrl)
      hls.attachMedia(video)

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.play().catch(() => {})
        setState('playing')
      })

      hls.on(Hls.Events.ERROR, (_: unknown, data: { fatal?: boolean; type?: string }) => {
        if (data.fatal) {
          setState('error')
          setErrorMsg('Stream error — the broadcast may have ended.')
        }
      })
    }).catch(() => {
      setState('error')
      setErrorMsg('Failed to load video player.')
    })

    return () => {
      hlsInstance?.destroy()
    }
  }, [hlsUrl, isLive])

  return (
    <div
      className="relative w-full bg-black rounded-xl overflow-hidden"
      style={{ aspectRatio: '16/9', maxHeight: '70vh' }}
    >
      {/* Video element */}
      <video
        ref={videoRef}
        className="w-full h-full object-contain"
        playsInline
        muted={false}
        controls={state === 'playing'}
        poster={thumbnailUrl ?? undefined}
        aria-label={title ?? 'Live stream'}
      />

      {/* Poster / gradient background when no video yet */}
      {(state === 'idle' || state === 'loading') && !thumbnailUrl && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{ background: 'linear-gradient(135deg, #1a0a2e, #0d1a30)' }}
        />
      )}

      {/* Loading spinner */}
      {state === 'loading' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/40 pointer-events-none">
          <div className="w-10 h-10 border-4 border-white/20 border-t-purple-400 rounded-full animate-spin" />
        </div>
      )}

      {/* Error state */}
      {state === 'error' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 text-center px-6">
          <AlertCircle size={36} className="text-red-400 mb-3" />
          <p className="text-white font-medium text-sm">{errorMsg}</p>
          {hlsUrl && (
            <button
              className="mt-4 text-xs px-4 py-2 rounded-lg"
              style={{ background: 'var(--color-glass-300)', color: 'var(--color-text-secondary)' }}
              onClick={() => { setState('idle'); setTimeout(() => setState('loading'), 100) }}
            >
              Try again
            </button>
          )}
        </div>
      )}

      {/* Offline / ended state */}
      {!isLive && state !== 'playing' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 text-center">
          <Radio size={36} className="mb-3 opacity-30" style={{ color: 'var(--color-text-muted)' }} />
          <p className="text-sm font-medium" style={{ color: 'var(--color-text-muted)' }}>
            This stream has ended
          </p>
        </div>
      )}

      {/* Click-to-play overlay (idle + live) */}
      {state === 'idle' && isLive && hlsUrl && (
        <button
          className="absolute inset-0 flex flex-col items-center justify-center bg-black/50 group"
          onClick={() => setState('loading')}
          aria-label="Play stream"
        >
          <div className="w-16 h-16 rounded-full border-2 border-white/40 flex items-center justify-center group-hover:border-purple-400 transition-colors">
            <div className="w-0 h-0 border-l-[20px] border-l-white border-y-[12px] border-y-transparent ml-1" />
          </div>
          <p className="mt-3 text-sm font-medium text-white/70">Click to watch live</p>
        </button>
      )}

      {/* Live badge + viewer count (top overlay) */}
      <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-none">
        {isLive && (
          <span className="badge-live px-2.5 py-1 text-xs">LIVE</span>
        )}
        {isLive && (
          <span
            className="flex items-center gap-1.5 text-xs font-medium text-white/80 px-2.5 py-1 rounded-full ml-auto"
            style={{ background: 'rgba(0,0,0,0.6)' }}
          >
            <Users size={11} />
            {viewerCount.toLocaleString()}
          </span>
        )}
      </div>
    </div>
  )
}
