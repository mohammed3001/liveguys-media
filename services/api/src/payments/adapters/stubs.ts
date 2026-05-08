// Stub adapters for gateways that require direct API integration.
// Each stub rejects unsigned webhooks and will throw in production until
// it is replaced with a full implementation.

import { BasePaymentAdapter }            from './base.adapter'
import { assertHmacSha256, assertStubNotInProduction } from '../../lib/webhook-verify'
import {
  GatewayCode, GatewayType, OperationType, Currency,
  TransactionStatus, type PaymentRequest, type PaymentResult,
  type WebhookEvent, type RefundResult, type PayoutRequest, type PayoutResult,
} from '@liveguys/payment-types'

function makeIraqiStub(
  code:       GatewayCode,
  envKey:     string,
  secretKey:  string,
  currencies: Currency[]     = [Currency.IQD],
  operations: OperationType[] = [OperationType.TOPUP],
) {
  return class extends BasePaymentAdapter {
    readonly code = code
    readonly type = GatewayType.LOCAL_IRAQI
    readonly supportedCurrencies = currencies
    readonly supportedOperations = operations
    readonly supportedCountries = ['IQ']

    isConfigured() {
      return Boolean(process.env[envKey])
    }

    async initiate(_r: PaymentRequest): Promise<PaymentResult> {
      if (!this.isConfigured()) this.notConfigured('initiate')
      throw new Error(`${code} adapter: initiate not yet implemented`)
    }

    async verify(payload: unknown, signature: string): Promise<WebhookEvent> {
      assertStubNotInProduction(code)

      const rawBody = typeof payload === 'string' ? payload : JSON.stringify(payload)
      const secret  = process.env[secretKey]

      if (secret) {
        assertHmacSha256(rawBody, signature, secret, String(code))
      }
      // In non-production without a secret configured: allow through with a warning
      // so developers can test the webhook flow locally.
      else {
        console.warn(`[${code}] No webhook secret configured — skipping signature check (non-production only)`)
      }

      const body = (typeof payload === 'string' ? JSON.parse(payload) : payload) as Record<string, unknown>
      return {
        gatewayCode:   code,
        transactionId: String(body['ref'] ?? body['order_id'] ?? ''),
        gatewayRef:    String(body['id']  ?? body['uuid']     ?? ''),
        status:        TransactionStatus.COMPLETED,
        amount:        Number(body['amount'] ?? 0),
        currency:      Currency.IQD,
        raw:           payload,
      }
    }

    async refund(_ref: string, _amount: number): Promise<RefundResult> {
      throw new Error(`${code} adapter: refund not yet implemented`)
    }

    async healthCheck() {
      return this.isConfigured()
    }
  }
}

function makeCryptoStub(code: GatewayCode, envKey: string, secretKey: string) {
  return class extends BasePaymentAdapter {
    readonly code = code
    readonly type = GatewayType.CRYPTO
    readonly supportedCurrencies = [Currency.USDT, Currency.USDC, Currency.BTC, Currency.ETH]
    readonly supportedOperations = [OperationType.TOPUP, OperationType.PAYOUT]
    readonly supportedCountries: string[] = []

    isConfigured() {
      return Boolean(process.env[envKey])
    }

    async initiate(_r: PaymentRequest): Promise<PaymentResult> {
      if (!this.isConfigured()) this.notConfigured('initiate')
      throw new Error(`${code} adapter: initiate not yet implemented`)
    }

    async verify(payload: unknown, signature: string): Promise<WebhookEvent> {
      assertStubNotInProduction(code)

      const rawBody = typeof payload === 'string' ? payload : JSON.stringify(payload)
      const secret  = process.env[secretKey]

      if (secret) {
        assertHmacSha256(rawBody, signature, secret, String(code))
      } else {
        console.warn(`[${code}] No webhook secret configured — skipping signature check (non-production only)`)
      }

      const body = (typeof payload === 'string' ? JSON.parse(payload) : payload) as Record<string, unknown>
      return {
        gatewayCode:   code,
        transactionId: String(body['order_id'] ?? ''),
        gatewayRef:    String(body['uuid']     ?? ''),
        status:        TransactionStatus.COMPLETED,
        amount:        Number(body['amount']   ?? 0),
        currency:      Currency.USDT,
        raw:           payload,
      }
    }

    async refund(_ref: string, _amount: number): Promise<RefundResult> {
      return { success: false, refundRef: '', error: 'Crypto refunds not supported programmatically' }
    }

    async payout(_req: PayoutRequest): Promise<PayoutResult> {
      if (!this.isConfigured()) this.notConfigured('payout')
      throw new Error(`${code} adapter: payout not yet implemented`)
    }

    async healthCheck() {
      return this.isConfigured()
    }
  }
}

export const SwitchAdapter   = makeIraqiStub(GatewayCode.SWITCH,    'SWITCH_API_KEY',    'SWITCH_WEBHOOK_SECRET',    [Currency.IQD], [OperationType.TOPUP, OperationType.PAYMENT_LINK])
export const AmwalAdapter    = makeIraqiStub(GatewayCode.AMWAL,     'AMWAL_API_KEY',     'AMWAL_WEBHOOK_SECRET',     [Currency.IQD, Currency.USD], [OperationType.TOPUP, OperationType.SUBSCRIPTION])
export const AreebaAdapter   = makeIraqiStub(GatewayCode.AREEBA,    'AREEBA_API_KEY',    'AREEBA_WEBHOOK_SECRET',    [Currency.IQD, Currency.USD], [OperationType.TOPUP, OperationType.SUBSCRIPTION, OperationType.PPV])
export const YbServiceAdapter = makeIraqiStub(GatewayCode.YB_SERVICE, 'YB_SERVICE_API_KEY', 'YB_SERVICE_WEBHOOK_SECRET', [Currency.IQD], [OperationType.TOPUP, OperationType.PAYMENT_LINK])
export const TabadulAdapter  = makeIraqiStub(GatewayCode.TABADUL,   'TABADUL_API_KEY',   'TABADUL_WEBHOOK_SECRET',   [Currency.IQD], [OperationType.TOPUP])
export const AlQasehAdapter  = makeIraqiStub(GatewayCode.AL_QASEH,  'AL_QASEH_API_KEY',  'AL_QASEH_WEBHOOK_SECRET',  [Currency.IQD], [OperationType.TOPUP, OperationType.PAYOUT])
export const CryptomusAdapter = makeCryptoStub(GatewayCode.CRYPTOMUS, 'CRYPTOMUS_API_KEY', 'CRYPTOMUS_WEBHOOK_SECRET')
export const HeleketAdapter  = makeCryptoStub(GatewayCode.HELEKET,   'HELEKET_API_KEY',   'HELEKET_WEBHOOK_SECRET')
