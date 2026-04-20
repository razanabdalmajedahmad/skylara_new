import Link from 'next/link';

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-950 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-800 rounded-lg shadow-lg p-8">
        <div className="mb-5 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs dark:border-amber-800 dark:bg-amber-900/20">
          <div className="font-semibold text-amber-900 dark:text-amber-200">
            DRAFT — requires legal counsel review
          </div>
          <p className="mt-1 text-amber-800 dark:text-amber-300">
            This page is a placeholder. The final Terms of Service must be drafted and reviewed
            by licensed counsel familiar with skydiving-industry liability. Do not treat the text
            below as final or binding.
          </p>
        </div>

        <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-4">Terms of Service</h1>

        <p className="text-gray-600 dark:text-gray-400 mb-4">
          <span className="font-semibold">SkyLara is a platform.</span> It connects skydivers and
          dropzones in one place for records, approvals, workflows, acknowledgements, and
          communications. It is not a safety authority and does not certify jump readiness,
          canopy progression, equipment suitability, or operational decisions.
        </p>

        <p className="text-gray-600 dark:text-gray-400 mb-4">
          Every safety, downsizing, weather, and manifest decision remains with the user, the
          dropzone, authorized instructors, riggers, pilots, and the applicable regulatory
          authority. Dropzone-specific policies shown in the app are authored and enforced by
          the dropzone, not by SkyLara.
        </p>

        <p className="text-gray-600 dark:text-gray-400 mb-6">
          Full, jurisdiction-specific Terms of Service will replace this page after counsel
          review. Regional supplements (EU, UK, US, and others) live at{' '}
          <Link href="/legal" className="text-blue-600 dark:text-blue-400 hover:underline">
            /legal
          </Link>
          .
        </p>

        <Link href="/register" className="text-blue-600 dark:text-blue-400 hover:underline font-semibold">
          &larr; Back to Registration
        </Link>
      </div>
    </div>
  );
}
