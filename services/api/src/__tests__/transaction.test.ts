import { describe, it, expect, vi, beforeEach } from 'vitest'

// State machine logic extracted for pure unit testing (no DB calls needed)

type TxStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'refunded' | 'disputed'

const TRANSITIONS: Record<TxStatus, TxStatus[]> = {
  pending:    ['processing', 'failed'],
  processing: ['completed', 'failed'],
  completed:  ['refunded', 'disputed'],
  failed:     ['processing'],
  refunded:   [],
  disputed:   ['refunded', 'completed'],
}

function canTransition(from: TxStatus, to: TxStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false
}

describe('Transaction State Machine', () => {

  // ─── Happy path ────────────────────────────────────────────────────────────

  it('pending → processing', () => expect(canTransition('pending', 'processing')).toBe(true))
  it('processing → completed', () => expect(canTransition('processing', 'completed')).toBe(true))
  it('processing → failed', () => expect(canTransition('processing', 'failed')).toBe(true))
  it('pending → failed (immediate reject)', () => expect(canTransition('pending', 'failed')).toBe(true))
  it('failed → processing (retry)', () => expect(canTransition('failed', 'processing')).toBe(true))
  it('completed → refunded', () => expect(canTransition('completed', 'refunded')).toBe(true))
  it('completed → disputed', () => expect(canTransition('completed', 'disputed')).toBe(true))
  it('disputed → refunded', () => expect(canTransition('disputed', 'refunded')).toBe(true))
  it('disputed → completed (resolved)', () => expect(canTransition('disputed', 'completed')).toBe(true))

  // ─── Illegal transitions ───────────────────────────────────────────────────

  it('refunded → anything is blocked (terminal state)', () => {
    const targets: TxStatus[] = ['pending', 'processing', 'completed', 'failed', 'disputed', 'refunded']
    targets.forEach(t => expect(canTransition('refunded', t)).toBe(false))
  })

  it('pending → completed (skipping processing) is blocked', () =>
    expect(canTransition('pending', 'completed')).toBe(false))

  it('pending → refunded is blocked', () =>
    expect(canTransition('pending', 'refunded')).toBe(false))

  it('completed → pending is blocked', () =>
    expect(canTransition('completed', 'pending')).toBe(false))

  it('failed → completed (skipping processing) is blocked', () =>
    expect(canTransition('failed', 'completed')).toBe(false))

  it('failed → refunded is blocked', () =>
    expect(canTransition('failed', 'refunded')).toBe(false))

  // ─── KYC State Machine ─────────────────────────────────────────────────────

  type KycStatus = 'none' | 'pending' | 'processing' | 'approved' | 'rejected' | 'expired' | 'manual_review'

  const KYC_TRANSITIONS: Record<KycStatus, KycStatus[]> = {
    none:          ['pending'],
    pending:       ['processing', 'expired'],
    processing:    ['approved', 'rejected', 'manual_review'],
    manual_review: ['approved', 'rejected'],
    approved:      ['expired'],
    rejected:      ['pending'],
    expired:       ['pending'],
  }

  function canKycTransition(from: KycStatus, to: KycStatus): boolean {
    return KYC_TRANSITIONS[from]?.includes(to) ?? false
  }

  it('KYC: none → pending (submission)', () => expect(canKycTransition('none', 'pending')).toBe(true))
  it('KYC: processing → approved', () => expect(canKycTransition('processing', 'approved')).toBe(true))
  it('KYC: processing → manual_review', () => expect(canKycTransition('processing', 'manual_review')).toBe(true))
  it('KYC: manual_review → approved', () => expect(canKycTransition('manual_review', 'approved')).toBe(true))
  it('KYC: rejected → pending (retry)', () => expect(canKycTransition('rejected', 'pending')).toBe(true))
  it('KYC: approved → expired (TTL)', () => expect(canKycTransition('approved', 'expired')).toBe(true))
  it('KYC: approved → pending is blocked', () => expect(canKycTransition('approved', 'pending')).toBe(false))
  it('KYC: approved → rejected is blocked', () => expect(canKycTransition('approved', 'rejected')).toBe(false))

  // ─── Operational State Derivation ─────────────────────────────────────────

  function computeOperationalState(
    isActive: boolean, isFrozen: boolean, kycStatus: KycStatus, role: string
  ): string {
    if (!isActive) return 'suspended'
    if (isFrozen)  return 'frozen'
    if (role === 'creator' && ['none', 'pending', 'processing', 'manual_review'].includes(kycStatus)) return 'pending_kyc'
    return 'active'
  }

  it('active creator with approved KYC → active', () =>
    expect(computeOperationalState(true, false, 'approved', 'creator')).toBe('active'))

  it('active creator with pending KYC → pending_kyc', () =>
    expect(computeOperationalState(true, false, 'pending', 'creator')).toBe('pending_kyc'))

  it('frozen creator → frozen (regardless of KYC)', () =>
    expect(computeOperationalState(true, true, 'approved', 'creator')).toBe('frozen'))

  it('inactive user → suspended', () =>
    expect(computeOperationalState(false, false, 'approved', 'creator')).toBe('suspended'))

  it('active viewer → active (KYC not required for viewers)', () =>
    expect(computeOperationalState(true, false, 'none', 'viewer')).toBe('active'))
})
