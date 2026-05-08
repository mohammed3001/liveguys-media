import { readFile } from 'node:fs/promises'

export interface ModerationResult {
  status: 'approved' | 'manual_review' | 'rejected'
  flags:  Record<string, unknown>
  pHash?: string
}

// ── OpenNSFW2 ─────────────────────────────────────────────────────────────────
// Expects an OpenNSFW2 HTTP service at OPENNSFW2_URL (e.g. http://nsfw-service:8080).
// POST /predict accepts { image_base64: string }
// and returns { nsfw_score: number } in [0, 1].

async function checkNsfw(localPath: string): Promise<{ score: number }> {
  const url = process.env.OPENNSFW2_URL
  if (!url) throw new Error('OPENNSFW2_URL is not configured')

  const imageBytes  = await readFile(localPath)
  const base64Image = imageBytes.toString('base64')

  const res = await fetch(`${url}/predict`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ image_base64: base64Image }),
    signal:  AbortSignal.timeout(15_000),
  })

  if (!res.ok) {
    throw new Error(`OpenNSFW2 service returned ${res.status}: ${res.statusText}`)
  }

  const data = await res.json() as { nsfw_score: number }
  return { score: data.nsfw_score }
}

// ── Perspective API (text content) ────────────────────────────────────────────
// Used for chat message moderation and caption text on uploaded content.
// TOXICITY >= 0.8 → rejected; 0.6–0.79 → manual_review; < 0.6 → approved

export async function moderateText(text: string): Promise<{
  toxicity: number
  verdict:  'approved' | 'manual_review' | 'rejected'
}> {
  const apiKey = process.env.PERSPECTIVE_API_KEY
  if (!apiKey) throw new Error('PERSPECTIVE_API_KEY is not configured')

  const res = await fetch(
    `https://commentanalyzer.googleapis.com/v1alpha1/comments:analyze?key=${apiKey}`,
    {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({
        comment:             { text },
        languages:           ['en'],
        requestedAttributes: { TOXICITY: {} },
      }),
      signal: AbortSignal.timeout(10_000),
    }
  )

  if (!res.ok) {
    const err = await res.json() as { error?: { message: string } }
    throw new Error(`Perspective API error: ${err.error?.message ?? res.statusText}`)
  }

  const data = await res.json() as {
    attributeScores: { TOXICITY: { summaryScore: { value: number } } }
  }
  const toxicity = data.attributeScores.TOXICITY.summaryScore.value

  const verdict: 'approved' | 'manual_review' | 'rejected' =
    toxicity >= 0.8 ? 'rejected'      :
    toxicity >= 0.6 ? 'manual_review' :
    'approved'

  return { toxicity, verdict }
}

// ── moderateAsset (media files) ───────────────────────────────────────────────

export async function moderateAsset(localPath: string): Promise<ModerationResult> {
  const flags: Record<string, unknown> = {}

  try {
    const { score } = await checkNsfw(localPath)
    flags['nsfw_score'] = score

    if (score >= 0.7) {
      return { status: 'rejected',      flags: { ...flags, reason: 'nsfw_score_too_high' } }
    }
    if (score >= 0.5) {
      return { status: 'manual_review', flags: { ...flags, reason: 'nsfw_score_borderline' } }
    }

    return { status: 'approved', flags }
  } catch (err) {
    // NSFW service unreachable → safe default is manual review, not auto-approve.
    return {
      status: 'manual_review',
      flags:  {
        error:  err instanceof Error ? err.message : String(err),
        source: 'nsfw_service_unavailable',
      },
    }
  }
}
