import type { MiddlewareHandler } from 'hono'
import { randomUUID } from 'node:crypto'

export const requestId: MiddlewareHandler = async (c, next) => {
  const id = c.req.header('x-request-id') ?? randomUUID()
  c.set('requestId' as never, id)
  await next()
  c.res.headers.set('x-request-id', id)
}
