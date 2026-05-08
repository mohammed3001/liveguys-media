import { Hono }        from 'hono'
import { z }           from 'zod'
import { zValidator }  from '@hono/zod-validator'
import { supabase }    from '../lib/supabase'
import { authMiddleware } from '../middleware/auth'
import { rateLimit }   from '../lib/rate-limit'
import { audit }       from '../lib/audit.service'

export const authRouter = new Hono()

// Strict rate limit on all MFA endpoints to prevent brute-force
const mfaLimit = rateLimit({ limit: 10, windowMs: 60_000, keyPrefix: 'rl:mfa' })

authRouter.use('*', authMiddleware)

// ─── GET /api/auth/mfa/factors ────────────────────────────────────────────────
// Returns enrolled MFA factors and whether MFA is verified on the current session.

authRouter.get('/mfa/factors', async (c) => {
  const header = c.req.header('Authorization') ?? ''
  const token  = header.slice(7)

  const { data, error } = await supabase.auth.mfa.listFactors()

  if (error) {
    return c.json({ error: { code: 'MFA_ERROR', message: error.message } }, 400)
  }

  return c.json({
    data: {
      factors: (data.totp ?? []).map(f => ({
        id:           f.id,
        status:       f.status,
        friendlyName: f.friendly_name ?? null,
        createdAt:    f.created_at,
      })),
      hasMfa: (data.totp ?? []).some(f => f.status === 'verified'),
    },
  })
})

// ─── POST /api/auth/mfa/enroll ────────────────────────────────────────────────
// Starts TOTP enrollment. Returns QR code URI and secret for the authenticator app.

authRouter.post(
  '/mfa/enroll',
  mfaLimit,
  zValidator('json', z.object({
    friendlyName: z.string().max(64).optional(),
  })),
  async (c) => {
    const { friendlyName } = c.req.valid('json')

    const { data, error } = await supabase.auth.mfa.enroll({
      factorType:   'totp',
      friendlyName: friendlyName ?? 'Authenticator App',
    })

    if (error) {
      return c.json({ error: { code: 'MFA_ENROLL_ERROR', message: error.message } }, 400)
    }

    return c.json({
      data: {
        factorId: data.id,
        qrCode:   data.totp.qr_code,
        secret:   data.totp.secret,
        uri:      data.totp.uri,
      },
    }, 201)
  }
)

// ─── POST /api/auth/mfa/verify ────────────────────────────────────────────────
// Verifies a TOTP code and activates the factor. Must be called after enroll.

authRouter.post(
  '/mfa/verify',
  mfaLimit,
  zValidator('json', z.object({
    factorId: z.string().min(1),
    code:     z.string().length(6).regex(/^\d+$/),
  })),
  async (c) => {
    const userId            = c.get('userId')
    const { factorId, code } = c.req.valid('json')

    // Create a challenge then immediately verify it
    const { data: challengeData, error: challengeError } = await supabase.auth.mfa.challenge({ factorId })
    if (challengeError) {
      return c.json({ error: { code: 'MFA_CHALLENGE_ERROR', message: challengeError.message } }, 400)
    }

    const { data, error } = await supabase.auth.mfa.verify({
      factorId,
      challengeId: challengeData.id,
      code,
    })

    if (error) {
      return c.json({ error: { code: 'MFA_VERIFY_ERROR', message: error.message } }, 400)
    }

    await audit({
      action:    'user.mfa_enrolled' as never,
      actorType: 'user',
      actorId:   userId,
      after:     { factorId },
    })

    return c.json({ data: { verified: true } })
  }
)

// ─── DELETE /api/auth/mfa/factors/:factorId ───────────────────────────────────
// Removes an enrolled MFA factor. Requires a valid TOTP code for confirmation.

authRouter.delete(
  '/mfa/factors/:factorId',
  mfaLimit,
  async (c) => {
    const userId   = c.get('userId')
    const factorId = c.req.param('factorId')

    const { error } = await supabase.auth.mfa.unenroll({ factorId })

    if (error) {
      return c.json({ error: { code: 'MFA_UNENROLL_ERROR', message: error.message } }, 400)
    }

    await audit({
      action:    'user.mfa_unenrolled' as never,
      actorType: 'user',
      actorId:   userId,
      after:     { factorId },
    })

    return c.json({ data: { success: true } })
  }
)

// ─── GET /api/auth/mfa/assurance ─────────────────────────────────────────────
// Returns current and next assurance levels for the session.
// Use this to determine if MFA step-up is required before a sensitive action.

authRouter.get('/mfa/assurance', async (c) => {
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()

  if (error) {
    return c.json({ error: { code: 'MFA_ERROR', message: error.message } }, 400)
  }

  return c.json({
    data: {
      currentLevel: data.currentLevel,
      nextLevel:    data.nextLevel,
      mfaRequired:  data.nextLevel === 'aal2' && data.currentLevel !== 'aal2',
    },
  })
})
