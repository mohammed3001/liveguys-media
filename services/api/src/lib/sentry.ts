import * as Sentry from '@sentry/node'

export function initSentry(): void {
  const dsn = process.env.SENTRY_DSN
  if (!dsn) return

  Sentry.init({
    dsn,
    environment:  process.env.NODE_ENV ?? 'development',
    tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
    release: process.env.APP_VERSION,
  })
}

export function captureException(err: unknown, context?: Record<string, unknown>): void {
  if (context) {
    Sentry.withScope(scope => {
      scope.setExtras(context)
      Sentry.captureException(err)
    })
  } else {
    Sentry.captureException(err)
  }
}
