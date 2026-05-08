import { Hono }       from 'hono'
import { handleWebhook } from '../payments/webhook-orchestrator'
import { diditService }  from '../kyc/didit.service'
import { GatewayCode }   from '@liveguys/payment-types'

export const webhooksRouter = new Hono()

const VALID_GATEWAYS = new Set<string>(Object.values(GatewayCode))

// POST /webhooks/didit — receives Didit KYC status updates
// MUST be registered before /:gatewayCode so the literal path wins.
webhooksRouter.post('/didit', async (c) => {
  const rawBody   = await c.req.text()
  const signature = c.req.header('x-didit-signature') ?? ''

  if (!diditService.verifySignature(rawBody, signature)) {
    return c.json({ error: 'Invalid signature' }, 401)
  }

  const payload = JSON.parse(rawBody)

  try {
    await diditService.handleWebhook(payload)
    return c.json({ received: true })
  } catch (err) {
    console.error('[webhooks/didit]', err)
    return c.json({ received: false }, 500)
  }
})

// POST /webhooks/:gatewayCode — receives payment gateway callbacks
//
// All adapters receive the raw request body string so they can perform
// their own HMAC verification against the exact bytes that were signed.
// Parsing happens inside each adapter's verify() after signature check.
webhooksRouter.post('/:gatewayCode', async (c) => {
  const gatewayCode = c.req.param('gatewayCode')

  if (!VALID_GATEWAYS.has(gatewayCode)) {
    return c.json({ error: 'Unknown gateway' }, 404)
  }

  const rawBody = await c.req.text()

  // Collect all known signature header variants; each adapter picks what it needs.
  const signature =
    c.req.header('x-cc-webhook-signature')  ??  // Coinbase Commerce
    c.req.header('x-signature')             ??  // generic
    c.req.header('x-webhook-signature')     ??  // generic
    c.req.header('x-hub-signature-256')     ??  // GitHub-style (sha256=...)
    c.req.header('x-hmac-signature')        ??  // some Iraqi gateways
    ''

  try {
    await handleWebhook(gatewayCode, rawBody, signature)
    return c.json({ received: true })
  } catch (err) {
    const status  = (err as { status?: number }).status ?? 500
    const message = err instanceof Error ? err.message : 'Processing failed'
    console.error(`[webhooks/${gatewayCode}] status=${status}`, message)

    if (status === 401 || status === 403) {
      return c.json({ received: false, error: message }, status as 401 | 403)
    }
    if (status >= 500) {
      return c.json({ received: false, error: message }, 500)
    }
    return c.json({ received: false, error: message }, 200)
  }
})
