'use client'

import { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

type Stage = 'select' | 'uploading' | 'processing' | 'details' | 'done'

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'

export default function UploadPage() {
  const router  = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)

  const [stage,       setStage]       = useState<Stage>('select')
  const [file,        setFile]        = useState<File | null>(null)
  const [preview,     setPreview]     = useState<string | null>(null)
  const [assetId,     setAssetId]     = useState<string | null>(null)
  const [uploadPct,   setUploadPct]   = useState(0)
  const [caption,     setCaption]     = useState('')
  const [visibility,  setVisibility]  = useState<'public' | 'subscribers' | 'ppv'>('public')
  const [price,       setPrice]       = useState('')
  const [error,       setError]       = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (!f) return

    setFile(f)
    setPreview(URL.createObjectURL(f))
    setError(null)
    setStage('uploading')
    await startUpload(f)
  }

  async function startUpload(f: File) {
    try {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.push('/auth/login'); return }

      const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` }

      // 1. Init upload — get presigned URL
      const initRes = await fetch(`${API}/api/uploads/init`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          contentType:   f.type,
          fileSizeBytes: f.size,
          filename:      f.name,
        }),
      })
      const initJson = await initRes.json() as { data?: { uploadId: string; assetId: string; uploadUrl: string }; error?: { message: string } }
      if (!initRes.ok) { setError(initJson.error?.message ?? 'Upload init failed'); setStage('select'); return }

      const { uploadId, assetId: aid, uploadUrl } = initJson.data!

      // 2. Upload directly to R2/MinIO with XHR for progress
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest()
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) setUploadPct(Math.round((e.loaded / e.total) * 100))
        }
        xhr.onload  = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed: ${xhr.status}`)))
        xhr.onerror = () => reject(new Error('Network error during upload'))
        xhr.open('PUT', uploadUrl)
        xhr.setRequestHeader('Content-Type', f.type)
        xhr.send(f)
      })

      // 3. Complete upload — queues processing job
      const completeRes = await fetch(`${API}/api/uploads/complete`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ uploadId }),
      })
      if (!completeRes.ok) { setError('Failed to complete upload'); setStage('select'); return }

      setAssetId(aid)
      setStage('processing')
      await pollAssetReady(aid, session.access_token)

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed')
      setStage('select')
    }
  }

  async function pollAssetReady(aid: string, token: string) {
    const maxAttempts = 120   // 2 minutes at 1s intervals
    for (let i = 0; i < maxAttempts; i++) {
      await new Promise(r => setTimeout(r, 1000))
      const res  = await fetch(`${API}/api/uploads/status/${aid}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      const json = await res.json() as { data?: { status: string } }
      const status = json.data?.status
      if (status === 'ready')  { setStage('details'); return }
      if (status === 'failed') { setError('Processing failed. Please try again.'); setStage('select'); return }
    }
    setError('Processing timed out. Please check back later.')
    setStage('select')
  }

  async function handlePublish() {
    if (!assetId) return
    setIsSubmitting(true)
    setError(null)

    try {
      const supabase = createClient()
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.push('/auth/login'); return }

      const body: Record<string, unknown> = {
        assetId,
        type:       file?.type.startsWith('video/') ? 'video' : 'image',
        caption:    caption.trim() || undefined,
        visibility,
      }
      if (visibility === 'ppv' && price) body.price = parseFloat(price)

      const res = await fetch(`${API}/api/posts`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body:    JSON.stringify(body),
      })

      const json = await res.json() as { data?: { id: string }; error?: { message: string } }
      if (!res.ok) { setError(json.error?.message ?? 'Failed to publish'); return }

      setStage('done')
      setTimeout(() => router.push('/'), 1500)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-black text-white">
      <header className="sticky top-0 bg-black/90 backdrop-blur border-b border-gray-900 px-4 py-3 flex items-center gap-3">
        <button onClick={() => router.back()} className="text-gray-400 hover:text-white">←</button>
        <h1 className="font-semibold">New post</h1>
      </header>

      <div className="max-w-lg mx-auto p-6 space-y-6">

        {/* Stage: select */}
        {stage === 'select' && (
          <div
            onClick={() => fileRef.current?.click()}
            className="border-2 border-dashed border-gray-700 rounded-2xl p-16 text-center cursor-pointer hover:border-red-600 transition-colors"
          >
            <input
              ref={fileRef}
              type="file"
              accept="video/*,image/*"
              className="hidden"
              onChange={handleFileSelect}
            />
            <div className="text-5xl mb-4">📎</div>
            <p className="text-gray-300 font-medium">Choose a video or image</p>
            <p className="text-gray-600 text-sm mt-1">MP4, MOV, WEBM · max 500 MB</p>
          </div>
        )}

        {/* Stage: uploading */}
        {stage === 'uploading' && (
          <div className="space-y-4 text-center">
            <p className="text-gray-300">Uploading…</p>
            <div className="w-full bg-gray-800 rounded-full h-2">
              <div className="bg-red-600 h-2 rounded-full transition-all" style={{ width: `${uploadPct}%` }} />
            </div>
            <p className="text-gray-500 text-sm">{uploadPct}%</p>
          </div>
        )}

        {/* Stage: processing */}
        {stage === 'processing' && (
          <div className="text-center space-y-4 py-8">
            <div className="w-12 h-12 border-4 border-red-600 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-gray-300">Processing your video…</p>
            <p className="text-gray-600 text-sm">This usually takes 1–2 minutes.</p>
          </div>
        )}

        {/* Stage: details */}
        {stage === 'details' && (
          <div className="space-y-5">
            {preview && (
              <div className="w-full aspect-[9/16] max-h-64 bg-gray-900 rounded-xl overflow-hidden">
                {file?.type.startsWith('video/')
                  ? <video src={preview} className="w-full h-full object-cover" muted playsInline />
                  : <img   src={preview} className="w-full h-full object-cover" alt="" />
                }
              </div>
            )}

            <div>
              <label className="text-gray-400 text-sm block mb-1.5">Caption</label>
              <textarea
                value={caption}
                onChange={e => setCaption(e.target.value)}
                maxLength={2200}
                rows={3}
                placeholder="Write a caption…"
                className="w-full bg-gray-900 border border-gray-700 text-white rounded-xl px-4 py-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>

            <div>
              <label className="text-gray-400 text-sm block mb-1.5">Visibility</label>
              <select
                value={visibility}
                onChange={e => setVisibility(e.target.value as typeof visibility)}
                className="w-full bg-gray-900 border border-gray-700 text-white rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
              >
                <option value="public">Public</option>
                <option value="subscribers">Subscribers only</option>
                <option value="ppv">Pay per view (PPV)</option>
              </select>
            </div>

            {visibility === 'ppv' && (
              <div>
                <label className="text-gray-400 text-sm block mb-1.5">PPV price (USD)</label>
                <input
                  type="number"
                  value={price}
                  onChange={e => setPrice(e.target.value)}
                  min="0.5"
                  step="0.5"
                  placeholder="e.g. 4.99"
                  className="w-full bg-gray-900 border border-gray-700 text-white rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>
            )}

            {error && <p className="text-red-400 text-sm">{error}</p>}

            <button
              onClick={handlePublish}
              disabled={isSubmitting}
              className="w-full bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-semibold rounded-xl py-3 text-sm transition-colors"
            >
              {isSubmitting ? 'Publishing…' : 'Publish post'}
            </button>
          </div>
        )}

        {/* Stage: done */}
        {stage === 'done' && (
          <div className="text-center py-16 space-y-3">
            <div className="text-5xl">✅</div>
            <p className="text-white font-semibold text-lg">Post published!</p>
            <p className="text-gray-500 text-sm">Redirecting to feed…</p>
          </div>
        )}

        {error && stage === 'select' && (
          <p className="text-red-400 text-sm text-center">{error}</p>
        )}
      </div>
    </div>
  )
}
