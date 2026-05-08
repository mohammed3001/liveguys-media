import { BasePaymentAdapter }   from './base.adapter'
import { assertHmacSha256 }    from '../../lib/webhook-verify'
import {
  GatewayCode, GatewayType, OperationType, Currency,
  TransactionStatus, type PaymentRequest, type PaymentResult,
  type WebhookEvent, type RefundResult,
} from '@liveguys/payment-types'

export class ApsAdapter extends BasePaymentAdapter {
  readonly code = GatewayCode.APS
  readonly type = GatewayType.LOCAL_IRAQI
  readonly supportedCurrencies = [Currency.IQD, Currency.USD]
  readonly supportedOperations = [OperationType.TOPUP, OperationType.SUBSCRIPTION, OperationType.PPV, OperationType.TIP]
  readonly supportedCountries = ['IQ']

  isConfigured(): boolean {
    return Boolean(process.env.APS_API_KEY && process.env.APS_MERCHANT_ID)
  }

  async initiate(_request: PaymentRequest): Promise<PaymentResult> {
    if (!this.isConfigured()) this.notConfigured('initiate')
    throw new Error('APS adapter: initiate not yet implemented — add APS SDK integration here')
  }

  async verify(payload: unknown, signature: string): Promise<WebhookEvent> {
    if (!this.isConfigured()) this.notConfigured('verify')

    // APS signs the webhook body with HMAC-SHA256 using APS_WEBHOOK_SECRET.
    // The raw body must be passed as a string from the webhook route.
    const rawBody = typeof payload === 'string' ? payload : JSON.stringify(payload)
    assertHmacSha256(rawBody, signature, process.env.APS_WEBHOOK_SECRET, 'APS')

    const body = (typeof payload === 'string' ? JSON.parse(payload) : payload) as Record<string, unknown>

    const statusMap: Record<string, TransactionStatus> = {
      '14':  TransactionStatus.COMPLETED,   // SUCCESS
      '02':  TransactionStatus.PROCESSING,  // ON_HOLD
      '12':  TransactionStatus.FAILED,      // FAILED
      '000': TransactionStatus.COMPLETED,
    }

    const responseCode = String(body['response_code'] ?? '')
    const status = statusMap[responseCode] ?? TransactionStatus.PENDING

    return {
      gatewayCode:   this.code,
      transactionId: String(body['merchant_reference'] ?? ''),
      gatewayRef:    String(body['fort_id'] ?? ''),
      status,
      amount:        Number(body['amount'] ?? 0),
      currency:      (String(body['currency'] ?? 'USD')) as Currency,
      raw:           body,
    }
  }

  async refund(_gatewayRef: string, _amount: number): Promise<RefundResult> {
    if (!this.isConfigured()) this.notConfigured('refund')
    throw new Error('APS adapter: refund not yet implemented')
  }

  async healthCheck(): Promise<boolean> {
    return this.isConfigured()
  }
}
