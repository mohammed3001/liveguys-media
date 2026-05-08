import { createHmac, timingSafeEqual } from 'node:crypto'
import { BasePaymentAdapter } from './base.adapter'
import {
  GatewayCode, GatewayType, OperationType, Currency,
  TransactionStatus, type PaymentRequest, type PaymentResult,
  type WebhookEvent, type RefundResult,
} from '@liveguys/payment-types'

export class CoinbaseAdapter extends BasePaymentAdapter {
  readonly code = GatewayCode.COINBASE
  readonly type = GatewayType.CRYPTO
  readonly supportedCurrencies = [Currency.USDC, Currency.USDT, Currency.BTC, Currency.ETH]
  readonly supportedOperations = [OperationType.TOPUP, OperationType.SUBSCRIPTION, OperationType.PPV]
  readonly supportedCountries: string[] = []

  isConfigured(): boolean {
    return Boolean(process.env.COINBASE_COMMERCE_API_KEY && process.env.COINBASE_COMMERCE_WEBHOOK_SECRET)
  }

  async initiate(request: PaymentRequest): Promise<PaymentResult> {
    if (!this.isConfigured()) this.notConfigured('initiate')

    const response = await fetch('https://api.commerce.coinbase.com/charges', {
      method: 'POST',
      headers: {
        'Content-Type':  'application/json',
        'X-CC-Api-Key':  process.env.COINBASE_COMMERCE_API_KEY!,
        'X-CC-Version':  '2018-03-22',
      },
      body: JSON.stringify({
        name:          'liveguys top-up',
        description:   `liveguys ${request.operationType}`,
        pricing_type:  'fixed_price',
        local_price:   { amount: String(request.amount), currency: request.currency },
        redirect_url:  request.redirectUrl,
        metadata:      { userId: request.userId, ...request.metadata },
      }),
    })

    if (!response.ok) {
      const err = await response.json() as { error?: { message: string } }
      return { success: false, gatewayRef: '', error: err.error?.message ?? 'Coinbase error' }
    }

    const data = await response.json() as { data: { id: string; hosted_url: string; expires_at: string } }
    return {
      success:     true,
      gatewayRef:  data.data.id,
      redirectUrl: data.data.hosted_url,
      expiresAt:   new Date(data.data.expires_at),
    }
  }

  async verify(payload: unknown, signature: string): Promise<WebhookEvent> {
    const secret = process.env.COINBASE_COMMERCE_WEBHOOK_SECRET
    if (!secret) {
      throw Object.assign(new Error('COINBASE_COMMERCE_WEBHOOK_SECRET is not configured'), { status: 500 })
    }

    // The webhook route passes the raw request body as a string for Coinbase.
    const rawBody = typeof payload === 'string' ? payload : JSON.stringify(payload)

    const expected = createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex')

    let valid = false
    try {
      // timingSafeEqual prevents timing attacks; both buffers must be same length
      valid = timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signature.toLowerCase(), 'hex'))
    } catch {
      valid = false
    }

    if (!valid) {
      throw Object.assign(new Error('Invalid Coinbase webhook signature'), { status: 401 })
    }

    const body = JSON.parse(rawBody) as {
      event?: {
        type: string
        data?: {
          id: string
          metadata?: Record<string, string>
          pricing?: { local: { amount: string; currency: string } }
        }
      }
    }

    const event  = body.event
    const charge = event?.data

    const statusMap: Record<string, TransactionStatus> = {
      'charge:confirmed': TransactionStatus.COMPLETED,
      'charge:failed':    TransactionStatus.FAILED,
      'charge:pending':   TransactionStatus.PROCESSING,
    }

    return {
      gatewayCode:   this.code,
      transactionId: charge?.metadata?.['transactionId'] ?? '',
      gatewayRef:    charge?.id ?? '',
      status:        statusMap[event?.type ?? ''] ?? TransactionStatus.PENDING,
      amount:        Number(charge?.pricing?.local?.amount ?? 0),
      currency:      (charge?.pricing?.local?.currency as Currency) ?? Currency.USD,
      raw:           body,
    }
  }

  async refund(_gatewayRef: string, _amount: number): Promise<RefundResult> {
    return { success: false, refundRef: '', error: 'Crypto payments cannot be refunded programmatically' }
  }

  async healthCheck(): Promise<boolean> {
    if (!this.isConfigured()) return false
    try {
      const res = await fetch('https://api.commerce.coinbase.com/charges?limit=1', {
        headers: { 'X-CC-Api-Key': process.env.COINBASE_COMMERCE_API_KEY! },
      })
      return res.ok
    } catch {
      return false
    }
  }
}
