// Perspective API client — text toxicity scoring.
// https://developers.perspectiveapi.com/s/about-the-api-attributes-and-languages

export interface TextModerationResult {
  toxicity: number
  verdict:  'approved' | 'manual_review' | 'rejected'
}

// TOXICITY >= 0.8 → rejected  (block the message outright)
// TOXICITY >= 0.6 → manual_review (message visible but flagged for review)
// TOXICITY <  0.6 → approved

export async function moderateText(text: string): Promise<TextModerationResult> {
  const apiKey = process.env.PERSPECTIVE_API_KEY
  if (!apiKey) throw new Error('PERSPECTIVE_API_KEY is not configured')

  const res = await fetch(
    `https://commentanalyzer.googleapis.com/v1alpha1/comments:analyze?key=${encodeURIComponent(apiKey)}`,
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

  const verdict: TextModerationResult['verdict'] =
    toxicity >= 0.8 ? 'rejected'      :
    toxicity >= 0.6 ? 'manual_review' :
    'approved'

  return { toxicity, verdict }
}
