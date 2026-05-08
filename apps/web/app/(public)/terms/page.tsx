import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Terms of Service — liveguys',
  description: 'Terms of Service for liveguys platform.',
}

export default function TermsPage() {
  return (
    <main className="max-w-3xl mx-auto px-4 py-16 text-gray-300">
      <h1 className="text-3xl font-bold text-white mb-2">Terms of Service</h1>
      <p className="text-sm text-gray-500 mb-10">Effective date: 1 May 2025 — Version 1.0</p>

      <section className="space-y-8 text-sm leading-7">
        <div>
          <h2 className="text-lg font-semibold text-white mb-2">1. Eligibility</h2>
          <p>
            You must be at least 18 years old to use liveguys. By creating an account you
            confirm that you meet this age requirement and that the information you provide is
            accurate. We reserve the right to verify your age at any time and to suspend accounts
            that cannot be verified.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-semibold text-white mb-2">2. Acceptable Use</h2>
          <p>
            You agree not to upload, post, stream, or transmit content that is illegal,
            harassing, defamatory, fraudulent, or that infringes the intellectual property
            rights of others. Content involving minors in a sexual context is strictly prohibited
            and will be reported to the relevant authorities.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-semibold text-white mb-2">3. Creator Monetization</h2>
          <p>
            Creators may monetize content through subscriptions, pay-per-view, tips, and live
            gifts. The platform retains a commission of 15–20% on all monetized transactions.
            Creator payouts are subject to KYC verification and compliance checks. We reserve
            the right to withhold payouts pending fraud investigation.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-semibold text-white mb-2">4. Content Moderation</h2>
          <p>
            We use automated AI moderation and human review to enforce our content policies.
            Content flagged as violating these terms may be removed without notice. Repeated
            violations may result in account suspension or permanent ban.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-semibold text-white mb-2">5. Intellectual Property</h2>
          <p>
            You retain ownership of content you upload. By posting content you grant us a
            worldwide, royalty-free licence to host, display, and distribute that content for
            the purposes of operating the platform. This licence ends when you delete the
            content or your account, subject to cached copies and legal hold obligations.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-semibold text-white mb-2">6. DMCA Takedowns</h2>
          <p>
            If you believe content on liveguys infringes your copyright, you may submit a
            takedown notice via our{' '}
            <Link href="/dmca" className="text-red-400 hover:text-red-300">DMCA form</Link>.
            Counter-notices may be submitted by the uploader within 14 days.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-semibold text-white mb-2">7. Limitation of Liability</h2>
          <p>
            To the maximum extent permitted by law, liveguys is not liable for indirect,
            incidental, or consequential damages arising from your use of the platform. Our
            total liability shall not exceed the greater of $100 or the amounts paid by you
            in the 12 months preceding the claim.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-semibold text-white mb-2">8. Termination</h2>
          <p>
            We may suspend or terminate your account at any time for violations of these terms.
            You may delete your account at any time via account settings. Upon deletion, your
            data will be purged within 30 days in accordance with our{' '}
            <Link href="/privacy" className="text-red-400 hover:text-red-300">Privacy Policy</Link>.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-semibold text-white mb-2">9. Changes to These Terms</h2>
          <p>
            We may update these terms at any time. We will notify you by email or in-app
            notification at least 14 days before material changes take effect. Continued use
            of the platform after the effective date constitutes acceptance of the revised terms.
          </p>
        </div>

        <div>
          <h2 className="text-lg font-semibold text-white mb-2">10. Contact</h2>
          <p>
            Questions about these terms? Email us at{' '}
            <a href="mailto:legal@liveguys.com" className="text-red-400 hover:text-red-300">legal@liveguys.com</a>.
          </p>
        </div>
      </section>
    </main>
  )
}
