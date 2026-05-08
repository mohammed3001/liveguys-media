import { createMiddleware } from 'hono/factory'
import { checkEligibility, Operation } from '../lib/eligibility.service'
import { getWallet } from '../payments/wallet.service'
import { supabase } from '../lib/supabase'

// Checks eligibility for an operation using the declarative rule table.
// Returns 403 with a machine-readable error code on deny.
export function requireEligibility(operation: Operation) {
  return createMiddleware(async (c, next) => {
    const userId = c.get('userId')

    if (!userId) {
      return c.json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }, 401)
    }

    const result = await checkEligibility(userId, operation)

    if (!result.allowed) {
      return c.json(
        { error: { code: result.code ?? 'INELIGIBLE', message: result.reason } },
        403
      )
    }

    await next()
  })
}

// Enforces minimum credit balance.
// Use before gift / PPV / subscribe endpoints.
export function requireMinCredits(minCredits: number) {
  return createMiddleware(async (c, next) => {
    const userId = c.get('userId')
    const wallet = await getWallet(userId)
    const balance = wallet?.balance_credits ?? 0

    if (balance < minCredits) {
      return c.json(
        {
          error: {
            code: 'INSUFFICIENT_BALANCE',
            message: `At least ${minCredits} credits required`,
            details: [{ current: balance, required: minCredits }],
          },
        },
        422
      )
    }

    await next()
  })
}

// Validates that a given gateway code is active and supports the requested operation.
// Reads the gatewayCode from the JSON body.
export function requireGatewaySupports(operation: string) {
  return createMiddleware(async (c, next) => {
    // peek at the body without consuming it for downstream handlers
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
    const code = body?.gatewayCode as string | undefined

    if (!code) {
      await next()
      return
    }

    const { data: gw } = await supabase
      .from('payment_gateways')
      .select('is_active, supported_operations, name')
      .eq('code', code)
      .single()

    if (!gw) {
      return c.json({ error: { code: 'GATEWAY_NOT_FOUND', message: `Gateway '${code}' not found` } }, 422)
    }

    if (!gw.is_active) {
      return c.json({ error: { code: 'GATEWAY_INACTIVE', message: `${gw.name} is currently inactive` } }, 422)
    }

    const ops = gw.supported_operations as string[]
    if (!ops.includes(operation)) {
      return c.json(
        {
          error: {
            code: 'OPERATION_UNSUPPORTED',
            message: `${gw.name} does not support '${operation}'`,
          },
        },
        422
      )
    }

    await next()
  })
}

// Requires admin role.
export const requireAdmin = createMiddleware(async (c, next) => {
  const role = c.get('userRole')
  if (role !== 'admin') {
    return c.json({ error: { code: 'FORBIDDEN', message: 'Admin access required' } }, 403)
  }
  await next()
})

// Requires one of the specified roles.
export function requireRole(roles: string[]) {
  return createMiddleware(async (c, next) => {
    const role = c.get('userRole') as string | undefined
    if (!role || !roles.includes(role)) {
      return c.json(
        { error: { code: 'FORBIDDEN', message: `Requires role: ${roles.join(' or ')}` } },
        403
      )
    }
    await next()
  })
}
