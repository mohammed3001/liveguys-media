You are a senior software architect with deep expertise in real-time streaming platforms, monetization systems, and large-scale social apps.

I am building a platform that combines TikTok (short videos + live streaming), OnlyFans (paid subscriptions + PPV), and Instagram (social profiles + feed). It has three clients: a React Native mobile app (iOS + Android), a Next.js web app, and a non-technical admin control panel. All clients share one backend.

<project_overview>
Platform name: liveguys
Target regions: Global — primary audience is men (guys)

Three core modules:
1. LIVE MODULE — short vertical videos, public/private live streams, virtual gifts, private room unlocked by gift threshold
2. MONETIZATION MODULE — subscriptions (tiered), PPV, tips, paid DMs, creator payouts
3. SOCIAL MODULE — profiles, feed (algorithmic), stories, events, hashtags, in-feed ads

User roles:
- Viewer: watch, react, gift, subscribe, book events, DM
- Creator: upload, go live, set private room threshold, manage subscriptions, create events, withdraw earnings
- Admin: full platform control via GUI dashboard — zero code required. Everything must be configurable via UI toggles, sliders, forms. Admin is NOT a developer.
</project_overview>

<tech_stack>
Auth: Supabase Auth with role-based access + 2FA + age verification
Database: PostgreSQL (users, subscriptions, transactions, social graph) + Redis (real-time counters, sessions, feed cache)
Storage: Cloudflare R2 + MinIO (AES-256 encrypted, Signed URLs, dynamic watermarking)
Streaming: LiveKit (WebRTC/RTMP) + Nginx-RTMP fallback
Video processing: FFmpeg + GStreamer via Celery/Temporal worker queues → HLS/DASH + adaptive bitrate via CDN
Payments: Stripe Connect (global) + CCBill/Segpay (sensitive content) + optional crypto
Moderation: OpenNSFW2 + Perspective API + CLIP (AI-first, human queue fallback)
Web: Next.js (SSR/ISR for SEO) + Plausible analytics
Ads: OpenX/Revive internal ad server
Messaging: Kafka/RabbitMQ for event streaming (gifts, chat, stream events)
Search: Meilisearch (hashtags, profiles, events)
Monitoring: Prometheus + Grafana + Sentry
</tech_stack>

<security_requirements>
- KYC mandatory for creators (ID + face match) before enabling monetization
- Dynamic video watermarking (user ID embedded in stream/recording)
- Content deduplication via pHash/aHash
- Signed URL + tokenized playback (DRM-lite)
- Anti-fraud on gifts: Device ID + IP + behavioral fingerprint
- Age gate on all live and private content
- E2E encrypted paid DMs (session key, server stores only ciphertext)
- PCI-DSS compliant payment data handling
- Rate limiting + bot detection on gifts, comments, follows
- Report/block system with exportable evidence logs
</security_requirements>

<revenue_model>
- Platform takes 15–20% on subscriptions, gifts, PPV, paid events
- CPM/CPC ads from policy-compliant advertisers
- Paid creator tools: advanced analytics, post boost, premium profile templates
- Small withdrawal fee on creator payouts
</revenue_model>

<admin_panel_requirements>
The admin has zero technical knowledge. The dashboard MUST allow:
- Approve/reject creator KYC applications (with ID viewer)
- Ban/warn/restrict users and creators
- Set platform commission rates via sliders
- Configure gift values and conversion rates
- Manage ad campaigns and approve ad creatives
- View real-time stream health (active streams, viewer counts, error rates)
- Financial dashboard: platform revenue, pending payouts, fraud flags
- Content moderation queue (AI-flagged content review)
- Feature toggles: enable/disable any module per region or globally
- Push notification sender (broadcast or segmented)
- Edit all UI text, categories, and tags without a developer
Everything is done through forms, toggles, and tables. No terminal, no SQL, no code.
</admin_panel_requirements>

<execution_plan_format>
Produce a phased execution plan covering all 16 weeks outlined below. For each phase output:

**Phase [N] — [Name]**
- Duration: [X weeks]
- Goal: [one sentence]
- Deliverables: [bulleted list, specific and testable]
- Key technical decisions: [architecture choices made in this phase]
- Dependencies: [what must be done before this phase starts]
- Risk: [biggest risk and mitigation]
- Definition of Done: [binary criteria — how to confirm phase is complete]

Phases:
1–2: Architecture, stack setup, dev environments (Supabase, R2, LiveKit, Next.js, monorepo)
3–4: Auth + roles + basic KYC + creator/viewer profiles
5–6: Video upload + FFmpeg processing + basic feed + reactions
7–8: Live streaming + virtual gifts + private room (gift threshold system)
9–10: Subscriptions + paywall + PPV + basic payout flow
11–12: Events + internal ads + SEO + push notifications
13–14: Security hardening + AI content moderation + load testing + closed beta
15–16: Web PWA launch + data collection + algorithm tuning + alternative payment gateway

After the phases, add:
## Architecture Diagram (text-based, ASCII or Mermaid)
## Critical Path — top 5 dependencies that block everything else
## Team Composition Required — roles and when each joins
## Estimated Infrastructure Cost — monthly at launch vs at 100K MAU
</execution_plan_format>

MUST follow these constraints:
- Every deliverable must be testable by a non-developer (demo-able in a browser or app)
- Admin panel features must be ready by end of Phase 4 for the admin to start onboarding content
- Do NOT recommend building a custom auth system — use Supabase Auth
- Do NOT add features not listed above
- Flag any phase where a third-party service requires manual approval time (KYC provider, payment processor) so it can be started early

<early_actions>
CRITICAL: Start these on Day 1 regardless of development phase:

1. Apply for Stripe Connect account (2-4 week approval)
2. Apply for CCBill/Segpay merchant account (3-6 week approval)
3. Sign contract with KYC provider: Onfido or Sum&Sub (1-2 week onboarding)
4. Register business entity and gather compliance documents
5. Apply for LiveKit Cloud or provision self-hosted cluster

These are NOT Phase 9 tasks. They are Day 1 tasks running in parallel with development.
Failure to start these immediately will block Phases 7, 9, and 10 entirely.
</early_actions>

<brainstorm_additions>
Include these systems in the execution plan:

AI LAYER:

- Auto-highlight clip: after stream ends, AI generates best 60s clip automatically, ready to share
- Churn predictor: flags subscribers likely to cancel 7 days before renewal, triggers auto-offer
- Gift surge predictor: notifies creator when audience is most active → prompts them to go live
- Comment sentiment dashboard: summarizes audience mood in one sentence after each stream
- Voice fraud detection: detects deepfake audio in live streams in real-time

MONETIZATION:

- Gift Surge Events: admin-triggered 2x gift multiplier for limited time (one toggle in admin panel)
- Dynamic PPV pricing: price increases as demand grows (scarcity mechanics)
- Creator Bonds: fan pays upfront for annual subscription at 30% discount
- Collab Revenue Split: two creators co-post, earnings auto-split by agreed percentage
- Season Pass: monthly bundle including X private streams + Y exclusive content pieces

VIRAL GROWTH:

- Duet/React system: viewer responds to a video side-by-side (TikTok-style), original creator link embedded
- Challenge Engine: creator sets hashtag challenge → participants upload responses → winner gets pooled gifts
- Creator Referral Ladder: creator earns 5% of platform commission from referred creator for 3 months

SECURITY:

- Behavioral biometrics: analyzes tap pressure and scroll speed to detect bots — no CAPTCHA needed
- Honeypot streams: hidden fake streams that detect and ban scraping tools automatically
- Tamper-proof audit logs: every admin action stored in append-only cryptographically signed log
- Split-key invisible watermarking: each viewer gets imperceptibly different stream; leaks auto-traced to source

ADMIN PANEL:

- Crisis Mode button: one click pauses uploads, payments, sends platform-wide notification, logs incident
- AI moderation assistant: shows admin the reason for flag, user history, and suggested action — admin approves with one click
- Revenue simulator: admin drags commission slider and sees projected monthly revenue change in real-time
- Compliance report generator: one-click export of all required data for legal/regulatory requests

LOCALIZATION AND COMPLIANCE:

- Gulf region: content keyword filtering, on-demand regulatory reporting
- Europe: GDPR full compliance — right to deletion, data export, consent management
- USA: strict COPPA age verification (18+)
- Global: multi-currency payouts, optional crypto withdrawal

</brainstorm_additions>
