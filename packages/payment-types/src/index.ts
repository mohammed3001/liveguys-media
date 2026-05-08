// ─── Enums ────────────────────────────────────────────────────────────────────

export enum GatewayCode {
  APS = 'aps',
  SWITCH = 'switch',
  AMWAL = 'amwal',
  AREEBA = 'areeba',
  YB_SERVICE = 'yb_service',
  TABADUL = 'tabadul',
  AL_QASEH = 'al_qaseh',
  COINBASE = 'coinbase',
  CRYPTOMUS = 'cryptomus',
  HELEKET = 'heleket',
}

export enum GatewayType {
  LOCAL_IRAQI = 'local_iraqi',
  CRYPTO = 'crypto',
  INTERNATIONAL = 'international',
}

export enum OperationType {
  TOPUP = 'topup',
  SUBSCRIPTION = 'subscription',
  PPV = 'ppv',
  TIP = 'tip',
  PAYOUT = 'payout',
  PAYMENT_LINK = 'payment_link',
}

export enum TransactionStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  COMPLETED = 'completed',
  FAILED = 'failed',
  REFUNDED = 'refunded',
  DISPUTED = 'disputed',
}

export enum Currency {
  IQD = 'IQD',
  USD = 'USD',
  USDT = 'USDT',
  USDC = 'USDC',
  BTC = 'BTC',
  ETH = 'ETH',
  TRX = 'TRX',
}

// ─── Request / Response DTOs ─────────────────────────────────────────────────

export interface PaymentRequest {
  operationType: OperationType
  amount: number
  currency: Currency
  userId: string
  creatorId?: string
  subscriptionId?: string
  postId?: string
  redirectUrl: string
  webhookUrl?: string
  metadata: Record<string, unknown>
}

export interface PaymentResult {
  success: boolean
  gatewayRef: string
  redirectUrl?: string
  paymentLink?: string
  qrCode?: string
  expiresAt?: Date
  error?: string
}

export interface PayoutRequest {
  creatorId: string
  amount: number
  currency: Currency
  accountRef: string
  metadata?: Record<string, unknown>
}

export interface PayoutResult {
  success: boolean
  gatewayRef: string
  estimatedArrival?: Date
  error?: string
}

export interface WebhookEvent {
  gatewayCode: GatewayCode
  transactionId: string
  gatewayRef: string
  status: TransactionStatus
  amount: number
  currency: Currency
  paidAt?: Date
  raw: unknown
}

export interface RefundResult {
  success: boolean
  refundRef: string
  error?: string
}

// ─── Routing ──────────────────────────────────────────────────────────────────

export interface RoutingContext {
  country: string
  operationType: OperationType
  currency: Currency
  userType: 'viewer' | 'creator'
  contentType: 'general' | 'sensitive'
  amount: number
}

export interface RoutingRule {
  id: string
  priority: number
  name: string
  isActive: boolean
  conditions: Partial<RoutingContext> & {
    amountMin?: number
    amountMax?: number
    countries?: string[]
    currencies?: Currency[]
    operations?: OperationType[]
  }
  gatewayCode: GatewayCode
  fallbackGatewayCodes: GatewayCode[]
}

// ─── Gateway Interface ────────────────────────────────────────────────────────

export interface IPaymentGateway {
  readonly code: GatewayCode
  readonly type: GatewayType
  readonly supportedCurrencies: Currency[]
  readonly supportedOperations: OperationType[]
  readonly supportedCountries: string[]

  initiate(request: PaymentRequest): Promise<PaymentResult>
  verify(payload: unknown, signature: string): Promise<WebhookEvent>
  refund(gatewayRef: string, amount: number): Promise<RefundResult>
  payout?(request: PayoutRequest): Promise<PayoutResult>
  healthCheck(): Promise<boolean>
}

// ─── Gateway Config (stored in DB, managed by admin) ─────────────────────────

export interface GatewayConfig {
  code: GatewayCode
  name: string
  type: GatewayType
  isActive: boolean
  priority: number
  supportedCountries: string[]
  supportedCurrencies: Currency[]
  supportedOperations: OperationType[]
  fees: {
    percentage: number
    fixed: number
    currency: Currency
    min: number
    max: number
  }
  webhookUrl: string
  docsUrl: string
  logoUrl: string
}
