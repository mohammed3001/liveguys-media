import http from 'k6/http'
import { check, sleep } from 'k6'
import { Rate, Trend } from 'k6/metrics'

const errorRate      = new Rate('errors')
const tokenLatency   = new Trend('token_latency_ms', true)
const chatLatency    = new Trend('chat_latency_ms',  true)

export const options = {
  stages: [
    { duration: '30s', target: 10  },
    { duration: '2m',  target: 50  },
    { duration: '1m',  target: 100 },
    { duration: '30s', target: 50  },
    { duration: '30s', target: 0   },
  ],
  thresholds: {
    http_req_duration:  ['p(95)<1000', 'p(99)<3000'],
    http_req_failed:    ['rate<0.01'],
    errors:             ['rate<0.01'],
    token_latency_ms:   ['p(95)<500'],
    chat_latency_ms:    ['p(95)<300'],
  },
}

const BASE_URL   = __ENV.BASE_URL   || 'http://localhost:4800'
const TOKEN      = __ENV.AUTH_TOKEN || ''
const SESSION_ID = __ENV.SESSION_ID || 'test-session-id'

const MESSAGES = [
  'Hello everyone!',
  'This is amazing',
  'Great stream!',
  'Love it',
  'Keep going!',
]

export default function () {
  // Simulate viewer joining: request LiveKit token
  const tokenRes = http.post(
    `${BASE_URL}/api/streaming/sessions/${SESSION_ID}/join`,
    null,
    {
      headers: {
        Authorization:  `Bearer ${TOKEN}`,
        'Content-Type': 'application/json',
      },
    }
  )

  const tokenOk = check(tokenRes, {
    'join status 200':         r => r.status === 200,
    'has livekit token':       r => {
      try { return typeof JSON.parse(r.body).data?.token === 'string' } catch { return false }
    },
    'token under 500ms':       r => r.timings.duration < 500,
  })

  errorRate.add(!tokenOk)
  tokenLatency.add(tokenRes.timings.duration)

  sleep(Math.random() * 2 + 0.5)

  // Simulate sending a chat message
  const msg = MESSAGES[Math.floor(Math.random() * MESSAGES.length)]
  const chatRes = http.post(
    `${BASE_URL}/api/streaming/sessions/${SESSION_ID}/chat`,
    JSON.stringify({ message: msg }),
    {
      headers: {
        Authorization:  `Bearer ${TOKEN}`,
        'Content-Type': 'application/json',
      },
    }
  )

  const chatOk = check(chatRes, {
    'chat status 201':      r => r.status === 201,
    'chat under 300ms':     r => r.timings.duration < 300,
  })

  errorRate.add(!chatOk)
  chatLatency.add(chatRes.timings.duration)

  sleep(Math.random() * 5 + 2)
}
