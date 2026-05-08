import { Hono }       from 'hono'
import { z }          from 'zod'
import { zValidator } from '@hono/zod-validator'
import { authMiddleware }  from '../../middleware/auth'
import { requireAdmin }    from '../../middleware/guards'
import {
  getRevenueSummary,
  getRevenueBreakdown,
  getCreatorAnalytics,
  getTopCreators,
  type Granularity,
} from '../../admin/analytics.service'

export const adminAnalyticsRouter = new Hono()

adminAnalyticsRouter.use('*', authMiddleware, requireAdmin)

// ── Shared date-range schema ──────────────────────────────────────────────────

const dateRangeSchema = z.object({
  from: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  to:   z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
})

function toIso(d: string): string {
  // Accept bare dates like "2026-01-01" and treat as start-of-day UTC
  return d.includes('T') ? d : `${d}T00:00:00Z`
}

// ── GET /api/admin/analytics/revenue ─────────────────────────────────────────
// Query: from, to (ISO date or datetime), granularity (day|week|month, default day)

adminAnalyticsRouter.get(
  '/revenue',
  zValidator('query', dateRangeSchema.extend({
    granularity: z.enum(['day', 'week', 'month']).default('day'),
  })),
  async (c) => {
    const { from, to, granularity } = c.req.valid('query')
    const summary = await getRevenueSummary({
      from:        toIso(from),
      to:          toIso(to),
      granularity: granularity as Granularity,
    })
    return c.json({ data: summary })
  }
)

// ── GET /api/admin/analytics/revenue/breakdown ────────────────────────────────
// Returns platform fee breakdown split by transaction type over the date range.

adminAnalyticsRouter.get(
  '/revenue/breakdown',
  zValidator('query', dateRangeSchema),
  async (c) => {
    const { from, to } = c.req.valid('query')
    const breakdown = await getRevenueBreakdown({ from: toIso(from), to: toIso(to) })
    return c.json({ data: breakdown })
  }
)

// ── GET /api/admin/analytics/creators/top ────────────────────────────────────
// Returns top N creators by earnings. Query: from, to, limit (default 20, max 100).

adminAnalyticsRouter.get(
  '/creators/top',
  zValidator('query', dateRangeSchema.extend({
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })),
  async (c) => {
    const { from, to, limit } = c.req.valid('query')
    const rows = await getTopCreators({ from: toIso(from), to: toIso(to), limit })
    return c.json({ data: rows })
  }
)

// ── GET /api/admin/analytics/creators/:id ────────────────────────────────────
// Deep analytics for a single creator. Query: from, to.

adminAnalyticsRouter.get(
  '/creators/:id',
  zValidator('query', dateRangeSchema),
  async (c) => {
    const creatorId = c.req.param('id')
    const { from, to } = c.req.valid('query')
    const analytics = await getCreatorAnalytics({ creatorId, from: toIso(from), to: toIso(to) })
    return c.json({ data: analytics })
  }
)
