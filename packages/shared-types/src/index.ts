// ─── User / Auth ─────────────────────────────────────────────────────────────

export type UserRole = 'viewer' | 'creator' | 'admin'

export type KycStatus = 'none' | 'pending' | 'processing' | 'manual_review' | 'approved' | 'rejected' | 'expired'

export interface User {
  id: string
  email: string
  phone?: string
  role: UserRole
  countryCode: string
  dateOfBirth?: string
  kycStatus: KycStatus
  isActive: boolean
  createdAt: string
}

export interface Profile {
  userId: string
  displayName: string
  username: string
  bio?: string
  avatarUrl?: string
  coverUrl?: string
  isCreator: boolean
  isVerified: boolean
  tier: string
  followerCount: number
  followingCount: number
}

// ─── Content ──────────────────────────────────────────────────────────────────

export type PostVisibility = 'public' | 'subscribers' | 'ppv'
export type PostType = 'video' | 'image' | 'text'
export type ModerationStatus = 'pending' | 'approved' | 'rejected' | 'manual_review'

export interface Post {
  id: string
  creatorId: string
  type: PostType
  visibility: PostVisibility
  price?: number
  hlsUrl?: string
  thumbnailUrl?: string
  moderationStatus: ModerationStatus
  createdAt: string
}

// ─── Streaming ────────────────────────────────────────────────────────────────

export type StreamStatus = 'scheduled' | 'live' | 'ended'

export interface LiveSession {
  id: string
  creatorId: string
  status: StreamStatus
  isPrivate: boolean
  giftThreshold: number
  giftsReceived: number
  viewerCount: number
  livekitRoomId: string
  startedAt?: string
  endedAt?: string
}

// ─── API Response envelope ───────────────────────────────────────────────────

export interface ApiResponse<T> {
  data: T | null
  error: ApiError | null
  meta?: Record<string, unknown>
}

export interface ApiError {
  code: string
  message: string
  details?: unknown[]
}

export interface PaginatedResponse<T> {
  data: T[]
  meta: {
    cursor?: string
    hasMore: boolean
    total?: number
  }
  error: null
}
