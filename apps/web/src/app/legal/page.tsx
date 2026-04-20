import Link from 'next/link';

/**
 * Legal & Regional index.
 *
 * This page is the SkyLara platform-level legal surface. It is deliberately
 * thin: platform Terms of Service and the Privacy Policy live at /terms
 * and /privacy respectively. Dropzone-authored operational policies
 * (safety, downsizing, medical, manifest, equipment) are authored per DZ
 * and surfaced inline with the relevant workflows — they are NOT listed
 * here.
 *
 * The regional sub-pages are scaffolds only; jurisdiction-specific legal
 * text must be reviewed by counsel before shipping. Each page is marked
 * DRAFT until that review has happened.
 */
export default function LegalIndexPage() {
  return (
    <div className="mx-auto max-w-3xl p-6 sm:p-10">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Legal &amp; regional</h1>
        <p className="mt-3 text-sm text-gray-700 dark:text-gray-300">
          SkyLara is the platform — a system of record for dropzone operations.
          Every operational policy (safety, equipment, canopy downsizing, medical, manifest
          rules, waiver text) is <span className="font-semibold">authored by the dropzone</span>,
          not by SkyLara. The documents below cover only SkyLara&apos;s platform obligations
          and regional compliance scaffolding.
        </p>
      </div>

      <section className="mb-10">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
          Platform documents
        </h2>
        <div className="divide-y divide-gray-200 overflow-hidden rounded-md border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
          <LegalLink href="/terms" title="Terms of Service" desc="SkyLara's platform terms. Operational terms live with each dropzone." />
          <LegalLink href="/privacy" title="Privacy Policy" desc="How SkyLara handles personal data. Per-DZ data controls apply." />
        </div>
      </section>

      <section className="mb-10">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
          Regional supplements
        </h2>
        <p className="mb-3 text-xs text-amber-700 dark:text-amber-400">
          These pages are scaffolding only — jurisdiction-specific legal text requires review by
          counsel who know skydiving-industry liability. Treat every section below as DRAFT until
          that review is complete.
        </p>
        <div className="divide-y divide-gray-200 overflow-hidden rounded-md border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
          <LegalLink href="/legal/regional/eu" title="European Union (GDPR)" desc="Data subject rights, data residency, lawful basis for processing — DRAFT." />
          <LegalLink href="/legal/regional/uk" title="United Kingdom (UK DPA)" desc="UK Data Protection Act 2018 supplement — DRAFT." />
          <LegalLink href="/legal/regional/us" title="United States" desc="State-level privacy regimes (CCPA / CPRA / state laws) — DRAFT." />
          <LegalLink href="/legal/regional/international" title="Other international" desc="Fallback for regions without a dedicated supplement — DRAFT." />
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
          Dropzone operational policies
        </h2>
        <div className="rounded-md border border-gray-200 bg-gray-50 p-4 text-sm text-gray-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300">
          Looking for safety, canopy downsizing, medical, manifest, or equipment rules? Those
          are authored by each dropzone and surfaced inline with the relevant workflows.
          Signed-in users can see everything their dropzone has published at{' '}
          <Link href="/dashboard/my-acknowledgments" className="font-medium text-blue-600 hover:underline dark:text-blue-400">
            My acknowledgments
          </Link>
          .
        </div>
      </section>
    </div>
  );
}

function LegalLink({ href, title, desc }: { href: string; title: string; desc: string }) {
  return (
    <Link
      href={href}
      className="flex items-start justify-between gap-4 bg-white px-4 py-3 hover:bg-gray-50 dark:bg-gray-950 dark:hover:bg-gray-900"
    >
      <div>
        <div className="text-sm font-medium text-gray-900 dark:text-white">{title}</div>
        <div className="mt-0.5 text-xs text-gray-600 dark:text-gray-400">{desc}</div>
      </div>
      <span aria-hidden className="text-gray-400">
        →
      </span>
    </Link>
  );
}
