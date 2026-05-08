import { createClient } from '@/lib/supabase/server'
import { redirect }     from 'next/navigation'
import { ModerationActions } from './moderation-actions'

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4800'

interface MediaItem {
  id:                string
  user_id:           string
  mime_type:         string | null
  thumbnail_url:     string | null
  original_key:      string
  moderation_status: string
  moderation_flags:  Record<string, unknown>
  created_at:        string
  profiles: { display_name: string; username: string } | null
}

async function getQueue(token: string, status: string): Promise<{ items: MediaItem[]; total: number }> {
  try {
    const res  = await fetch(`${API}/api/admin/media?status=${status}&limit=50`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
    if (!res.ok) return { items: [], total: 0 }
    const json = await res.json() as { data?: { items: MediaItem[]; total: number } }
    return json.data ?? { items: [], total: 0 }
  } catch {
    return { items: [], total: 0 }
  }
}

export default async function MediaModerationPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') redirect('/')

  const { data: { session } } = await supabase.auth.getSession()
  const params = await searchParams
  const status  = params.status ?? 'manual_review'

  const { items, total } = await getQueue(session!.access_token, status)

  const tabs = [
    { key: 'manual_review', label: 'Manual Review' },
    { key: 'pending',       label: 'Pending' },
    { key: 'approved',      label: 'Approved' },
    { key: 'rejected',      label: 'Rejected' },
  ]

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Media Moderation</h1>
        <p className="text-gray-400 text-sm mt-1">Review and approve content before it goes live</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-2">
        {tabs.map(tab => (
          <a
            key={tab.key}
            href={`/media?status=${tab.key}`}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              status === tab.key
                ? 'bg-red-600 text-white'
                : 'bg-gray-800 text-gray-400 hover:text-white'
            }`}
          >
            {tab.label}
          </a>
        ))}
      </div>

      <p className="text-gray-500 text-sm">{total} item{total !== 1 ? 's' : ''}</p>

      {items.length === 0 ? (
        <div className="text-center py-24 text-gray-600">
          <p className="text-lg">Queue is empty</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {items.map(item => (
            <div key={item.id} className="glass rounded-2xl overflow-hidden">
              {/* Thumbnail */}
              <div className="aspect-video bg-gray-800 relative">
                {item.thumbnail_url ? (
                  <img src={item.thumbnail_url} alt="" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-600">
                    {item.mime_type?.startsWith('video/') ? '🎥' : '🖼️'}
                  </div>
                )}
                <div className="absolute top-2 right-2">
                  <span className={`text-xs px-2 py-1 rounded-full font-medium ${
                    item.moderation_status === 'approved'      ? 'bg-green-900 text-green-300' :
                    item.moderation_status === 'rejected'      ? 'bg-red-900 text-red-300' :
                    item.moderation_status === 'manual_review' ? 'bg-orange-900 text-orange-300' :
                    'bg-gray-700 text-gray-300'
                  }`}>
                    {item.moderation_status}
                  </span>
                </div>
              </div>

              {/* Info */}
              <div className="p-4 space-y-3">
                <div>
                  <p className="text-white text-sm font-medium">{item.profiles?.display_name ?? 'Unknown'}</p>
                  <p className="text-gray-500 text-xs">@{item.profiles?.username ?? '?'}</p>
                </div>
                <div className="text-gray-600 text-xs">
                  <p>{item.mime_type ?? 'unknown type'}</p>
                  <p>{new Date(item.created_at).toLocaleDateString()}</p>
                </div>

                {/* Moderation actions */}
                {['pending', 'manual_review'].includes(item.moderation_status) && (
                  <ModerationActions assetId={item.id} />
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
