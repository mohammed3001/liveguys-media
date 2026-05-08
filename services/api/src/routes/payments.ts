import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { resolveGateway, getAllAdapters } from '../payments/gateway-router'
import { createTransaction, transitionTransaction } from '../payments/transaction.service'
import { debitWallet, getWallet } from '../payments/wallet.service'
import { OperationType, Currency } from '@liveguys/payment-types'
import { authMiddleware } from '../middleware/auth'
import { requireEligibility, requireMinCredits, requireGatewaySupports } from '../middleware/guards'
import { rateLimit } from '../lib/rate-limit'
import { supabase } from '../lib/supabase'

export const paymentsRouter = new Hono()

// ─── Public: no auth required ─────────────────────────────────────────────────

paymentsRouter.get('/packages', async (c) => {
  const { data, error } = await supabase
    .from('credit_packages')
    .select('id, name, credits, price_usd, bonus_pct, is_featured, sort_order')
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
  if (error) return c.json({ data: [] })
  return c.json({ data: data ?? [] })
})

// All remaining payment routes require auth
paymentsRouter.use('*', authMiddleware)

// Tight rate limits on financial endpoints to prevent abuse
const paymentInitiateLimit = rateLimit({ limit: 10,  windowMs: 60_000,   keyPrefix: 'rl:payment_initiate' })
const giftLimit            = rateLimit({ limit: 30,  windowMs: 60_000,   keyPrefix: 'rl:gift' })

// ─── Initiate Payment ─────────────────────────────────────────────────────────

const initiateSchema = z.object({
  operationType: z.nativeEnum(OperationType),
  amount:        z.number().positive(),
  currency:      z.nativeEnum(Currency),
  creatorId:     z.string().uuid().optional(),
  postId:        z.string().uuid().optional(),
  redirectUrl:   z.string().url(),
  metadata:      z.record(z.unknown()).default({}),
})

paymentsRouter.post(
  '/initiate',
  paymentInitiateLimit,
  requireEligibility('top_up'),
  requireGatewaySupports('topup'),
  zValidator('json', initiateSchema),
  async (c) => {
    const body    = c.req.valid('json')
    const userId  = c.get('userId')
    const country = c.get('userCountry')

    const gateway = await resolveGateway({
      country,
      operationType: body.operationType,
      currency:      body.currency,
      userType:      'viewer',
      contentType:   'general',
      amount:        body.amount,
    })

    const transactionId = await createTransaction({
      userId,
      creatorId:     body.creatorId,
      gatewayCode:   gateway.code,
      operationType: body.operationType,
      amount:        body.amount,
      currency:      body.currency,
      metadata:      body.metadata,
    })

    try {
      await transitionTransaction({ transactionId, newStatus: 'processing' })

      // Append transactionId to the redirectUrl so the success page can verify the payment
      const sep = body.redirectUrl.includes('?') ? '&' : '?'
      const successRedirectUrl = `${body.redirectUrl}${sep}transactionId=${transactionId}`

      const result = await gateway.initiate({
        ...body,
        redirectUrl: successRedirectUrl,
        userId,
        metadata: { ...body.metadata, transactionId },
      })

      if (!result.success) {
        await transitionTransaction({
          transactionId,
          newStatus:    'failed',
          errorMessage: result.error,
        })
        return c.json({ error: { code: 'GATEWAY_ERROR', message: result.error } }, 400)
      }

      await supabase
        .from('payment_transactions')
        .update({ gateway_ref: result.gatewayRef })
        .eq('id', transactionId)

      return c.json({ data: { transactionId, ...result } }, 201)
    } catch (err) {
      await transitionTransaction({
        transactionId,
        newStatus:    'failed',
        errorMessage: err instanceof Error ? err.message : 'Unknown error',
      })
      throw err
    }
  }
)

// ─── Gift (debit credits from viewer, credit creator) ────────────────────────

const giftSchema = z.object({
  giftId:    z.string().uuid(),
  creatorId: z.string().uuid(),
  sessionId: z.string().uuid().optional(),
  quantity:  z.number().int().positive().default(1),
})

paymentsRouter.post(
  '/gift',
  giftLimit,
  requireEligibility('send_gift'),
  zValidator('json', giftSchema),
  async (c) => {
    const { giftId, creatorId, sessionId, quantity } = c.req.valid('json')
    const userId = c.get('userId')

    const { data: gift } = await supabase
      .from('gifts_catalog')
      .select('credit_cost, is_active')
      .eq('id', giftId)
      .single()

    if (!gift?.is_active) {
      return c.json({ error: { code: 'GIFT_UNAVAILABLE', message: 'Gift not available' } }, 422)
    }

    const totalCost = gift.credit_cost * quantity

    // Check balance inline before debit attempt
    const wallet = await getWallet(userId)
    if ((wallet?.balance_credits ?? 0) < totalCost) {
      return c.json({
        error: {
          code:    'INSUFFICIENT_BALANCE',
          message: `${totalCost} credits required`,
          details: [{ current: wallet?.balance_credits ?? 0, required: totalCost }],
        },
      }, 422)
    }

    // Fetch surge multiplier from config
    const { data: cfg } = await supabase
      .from('app_config')
      .select('value')
      .eq('key', 'platform.gift_multiplier')
      .single()
    const multiplier = Number((cfg?.value as string) ?? '1.0')

    const debit = await debitWallet(userId, totalCost, 'credits', `gift:${giftId}`, userId)
    if (!debit.success) {
      return c.json({ error: { code: 'DEBIT_FAILED', message: debit.error } }, 422)
    }

    await supabase.from('gift_transactions').insert({
      from_user:    userId,
      to_creator:   creatorId,
      session_id:   sessionId,
      gift_id:      giftId,
      quantity,
      credit_total: totalCost,
      multiplier,
    })

    return c.json({
      data: { success: true, creditsSpent: totalCost, multiplier, remainingBalance: debit.newBalance },
    })
  }
)

// ─── Wallet balance ───────────────────────────────────────────────────────────

paymentsRouter.get('/wallet', async (c) => {
  const userId = c.get('userId')
  const wallet = await getWallet(userId)
  return c.json({ data: wallet ?? { balance_credits: 0, balance_payable_usd: 0, locked_balance: 0 } })
})

// ─── Single transaction lookup ────────────────────────────────────────────────

paymentsRouter.get('/transactions/:id', async (c) => {
  const userId = c.get('userId')
  const txId   = c.req.param('id')

  const { data, error } = await supabase
    .from('payment_transactions')
    .select('id, operation_type, amount, currency, status, gateway_code, gateway_ref, metadata, created_at, reconciled_at')
    .eq('id', txId)
    .eq('user_id', userId)
    .single()

  if (error || !data) {
    return c.json({ error: { code: 'NOT_FOUND', message: 'Transaction not found' } }, 404)
  }
  return c.json({ data })
})

// ─── Transaction history ──────────────────────────────────────────────────────

paymentsRouter.get('/transactions', async (c) => {
  const userId = c.get('userId')
  const cursor = c.req.query('cursor') ?? undefined
  const limit  = Math.min(Number(c.req.query('limit') ?? 20), 100)

  let query = supabase
    .from('payment_transactions')
    .select('id, operation_type, amount, currency, status, gateway_code, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (cursor) query = (query as typeof query).lt('created_at', cursor)

  const { data, error } = await query.limit(limit)
  if (error) return c.json({ error: { code: 'TRANSACTIONS_FAILED', message: error.message } }, 500)

  return c.json({
    data: {
      items:      data ?? [],
      nextCursor: data && data.length === limit ? data[data.length - 1].created_at : null,
    },
  })
})

// ─── Gateway health (admin / internal) ───────────────────────────────────────

paymentsRouter.get('/gateways/health', async (c) => {
  const results = await Promise.allSettled(
    getAllAdapters().map(async (a) => ({
      code:    a.code,
      type:    a.type,
      healthy: await a.healthCheck(),
    }))
  )
  const health = results.map(r => r.status === 'fulfilled' ? r.value : { code: 'unknown', healthy: false })
  return c.json({ data: health })
})
