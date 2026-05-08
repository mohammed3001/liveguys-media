import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createHmac } from 'node:crypto'

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const { chainSingle, mockFrom } = vi.hoisted(() => ({
  chainSingle: vi.fn(),
  mockFrom:    vi.fn(),
}))

const chain = {
  select:  vi.fn().mockReturnThis(),
  eq:      vi.fn().mockReturnThis(),
  update:  vi.fn().mockReturnThis(),
  insert:  vi.fn().mockReturnThis(),
  single:  chainSingle,
  maybeSingle: vi.fn(),
}

vi.mock('../lib/supabase', () => ({
  supabase: { from: mockFrom },
}))

vi.mock('../lib/audit.service', () => ({
  audit: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../payments/payment-orchestrator', () => ({
  processWebhookEvent: vi.fn().mockResolvedValue(undefined),
}))

import { CoinbaseAdapter } from '../payments/adapters/coinbase.adapter'
import { TransactionStatus, Currency } from '@liveguys/payment-types'

const WEBHOOK_SECRET = 'test-secret-for-coinbase'

function makeSignature(body: string, secret: string): string {
  return createHmac('sha256', secret).update(body, 'utf8').digest('hex')
}

describe('CoinbaseAdapter.verify', () => {
  let adapter: CoinbaseAdapter

  beforeEach(() => {
    vi.resetAllMocks()
    mockFrom.mockReturnValue(chain)
    process.env.COINBASE_COMMERCE_WEBHOOK_SECRET = WEBHOOK_SECRET
    process.env.COINBASE_COMMERCE_API_KEY        = 'test-api-key'
    adapter = new CoinbaseAdapter()
  })

  it('accepts a valid HMAC-SHA256 signed payload', async () => {
    const event = {
      event: {
        type: 'charge:confirmed',
        data: {
          id: 'charge-123',
          metadata: { transactionId: 'txn-abc', userId: 'user-1' },
          pricing: { local: { amount: '50.00', currency: 'USD' } },
        },
      },
    }
    const rawBody  = JSON.stringify(event)
    const sig      = makeSignature(rawBody, WEBHOOK_SECRET)

    const result = await adapter.verify(rawBody, sig)

    expect(result.gatewayRef).toBe('charge-123')
    expect(result.status).toBe(TransactionStatus.COMPLETED)
    expect(result.amount).toBe(50)
    expect(result.currency).toBe(Currency.USD)
  })

  it('maps charge:failed to FAILED status', async () => {
    const event = {
      event: {
        type: 'charge:failed',
        data: { id: 'charge-456', metadata: { transactionId: 'txn-def' }, pricing: { local: { amount: '20', currency: 'USDC' } } },
      },
    }
    const rawBody = JSON.stringify(event)
    const sig     = makeSignature(rawBody, WEBHOOK_SECRET)

    const result = await adapter.verify(rawBody, sig)
    expect(result.status).toBe(TransactionStatus.FAILED)
  })

  it('maps charge:pending to PROCESSING status', async () => {
    const event = {
      event: {
        type: 'charge:pending',
        data: { id: 'charge-789', metadata: {}, pricing: { local: { amount: '10', currency: 'BTC' } } },
      },
    }
    const rawBody = JSON.stringify(event)
    const sig     = makeSignature(rawBody, WEBHOOK_SECRET)

    const result = await adapter.verify(rawBody, sig)
    expect(result.status).toBe(TransactionStatus.PROCESSING)
  })

  it('rejects an invalid signature', async () => {
    const rawBody = JSON.stringify({ event: { type: 'charge:confirmed', data: {} } })

    await expect(adapter.verify(rawBody, 'invalid-signature')).rejects.toThrow('Invalid Coinbase webhook signature')
  })

  it('rejects a tampered payload', async () => {
    const original  = JSON.stringify({ event: { type: 'charge:confirmed', data: { id: 'x' } } })
    const tampered  = JSON.stringify({ event: { type: 'charge:confirmed', data: { id: 'y' } } })
    const sig       = makeSignature(original, WEBHOOK_SECRET)

    await expect(adapter.verify(tampered, sig)).rejects.toThrow('Invalid Coinbase webhook signature')
  })

  it('throws 401 status on signature failure', async () => {
    const rawBody = '{"event":{}}'
    const err = await adapter.verify(rawBody, 'wrong').catch(e => e)
    expect((err as { status?: number }).status).toBe(401)
  })

  it('throws 500 when COINBASE_COMMERCE_WEBHOOK_SECRET is not set', async () => {
    delete process.env.COINBASE_COMMERCE_WEBHOOK_SECRET
    const err = await adapter.verify('{}', 'sig').catch(e => e)
    expect((err as { status?: number }).status).toBe(500)
  })
})
