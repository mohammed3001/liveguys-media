import { Hono }  from 'hono'
import { cors }  from 'hono/cors'
import { logger } from 'hono/logger'
import { secureHeaders } from 'hono/secure-headers'

import { captureException } from './lib/sentry'
import { requestId }              from './middleware/request-id'
import { paymentsRouter }         from './routes/payments'
import { webhooksRouter }         from './routes/webhooks'
import { kycRouter }              from './routes/kyc'
import { profilesRouter }         from './routes/profiles'
import { usersRouter }            from './routes/users'
import { uploadsRouter }          from './routes/uploads'
import { postsRouter }            from './routes/posts'
import { interactionsRouter }     from './routes/interactions'
import { adminUsersRouter }       from './routes/admin/users'
import { adminMediaRouter }       from './routes/admin/media'
import { adminConfigRouter }      from './routes/admin/config'
import { adminCrisisRouter }      from './routes/admin/crisis'
import { dmcaRouter }             from './routes/dmca'
import { socialRouter }           from './routes/social'
import { streamingRouter }        from './routes/streaming'
import { adminStreamingRouter }   from './routes/admin/streaming'
import { subscriptionsRouter }    from './routes/subscriptions'
import { purchasesRouter }        from './routes/purchases'
import { tipsRouter }             from './routes/tips'
import { payoutsRouter }          from './routes/payouts'
import { creatorTiersRouter }     from './routes/creator/tiers'
import { adminPayoutsRouter }     from './routes/admin/payouts'
import { eventsRouter }           from './routes/events'
import { adsRouter }              from './routes/ads'
import { notificationsRouter }    from './routes/notifications'
import { adminAdsRouter }         from './routes/admin/ads'
import { adminNotificationsRouter } from './routes/admin/notifications'
import { adminAnalyticsRouter }     from './routes/admin/analytics'
import { adminPostsRouter }          from './routes/admin/posts'
import { adminCommentsRouter }       from './routes/admin/comments'
import { adminReportsRouter }        from './routes/admin/reports'
import { adminGiftsRouter }          from './routes/admin/gifts'
import { adminCreditPackagesRouter } from './routes/admin/credit-packages'
import { healthRouter }           from './routes/health'
import { authRouter }             from './routes/auth'
import { dmRouter }               from './routes/dm'
import { revenueCatWebhookRouter } from './routes/revenuecat-webhook'
import { searchRouter }           from './routes/search'
import { discoverRouter }         from './routes/discover'
import { adminDiscoverRouter }    from './routes/admin/discover'
import { storiesRouter }          from './routes/stories'
import { adminStoriesRouter }     from './routes/admin/stories'

const app = new Hono()

app.use('*', requestId)
app.use('*', logger())
app.use('*', secureHeaders())
app.use(
  '/api/*',
  cors({
    origin: [
      process.env.APP_URL   ?? 'http://localhost:3800',
      process.env.ADMIN_URL ?? 'http://localhost:3810',
    ],
    credentials: true,
  })
)

app.route('/health',                healthRouter)
app.route('/api/auth',              authRouter)
app.route('/api/dm',                dmRouter)
app.route('/api/payments',          paymentsRouter)
app.route('/api/kyc',               kycRouter)
app.route('/api/profiles',          profilesRouter)
app.route('/api/users',             usersRouter)
app.route('/api/dmca',              dmcaRouter)
app.route('/api/uploads',           uploadsRouter)
app.route('/api/posts',             postsRouter)
app.route('/api/interactions',      interactionsRouter)
app.route('/api/admin/users',       adminUsersRouter)
app.route('/api/admin/media',       adminMediaRouter)
app.route('/api/social',            socialRouter)
app.route('/api/streaming',         streamingRouter)
app.route('/api/admin/streaming',   adminStreamingRouter)
app.route('/api/subscriptions',     subscriptionsRouter)
app.route('/api/purchases',         purchasesRouter)
app.route('/api/tips',              tipsRouter)
app.route('/api/payouts',           payoutsRouter)
app.route('/api/creator/tiers',          creatorTiersRouter)
app.route('/api/admin/payouts',          adminPayoutsRouter)
app.route('/api/events',                 eventsRouter)
app.route('/api/ads',                    adsRouter)
app.route('/api/notifications',          notificationsRouter)
app.route('/api/admin/ads',              adminAdsRouter)
app.route('/api/admin/notifications',    adminNotificationsRouter)
app.route('/api/admin/config',           adminConfigRouter)
app.route('/api/admin/crisis-mode',      adminCrisisRouter)
app.route('/api/admin/analytics',        adminAnalyticsRouter)
app.route('/api/admin/posts',            adminPostsRouter)
app.route('/api/admin/comments',         adminCommentsRouter)
app.route('/api/admin/reports',          adminReportsRouter)
app.route('/api/admin/gifts',            adminGiftsRouter)
app.route('/api/admin/credit-packages',  adminCreditPackagesRouter)
app.route('/api/search',                 searchRouter)
app.route('/api/discover',               discoverRouter)
app.route('/api/admin/discover',         adminDiscoverRouter)
app.route('/api/stories',               storiesRouter)
app.route('/api/admin/stories',         adminStoriesRouter)
app.route('/webhooks',                   webhooksRouter)
app.route('/webhooks/revenuecat',        revenueCatWebhookRouter)

app.get('/', (c) => c.json({ name: 'liveguys API', status: 'ok' }))

app.onError((err, c) => {
  const status = (err as { status?: number }).status ?? 500
  if (status >= 500) {
    console.error(err)
    captureException(err, { requestId: c.get('requestId' as never) as string })
  }
  return c.json(
    { error: { code: (err as { code?: string }).code ?? 'INTERNAL_ERROR', message: err.message ?? 'An unexpected error occurred' } },
    status as 500
  )
})

export default app
