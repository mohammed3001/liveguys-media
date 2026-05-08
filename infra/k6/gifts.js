import http from 'k6/http'
import { check, sleep } from 'k6'
import { Rate, Trend, Counter } from 'k6/metrics'

const errorRate    = new Rate('errors')
const giftLatency  = new Trend('gift_latency_ms', true)
const giftsSent    = new Counter('gifts_sent')

export const options = {
  stages: [
    { duration: '30s', target: 20  },
    { duration: '2m',  target: 100 },
    { duration: '30s', target: 200 },
    { duration: '1m',  target: 100 },
    { duration: '30s', target: 0   },
  ],
  thresholds: {
    http_req_duration:  ['p(95)<800', 'p(99)<2000'],
    http_req_failed:    ['rate<0.01'],
    errors:             ['rate<0.01'],
    gift_latency_ms:    ['p(95)<800'],
  },
}

const BASE_URL  = __ENV.BASE_URL  || 'http://localhost:4800'
const TOKEN     = __ENV.AUTH_TOKEN || ''
const SESSION_ID = __ENV.SESSION_ID || 'test-session-id'

const GIFT_TYPES = ['rose', 'heart', 'crown', 'diamond']

export default function () {
  const giftType = GIFT_TYPES[Math.floor(Math.random() * GIFT_TYPES.length)]

  const res = http.post(
    `${BASE_URL}/api/streaming/sessions/${SESSION_ID}/gifts`,
    JSON.stringify({ giftType, quantity: 1 }),
    {
      headers: {
        Authorization:  `Bearer ${TOKEN}`,
        'Content-Type': 'application/json',
      },
    }
  )

  const ok = check(res, {
    'status is 201':         r => r.status === 201,
    'gift recorded':         r => {
      try { return JSON.parse(r.body).data?.success === true } catch { return false }
    },
    'response under 800ms':  r => r.timings.duration < 800,
  })

  errorRate.add(!ok)
  giftLatency.add(res.timings.duration)
  if (ok) giftsSent.add(1)

  sleep(Math.random() * 3 + 1)
}
