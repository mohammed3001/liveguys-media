import type {
  IPaymentGateway,
  GatewayCode,
  GatewayType,
  OperationType,
  Currency,
  PaymentRequest,
  PaymentResult,
  PayoutRequest,
  PayoutResult,
  WebhookEvent,
  RefundResult,
} from '@liveguys/payment-types'

export abstract class BasePaymentAdapter implements IPaymentGateway {
  abstract readonly code: GatewayCode
  abstract readonly type: GatewayType
  abstract readonly supportedCurrencies: Currency[]
  abstract readonly supportedOperations: OperationType[]
  abstract readonly supportedCountries: string[]

  abstract initiate(request: PaymentRequest): Promise<PaymentResult>
  abstract verify(payload: unknown, signature: string): Promise<WebhookEvent>
  abstract refund(gatewayRef: string, amount: number): Promise<RefundResult>

  payout?(_request: PayoutRequest): Promise<PayoutResult> {
    return Promise.resolve({ success: false, gatewayRef: '', error: 'Payout not supported by this gateway' })
  }

  async healthCheck(): Promise<boolean> {
    return true
  }

  notConfigured(operation: string): never {
    throw new Error(`[${this.code}] ${operation}: gateway credentials not configured`)
  }

  isConfigured(): boolean {
    return false
  }
}
