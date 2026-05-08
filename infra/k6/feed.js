import http from 'k6/http'
import { check, sleep } from 'k6'
import { Rate, Trend } from 'k6/metrics'

const errorRate     = new Rate('errors')
const feedLatency   = new Trend('feed_latency_ms', true)

export const options = {
  stages: [
    { duration: '30s', target: 50  },   // ramp up
    { duration: '2m',  target: 200 },   // sustained load
    { duration: '30s', target: 500 },   // spike
    { duration: '1m',  target: 200 },   // recover
    { duration: '30s', target: 0   },   // ramp down
  ],
  thresholds: {
    http_req_duration:       ['p(95)<500', 'p(99)<1000'],
    http_req_failed:         ['rate<0.01'],
    errors:                  ['rate<0.01'],
    feed_latency_ms:         ['p(95)<500'],
  },
}

const BASE_URL = __ENV.BASE_URL || 'http://localhost:4800'
const TOKEN    = __ENV.AUTH_TOKEN || ''

export default function () {
  const res = http.get(`${BASE_URL}/api/posts?limit=20`, {
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      'Content-Type': 'application/json',
    },
  })

  const ok = check(res, {
    'status is 200':        r => r.status === 200,
    'has data array':       r => {
      try { return Array.isArray(JSON.parse(r.body).data) } catch { return false }
    },
    'response under 500ms': r => r.timings.duration < 500,
  })

  errorRate.add(!ok)
  feedLatency.add(res.timings.duration)

  sleep(Math.random() * 2 + 0.5)
}
